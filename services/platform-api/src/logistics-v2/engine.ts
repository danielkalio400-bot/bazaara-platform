import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
export type Doc = { id: string; [key: string]: any };
export type Actor = { id: string; roles: string[]; merchants: string[]; zones: string[] };
export type Journal = {
  reference: string;
  kind: string;
  lines: { account: string; direction: 'DEBIT' | 'CREDIT'; amount: number }[];
};
export interface Tx {
  hasOtherTransportAssignment?(userId: string): Promise<boolean>;
  get(kind: string, id: string): Promise<Doc | null>;
  list(kind: string): Promise<Doc[]>;
  put(kind: string, doc: Doc): Promise<void>;
  journal(value: Journal): Promise<void>;
  audit(
    order: string | null,
    actor: string,
    type: string,
    data?: Record<string, any>,
  ): Promise<void>;
  events(order: string): Promise<Doc[]>;
}
export interface Store {
  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}
export class LogisticsError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
export function check(ok: unknown, code: string, message: string, status = 409): asserts ok {
  if (!ok) throw new LogisticsError(code, message, status);
}
export function money(v: number) {
  check(
    Number.isSafeInteger(v) && v >= 0 && v <= 1e12,
    'INVALID_MONEY',
    'Amounts must be non-negative integer kobo',
    400,
  );
  return v;
}
export function split(v: number) {
  money(v);
  const platform = Number((BigInt(v) * 1000n + 9999n) / 10000n);
  return { platform, courier: v - platform, bps: 1000 };
}
export function subsidy(premium: boolean, count: number, used: number, fee: number) {
  money(used);
  money(fee);
  const covered = premium && count < 10 ? Math.min(fee, Math.max(0, 100000 - used)) : 0;
  return { covered, courierFee: fee - covered };
}
const role = (a: Actor, r: string) =>
  check(a.roles.includes(r), 'FORBIDDEN', r + ' authorization required', 403);
const ops = (a: Actor) => a.roles.includes('OPERATIONS');
const packing = (a: Actor, o: Doc) =>
  a.zones.includes(o.zoneId) && (a.roles.includes('PACKER') || a.roles.includes('INSPECTOR'));
const participant = (a: Actor, o: Doc) =>
  ops(a) || o.customerId === a.id || o.courierId === a.id || a.merchants.includes(o.merchantId);
const visible = (a: Actor, o: Doc) => participant(a, o) || packing(a, o);
const picked = (o: Doc) => Boolean(o.pickupCode?.used);
function ready(z: Doc) {
  check(
    z.active &&
      ['wallet', 'insurance', 'packaging', 'support', 'legal', 'couriers'].every(
        (k) => z.readiness[k],
      ),
    'ZONE_NOT_READY',
    'Service-zone readiness is not approved',
  );
  check(
    z.insuranceBps !== null &&
      z.insuredLimit !== null &&
      z.offerSeconds &&
      z.codeMinutes &&
      z.staleSeconds,
    'CONFIGURATION_REQUIRED',
    'Actual insurer terms and Operations timing settings are required',
  );
}
function food(s: Doc, at: number) {
  if (s.perishable)
    check(
      s.foodSafety?.reference && Date.parse(s.foodSafety.safeUntil) > at,
      'FOOD_SAFETY_BLOCKED',
      'Validated category food-safety SOP and safe holding window required',
    );
}
function insurance(o: Doc, z: Doc, at: number) {
  const p = o.insurance;
  check(
    p &&
      p.insurer &&
      p.policy &&
      p.evidence &&
      Date.parse(p.from) <= at &&
      Date.parse(p.until) > at &&
      p.value >= o.source.value &&
      p.premium === o.insuranceFee,
    'INSURANCE_BLOCKED',
    'Current order-specific cover and matching premium required',
  );
  check(
    o.source.value <= z.insuredLimit || p.endorsement,
    'HIGH_VALUE_COVER_REQUIRED',
    'High-value endorsement required',
  );
}
function eligible(c: Doc, o: Doc, at: number) {
  return (
    c.approved &&
    c.identityVerified &&
    c.available &&
    (c.kind === 'INTERNAL' || c.partnerApproval) &&
    c.zones.includes(o.zoneId) &&
    c.vehicle === o.vehicle &&
    c.capacity >= o.source.weight &&
    Date.parse(c.documentsUntil) > at &&
    Date.parse(c.inspectionDue) > at &&
    (!c.restUntil || Date.parse(c.restUntil) <= at) &&
    (!c.workStarted || at - Date.parse(c.workStarted) < 6 * 3600000)
  );
}
export class LogisticsEngine {
  private key: Buffer;
  constructor(
    public store: Store,
    secret: string,
    private now: () => number = Date.now,
  ) {
    check(
      secret.length >= 32,
      'CONFIGURATION_REQUIRED',
      'Persistent code secret must be at least 32 characters',
      503,
    );
    this.key = createHash('sha256').update(secret).digest();
  }
  private hash(id: string, purpose: string, code: string) {
    return createHmac('sha256', this.key)
      .update(id + ':' + purpose + ':' + code)
      .digest('hex');
  }
  private issue(id: string, purpose: string, minutes: number) {
    const raw = String(randomInt(100000, 1000000)),
      iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(id + ':' + purpose));
    const encrypted = Buffer.concat([cipher.update(raw), cipher.final()]);
    return {
      hash: this.hash(id, purpose, raw),
      sealed: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url'),
      expires: this.now() + minutes * 60000,
      used: null as string | null,
      attempts: 0,
      locked: false,
    };
  }
  private reveal(id: string, purpose: string, c: Doc) {
    check(
      !c.used && !c.locked && c.expires > this.now(),
      'CODE_UNAVAILABLE',
      'Code is expired, used or locked',
    );
    const b = Buffer.from(c.sealed, 'base64url'),
      d = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12));
    d.setAAD(Buffer.from(id + ':' + purpose));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString();
  }
  private view(a: Actor, o: Doc, z?: Doc | null) {
    const finance = ops(a) || o.customerId === a.id,
      packOnly = packing(a, o) && !participant(a, o);
    return {
      id: o.id,
      code: o.code,
      status: o.status,
      version: o.version,
      origin: o.source.origin,
      sourceId: o.source.id,
      zoneId: o.zoneId,
      vehicle: o.vehicle,
      pickup: o.source.pickup,
      dropoff: packOnly ? undefined : o.source.dropoff,
      value: o.source.value,
      deliveryFee: finance ? o.deliveryFee : undefined,
      insuranceFee: finance ? o.insuranceFee : undefined,
      total: finance ? o.total : undefined,
      payment: finance ? o.payment : undefined,
      courierPayout: ops(a) || o.courierId === a.id ? split(o.deliveryFee).courier : undefined,
      courierId: packOnly ? undefined : o.courierId,
      offer: ops(a) || o.offer?.courierId === a.id ? o.offer : null,
      createdAt: o.createdAt,
      originalEta: o.originalEta,
      deliveredAt: o.deliveredAt,
      qa: o.qa,
      insuranceVerified: Boolean(o.insurance && Date.parse(o.insurance.until) > this.now()),
      premiumPackaging: o.premiumPackaging,
      pickupVerified: picked(o),
      deliveryVerified: Boolean(o.deliveryCode.used),
      cancelRequest: finance ? o.cancelRequest : o.cancelRequest ? { requested: true } : null,
      refund: finance ? o.refund : undefined,
      dispute: finance ? o.dispute : undefined,
      delayCredit: finance ? o.delayCredit : undefined,
      incidents: ops(a) ? o.incidents : undefined,
      location:
        packOnly || !o.location
          ? null
          : {
              ...o.location,
              stale: !z || this.now() - Date.parse(o.location.at) > z.staleSeconds * 1000,
            },
    };
  }
  async workspace(a: Actor) {
    return this.store.run(async (tx) => {
      const all = await tx.list('order'),
        zones = await tx.list('zone'),
        orders = all.filter((o) => visible(a, o));
      return {
        actor: a,
        orders: orders.map((o) =>
          this.view(
            a,
            o,
            zones.find((z) => z.id === o.zoneId),
          ),
        ),
        offers: all
          .filter((o) => o.offer?.courierId === a.id && o.offer.until > this.now())
          .map((o) => ({
            id: o.id,
            code: o.code,
            pickup: o.source.pickup.label,
            origin: o.source.origin,
            until: o.offer.until,
            payout: split(o.deliveryFee).courier,
          })),
        couriers: ops(a) ? await tx.list('courier') : [],
        zones: zones.map((z) => ({
          id: z.id,
          name: z.name,
          active: z.active,
          readiness: ops(a) ? z.readiness : undefined,
        })),
        summary: {
          active: orders.filter((o) => !o.deliveredAt && o.status !== 'CANCELLED').length,
          pending: orders.filter((o) => o.status === 'PENDING_ASSIGNMENT').length,
          delivered: orders.filter((o) => o.deliveredAt).length,
          incidents: ops(a) ? orders.reduce((n, o) => n + o.incidents.length, 0) : 0,
        },
      };
    });
  }
  async detail(a: Actor, id: string) {
    return this.store.run(async (tx) => {
      const o = await tx.get('order', id);
      check(o && visible(a, o), 'NOT_FOUND', 'Delivery not found', 404);
      return {
        order: this.view(a, o, await tx.get('zone', o.zoneId)),
        evidence: (await tx.list('evidence'))
          .filter((e) => e.orderId === id && e.expires > this.now())
          .map((e) => ({ id: e.id, purpose: e.purpose, at: e.at })),
        events: (await tx.events(id)).map((e) => ({
          id: e.id,
          type: e.type,
          at: e.at,
          data: ops(a) ? e.data : undefined,
        })),
      };
    });
  }
  async codes(a: Actor, id: string) {
    return this.store.run(async (tx) => {
      const o = await tx.get('order', id);
      check(o && participant(a, o), 'NOT_FOUND', 'Delivery not found', 404);
      if (o.customerId === a.id)
        return { deliveryCode: this.reveal(id, 'DELIVERY', o.deliveryCode) };
      if (o.courierId === a.id && o.pickupCode)
        return { pickupCode: this.reveal(id, 'PICKUP', o.pickupCode) };
      throw new LogisticsError(
        'FORBIDDEN',
        'Only recipient or assigned courier can retrieve their own code',
        403,
      );
    });
  }
  async photo(a: Actor, id: string) {
    return this.store.run(async (tx) => {
      const e = await tx.get('evidence', id),
        o = e && (await tx.get('order', e.orderId));
      check(e && o && visible(a, o) && e.expires > this.now(), 'NOT_FOUND', 'Photo not found', 404);
      return e;
    });
  }
  async command(a: Actor, name: string, key: string, i: Record<string, any>) {
    check(
      key.length >= 8 && key.length <= 128,
      'IDEMPOTENCY_KEY_REQUIRED',
      'Use a unique Idempotency-Key of 8–128 characters',
      400,
    );
    if (
      [
        'configure-zone',
        'register-courier',
        'assign-staff',
        'verify-source',
        'bind-insurance',
        'match',
        'approve-cancellation',
        'initiate-refund',
        'settle',
        'delay-credit',
        'review-code',
      ].includes(name)
    )
      role(a, 'OPERATIONS');
    if (['approve-cancellation', 'initiate-refund'].includes(name)) role(a, 'REFUND_ADMIN');
    const hash = createHash('sha256').update(JSON.stringify({ name, i })).digest('hex');
    return this.store.run(async (tx) => {
      const id = a.id + ':' + key,
        receipt = await tx.get('receipt', id);
      if (receipt) {
        check(
          receipt.hash === hash,
          'IDEMPOTENCY_CONFLICT',
          'Key already used with different command data',
        );
        return { ...receipt.result, replayed: true };
      }
      const result = await this.apply(tx, a, name, i);
      await tx.put('receipt', { id, hash, result });
      return { ...result, replayed: false };
    });
  }
  private async save(tx: Tx, a: Actor, o: Doc, type: string, data: Record<string, any> = {}) {
    o.version++;
    await tx.put('order', o);
    await tx.audit(o.id, a.id, type, data);
    return { status: 200, body: { order: this.view(a, o, await tx.get('zone', o.zoneId)) } };
  }
  private async apply(
    tx: Tx,
    a: Actor,
    name: string,
    i: Record<string, any>,
  ): Promise<{ status: number; body: any }> {
    const at = this.now(),
      stamp = new Date(at).toISOString();
    if (name === 'configure-zone') {
      if (i.active) ready(i as Doc);
      const old = await tx.get('zone', i.id),
        z = { ...i, id: i.id, version: (old?.version ?? 0) + 1 };
      await tx.put('zone', z);
      await tx.audit(null, a.id, 'ZONE_CONFIGURED', { zoneId: z.id });
      return { status: 200, body: { zone: z } };
    }
    if (name === 'register-courier') {
      check(
        i.kind !== 'EXTERNAL' || i.partnerApproval,
        'PARTNER_APPROVAL_REQUIRED',
        'Vetted external partner approval required',
      );
      await tx.put('courier', i as Doc);
      await tx.audit(null, a.id, 'COURIER_REGISTERED', { courierId: i.id });
      return { status: 200, body: { courier: i } };
    }
    if (name === 'assign-staff') {
      await tx.put('staff', i as Doc);
      await tx.audit(null, a.id, 'STAFF_ZONES_ASSIGNED', { staffId: i.id, zones: i.zones });
      return { status: 200, body: { staff: i } };
    }
    if (name === 'verify-source') {
      check(
        i.verifiedBy === a.id && i.verificationReference,
        'VALUE_UNVERIFIED',
        'Authorized origin reviewer required',
      );
      money(i.value);
      await tx.put('source', i as Doc);
      await tx.audit(null, a.id, 'ORIGIN_VERIFIED', { sourceId: i.id });
      return { status: 201, body: { source: i } };
    }
    if (name === 'quote') {
      const s = await tx.get('source', i.sourceId);
      check(s && s.customerId === a.id, 'NOT_FOUND', 'Verified origin order not found', 404);
      const z = await tx.get('zone', s.zoneId);
      check(z, 'ZONE_NOT_READY', 'Zone not configured');
      ready(z);
      food(s, at);
      check(
        !s.deliveryAlreadyPaid,
        'DELIVERY_ALREADY_PAID',
        'Reconcile existing origin delivery payment first',
      );
      check(
        s.value > 0 && s.verifiedBy && s.verificationReference,
        'VALUE_UNVERIFIED',
        'Verified package value required',
      );
      check(
        !i.premiumPackaging || s.premium,
        'PREMIUM_REQUIRED',
        'Verified Premium entitlement required',
        403,
      );
      const r = z.rates[i.vehicle];
      check(r && r.capacity >= s.weight, 'VEHICLE_UNSUITABLE', 'Vehicle cannot carry this package');
      const deliveryFee = money(
          Math.max(
            r.minimum,
            r.base +
              Math.ceil((s.distance * r.perKm) / 1000) +
              Math.ceil((s.weight * r.perKg) / 1000),
          ),
        ),
        insuranceFee = money(Number((BigInt(s.value) * BigInt(z.insuranceBps) + 9999n) / 10000n));
      check(
        z.etaMinutes[s.origin] > 0,
        'CONFIGURATION_REQUIRED',
        'Committed category ETA required',
      );
      const quote = {
        id: randomUUID(),
        customerId: a.id,
        source: s,
        zoneVersion: z.version,
        vehicle: i.vehicle,
        premiumPackaging: Boolean(i.premiumPackaging),
        deliveryFee,
        insuranceFee,
        total: money(deliveryFee + insuranceFee),
        etaMinutes: z.etaMinutes[s.origin],
        expires: at + 600000,
      };
      await tx.put('quote', quote);
      return { status: 201, body: { quote } };
    }
    if (name === 'place-order') {
      const q = await tx.get('quote', i.quoteId);
      check(q && q.customerId === a.id, 'NOT_FOUND', 'Quote not found', 404);
      check(q.expires > at, 'QUOTE_EXPIRED', 'Request a fresh quote');
      const z = await tx.get('zone', q.source.zoneId);
      check(
        z && z.version === q.zoneVersion,
        'QUOTE_CHANGED',
        'Rates changed; request a fresh quote',
      );
      ready(z);
      food(q.source, at);
      check(
        JSON.stringify(await tx.get('source', q.source.id)) === JSON.stringify(q.source),
        'SOURCE_CHANGED',
        'Origin verification changed',
      );
      check(
        !(await tx.list('order')).some((o) => o.source.id === q.source.id),
        'DUPLICATE_DELIVERY',
        'Source order already has a delivery',
      );
      const id = randomUUID();
      await tx.journal({
        reference: 'l2:fund:' + id,
        kind: 'LOGISTICS_V2_FUNDING',
        lines: [
          { account: 'user:' + a.id, direction: 'DEBIT', amount: q.total },
          { account: 'l2:delivery:' + id, direction: 'CREDIT', amount: q.deliveryFee },
          { account: 'l2:insurance:' + id, direction: 'CREDIT', amount: q.insuranceFee },
        ],
      });
      const o: Doc = {
        id,
        code: 'LG2-' + randomBytes(5).toString('hex').toUpperCase(),
        version: 0,
        customerId: a.id,
        merchantId: q.source.merchantId,
        source: q.source,
        zoneId: z.id,
        vehicle: q.vehicle,
        status: 'PENDING_ASSIGNMENT',
        createdAt: stamp,
        originalEta: new Date(at + q.etaMinutes * 60000).toISOString(),
        deliveredAt: null,
        deliveryFee: q.deliveryFee,
        insuranceFee: q.insuranceFee,
        total: q.total,
        payment: 'FUNDED',
        premiumPackaging: q.premiumPackaging,
        insurance: null,
        courierId: null,
        offer: null,
        tried: [],
        pickupCode: null,
        deliveryCode: this.issue(id, 'DELIVERY', z.codeMinutes),
        qa: { status: 'WAITING', cycle: 1, packer: null, inspector: null, evidence: [] },
        cancelRequest: null,
        refund: null,
        dispute: null,
        incidents: [],
        delayCredit: null,
        location: null,
      };
      return { ...(await this.save(tx, a, o, 'ORDER_FUNDED_PENDING_ASSIGNMENT')), status: 201 };
    }
    const o = await tx.get('order', i.orderId);
    check(
      o && (visible(a, o) || o.offer?.courierId === a.id),
      'NOT_FOUND',
      'Delivery not found',
      404,
    );
    const z = await tx.get('zone', o.zoneId);
    check(z, 'CONFIGURATION_REQUIRED', 'Zone missing');
    if (name === 'bind-insurance') {
      check(
        !picked(o) && o.status !== 'CANCELLED',
        'INVALID_STATE',
        'Verify coverage before pickup',
      );
      const p = i.insurance;
      money(p.value);
      money(p.premium);
      money(p.refundable);
      check(p.refundable <= p.premium, 'INVALID_INSURANCE', 'Refundable premium exceeds charge');
      o.insurance = p;
      insurance(o, z, at);
      return this.save(tx, a, o, 'INSURANCE_VERIFIED', { policy: p.policy });
    }
    if (name === 'match') {
      await this.match(tx, o, z);
      return this.save(tx, a, o, o.offer ? 'COURIER_OFFER_ISSUED' : 'OPS_ASSIGNMENT_ESCALATION', {
        audience: 'OPERATIONS_ONLY',
      });
    }
    if (name === 'accept-offer') {
      check(
        o.offer?.courierId === a.id &&
          o.offer.until > at &&
          o.status === 'PENDING_ASSIGNMENT' &&
          !o.cancelRequest,
        'OFFER_UNAVAILABLE',
        'Offer expired or unavailable',
      );
      ready(z);
      insurance(o, z, at);
      food(o.source, at);
      const c = await tx.get('courier', a.id);
      check(
        c && eligible(c, o, at),
        'COURIER_INELIGIBLE',
        'Approval, documents, rest and vehicle checks must pass',
      );
      check(
        !(await tx.list('order')).some(
          (x) => x.courierId === a.id && !x.deliveredAt && x.status !== 'CANCELLED',
        ),
        'CAPACITY_UNAVAILABLE',
        'Complete current delivery first',
      );
      check(
        !(await tx.hasOtherTransportAssignment?.(a.id)),
        'CAPACITY_UNAVAILABLE',
        'Finish your current ride or delivery before accepting another assignment',
      );
      o.courierId = a.id;
      o.status = 'ASSIGNED';
      o.offer = null;
      o.pickupCode = this.issue(o.id, 'PICKUP', z.codeMinutes);
      c.available = false;
      c.workStarted ??= stamp;
      await tx.put('courier', c);
      return this.save(tx, a, o, 'COURIER_ASSIGNED');
    }
    if (name === 'decline-offer' || name === 'reassign') {
      check(
        name === 'decline-offer' ? o.offer?.courierId === a.id : ops(a) || o.courierId === a.id,
        'FORBIDDEN',
        'Assigned courier or Operations access required',
        403,
      );
      check(
        !picked(o),
        'CUSTODY_TRANSFER_REQUIRED',
        'Collected parcel requires authorized physical custody transfer',
      );
      check(
        !o.deliveredAt && o.status !== 'CANCELLED',
        'INVALID_STATE',
        'Cannot reassign this delivery',
      );
      if (o.courierId) {
        const c = await tx.get('courier', o.courierId);
        if (c) {
          c.available = true;
          await tx.put('courier', c);
        }
        o.tried.push(o.courierId);
      }
      o.offer = null;
      o.courierId = null;
      o.pickupCode = null;
      o.status = 'PENDING_ASSIGNMENT';
      await this.match(tx, o, z);
      return this.save(tx, a, o, 'PRE_PICKUP_REASSIGNMENT');
    }
    if (name === 'upload-photo') {
      check(
        i.purpose === 'PACKAGING' ? packing(a, o) : o.courierId === a.id,
        'FORBIDDEN',
        'Authorized packaging staff or assigned courier required',
        403,
      );
      const b = Buffer.from(i.base64, 'base64'),
        png = b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
        jpeg = b[0] === 255 && b[1] === 216 && b[2] === 255;
      check(
        b.length >= 32 &&
          b.length <= 5242880 &&
          ((i.mime === 'image/png' && png) || (i.mime === 'image/jpeg' && jpeg)),
        'INVALID_PHOTO',
        'Use JPEG or PNG exterior photo up to 5 MB',
        400,
      );
      const e = {
        id: randomUUID(),
        orderId: o.id,
        by: a.id,
        purpose: i.purpose,
        mime: i.mime,
        base64: i.base64,
        sha256: createHash('sha256').update(b).digest('hex'),
        at: stamp,
        expires: at + 180 * 86400000,
      };
      await tx.put('evidence', e);
      await tx.audit(o.id, a.id, 'EXTERIOR_PHOTO_RECORDED', {
        evidenceId: e.id,
        purpose: e.purpose,
        sha256: e.sha256,
      });
      return { status: 201, body: { evidence: { ...e, base64: undefined } } };
    }
    if (name === 'qa') {
      check(packing(a, o), 'FORBIDDEN', 'Assigned packaging-zone access required', 403);
      check(
        !picked(o) && o.status !== 'CANCELLED',
        'INVALID_STATE',
        'Packaging closed after collection',
      );
      const e = await tx.get('evidence', i.evidenceId);
      check(
        e && e.orderId === o.id && e.purpose === 'PACKAGING' && e.by === a.id,
        'PHOTO_REQUIRED',
        'Attach your packaging photo',
      );
      if (i.stage === 1) {
        role(a, 'PACKER');
        check(
          ['WAITING', 'REWORK_REQUIRED'].includes(o.qa.status),
          'QA_STATE',
          'Stage 1 already passed',
        );
        o.qa.packer = a.id;
        o.qa.inspector = null;
        o.qa.status = i.passed ? 'STAGE_1_PASSED' : 'REWORK_REQUIRED';
      } else {
        role(a, 'INSPECTOR');
        check(o.qa.status === 'STAGE_1_PASSED', 'QA_STATE', 'Stage 1 must pass first');
        check(
          o.qa.packer !== a.id,
          'INDEPENDENT_QA_REQUIRED',
          'Packer cannot inspect own work',
          403,
        );
        o.qa.inspector = a.id;
        o.qa.status = i.passed ? 'PASSED' : 'REWORK_REQUIRED';
        if (!i.passed) {
          o.qa.cycle++;
          o.incidents.push({ type: 'PACKAGING_QA_FAILED', priority: 'MEDIUM', at: stamp });
        }
      }
      o.qa.evidence.push(e.id);
      return this.save(tx, a, o, i.passed ? 'QA_STAGE_PASSED' : 'QA_REWORK_REQUIRED', {
        stage: i.stage,
      });
    }
    if (name === 'verify-pickup' || name === 'verify-delivery') {
      const pickup = name === 'verify-pickup';
      check(
        pickup ? a.merchants.includes(o.merchantId) : o.courierId === a.id,
        'FORBIDDEN',
        pickup ? 'Merchant verifies pickup Code 1' : 'Assigned courier verifies recipient Code 2',
        403,
      );
      check(!o.cancelRequest && !o.dispute, 'ORDER_LOCKED', 'Cancellation or dispute needs review');
      check(
        o.status === (pickup ? 'ASSIGNED' : 'IN_TRANSIT'),
        'INVALID_STATE',
        'Handover unavailable in current state',
      );
      ready(z);
      insurance(o, z, at);
      food(o.source, at);
      check(o.qa.status === 'PASSED', 'QA_BLOCKED', 'Two independent packaging checks must pass');
      const c = pickup ? o.pickupCode : o.deliveryCode;
      check(
        c && !c.used && !c.locked && c.expires > at,
        'CODE_UNAVAILABLE',
        'Code expired, used or locked',
      );
      if (
        !timingSafeEqual(
          Buffer.from(this.hash(o.id, pickup ? 'PICKUP' : 'DELIVERY', i.code), 'hex'),
          Buffer.from(c.hash, 'hex'),
        )
      ) {
        c.attempts++;
        if (c.attempts >= 5) {
          c.locked = true;
          o.incidents.push({ type: 'HANDOVER_LOCKED', priority: 'HIGH', at: stamp });
        }
        await this.save(tx, a, o, c.locked ? 'HANDOVER_LOCKED' : 'WRONG_HANDOVER_CODE', {
          attempts: c.attempts,
        });
        return {
          status: 403,
          body: {
            error: {
              code: c.locked ? 'HANDOVER_LOCKED' : 'INVALID_CODE',
              message: 'Incorrect handover code; repeated failures require security review',
            },
          },
        };
      }
      const e = await tx.get('evidence', i.evidenceId);
      check(
        e &&
          e.orderId === o.id &&
          e.by === o.courierId &&
          e.purpose === (pickup ? 'PICKUP' : 'DELIVERY') &&
          e.expires > at,
        'PHOTO_REQUIRED',
        'Order-linked courier exterior photo required',
      );
      c.used = stamp;
      o.status = pickup ? 'PICKUP_VERIFIED' : 'DELIVERED';
      if (!pickup) {
        o.deliveredAt = stamp;
        const courier = await tx.get('courier', o.courierId);
        if (courier) {
          courier.available = true;
          await tx.put('courier', courier);
        }
      }
      return this.save(tx, a, o, pickup ? 'PICKUP_VERIFIED' : 'DELIVERY_VERIFIED', {
        evidenceId: e.id,
      });
    }
    if (name === 'start-transit') {
      check(o.courierId === a.id, 'FORBIDDEN', 'Assigned courier access required', 403);
      check(o.status === 'PICKUP_VERIFIED', 'INVALID_STATE', 'Verify pickup first');
      o.status = 'IN_TRANSIT';
      return this.save(tx, a, o, 'IN_TRANSIT');
    }
    if (name === 'location') {
      check(
        o.courierId === a.id && ['ASSIGNED', 'PICKUP_VERIFIED', 'IN_TRANSIT'].includes(o.status),
        'FORBIDDEN',
        'Active assigned delivery required',
        403,
      );
      o.location = {
        latitude: i.latitude,
        longitude: i.longitude,
        accuracy: i.accuracy,
        at: stamp,
      };
      return this.save(tx, a, o, 'LOCATION_UPDATED');
    }
    if (name === 'cancel-request') {
      check(o.customerId === a.id, 'FORBIDDEN', 'Customer authorization required', 403);
      check(
        !o.deliveredAt && o.status !== 'CANCELLED',
        'INVALID_STATE',
        'Delivery cannot be cancelled',
      );
      o.cancelRequest ??= { reason: i.reason, at: stamp };
      return this.save(tx, a, o, 'CANCELLATION_REQUESTED');
    }
    if (name === 'approve-cancellation') {
      check(
        o.cancelRequest && !picked(o) && o.payment === 'FUNDED' && o.status !== 'CANCELLED',
        'CUSTODY_REVIEW_REQUIRED',
        'Funded pre-pickup cancellation review required',
      );
      money(i.delivery);
      money(i.premium);
      check(
        i.delivery <= o.deliveryFee &&
          i.premium <= (o.insurance?.refundable ?? 0) &&
          i.delivery + i.premium > 0,
        'INVALID_REFUND',
        'Refund exceeds unearned delivery fee or documented insurer refund',
      );
      o.status = 'CANCELLED';
      o.offer = null;
      o.refund = {
        status: 'APPROVED',
        delivery: i.delivery,
        premium: i.premium,
        reason: i.reason,
        by: a.id,
        at: stamp,
      };
      if (o.courierId) {
        const c = await tx.get('courier', o.courierId);
        if (c) {
          c.available = true;
          await tx.put('courier', c);
        }
      }
      return this.save(tx, a, o, 'ADMIN_REFUND_APPROVED');
    }
    if (name === 'initiate-refund') {
      check(
        o.status === 'CANCELLED' && o.refund?.status === 'APPROVED' && o.payment === 'FUNDED',
        'REFUND_NOT_APPROVED',
        'Admin-approved refund required',
      );
      await tx.journal({
        reference: 'l2:refund:' + o.id,
        kind: 'LOGISTICS_V2_REFUND',
        lines: [
          { account: 'l2:delivery:' + o.id, direction: 'DEBIT', amount: o.refund.delivery },
          { account: 'l2:insurance:' + o.id, direction: 'DEBIT', amount: o.refund.premium },
          {
            account: 'user:' + o.customerId,
            direction: 'CREDIT',
            amount: o.refund.delivery + o.refund.premium,
          },
        ],
      });
      o.refund.status = 'INITIATED';
      o.payment = 'REFUNDED';
      return this.save(tx, a, o, 'APPROVED_WALLET_REFUND_INITIATED');
    }
    if (name === 'open-dispute') {
      check(
        ops(a) || o.customerId === a.id,
        'FORBIDDEN',
        'Customer or Operations access required',
        403,
      );
      check(
        o.payment !== 'SETTLED',
        'SETTLED_REVIEW_REQUIRED',
        'Settled delivery requires separate claims review',
      );
      o.dispute ??= { reason: i.reason, at: stamp };
      o.incidents.push({ type: 'DISPUTE', priority: 'HIGH', at: stamp });
      return this.save(tx, a, o, 'DISPUTE_OPENED');
    }
    if (name === 'settle') {
      check(
        o.status === 'DELIVERED' && o.payment === 'FUNDED' && o.deliveryCode.used && !o.dispute,
        'SETTLEMENT_BLOCKED',
        'Verified, funded and undisputed completion required',
      );
      const s = split(o.deliveryFee);
      await tx.journal({
        reference: 'l2:settle:' + o.id,
        kind: 'LOGISTICS_V2_SETTLEMENT',
        lines: [
          { account: 'l2:delivery:' + o.id, direction: 'DEBIT', amount: o.deliveryFee },
          { account: 'user:' + o.courierId, direction: 'CREDIT', amount: s.courier },
          { account: 'l2:revenue', direction: 'CREDIT', amount: s.platform },
        ],
      });
      o.payment = 'SETTLED';
      o.status = 'SETTLEMENT_ELIGIBLE';
      return this.save(tx, a, o, 'DELIVERY_SETTLED_90_10', s);
    }
    if (name === 'delay-credit') {
      check(
        !o.delayCredit && o.status !== 'CANCELLED',
        'CREDIT_ALREADY_APPLIED',
        'Credit already applied or delivery cancelled',
      );
      const p: Record<string, [number, number]> = {
          FOOD: [25, 50000],
          GROCERY: [60, 75000],
          SHOPPING: [120, 50000],
        },
        selected = p[o.source.origin];
      check(selected, 'CONFIGURATION_REQUIRED', 'Unknown category');
      const [threshold, amount] = selected;
      check(
        ((o.deliveredAt ? Date.parse(o.deliveredAt) : at) - Date.parse(o.originalEta)) / 60000 >=
          threshold,
        'NOT_LATE_ENOUGH',
        'Category threshold not reached',
      );
      await tx.journal({
        reference: 'l2:delay:' + o.id,
        kind: 'LOGISTICS_V2_DELAY_CREDIT',
        lines: [
          { account: 'l2:delay-expense', direction: 'DEBIT', amount },
          { account: 'user:' + o.customerId, direction: 'CREDIT', amount },
        ],
      });
      o.delayCredit = { amount, cause: i.cause, evidence: i.evidence };
      return this.save(tx, a, o, 'VERIFIED_DELAY_CREDIT', {
        amount,
        cause: i.cause,
        recovery: 'SEPARATE_REVIEW_AND_APPEAL_REQUIRED',
      });
    }
    if (name === 'review-code') {
      check(
        !o.deliveredAt && o.status !== 'CANCELLED',
        'INVALID_STATE',
        'Closed handover cannot be reset',
      );
      const purpose = i.purpose;
      check(purpose === 'DELIVERY' || !picked(o), 'CODE_USED', 'Collected pickup cannot be reset');
      if (purpose === 'PICKUP') {
        check(o.courierId, 'INVALID_STATE', 'Assign courier first');
        o.pickupCode = this.issue(o.id, 'PICKUP', z.codeMinutes);
      } else o.deliveryCode = this.issue(o.id, 'DELIVERY', z.codeMinutes);
      return this.save(tx, a, o, 'HANDOVER_CODE_REISSUED_AFTER_REVIEW', {
        purpose,
        reason: i.reason,
      });
    }
    throw new LogisticsError('UNKNOWN_COMMAND', 'Unsupported Logistics command', 400);
  }
  private async match(tx: Tx, o: Doc, z: Doc) {
    const at = this.now();
    check(
      o.status === 'PENDING_ASSIGNMENT' && !o.courierId && !o.cancelRequest,
      'INVALID_STATE',
      'Delivery unavailable for matching',
    );
    ready(z);
    insurance(o, z, at);
    food(o.source, at);
    if (o.offer && o.offer.until > at) return;
    o.offer = null;
    const all = await tx.list('order'),
      candidates = (await tx.list('courier')).filter(
        (c) =>
          eligible(c, o, at) &&
          !o.tried.includes(c.id) &&
          !all.some(
            (x) =>
              (x.courierId === c.id && !x.deliveredAt && x.status !== 'CANCELLED') ||
              (x.id !== o.id && x.offer?.courierId === c.id && x.offer.until > at),
          ),
      );
    const c =
      candidates.find((x) => x.kind === 'INTERNAL') ??
      candidates.find((x) => x.kind === 'EXTERNAL');
    if (c) {
      o.tried.push(c.id);
      o.offer = { courierId: c.id, until: at + z.offerSeconds * 1000 };
    }
  }
}
