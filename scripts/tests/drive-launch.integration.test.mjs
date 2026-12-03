// Isolated fixtures are loaded only by the test runner, never by a shipped app.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
const url=process.env.DRIVE_TEST_DATABASE_URL;
if(!url||!new URL(url).pathname.includes('drive_test'))throw Error('Use a disposable drive_test database.');
Object.assign(process.env,{DATABASE_URL:url,NODE_ENV:'test',REGION:'DRIVE_LAUNCH_TEST',DRIVE_LIVE_ENABLED:'false',DRIVE_LOCAL_AVAILABILITY_ENABLED:'true',DRIVE_PIN_ENCRYPTION_KEY:'isolated-launch-test-key-never-a-live-secret'});
const {default:Fastify}=await import('fastify');
const {default:cookie}=await import('@fastify/cookie');
const {db}=await import('../../packages/db/src/index.ts');
const {driveRoutes}=await import('../../services/platform-api/src/drive/routes.ts');
const {allowedDriveRequest,trustedDrivePage}=await import('../../packages/drive-native-ui/src/drive-bridge-policy.ts');
const {queueNotificationTx}=await import('../../services/platform-api/src/notifications/service.ts');
const {runDriveReminderPass}=await import('../../services/platform-api/src/drive/reminder-worker.ts');
const {matchesDriverDestination}=await import('../../services/platform-api/src/drive/service.ts');
const app=Fastify({logger:false});await app.register(cookie);
app.addHook('onRequest',async req=>{if(req.headers['x-drive-test-user'])req.auth={userId:req.headers['x-drive-test-user'],sessionId:'isolated',channel:req.headers['x-drive-test-native']?'NATIVE':'WEB',verificationLevel:'IDENTITY_VERIFIED',scopes:[req.headers['x-drive-test-native']==='DRIVER'?'drive.driver':'drive.rider']};});
app.setErrorHandler((e,req,reply)=>reply.code(e.statusCode??(e.name==='ZodError'?400:500)).send({error:{message:e.message,code:e.code}}));
await driveRoutes(app);await app.ready();
let a,b;
async function call(method,path,user,payload,status=200,native){const r=await app.inject({method,url:path,payload,headers:{...(user?{'x-drive-test-user':user.id}:{}),...(native?{'x-drive-test-native':native}:{}),...(method==='POST'?{'idempotency-key':randomUUID()}:{})}});assert.equal(r.statusCode,status,r.body);return r.json();}
test.before(async()=>{a=await db.user.create({data:{displayName:'Isolated account A'}});b=await db.user.create({data:{displayName:'Isolated account B'}});});
test.after(async()=>{await app.close();await db.$disconnect();});
test('account/settings/contact/place/support endpoints require authentication',async()=>{for(const path of ['/account','/settings/RIDER','/trusted-contacts','/saved-places','/support'])await call('GET','/v1/drive'+path,null,undefined,401);});
test('account returns only the authenticated identity and sensitive responses are no-store',async()=>{const r=await app.inject({url:'/v1/drive/account',headers:{'x-drive-test-user':a.id}});assert.equal(r.headers['cache-control'],'no-store');assert.deepEqual(r.json().user,{id:a.id,displayName:a.displayName,verificationLevel:a.verificationLevel});});
test('settings persist, isolate roles/accounts, and reject stale writes',async()=>{const first=await call('GET','/v1/drive/settings/RIDER',a);assert.equal(first.version,0);const saved=await call('PATCH','/v1/drive/settings/RIDER',a,{version:0,changes:{appearance:'DARK',largeText:true}});assert.equal(saved.version,1);assert.equal((await call('GET','/v1/drive/settings/RIDER',a)).settings.appearance,'DARK');await call('PATCH','/v1/drive/settings/RIDER',a,{version:0,changes:{appearance:'LIGHT'}},409);assert.equal((await call('GET','/v1/drive/settings/RIDER',b)).settings.appearance,'LIGHT');assert.equal((await call('GET','/v1/drive/settings/DRIVER',a)).settings.appearance,'LIGHT');});
test('native rider tokens cannot edit driver settings; mandatory PIN protection cannot be disabled',async()=>{await call('PATCH','/v1/drive/settings/DRIVER',a,{version:0,changes:{rideRequests:false}},403,'RIDER');await call('PATCH','/v1/drive/settings/RIDER',a,{version:1,changes:{pinProtection:false}},400);});
test('notification controls persist to delivery preferences',async()=>{await call('PATCH','/v1/drive/settings/DRIVER',a,{version:0,changes:{rideRequests:false,documentReminders:false}},200,'DRIVER');const rows=await db.notificationPreference.findMany({where:{userId:a.id,category:{in:['DRIVE_OFFERS','DRIVE_DOCUMENTS']}}});assert.equal(rows.length,2);assert.ok(rows.every(r=>r.channel==='PUSH'&&!r.enabled));await db.pushDeviceToken.create({data:{userId:a.id,token:'ExpoPushToken[isolated-test-device-only]',platform:'android'}});const queued=await db.$transaction(tx=>queueNotificationTx(tx,{userId:a.id,category:'DRIVE_EARNINGS_DRIVER',title:'Isolated pending alert',body:'Isolated pending alert',channels:['PUSH'],mandatory:false}));assert.equal((await db.notificationDelivery.findFirstOrThrow({where:{notificationId:queued.id,channel:'PUSH'}})).status,'PENDING');await call('PATCH','/v1/drive/settings/DRIVER',a,{version:1,changes:{earningsUpdates:false}},200,'DRIVER');assert.equal((await db.notificationDelivery.findFirstOrThrow({where:{notificationId:queued.id,channel:'PUSH'}})).status,'SUPPRESSED');const retained=await call('GET','/v1/drive/settings/DRIVER',a,undefined,200,'DRIVER');assert.equal(retained.settings.documentReminders,false);assert.equal(retained.settings.rideRequests,false);await call('PATCH','/v1/drive/settings/RIDER',a,{version:1,changes:{earningsUpdates:true}});const driverPref=await db.notificationPreference.findFirstOrThrow({where:{userId:a.id,category:'DRIVE_EARNINGS_DRIVER',channel:'PUSH'}});assert.equal(driverPref.enabled,false);});
test('saved places validate coordinates, update by revision, and enforce owner isolation',async()=>{const place={name:'Home',label:'Isolated saved address',latitude:4.8,longitude:7};const x=await call('POST','/v1/drive/saved-places',a,place,201);const update={...place,label:'Updated isolated address'};await call('POST','/v1/drive/saved-places',a,update,409);const y=await call('PATCH','/v1/drive/saved-places/'+x.place.id,a,{...update,expectedRevision:x.place.revision});assert.equal(x.place.id,y.place.id);assert.equal((await call('GET','/v1/drive/saved-places',b)).places.length,0);await call('DELETE','/v1/drive/saved-places/'+x.place.id,b,undefined,404);await call('POST','/v1/drive/saved-places',a,{...place,latitude:91},400);await call('DELETE','/v1/drive/saved-places/'+x.place.id,a);});
test('trusted contacts require international numbers and stay private',async()=>{await call('POST','/v1/drive/trusted-contacts',a,{name:'Contact',phone:'080123'},400);const x=await call('POST','/v1/drive/trusted-contacts',a,{name:'Contact',phone:'+2348000000001'},201);assert.equal((await call('GET','/v1/drive/trusted-contacts',b)).contacts.length,0);await call('DELETE','/v1/drive/trusted-contacts/'+x.contact.id,b,undefined,404);await call('DELETE','/v1/drive/trusted-contacts/'+x.contact.id,a);});
test('support creates real private cases and validates trip ownership',async()=>{const x=await call('POST','/v1/drive/support',a,{subject:'Isolated support request',description:'A test support case to verify ownership.'},201);assert.ok((await call('GET','/v1/drive/support',a)).cases.some(c=>c.id===x.case.id));assert.equal((await call('GET','/v1/drive/support',b)).cases.length,0);await call('POST','/v1/drive/support',a,{subject:'Trip request',description:'A test case for an unavailable trip.',rideId:'unowned'},404);});
test('unconfigured launch exposes no fabricated categories or quotes',async()=>{const ready=await call('GET','/v1/drive/readiness');assert.equal(ready.bookingAvailable,false);assert.deepEqual(ready.rideClasses,[]);await call('POST','/v1/drive/pricing',a,{pickup:{label:'A point',latitude:4.8,longitude:7},dropoff:{label:'B point',latitude:4.85,longitude:7.05},rideClass:'GO'},503);await call('POST','/v1/drive/rides',a,{quoteId:'missing'},503);});
test('region catalogue edits require Admin, stay scoped to their market and never activate a planning zone', async () => {
  const { areaAvailability } = await import('../../services/platform-api/src/drive/service-areas.ts');
  const path = '/v1/admin/drive/service-areas';
  const permissions = ['operations.mobility.manage','admin.feature_flags'];
  const operator = await db.user.create({ data: { displayName: 'Isolated regional editor' } });
  const observer = await db.user.create({ data: { displayName: 'Isolated mobility observer' } });
  for (const [user, keys] of [[operator,permissions],[observer,[permissions[0]]]]) {
    const role = await db.role.create({ data: { key: randomUUID(), name: 'Isolated regional permissions', permissions: {
      create: keys.map(key => ({ permission: { connectOrCreate: { where: { key }, create: { key } } } })),
    } } });
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
  }
  const point = { latitude: 5.6, longitude: -0.2 };
  const area = { ...point, id: randomUUID(), state: 'Isolated region', city: 'Isolated city', name: 'Isolated zone',
    radiusMeters: 1000, categories: ['GO'], enabled: false, hours: { opens: '23:00', closes: '02:00' }, restrictedUntil: null, notice: 'Zone on hold.' };
  const body = { market: 'GH', area, revision: null, reason: 'Verify catalogue controls in isolation.' };
  await call('GET', path+'?market=GH', null, undefined, 401);
  await call('POST', path, observer, body, 403);
  await call('POST', path, operator, body);
  const ghana = await call('GET', path+'?market=GH', observer);
  assert.equal(ghana.areas.length, 1);
  assert.equal(ghana.enforced, false);
  assert.equal(ghana.changes.length, 1);
  assert.deepEqual((await call('GET', path+'?market=NG', observer)).areas, []);
  await call('POST', path, operator, body, 409);
  await call('POST', path, operator, { ...body, revision: ghana.revision, area: { ...area, enabled: true } }, 503);
  assert.equal(areaAvailability([area], 'GH', point, 'GO', new Date('2026-11-12T00:30Z')).message, 'Zone on hold.');
  assert.equal(areaAvailability([{...area,enabled:true}], 'GH', point, 'GO', new Date('2026-11-12T00:30Z')).allowed, true);
  assert.equal(areaAvailability([{...area,enabled:true}], 'GH', point, 'GO', new Date('2026-11-12T03:00Z')).allowed, false);
  assert.equal(areaAvailability([{...area,enabled:true}], 'GH', point, 'XL', new Date('2026-11-12T00:30Z')).allowed, false);
  const reports = await call('GET', '/v1/admin/drive/dispatch?days=7', observer);
  assert.equal(reports.days, 7);
  await call('GET', '/v1/admin/drive/riders?q=Isolated', a, undefined, 403);
});
test('native bridge rejects foreign pages, traversal, admin requests and driver PIN access',()=>{assert.equal(trustedDrivePage('https://drive.example/','https://drive.example'),true);for(const u of ['https://evil.example/','https://drive.example.evil/','https://drive.example/operations'])assert.equal(trustedDrivePage(u,'https://drive.example'),false);assert.equal(allowedDriveRequest('/v1/drive/account','GET','RIDER'),true);for(const p of ['/v1/admin/drive/review','/v1/drive/../bazid','/v1/drive/%2e%2e','/v1/drive/x%2fpins'])assert.equal(allowedDriveRequest(p,'GET','RIDER'),false);assert.equal(allowedDriveRequest('/v1/drive/rides/x/pins','GET','DRIVER'),false);assert.equal(allowedDriveRequest('/v1/drive/driver/profile','POST','RIDER'),false);});
test('document reminders use real expiry, respect opt-out, and do not duplicate on retry',async()=>{const profile=await db.driveDriverProfile.create({data:{userId:a.id}});const now=new Date(),expiry=new Date(now.getTime()+6*86400000);await db.driveDriverDocument.create({data:{driverProfileId:profile.id,type:'DRIVER_LICENCE',status:'APPROVED',expiresAt:expiry}});await runDriveReminderPass(now);const count=await db.notification.count({where:{userId:a.id,category:'DRIVE_DOCUMENTS'}});assert.equal(count,1);await runDriveReminderPass(now);assert.equal(await db.notification.count({where:{userId:a.id,category:'DRIVE_DOCUMENTS'}}),count);const notifications=await db.notification.findMany({where:{userId:a.id,category:'DRIVE_DOCUMENTS'},include:{deliveries:true}});assert.ok(notifications.every(n=>n.deliveries.every(d=>d.channel!=='PUSH'||d.status==='SUPPRESSED')));});

test('destination mode is limited to approved drivers and expires out of dispatch filtering', async () => {
  const driver = await db.user.create({ data: { displayName: 'Destination fixture driver' } });
  const path = '/v1/drive/driver/destination';
  const destination = { label: 'Fixture destination', latitude: 4.9, longitude: 7.1 };
  await call('PATCH', path, b, { destination }, 409);
  await db.driveDriverProfile.create({ data: { userId: driver.id, approvalStatus: 'APPROVED' } });
  await call('PATCH', path, driver, { destination }, 403, 'RIDER');
  const { destinationMode } = await call('PATCH', path, driver, { destination }, 200, 'DRIVER');
  const { destinationMode: saved } = await call('GET', '/v1/drive/driver/profile', driver, undefined, 200, 'DRIVER');
  assert.deepEqual(saved, destinationMode);
  const start = { latitude: 4.8, longitude: 7.0 };
  const away = { latitude: 4.7, longitude: 7.0 };
  assert.equal(matchesDriverDestination(saved, start, start, destination, new Date()), true);
  assert.equal(matchesDriverDestination(saved, start, start, away, new Date()), false);
  assert.equal(matchesDriverDestination(saved, start, start, away, new Date(saved.expiresAt)), true);
  assert.equal((await call('PATCH', path, driver, { destination: null })).destinationMode, null);
});

test('local availability shows only compliant online drivers with coarse, anonymous coordinates', async () => {
  const now = new Date();
  const point = { latitude: 4.81234, longitude: 7.01678 };
  const path = '/v1/drive/nearby-cars?latitude=4.812&longitude=7.017';
  const location = { ...point, online: true, recordedAt: now.toISOString(), accuracyMeters: 10, mocked: false };
  const locationPath = '/v1/drive/driver/location';
  const expiry = new Date(+now + 86_400_000);
  async function driver(availability, lastLocationAt, extra = {}) {
    const user = await db.user.create({ data: { displayName: 'Nearby fixture driver' } });
    await db.driveDriverProfile.create({ data: {
      userId: user.id, approvalStatus: 'APPROVED', availability, lastLocationAt,
      currentLatitude: point.latitude, currentLongitude: point.longitude, locationAccuracyMeters: 10, ...extra,
      vehicles: { create: { rideClass: 'GO', make: 'Fixture', model: 'Test car', color: 'Blue', plateNumber: randomUUID(), status: 'APPROVED' } },
      documents: { create: ['DRIVER_LICENCE', 'VEHICLE_INSURANCE', 'VEHICLE_INSPECTION'].map(type => ({ type, status: 'APPROVED', expiresAt: expiry })) },
    } });
    return user;
  }
  const ready = await call('GET', '/v1/drive/readiness');
  assert.equal(ready.availabilityMode, 'LOCAL');
  assert.equal(ready.bookingAvailable, false);
  await call('GET', path, null, undefined, 401);
  await call('GET', path, a, undefined, 403, 'DRIVER');
  const approved = await driver('OFFLINE', null);
  await driver('ONLINE', new Date(+now - 90_000));
  await driver('BUSY', now);
  await driver('ONLINE', now, { locationMocked: true });
  await driver('ONLINE', now, { approvalStatus: 'PENDING' });
  await driver('ONLINE', now, { currentLatitude: 5.0 });
  assert.deepEqual((await call('GET', path, b)).cars, []);
  await call('POST', locationPath, approved, { ...location, mocked: true }, 409, 'DRIVER');
  await call('POST', locationPath, approved, location, 200, 'DRIVER');
  assert.deepEqual((await call('GET', path, b)).cars, [{ latitude: 4.81, longitude: 7.015, rideClass: 'GO' }]);
  assert.deepEqual((await call('GET', path, approved)).cars, []);
  await call('POST', '/v1/drive/driver/offline', approved, {}, 200, 'DRIVER');
  assert.deepEqual((await call('GET', path, b)).cars, []);

  const profile = await db.driveDriverProfile.update({
    where: { userId: approved.id },
    data: { serviceClasses: ['PREMIUM'] },
  });
  const vehicle = await db.driveVehicle.findFirstOrThrow({ where: { driverProfileId: profile.id } });
  const updateYear = (modelYear, modelYearVerifiedAt) => db.driveVehicle.update({
    where: { id: vehicle.id },
    data: { rideClass: 'PREMIUM', modelYear, modelYearVerifiedAt },
  });
  await updateYear(2004, now);
  await call('POST', locationPath, approved, location, 403, 'DRIVER');
  await updateYear(2005, null);
  await call('POST', locationPath, approved, location, 403, 'DRIVER');
  await updateYear(2005, now);
  await call('POST', locationPath, approved, location, 200, 'DRIVER');
  assert.deepEqual((await call('GET', path, b)).cars, [{ latitude: 4.81, longitude: 7.015, rideClass: 'PREMIUM' }]);
});

test('Operations trip monitor limits location and event data to authorized staff', async () => {
  const employee = await db.user.create({ data: { displayName: 'Trip monitor fixture employee' } });
  const permission = await db.permission.upsert({ where: { key: 'operations.mobility.manage' }, update: {}, create: { key: 'operations.mobility.manage' } });
  const role = await db.role.create({ data: { key: 'TEST_MOBILITY', name: 'Test mobility operator', permissions: { create: { permissionId: permission.id } } } });
  await db.userRole.create({ data: { userId: employee.id, roleId: role.id } });
  const driver = await db.user.create({ data: { displayName: 'Trip monitor fixture driver' } });
  const pickup = { label: 'Fixture pickup', latitude: 4.8, longitude: 7 };
  const dropoff = { label: 'Fixture dropoff', latitude: 4.85, longitude: 7.05 };
  const now = new Date();
  await db.driveDriverProfile.create({
    data: { userId: driver.id, currentLatitude: 4.8, currentLongitude: 7, lastLocationAt: now },
  });
  const quote = await db.drivePricingQuote.create({
    data: { pickup, dropoff, rideClass: 'GO', distanceMeters: 6500, durationSeconds: 1200, baseFareMinor: 100_000n, distanceFareMinor: 0n, timeFareMinor: 0n, subtotalMinor: 100_000n, platformFeeMinor: 15_000n, driverEarningsMinor: 85_000n, totalMinor: 100_000n, expiresAt: new Date(+now + 60_000) },
  });
  const ride = await db.driveRide.create({
    data: { riderUserId: a.id, driverUserId: driver.id, quoteId: quote.id, riderPinHash: 'fixture-pin-hash', status: 'IN_PROGRESS', acceptedAt: now, pickupVerifiedAt: now, events: { create: { type: 'PICKUP_VERIFIED', payload: { privateValue: 'omit-this' } } } },
  });
  const path = '/v1/admin/drive/rides?rideId=' + ride.id;
  await call('GET', path, a, undefined, 403);
  const { monitor } = await call('GET', path, employee);
  assert.equal(monitor.location.currentLatitude, 4.8);
  assert.equal(monitor.pickupVerifiedAt, now.toISOString());
  assert.deepEqual(monitor.events.map(e => e.type), ['PICKUP_VERIFIED']);
  assert.equal(monitor.events[0].payload, undefined);
  assert.equal(monitor.riderPinHash, undefined);
  await db.driveRide.update({ where: { id: ride.id }, data: { status: 'COMPLETED' } });
  assert.equal((await call('GET', path, employee)).monitor.location, null);
});

test('safety audio requires both participants and only authorized reviewers can open an unexpired segment', async () => {
  const { removePrivateLocal } = await import('../../services/platform-api/src/drive/private-media.ts');
  const operator = await db.user.findFirstOrThrow({ where: { displayName: 'Trip monitor fixture employee' } });
  const ride = await db.driveRide.findFirstOrThrow({ where: { riderUserId: a.id, status: 'COMPLETED', driverUserId: { not: null } } });
  const rider = { id: ride.riderUserId }, driver = { id: ride.driverUserId };
  const key = randomUUID();
  const input = { rideId: ride.id, uploadId: key, contentType: 'audio/webm',
    data: Buffer.from([0x1a,0x45,0xdf,0xa3,0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08,0x09,0x10,0x11,0x12]).toString('base64'),
    startedAt: new Date(Date.now()-1000).toISOString(), durationMs: 200 };
  const notice = { noticeVersion: 'drive-trip-audio-v1', accept: true, notifyPassengers: true };
  const prior = process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY;
  const directory = await mkdtemp(join(tmpdir(), 'drive-audio-fixture-'));
  process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY = directory;
  await db.driveRide.update({ where: { id: ride.id }, data: { status: 'IN_PROGRESS', startedAt: new Date(Date.now()-3000) } });
  try {
    await call('POST','/v1/drive/safety-audio/consent',rider,{ ...notice,role:'RIDER' });
    await call('POST','/v1/drive/safety-audio/segments',rider,input,403);
    await call('POST','/v1/drive/safety-audio/consent',driver,{ ...notice,role:'DRIVER' });
    await call('POST','/v1/drive/safety-audio/segments',rider,input);
    const path = '/v1/admin/drive/safety-audio/'+key+'/open';
    await call('POST',path,rider,{ reason:'Participant has no reviewer permission.' },403);
    await call('POST',path,operator,{ reason:'short' },400);
    const response = await app.inject({ method:'POST',url:path,payload:{ reason:'Inspect an isolated case fixture.' },headers:{'x-drive-test-user':operator.id} });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.json().data, input.data);
    assert.equal(await db.auditLog.count({ where: { resourceId:key, action:'drive.audio.access', actorUserId:operator.id } }),1);
    await db.driveAudioSegment.update({ where:{id:key},data:{expiresAt:new Date(Date.now()-1000)} });
    await call('POST',path,operator,{ reason:'Expired evidence playback is blocked.' },404);
  } finally {
    await removePrivateLocal('drive-audio/'+ride.id+'/'+rider.id+'-'+key);
    await db.driveRide.update({ where: { id: ride.id }, data: { status: 'COMPLETED' } });
    await rmdir(directory);
    if (prior === undefined) delete process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY;
    else process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY = prior;
  }
});

test('Operations can inspect private documents and review a driver through the gateway', async () => {
  const { forwardSpecialist } = await import('../../apps/operations-web/lib/specialist-gateway.ts');
  const { requiredEvidence, REVIEW_CHECKS } = await import('../../packages/contracts/src/drive-onboarding.ts');
  const { FACTORY_CATALOG } = await import('../../packages/contracts/src/drive-factory-catalog.ts');
  const { LOCAL_PRIVATE_BUCKET, writePrivate, removePrivateLocal } = await import('../../services/platform-api/src/drive/private-media.ts');
  const employee = await db.user.create({ data: { displayName: 'Verification fixture employee' } });
  const permission = await db.permission.upsert({ where: { key: 'operations.mobility.manage' }, update: {}, create: { key: 'operations.mobility.manage' } });
  const role = await db.role.create({ data: { key: 'TEST_VERIFICATION', name: 'Test driver reviewer', permissions: { create: { permissionId: permission.id } } } });
  await db.userRole.create({ data: { userId: employee.id, roleId: role.id } });
  const driver = await db.user.create({ data: { displayName: 'Verification fixture driver' } });
  const draft = await db.driveVerificationCase.create({ data: { userId: b.id } });
  const entry = FACTORY_CATALOG.find(e => e.maxTotalSeats >= 5);
  const selection = {
    makeId: entry.makeId, modelId: entry.modelId, year: entry.year, market: entry.market,
    catalogId: entry.id, paintId: entry.paints[0].id, registrationCountry: 'NG',
    plateType: 'STANDARD', plateJurisdiction: 'Lagos', plateNumber: 'ABC-123DE', rideClass: 'PREMIUM', capacity: 4,
  };
  const profile = await db.driveDriverProfile.create({ data: {
    userId: driver.id, serviceClasses: [selection.rideClass],
    vehicles: { create: {
      rideClass: selection.rideClass, plateNumber: selection.plateNumber, modelYear: selection.year,
      make: entry.make, model: entry.model, color: entry.paints[0].name, active: false,
    } },
  }, include: { vehicles: true } });
  const application = await db.driveVerificationCase.create({ data: {
    userId: driver.id, vehicleId: profile.vehicles[0].id, vehicle: selection,
    status: 'SUBMITTED', submittedAt: new Date(),
  } });
  const prefix = '/v1/admin/drive/verification';
  const consoleOrigin = 'http://localhost:3002';
  async function throughGateway(path, user, body) {
    const url = new URL(path, consoleOrigin);
    const request = new Request(consoleOrigin + '/api/operations' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(user ? { cookie: 'fixture-employee=' + user.id } : {}),
        ...(body ? { 'content-type': 'application/json', 'idempotency-key': randomUUID(), origin: consoleOrigin } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return forwardSpecialist(request, url.pathname.slice(1).split('/'), async (upstream, options) => {
      const { pathname, search } = new URL(upstream);
      const headers = Object.fromEntries(options.headers);
      assert.equal(headers.cookie, 'fixture-employee=' + user.id);
      const result = await app.inject({
        method: options.method, url: pathname + search, payload: options.body,
        headers: { ...headers, 'x-drive-test-user': headers.cookie.split('=')[1] },
      });
      return new Response(result.body, { status: result.statusCode, headers: { 'content-type': 'application/json' } });
    });
  }
  const previousDirectory = process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY;
  const directory = await mkdtemp(join(tmpdir(), 'drive-review-fixture-'));
  process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY = directory;
  const keys = [];
  try {
    const driverPath = '/v1/drive/driver/verification';
    const fresh = await db.user.create({ data: { displayName: 'Isolated onboarding applicant' } });
    const draftStart = await call('POST', driverPath + '/draft', fresh, {
      version: 0, vehicle: { ...selection, plateNumber: 'ABC-124DE' }, identityCountry: 'NG', identityType: 'PASSPORT',
    }, 200, 'DRIVER');
    const proof = await readFile(new URL('../../packages/drive-ui/src/onboarding-guides/driver-licence.jpg', import.meta.url));
    const sample = { version: draftStart.case.version, uploadId: randomUUID(), kind: 'DRIVER_LICENCE', contentType: 'image/jpeg', data: proof.toString('base64') };
    await call('POST', driverPath + '/evidence', fresh, sample, 400, 'DRIVER');
    const upload = { ...sample, uploadId: randomUUID(), contentType: 'application/pdf', data: Buffer.from('%PDF-1.7 isolated driver upload').toString('base64') };
    const received = await call('POST', driverPath + '/evidence', fresh, upload, 200, 'DRIVER');
    keys.push(['drive-verification', fresh.id, received.case.id, upload.kind, upload.uploadId].join('/'));
    const resumed = (await call('GET', driverPath, fresh, undefined, 200, 'DRIVER')).case;
    assert.equal(resumed.evidence[0].expiresAt, null);
    assert.equal(resumed.evidence[0].kind, 'DRIVER_LICENCE');
    const savedPath = driverPath + '/evidence/' + resumed.evidence[0].id;
    assert.equal((await call('GET', savedPath, fresh, undefined, 200, 'DRIVER')).data, upload.data);
    await call('GET', savedPath, driver, undefined, 404, 'DRIVER');
    await call('POST', driverPath + '/submit', fresh, { version: resumed.version }, 409, 'DRIVER');
    const files = [];
    const expiry = new Date(Date.now() + 86400_000);
    for (const kind of requiredEvidence('PASSPORT')) {
      const pdf = kind === 'VEHICLE_REGISTRATION';
      const bytes = Buffer.alloc(pdf ? 4 * 1024 * 1024 : 32);
      if (pdf) bytes.write('%PDF-1.7 fixture');
      else Buffer.from([255, 216, 255]).copy(bytes);
      const contentType = pdf ? 'application/pdf' : 'image/jpeg';
      const objectKey = ['drive-verification', driver.id, application.id, kind, randomUUID()].join('/');
      await writePrivate(LOCAL_PRIVATE_BUCKET, objectKey, bytes, contentType);
      keys.push(objectKey);
      const asset = await db.mediaAsset.create({ data: {
        bucket: LOCAL_PRIVATE_BUCKET, objectKey, ownerUserId: driver.id, contentType,
        mediaType: pdf ? 'DOCUMENT' : 'IMAGE', status: 'READY', visibility: 'PRIVATE',
        byteSize: bytes.length, checksumSha256: createHash('sha256').update(bytes).digest('hex'),
      } });
      const evidence = await db.driveVerificationEvidence.create({ data: {
        caseId: application.id, kind, assetId: asset.id, expiresAt: expiry,
      } });
      files.push({ id: evidence.id, kind, assetId: asset.id, bytes, contentType });
    }
    const queue = await throughGateway(prefix + '?userId=' + driver.id, employee);
    assert.equal(queue.status, 200);
    const { cases } = await queue.json();
    assert.deepEqual(cases.map(c => c.id), [application.id]);
    assert.equal(cases[0].evidence.length, files.length);
    assert.ok(cases[0].evidence.every(e => !e.assetId && !e.objectKey));
    assert.deepEqual((await (await throughGateway(prefix + '?userId=' + draft.userId, employee)).json()).cases, []);
    const evidencePath = id => prefix + '/' + application.id + '/evidence/' + id;
    assert.equal((await throughGateway(evidencePath(files[0].id), null)).status, 401);
    assert.equal((await throughGateway(evidencePath(files[0].id), driver)).status, 403);
    assert.equal((await throughGateway(prefix + '/' + draft.id + '/evidence/' + files[0].id, employee)).status, 404);

    const reviewPath = prefix + '/' + application.id + '/review';
    const approve = {
      version: application.version, decision: 'APPROVED', note: '', verifiedPassengerSeats: 4,
      checks: Object.fromEntries(REVIEW_CHECKS.map(([id]) => [id, true])),
    };
    const blockedFace = await throughGateway(reviewPath, employee, approve);
    assert.equal(blockedFace.status, 409);
    assert.match((await blockedFace.json()).error.message, /document and selfie check/);
    const corrected = await throughGateway(reviewPath, employee, {
      version: application.version, decision: 'NEEDS_CHANGES', note: 'Please complete the live identity check.', checks: {},
    });
    assert.equal(corrected.status, 200);
    assert.equal((await corrected.json()).case.status, 'NEEDS_CHANGES');

    // Model a resubmission with a provider-confirmed result in this isolated database.
    const challengeId = randomUUID();
    const updated = await db.driveVerificationCase.update({ where: { id: application.id }, data: {
      status: 'SUBMITTED', version: { increment: 1 }, submittedAt: new Date(),
      providerBinding: 'idv-' + randomUUID(), providerStatus: 'PASSED', providerDecisionAt: new Date(),
      challengeId,
    } });
    await db.auditLog.create({ data: { actorUserId: driver.id, resourceId: application.id, resourceType: 'DriveVerificationCase',
      action: 'drive.verification.consent.recorded', metadata: { challengeId, profilePhoto: true } } });
    approve.version = updated.version;
    const blockedFiles = await throughGateway(reviewPath, employee, approve);
    assert.equal(blockedFiles.status, 409);
    assert.match((await blockedFiles.json()).error.message, /Verify every required document and photo/);
    const decisionFor = file => ({ version: updated.version, decision: 'VERIFIED', note: 'Isolated review of the visible evidence.', expiresAt:
      ['DRIVER_LICENCE','VEHICLE_INSURANCE','VEHICLE_INSPECTION','VEHICLE_REGISTRATION','GOVERNMENT_ID_FRONT'].includes(file.kind) ? expiry.toISOString() : null });
    assert.equal((await throughGateway(evidencePath(files[0].id) + '/review', employee, decisionFor(files[0]))).status, 409);
    for (const file of files) {
      const response = await throughGateway(evidencePath(file.id), employee);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const contents = await response.json();
      assert.equal(contents.contentType, file.contentType);
      assert.deepEqual(Buffer.from(contents.data, 'base64'), file.bytes);
      assert.equal((await throughGateway(evidencePath(file.id) + '/review', employee, decisionFor(file))).status, 200);
    }
    const dated = files.find(file => file.kind === 'DRIVER_LICENCE');
    const noExpiry = await throughGateway(evidencePath(dated.id) + '/review', employee, { ...decisionFor(dated), expiresAt: null });
    assert.equal(noExpiry.status, 400);
    const rejected = await throughGateway(evidencePath(dated.id) + '/review', employee, { ...decisionFor(dated), decision: 'UPDATE_REQUIRED', expiresAt: null });
    assert.equal(rejected.status, 200);
    assert.equal((await throughGateway(reviewPath, employee, approve)).status, 409);
    assert.equal((await throughGateway(evidencePath(dated.id) + '/review', employee, decisionFor(dated))).status, 200);
    const approved = await throughGateway(reviewPath, employee, approve);
    assert.equal(approved.status, 200, await approved.clone().text());
    assert.equal((await approved.json()).case.status, 'APPROVED');
    assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { id: profile.id } })).approvalStatus, 'APPROVED');
    assert.equal((await db.driveVehicle.findUniqueOrThrow({ where: { id: updated.vehicleId } })).status, 'APPROVED');
    assert.equal((await db.driveProfilePhoto.findUniqueOrThrow({ where: { userId: driver.id } })).approvedAssetId, files.find(file => file.kind === 'SELFIE_FRONT').assetId);
    assert.equal(await db.auditLog.count({ where: {
      actorUserId: employee.id, resourceId: application.id, action: 'drive.verification.evidence.opened',
    } }), files.length);
  } finally {
    try {
      for (const key of keys) await removePrivateLocal(key);
      await rmdir(directory);
    } finally {
      if (previousDirectory === undefined) delete process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY;
      else process.env.DRIVE_PRIVATE_MEDIA_DIRECTORY = previousDirectory;
    }
  }
});


test('a submitted driver can access Home data while online access and offers stay locked', async () => {
  const driver = await db.user.create({ data: { displayName: 'Isolated submitted driver' } });
  await db.driveDriverProfile.create({ data: { userId: driver.id, approvalStatus: 'PENDING', availability: 'OFFLINE' } });
  await db.driveVerificationCase.create({
    data: { userId: driver.id, status: 'SUBMITTED', submittedAt: new Date() },
  });

  const profile = await call('GET', '/v1/drive/driver/profile', driver, undefined, 200, 'DRIVER');
  assert.equal(profile.application.status, 'SUBMITTED');
  assert.ok(profile.application.submittedAt);
  assert.equal(profile.profile.availability, 'OFFLINE');
  assert.equal(profile.canGoOnline, false);
  assert.equal((await call('GET', '/v1/drive/driver/dashboard', driver, undefined, 200, 'DRIVER')).offer, null);
  assert.equal((await call('GET', '/v1/drive/driver/offers/current', driver, undefined, 200, 'DRIVER')).offer, null);
  await call('POST', '/v1/drive/driver/location', driver, {
    latitude: 4.8, longitude: 7, recordedAt: new Date().toISOString(), accuracyMeters: 10, mocked: false, online: true,
  }, 403, 'DRIVER');
});

test('an online driver goes offline on the next location update after a required document expires', async () => {
  const driver = await db.user.create({ data: { displayName: 'Isolated document expiry driver' } });
  const profile = await db.driveDriverProfile.create({
    data: {
      userId: driver.id, approvalStatus: 'APPROVED', availability: 'ONLINE',
      vehicles: { create: { rideClass: 'GO', make: 'Fixture', model: 'Test car', color: 'Blue', plateNumber: randomUUID(), status: 'APPROVED' } },
      documents: { create: ['DRIVER_LICENCE', 'VEHICLE_INSURANCE', 'VEHICLE_INSPECTION'].map(type => ({
        type, status: 'APPROVED', expiresAt: new Date(Date.now() + (type === 'DRIVER_LICENCE' ? -86_400_000 : 86_400_000)),
      })) },
    },
  });

  const response = await call('POST', '/v1/drive/driver/location', driver, {
    latitude: 4.8, longitude: 7, recordedAt: new Date().toISOString(), accuracyMeters: 10, mocked: false,
  }, 200, 'DRIVER');
  assert.equal(response.profile.availability, 'OFFLINE');
  assert.equal(await db.auditLog.count({
    where: { resourceId: profile.id, action: 'drive.driver.availability.eligibility_revoked' },
  }), 1);
});
