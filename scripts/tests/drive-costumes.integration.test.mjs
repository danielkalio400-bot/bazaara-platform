const fixtureEvidence=new Map();
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
const url = new URL(process.env.DRIVE_TEST_DATABASE_URL ?? 'http://invalid');
if (url.hostname !== '127.0.0.1' || !/^\/drive_test_[a-f0-9]+$/.test(url.pathname)) throw Error('Use a disposable loopback drive_test database.');
Object.assign(process.env,{DATABASE_URL:url.href,NODE_ENV:'test',REGION:'NG',DRIVE_PIN_ENCRYPTION_KEY:'isolated-costume-test-key-32-characters'});
const {db}=await import('../../packages/db/src/index.ts');
const {driveCostumeRoutes}=await import('../../services/platform-api/src/drive/costume-routes.ts');
const {walletAccount,ledgerBalance}=await import('../../services/platform-api/src/drive/wallet-ledger.ts');
const {postJournal}=await import('../../packages/ledger/src/index.ts');

test('costume reservation, competing stock, QR, independent inspection and matched refund',async()=>{
 const app=Fastify();
 app.addHook('onRequest',async req=>{if(req.headers['x-test-user'])req.auth={userId:req.headers['x-test-user'],sessionId:'test',channel:'WEB',scopes:[]};});
 app.setErrorHandler((error,_req,reply)=>reply.code(error.statusCode??(error.name==='ZodError'?400:500)).send({error:{message:error.message}}));
 await driveCostumeRoutes(app);
 const users=await Promise.all(Array.from({length:4},()=>db.user.create({data:{displayName:'Isolated costume test'}})));
 const [driver,staff,inspector,stranger]=users;
 const role=await db.role.create({data:{key:randomUUID(),name:'Costume test operator',permissions:{create:['operations.mobility.manage','admin.feature_flags','payout.manage'].map(key=>({permission:{connectOrCreate:{where:{key},create:{key}}}}))}}});
 for(const user of [staff,inspector])await db.userRole.create({data:{userId:user.id,roleId:role.id,scopeKey:'platform'}});
 const profile=await db.driveDriverProfile.create({data:{userId:driver.id,approvalStatus:'APPROVED'}});
 const vehicle=await db.driveVehicle.create({data:{driverProfileId:profile.id,rideClass:'GO',make:'Test',model:'Test',modelYear:2024,modelYearVerifiedAt:new Date(),color:'Blue',plateNumber:randomUUID(),status:'APPROVED'}});
 async function call(method,path,user,payload,key=randomUUID()){
 // Synthetic image fixtures exercise the private upload route; these are not physical inspection proof.
 if(method==='POST'&&/\/bookings\/[^/]+\/status$/.test(path)&&payload){
  if(payload.status==='KIT_ISSUED')payload={...payload,issuedItems:payload.issuedItems??[{sku:'TEST-BUNDLE',lot:'TEST-LOT',quantity:1}]};
  if(['INSTALLED','INSPECTED'].includes(payload.status)&&!payload.evidenceAssetIds){
   const stage=payload.status==='INSTALLED'?'INSTALLATION':'INSPECTION',identity=path+user.id+key+stage;
   let asset=fixtureEvidence.get(identity);if(!asset){const upload=await call('POST',path.replace(/status$/,'evidence'),user,{uploadId:randomUUID(),stage,contentType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF1kAAAAASUVORK5CYII='});if(upload.status===200){asset=upload.body.id;fixtureEvidence.set(identity,asset);}}
   if(asset)payload={...payload,evidenceAssetIds:[asset],...(payload.status==='INSPECTED'?{inspectionChecklist:payload.inspectionChecklist??{edges:true,visibility:true,sensors:true,paint:true,identification:true}}:{})};
  }
 }

  const res=await app.inject({method,url:path,payload,headers:{'x-test-user':user.id,'idempotency-key':key}});
  return {status:res.statusCode,body:res.json()};
 }
 const base='/v1/admin/drive/costumes';
 assert.equal((await call('GET',base,stranger)).status,403);
 assert.equal((await call('POST',base+'/packages',staff,{name:'Invalid',tier:'BASIC',event:'halloween',totalMinor:200000,currency:'NGN',vehicleClasses:['GO'],safetyApproved:true,supplierValidated:true})).status,400);
 const centre=(await call('POST',base+'/centres',staff,{name:'Official test centre',address:'Test road, approved collection location',market:'NG',contactPhone:'+2348000000000',openingHours:'Monday-Friday, 09:00-17:00 Africa/Lagos'})).body;
 const kit=(await call('POST',base+'/packages',staff,{name:'Test approved kit',contents:['Approved clothing and removable decal kit, fitting and removal'],terms:'Clothing is retained. Collection cancellation is reviewed for a matched refund. Professional fitment and required removal are included; no further charge.',tier:'BASIC',event:'halloween',totalMinor:400000,currency:'NGN',vehicleClasses:['GO'],safetyApproved:true,supplierValidated:true})).body;
 assert.ok(centre.id);assert.ok(kit.id);
 const fitment=(await call('POST',base+'/fitments',staff,{packageId:kit.id,make:'Test',model:'Test',yearFrom:2024,yearTo:2024,materialSpecification:'Reviewed removable body-panel film for verified test finish',allowedZones:['DOOR_PANEL'],installationGuideReference:'Reviewed installation guide 001',evidenceReference:'Physical compatibility inspection 001',safeRemovableConfirmed:true,visibilityAndSafetyConfirmed:true,reason:'Independent model fitment review requested'})).body;
 assert.ok(fitment.id);assert.equal((await call('POST',base+'/fitments/'+fitment.id,inspector,{version:1,action:'APPROVE',reason:'Independent material and visibility review complete',evidenceReference:'Independent safety approval 001',safeRemovableConfirmed:true,visibilityAndSafetyConfirmed:true})).status,200);

 const stock=(await call('POST',base+'/stock',staff,{centreId:centre.id,packageId:kit.id,size:'M',quantity:1,reason:'Validated delivery of one complete kit'})).body;
 const slot=(await call('POST',base+'/slots',staff,{centreId:centre.id,startsAt:new Date(Date.now()+86400000).toISOString(),capacity:2})).body;
 async function seed(owner,userId,amount){
  await db.$transaction(async tx=>{
   const account=await walletAccount(tx,owner,'NGN',userId);
   const clearing=await tx.ledgerAccount.create({data:{code:randomUUID(),kind:'TEST_CLEARING',currency:'NGN'}});
   await postJournal(tx,{reference:randomUUID(),kind:'TEST_FUNDING',currency:'NGN',lines:[{accountId:clearing.id,direction:'DEBIT',amountMinor:amount},{accountId:account.account.id,direction:'CREDIT',amountMinor:amount}]});
  });
 }
 await seed('user:'+driver.id,driver.id,1000000n);
 const body={stockId:stock.id,slotId:slot.id,vehicleId:vehicle.id,packageVersion:1,totalMinor:400000,consent:true};
 // Insufficient subsidy must roll back stock and the earlier driver debit.
 assert.equal((await call('POST','/v1/drive/costumes/book',driver,body)).status,409);
 assert.equal((await db.driveCostumeStock.findUnique({where:{id:stock.id}})).available,1);
 await seed('system:drive-costume-subsidy',undefined,1000000n);
 const requestKey=randomUUID();
 const copies=await Promise.all([call('POST','/v1/drive/costumes/book',driver,body,requestKey),call('POST','/v1/drive/costumes/book',driver,body,requestKey)]);
 assert.deepEqual(copies.map(x=>x.status),[200,200]);assert.equal(copies[0].body.id,copies[1].body.id);
 const booking=copies[0].body;
 assert.equal((await call('POST','/v1/drive/costumes/book',driver,body)).status,409);
 const replacement=(await call('POST',base+'/slots',staff,{centreId:centre.id,startsAt:new Date(Date.now()+172800000).toISOString(),capacity:1})).body;
 assert.equal((await call('POST','/v1/drive/costumes/'+booking.id+'/appointment',stranger,{version:1,stockId:stock.id,slotId:replacement.id})).status,409);
 const rescheduled=await call('POST','/v1/drive/costumes/'+booking.id+'/appointment',driver,{version:1,stockId:stock.id,slotId:replacement.id});assert.equal(rescheduled.status,200);
 assert.equal((await db.driveCostumeSlot.findUnique({where:{id:slot.id}})).reserved,0);
 assert.equal((await db.driveCostumeSlot.findUnique({where:{id:replacement.id}})).reserved,1);
 const pass=(await call('GET','/v1/drive/costumes/'+booking.id+'/pass',driver)).body;
 assert.equal((await call('GET','/v1/drive/costumes/'+booking.id+'/pass',stranger)).status,404);
 const statusPath=base+'/bookings/'+booking.id+'/status';
 assert.equal((await call('GET','/v1/drive/costumes/'+booking.id+'/receipt',stranger)).status,404);
 const receipt=(await call('GET','/v1/drive/costumes/'+booking.id+'/receipt',driver)).body.receipt;assert.equal(receipt.driverShareMinor,200000);assert.equal(receipt.subsidyShareMinor,200000);assert.equal(receipt.inspectionRecordedAt,null);
 assert.equal((await call('POST',base+'/packages/'+kit.id+'/availability',staff,{version:1,approved:false,reason:'Emergency recall for isolated fitment investigation'})).status,200);
 assert.equal((await call('POST',statusPath,staff,{version:2,status:'CHECKED_IN',token:pass.token,reason:'Recalled package cannot leave the centre'})).status,409);
 const {runDriveCostumeRecallPass}=await import('../../services/platform-api/src/drive/costume-recall.ts');const beforeRecallLedger=await db.ledgerTransaction.count();await runDriveCostumeRecallPass();await runDriveCostumeRecallPass();const notices=(await call('GET','/v1/drive/costumes/recall-notices',driver)).body.notices;assert.equal(notices.length,1);assert.equal(notices[0].resourceId,booking.id);assert.equal((await call('POST','/v1/drive/costumes/recall-notices/'+notices[0].id+'/read',stranger,{})).status,404);for(let i=0;i<2;i++)assert.equal((await call('POST','/v1/drive/costumes/recall-notices/'+notices[0].id+'/read',driver,{})).status,200);assert.equal(await db.auditLog.count({where:{action:'drive.costume.recall.read',resourceId:notices[0].id}}),1);const followup=(await call('GET',base+'/recalls',staff)).body.bookings.find(row=>row.id===booking.id);assert.ok(followup.latestNotice.readAt);assert.equal(await db.ledgerTransaction.count(),beforeRecallLedger);

 assert.equal((await call('POST',base+'/packages/'+kit.id+'/availability',staff,{version:2,approved:true,reason:'Validated independent review cleared the package'})).status,200);
 assert.equal((await call('POST',statusPath,staff,{version:2,status:'CHECKED_IN',token:'invalid',reason:'Test check in with bad pass'})).status,403);
 assert.equal((await call('POST',statusPath,staff,{version:2,status:'CHECKED_IN',token:pass.token,reason:'Driver identity and appointment checked'})).status,200);
 assert.equal((await call('GET','/v1/drive/costumes/'+booking.id+'/pass',driver)).status,404);
 assert.equal((await call('POST',statusPath,staff,{version:3,status:'KIT_ISSUED',reason:'Reserved clothing and decal kit issued'})).status,200);
 assert.equal((await call('POST',statusPath,staff,{version:4,status:'INSTALLED',reason:'Professional installer completed fitment'})).status,200);
 assert.equal((await call('POST',statusPath,staff,{version:5,status:'INSPECTED',safetyConfirmed:true,reason:'Installer attempts own inspection approval'})).status,409);
 assert.equal((await call('POST',statusPath,inspector,{version:5,status:'INSPECTED',safetyConfirmed:true,reason:'Independent inspection cleared safe fitment'})).status,200);
 assert.equal((await call('POST',base+'/packages/'+kit.id+'/availability',staff,{version:3,approved:false,reason:'A new reviewed recall requires fresh communication'})).status,200);const pendingRecall=(await call('GET',base+'/recalls',staff)).body.bookings.find(row=>row.id===booking.id);assert.equal(pendingRecall.latestNotice,null);await runDriveCostumeRecallPass();await runDriveCostumeRecallPass();const currentRecall=(await call('GET',base+'/recalls',staff)).body.bookings.find(row=>row.id===booking.id);assert.ok(currentRecall.latestNotice);assert.equal(currentRecall.latestNotice.readAt,null);assert.equal((await call('GET','/v1/drive/costumes/recall-notices',driver)).body.notices.length,2);assert.equal((await call('POST',base+'/packages/'+kit.id+'/availability',staff,{version:4,approved:true,reason:'Independent review approved the corrected package'})).status,200);
 assert.equal((await call('POST',statusPath,inspector,{version:6,status:'DEFECT_REVIEW',reason:'A fitment defect was reported after inspection'})).status,200);
 const refundKey=randomUUID();const refund={version:7,status:'REFUNDED',reason:'Approved matched refund for defective package'};
 assert.equal((await call('POST',statusPath,inspector,refund,refundKey)).status,200);
 assert.equal((await call('POST',statusPath,inspector,refund,refundKey)).status,200);
 const wallet=await db.wallet.findUnique({where:{ownerKey_currency:{ownerKey:'user:'+driver.id,currency:'NGN'}},include:{ledgerAccounts:true}});
 assert.equal(await db.$transaction(tx=>ledgerBalance(tx,wallet.ledgerAccounts[0].id)),1000000n);
 assert.equal((await db.driveCostumeStock.findUnique({where:{id:stock.id}})).available,0,'Defective issued kit must not reenter available stock');
 const journalCount=await db.ledgerTransaction.count();assert.equal((await call('GET',base+'/reconciliation',stranger)).status,403);const reconciled=await call('GET',base+'/reconciliation?limit=100',staff);assert.equal(reconciled.status,200);const ownResult=reconciled.body.items.find(row=>row.bookingId===booking.id);assert.equal(ownResult.status,'MATCHED');assert.equal(ownResult.driverShareMinor,'200000');assert.equal(ownResult.transactions.length,4);assert.ok(ownResult.transactions.every(item=>item.required&&item.valid));assert.equal(await db.ledgerTransaction.count(),journalCount);
 const evidenceList=(await call('GET',base+'/bookings/'+booking.id+'/evidence',staff)).body.assets;assert.ok(evidenceList.length>=2);assert.equal((await call('GET',base+'/bookings/'+booking.id+'/evidence/'+evidenceList[0].id,stranger)).status,403);const photo=await call('GET',base+'/bookings/'+booking.id+'/evidence/'+evidenceList[0].id,inspector);assert.equal(photo.status,200);assert.equal(photo.body.contentType,'image/png');
 await app.close();await db.$disconnect();
});
