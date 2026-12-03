import type { FastifyInstance, FastifyRequest } from 'fastify';
import { db } from '@bazaara/db';
import { requireAuth } from '../auth.js';
import { env } from '../config.js';
import { verifyPayPin } from '../pay/service.js';
import { check, LogisticsEngine, type Actor, type Doc } from './engine.js';
import { PrismaStore } from './prisma.js';
import { registerHttp } from './http.js';
async function actor(r: FastifyRequest): Promise<Actor> {
  const auth = await requireAuth(r);
  if (auth.channel === 'NATIVE')
    check(
      auth.scopes?.some((s) => s === 'logistics' || s === 'logistics.courier'),
      'FORBIDDEN',
      'Logistics native scope required',
      403,
    );
  const [assignments, memberships, staff] = await Promise.all([
    db.userRole.findMany({
      where: { userId: auth.userId, organizationId: null },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    }),
    db.organizationMember.findMany({
      where: {
        userId: auth.userId,
        status: 'ACTIVE',
        roleKey: { in: ['OWNER', 'ADMIN', 'MANAGER'] },
      },
      include: { organization: { include: { merchants: true } } },
    }),
    db.logisticsV2Record.findUnique({ where: { kind_id: { kind: 'staff', id: auth.userId } } }),
  ]);
  const p = new Set(assignments.flatMap((a) => a.role.permissions.map((x) => x.permission.key))),
    roles: string[] = [];
  if (p.has('operations.mobility.manage')) roles.push('OPERATIONS');
  if (p.has('payment.refund')) roles.push('REFUND_ADMIN');
  if (p.has('logistics.packaging.pack')) roles.push('PACKER');
  if (p.has('logistics.packaging.inspect')) roles.push('INSPECTOR');
  return {
    id: auth.userId,
    roles,
    merchants: memberships.flatMap((m) => m.organization.merchants.map((x) => x.id)),
    zones: staff ? (staff.payload as { zones: string[] }).zones : [],
  };
}
async function origin(a: Actor, i: Record<string, any>): Promise<Doc> {
  check(
    a.roles.includes('OPERATIONS'),
    'FORBIDDEN',
    'Operations origin verification required',
    403,
  );
  let customerId: string, merchantId: string, value: bigint, deliveryAlreadyPaid: boolean;
  if (i.origin === 'FOOD') {
    const o = await db.foodOrder.findUnique({
      where: { id: i.originId },
      include: { restaurant: true },
    });
    check(
      o && !['CANCELLED', 'DELIVERED'].includes(o.status),
      'ORIGIN_UNAVAILABLE',
      'Active Food order required',
    );
    check(
      !o.courierUserId && !o.pickedUpAt,
      'ORIGIN_ALREADY_DISPATCHED',
      'Food order already dispatched',
    );
    check(
      o.currency === 'NGN' && i.perishable,
      'FOOD_SAFETY_BLOCKED',
      'NGN Food delivery requires perishable classification',
    );
    customerId = o.userId;
    merchantId = o.restaurant.merchantId;
    value = o.subtotalMinor;
    deliveryAlreadyPaid =
      o.deliveryFeeMinor > 0n &&
      ['PAID', 'CAPTURED', 'FUNDED', 'SUCCEEDED'].includes(o.paymentStatus);
  } else {
    const s = await db.shoppingSellerOrder.findUnique({
      where: { id: i.originId },
      include: { order: true, shipments: true },
    });
    check(
      s && s.order.vertical === i.origin && !['CANCELLED', 'DELIVERED'].includes(s.status),
      'ORIGIN_UNAVAILABLE',
      'Active seller order in selected app required',
    );
    check(
      !s.shippedAt &&
        !s.shipments.some((x) => ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(x.status)),
      'ORIGIN_ALREADY_DISPATCHED',
      'Seller order already dispatched',
    );
    check(s.order.currency === 'NGN', 'UNSUPPORTED_CURRENCY', 'This release supports NGN');
    customerId = s.order.userId;
    merchantId = s.merchantId;
    value = s.subtotalMinor;
    deliveryAlreadyPaid =
      s.order.shippingMinor > 0n && ['PAID', 'CAPTURED'].includes(s.order.paymentStatus);
  }
  // Package value and ownership are server-derived. Customer Premium is blocked
  // until a verified BazID entitlement adapter is connected.
  return {
    ...i,
    id: i.origin + ':' + i.originId,
    customerId,
    merchantId,
    value: Number(value),
    verifiedBy: a.id,
    premium: false,
    deliveryAlreadyPaid,
  };
}
export async function logisticsV2Routes(app: FastifyInstance) {
  if (!env.LOGISTICS_V2_ENABLED) {
    app.get('/v2/logistics/capabilities', async () => ({
      enabled: false,
      simulation: false,
      commissionBps: 1000,
    }));
    return;
  }
  check(
    env.LOGISTICS_V2_CODE_SECRET,
    'CONFIGURATION_REQUIRED',
    'Set LOGISTICS_V2_CODE_SECRET before enabling V2',
    503,
  );
  await registerHttp(app, {
    engine: new LogisticsEngine(new PrismaStore(), env.LOGISTICS_V2_CODE_SECRET),
    actor,
    verifySource: origin,
    verifyPin: async (a, pin) => {
      check(pin, 'PAY_PIN_REQUIRED', 'Wallet PIN required', 400);
      await verifyPayPin(a.id, pin);
    },
  });
}
