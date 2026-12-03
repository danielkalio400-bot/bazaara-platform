const fixtureEvidence=new Map();
import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
const url=new URL(process.env.DRIVE_TEST_DATABASE_URL??'http://invalid');
if(url.hostname!=='127.0.0.1'||!/^\/drive_test_[a-f0-9]+$/.test(url.pathname))throw Error('Use a disposable loopback drive_test database.');
Object.assign(process.env,{DATABASE_URL:url.href,NODE_ENV:'test',REGION:'NG',DRIVE_PIN_ENCRYPTION_KEY:'isolated-logistics-test-key-32-characters'});
const {db}=await import('../../packages/db/src/index.ts');
const {driveCostumeRoutes}=await import('../../services/platform-api/src/drive/costume-routes.ts');
const app=Fastify(),base='/v1/admin/drive/costumes';
let appointmentIndex=0;
let driver,requester,receiver,reviewer,outsider,limited,source,destination,foreign,kit,stock,vehicle,originalSlot;
before(async()=>{
 await app.register(cookie);
 app.addHook('onRequest',async req=>{if(req.headers['x-test-user'])req.auth={userId:req.headers['x-test-user'],sessionId:'test',channel:'WEB',scopes:[]};});
 app.setErrorHandler((error,_req,reply)=>reply.code(error.statusCode??(error.name==='ZodError'?400:500)).send({error:{message:error.message}}));
 await driveCostumeRoutes(app);
 [driver,requester,receiver,reviewer,outsider,limited]=await Promise.all(Array.from({length:6},()=>db.user.create({data:{displayName:'Isolated logistics test'}})));
 const role=await db.role.create({data:{key:randomUUID(),name:'Test logistics reviewer',permissions:{create:['operations.mobility.manage','admin.feature_flags'].map(key=>({permission:{connectOrCreate:{where:{key},create:{key}}}}))}}});
 for(const user of [requester,receiver,reviewer])await db.userRole.create({data:{userId:user.id,roleId:role.id,scopeKey:'platform'}});
 const basic=await db.role.create({data:{key:randomUUID(),name:'Test centre operator',permissions:{create:{permission:{connectOrCreate:{where:{key:'operations.mobility.manage'},create:{key:'operations.mobility.manage'}}}}}}});
 await db.userRole.create({data:{userId:limited.id,roleId:basic.id,scopeKey:'platform'}});
 const profile=await db.driveDriverProfile.create({data:{userId:driver.id,approvalStatus:'APPROVED'}});
 vehicle=await db.driveVehicle.create({data:{driverProfileId:profile.id,rideClass:'GO',make:'Test',model:'Test',color:'Blue',plateNumber:randomUUID(),status:'APPROVED'}});
 for(const name of ['source','destination','foreign']){
  const centre=await db.driveCostumeCentre.create({data:{name,address:'Approved official collection location',market:name==='foreign'?'GH':'NG',contactPhone:'+2348000000000',openingHours:'09:00-17:00 Africa/Lagos'}});
  if(name==='source')source=centre;if(name==='destination')destination=centre;if(name==='foreign')foreign=centre;
 }
 kit=await db.driveCostumePackage.create({data:{name:'Validated reusable kit',tier:'BASIC',event:'halloween',totalMinor:400000,currency:'NGN',vehicleClasses:['GO'],approved:true,contents:['Clothing and compatible approved decals'],terms:'Clothing belongs to the driver. Reusable items require separate inspection. Professional removal is included with no additional charge.'}});
 stock=await db.driveCostumeStock.create({data:{centreId:source.id,packageId:kit.id,size:'M',available:20}});
 originalSlot=await slot(source.id);
});
after(async()=>{await app.close();await db.$disconnect();});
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

 const res=await app.inject({method,url:path,payload,headers:{...(user?{'x-test-user':user.id}:{}),'idempotency-key':key}});
 return {status:res.statusCode,body:res.json(),headers:res.headers};
}
async function ok(method,path,user,payload,key){const res=await call(method,path,user,payload,key);assert.equal(res.status,200,JSON.stringify(res.body));return res.body;}
async function slot(centreId=destination.id){return db.driveCostumeSlot.create({data:{centreId,startsAt:new Date(Date.now()+86400000+(++appointmentIndex)*60000),capacity:10}});}
async function available(centreId){return (await db.driveCostumeStock.findUnique({where:{centreId_packageId_size:{centreId,packageId:kit.id,size:'M'}}}))?.available??0;}
const reason='Reviewed physical handover and inventory record';
async function requestTransfer(quantity=3){return ok('POST',base+'/transfers',requester,{stockId:stock.id,destinationCentreId:destination.id,quantity,reason});}
async function transferAction(row,action,user,extra={},key){return ok('POST',base+'/transfers/'+row.id,user,{version:row.version,action,reason,...extra},key);}
async function dispatched(quantity=3){let row=await requestTransfer(quantity);row=await transferAction(row,'APPROVE',receiver);return transferAction(row,'DISPATCH',requester,{handoverReference:'Dispatch evidence 01'});}
async function booking(){return db.driveCostumeBooking.create({data:{userId:driver.id,vehicleId:vehicle.id,packageId:kit.id,stockId:stock.id,slotId:originalSlot.id,packageVersion:kit.version,totalMinor:400000,currency:'NGN',status:'INSTALLED',installedBy:requester.id}});}
async function removalAction(row,action,user,extra={},key){return ok('POST',base+'/returns/'+row.id,user,{version:row.version,action,reason,evidenceReference:'Private inspection reference 001',...extra},key);}
async function quarantineFor(sourceReference){return db.driveCostumeQuarantine.findUniqueOrThrow({where:{sourceReference}});}
async function inspectable(){const b=await booking(),appointment=await slot();let row=await ok('POST','/v1/drive/costumes/'+b.id+'/removal',driver,{bookingVersion:1,slotId:appointment.id,reason,consent:true});const pass=await ok('GET','/v1/drive/costumes/'+b.id+'/removal/pass',driver);row=await removalAction(row,'CHECK_IN',requester,{token:pass.token});row=await removalAction(row,'REMOVE',requester,{safeRemovalConfirmed:true});return {b,appointment,row};}

test('transfers enforce authority, independent approval, stock accounting, full receipt and replay',async()=>{
 assert.equal((await call('GET',base+'/transfers',outsider)).status,403);
 assert.equal((await call('GET',base+'/returns',null)).status,401);
 for(const centre of [source,foreign])assert.equal((await call('POST',base+'/transfers',requester,{stockId:stock.id,destinationCentreId:centre.id,quantity:1,reason})).status,409);
 const ledgerBefore=await db.ledgerTransaction.count(),before=await available(source.id),destBefore=await available(destination.id),key=randomUUID();
 const body={stockId:stock.id,destinationCentreId:destination.id,quantity:2,reason};
 const copies=await Promise.all([ok('POST',base+'/transfers',requester,body,key),ok('POST',base+'/transfers',requester,body,key)]);
 assert.equal(copies[0].id,copies[1].id);let row=copies[0];
 assert.equal((await call('POST',base+'/transfers/'+row.id,requester,{version:1,action:'APPROVE',reason})).status,409);
 row=await transferAction(row,'APPROVE',receiver);
 assert.equal((await call('POST',base+'/transfers/'+row.id,requester,{version:row.version,action:'DISPATCH',reason})).status,409);
 row=await transferAction(row,'DISPATCH',requester,{handoverReference:'Dispatch manifest 001'});
 assert.equal(await available(source.id),before-2);assert.equal(await available(destination.id),destBefore);
 for(const [user,count]of [[requester,2],[receiver,1]])assert.equal((await call('POST',base+'/transfers/'+row.id,user,{version:row.version,action:'RECEIVE',receivedQuantity:count,handoverReference:'Receive manifest 001',reason})).status,409);
 const receive={receivedQuantity:2,handoverReference:'Receive manifest 001'},receiveKey=randomUUID();
 const received=await Promise.all([transferAction(row,'RECEIVE',receiver,receive,receiveKey),transferAction(row,'RECEIVE',receiver,receive,receiveKey)]);
 assert.equal(received[0].status,'RECEIVED');assert.deepEqual(received[0],received[1]);assert.equal(await available(destination.id),destBefore+2);
 assert.equal((await call('POST',base+'/transfers/'+row.id,requester,{version:row.version,action:'CANCEL',reason})).status,409);
 assert.equal(await db.ledgerTransaction.count(),ledgerBefore);
});

test('short receipts separate available, missing and quarantine; independent release and discrepancy closure are idempotent',async()=>{
 const ledgerBefore=await db.ledgerTransaction.count(),before=await available(destination.id);let row=await dispatched();
 const receipt={receivedQuantity:2,quarantinedQuantity:1,handoverReference:'Received damaged seal 001'};
 assert.equal((await call('POST',base+'/transfers/'+row.id,receiver,{version:row.version,action:'REPORT_RECEIPT',reason,...receipt})).status,409);
 row=await transferAction(row,'REPORT_RECEIPT',receiver,{...receipt,discrepancyConfirmed:true});
 assert.equal(row.status,'RECEIVED_WITH_VARIANCE');assert.equal(await available(destination.id),before+1);
 const record=await db.driveCostumeTransfer.findUniqueOrThrow({where:{id:row.id}});assert.equal(record.missingQuantity,1);assert.equal(record.quarantinedQuantity,1);
 const q=await quarantineFor('transfer:'+row.id),release={version:q.version,action:'RELEASE',completeKitConfirmed:true,reason,evidenceReference:'Independent full kit inspection 001'};
 for(const user of [requester,receiver])assert.equal((await call('POST',base+'/quarantine/'+q.id,user,release)).status,409);
 assert.equal((await call('POST',base+'/quarantine/'+q.id,limited,release)).status,403);
 assert.equal((await call('POST',base+'/transfers/'+row.id,reviewer,{version:row.version,action:'RECONCILE',reason,lossApprovalReference:'Reviewed discrepancy record 001'})).status,409);
 const key=randomUUID(),copies=await Promise.all([ok('POST',base+'/quarantine/'+q.id,reviewer,release,key),ok('POST',base+'/quarantine/'+q.id,reviewer,release,key)]);
 assert.deepEqual(copies[0],copies[1]);assert.equal(await available(destination.id),before+2);
 assert.equal((await call('POST',base+'/quarantine/'+q.id,reviewer,release)).status,409);
 for(const user of [requester,receiver])assert.equal((await call('POST',base+'/transfers/'+row.id,user,{version:row.version,action:'RECONCILE',reason,lossApprovalReference:'Reviewed discrepancy record 001'})).status,409);
 row=await transferAction(row,'RECONCILE',reviewer,{lossApprovalReference:'Reviewed discrepancy record 001'});assert.equal(row.status,'RECONCILED');
 const closed=await db.driveCostumeTransfer.findUniqueOrThrow({where:{id:row.id}});assert.equal(closed.missingResolved,true);assert.equal(closed.missingQuantity,1);
 assert.equal(await db.ledgerTransaction.count(),ledgerBefore);
});

test('recalled goods cannot enter stock; disposal needs independent authority and preserves counts',async()=>{
 const before=await available(destination.id);let row=await dispatched(1);
 await db.driveCostumePackage.update({where:{id:kit.id},data:{approved:false}});
 assert.equal((await call('POST',base+'/transfers/'+row.id,receiver,{version:row.version,action:'RECEIVE',receivedQuantity:1,handoverReference:'Recall handover 001',reason})).status,409);
 row=await transferAction(row,'REPORT_RECEIPT',receiver,{receivedQuantity:1,quarantinedQuantity:1,discrepancyConfirmed:true,handoverReference:'Recall quarantine 001'});
 const q=await quarantineFor('transfer:'+row.id),proof={version:1,reason,evidenceReference:'Authorized property decision 001'};
 assert.equal((await call('POST',base+'/quarantine/'+q.id,reviewer,{...proof,action:'RELEASE',completeKitConfirmed:true})).status,409);
 assert.equal((await call('POST',base+'/quarantine/'+q.id,reviewer,{...proof,action:'DISPOSE'})).status,409);
 await ok('POST',base+'/quarantine/'+q.id,reviewer,{...proof,action:'DISPOSE',ownershipAndDisposalConfirmed:true});
 assert.equal(await available(destination.id),before);
 await db.driveCostumePackage.update({where:{id:kit.id},data:{approved:true}});
 await assert.rejects(db.$executeRaw`UPDATE "DriveCostumeTransfer" SET "receivedQuantity" = -1 WHERE "id" = ${row.id}`);
});

test('driver removal scheduling, cancellation, QR invalidation, private data and quarantine preserve Wallet funds',async()=>{
 const b=await booking(),a=await slot(),replacement=await slot(),ledgerBefore=await db.ledgerTransaction.count();const path='/v1/drive/costumes/'+b.id;
 assert.equal((await call('POST',path+'/removal',outsider,{bookingVersion:1,slotId:a.id,reason,consent:true})).status,409);
 assert.equal((await call('POST',path+'/removal',driver,{bookingVersion:1,slotId:a.id,reason,consent:false})).status,400);
 let row=await ok('POST',path+'/removal',driver,{bookingVersion:1,slotId:a.id,reason,consent:true});const stale=await ok('GET',path+'/removal/pass',driver);
 assert.match((await call('GET',path+'/removal/pass',driver)).headers['cache-control'],/no-store/);
 assert.equal((await call('GET',path+'/removal/pass',outsider)).status,404);
 row=await ok('POST',path+'/removal',driver,{bookingVersion:2,slotId:replacement.id,reason,consent:true});
 assert.equal((await db.driveCostumeSlot.findUnique({where:{id:a.id}})).reserved,0);assert.equal((await db.driveCostumeSlot.findUnique({where:{id:replacement.id}})).reserved,1);
 row=await ok('POST',path+'/removal/cancel',driver,{version:row.version,reason});assert.equal((await db.driveCostumeBooking.findUnique({where:{id:b.id}})).status,'INSTALLED');assert.equal((await call('GET',path+'/removal/pass',driver)).status,404);
 row=await ok('POST',path+'/removal',driver,{bookingVersion:4,slotId:a.id,reason,consent:true});
 assert.equal((await call('POST',base+'/returns/'+row.id,requester,{version:row.version,action:'CHECK_IN',token:stale.token,reason,evidenceReference:'Private check-in 001'})).status,403);
 const pass=await ok('GET',path+'/removal/pass',driver);row=await removalAction(row,'CHECK_IN',requester,{token:pass.token});
 assert.equal((await call('POST',path+'/removal/cancel',driver,{version:row.version,reason})).status,409);
 assert.equal((await call('POST',base+'/bookings/'+b.id+'/status',requester,{version:5,status:'CLOSED',reason,removalConfirmed:true,returnDisposition:'Retained under approved terms'})).status,409);
 assert.equal((await call('POST',base+'/returns/'+row.id,requester,{version:row.version,action:'REMOVE',reason,evidenceReference:'Removal proof 001'})).status,409);
 row=await removalAction(row,'REMOVE',requester,{safeRemovalConfirmed:true});
 assert.equal((await call('POST',base+'/returns/'+row.id,requester,{version:row.version,action:'INSPECT',disposition:'REUSABLE_KIT',completeKitConfirmed:true,reason,evidenceReference:'Own work inspection 001'})).status,409);
 const before=await available(destination.id);row=await removalAction(row,'INSPECT',receiver,{disposition:'QUARANTINED'});assert.equal(await available(destination.id),before);
 const publicData=await ok('GET','/v1/drive/costumes',driver),publicRemoval=publicData.bookings.find(x=>x.id===b.id).removal;
 for(const field of ['reason','requestedBy','removedBy','inspectedBy','evidenceReference'])assert.equal(field in publicRemoval,false);
 row=await removalAction(row,'CLOSE',receiver);assert.equal(row.status,'CLOSED');assert.equal((await db.driveCostumeSlot.findUnique({where:{id:a.id}})).reserved,0);
 const q=await quarantineFor('return:'+row.id),release={version:q.version,action:'RELEASE',reason,evidenceReference:'Independent second inspection 001',completeKitConfirmed:true};
 assert.equal((await call('POST',base+'/quarantine/'+q.id,requester,release)).status,409);
 await ok('POST',base+'/quarantine/'+q.id,reviewer,release);assert.equal(await available(destination.id),before+1);
 assert.equal(await db.ledgerTransaction.count(),ledgerBefore);
});

test('complete reusable returns are credited once under concurrent replay; invalid Unicode passes never cause 500',async()=>{
 const {b,appointment,row}=await inspectable(),before=await available(destination.id),proof={disposition:'REUSABLE_KIT',completeKitConfirmed:true},key=randomUUID();
 const copies=await Promise.all([removalAction(row,'INSPECT',receiver,proof,key),removalAction(row,'INSPECT',receiver,proof,key)]);assert.deepEqual(copies[0],copies[1]);assert.equal(await available(destination.id),before+1);
 assert.equal((await call('POST',base+'/returns/'+row.id,receiver,{version:row.version,action:'INSPECT',reason,evidenceReference:'Repeated inspection 001',...proof})).status,409);
 await removalAction(copies[0],'CLOSE',receiver);assert.equal((await db.driveCostumeSlot.findUnique({where:{id:appointment.id}})).reserved,0);
 const reserved=await db.driveCostumeBooking.create({data:{userId:driver.id,vehicleId:vehicle.id,packageId:kit.id,stockId:stock.id,slotId:originalSlot.id,packageVersion:kit.version,totalMinor:400000,currency:'NGN'}});
 const result=await call('POST',base+'/bookings/'+reserved.id+'/status',requester,{version:1,status:'CHECKED_IN',reason,token:'é'.repeat(43)});assert.equal(result.status,403);
 const closed=await db.driveCostumeBooking.findUnique({where:{id:b.id}});assert.equal(closed.status,'CLOSED');
});

test('vehicle-specific decoration approval blocks payment and issue for unreviewed, wrong-year or withdrawn fitments',async()=>{
 const newKit=await ok('POST',base+'/packages',requester,{name:'Model-specific safe film kit',tier:'BASIC',event:'halloween',totalMinor:400000,currency:'NGN',vehicleClasses:['GO'],contents:['Approved removable door-panel film and clothing'],terms:'Professional safe fitting and removal are included. Driver retains clothing. No extra charge without a separate explicit authorization.',safetyApproved:true,supplierValidated:true});
 const modelStock=await db.driveCostumeStock.create({data:{centreId:source.id,packageId:newKit.id,size:'S',available:2}}),appointment=await slot(source.id);
 const request={stockId:modelStock.id,slotId:appointment.id,vehicleId:vehicle.id,packageVersion:1,totalMinor:400000,consent:true};
 const proposed={packageId:newKit.id,make:' Test ',model:'TEST',yearFrom:2024,yearTo:2024,materialSpecification:'Reviewed removable body-panel film for the verified vehicle finish',allowedZones:['DOOR_PANEL'],installationGuideReference:'Controlled model installation guide 001',evidenceReference:'Physical compatibility review 001',safeRemovableConfirmed:true,visibilityAndSafetyConfirmed:true,reason};
 assert.equal((await call('POST',base+'/fitments',outsider,proposed)).status,403);
 assert.equal((await call('POST',base+'/fitments',requester,{...proposed,allowedZones:['WINDSCREEN']})).status,400);
 assert.equal((await call('POST',base+'/fitments',requester,{...proposed,yearFrom:2025})).status,400);
 let approval=await ok('POST',base+'/fitments',requester,proposed);
 const decision={version:1,action:'APPROVE',reason,evidenceReference:'Independent safe-fitment review 001',safeRemovableConfirmed:true,visibilityAndSafetyConfirmed:true};
 assert.equal((await call('POST',base+'/fitments/'+approval.id,requester,decision)).status,409);
 const financialBefore=await db.ledgerTransaction.count();
 assert.equal((await call('POST','/v1/drive/costumes/book',driver,request)).status,409);
 await db.driveVehicle.update({where:{id:vehicle.id},data:{modelYear:2024,modelYearVerifiedAt:new Date()}});
 assert.equal((await call('POST','/v1/drive/costumes/book',driver,request)).status,409);
 approval=await ok('POST',base+'/fitments/'+approval.id,receiver,decision);
 await db.driveVehicle.update({where:{id:vehicle.id},data:{modelYear:2023}});
 assert.equal((await call('POST','/v1/drive/costumes/book',driver,request)).status,409);
 assert.equal(await db.ledgerTransaction.count(),financialBefore);
 await db.driveVehicle.update({where:{id:vehicle.id},data:{modelYear:2024}});
 const publicData=await ok('GET','/v1/drive/costumes',driver),publicKit=publicData.centres.find(x=>x.id===source.id).stock.find(x=>x.id===modelStock.id).package;
 assert.equal(publicKit.requiresVehicleFitment,true);assert.equal(publicKit.fitments.length,1);assert.equal('evidenceReference' in publicKit.fitments[0],false);assert.equal('approvedBy' in publicKit.fitments[0],false);
 const {walletAccount}=await import('../../services/platform-api/src/drive/wallet-ledger.ts'),{postJournal}=await import('../../packages/ledger/src/index.ts');
 for(const [owner,userId]of [['user:'+driver.id,driver.id],['system:drive-costume-subsidy',undefined]])await db.$transaction(async tx=>{const wallet=await walletAccount(tx,owner,'NGN',userId),clearing=await tx.ledgerAccount.create({data:{code:randomUUID(),kind:'TEST_CLEARING',currency:'NGN'}});await postJournal(tx,{reference:randomUUID(),kind:'TEST_FUNDING',currency:'NGN',lines:[{accountId:clearing.id,direction:'DEBIT',amountMinor:1000000n},{accountId:wallet.account.id,direction:'CREDIT',amountMinor:1000000n}]});});
 const paid=await ok('POST','/v1/drive/costumes/book',driver,request),stored=await db.driveCostumeBooking.findUniqueOrThrow({where:{id:paid.id}});assert.equal(stored.fitmentSnapshot.id,approval.id);assert.equal(stored.fitmentSnapshot.version,2);
 const ledgerAfterPayment=await db.ledgerTransaction.count(),pass=await ok('GET','/v1/drive/costumes/'+paid.id+'/pass',driver);
 const other=await ok('POST',base+'/fitments',requester,{...proposed,materialSpecification:'An additional independently reviewed removable film variant'});
 await ok('POST',base+'/fitments/'+other.id,receiver,decision);
 await ok('POST',base+'/bookings/'+paid.id+'/status',requester,{version:1,status:'CHECKED_IN',token:pass.token,reason});
 await ok('POST',base+'/fitments/'+approval.id,receiver,{version:2,action:'WITHDRAW',reason:'Material safety review requires immediate pause',evidenceReference:'Documented safety withdrawal 001'});
 assert.equal((await call('POST',base+'/bookings/'+paid.id+'/status',requester,{version:2,status:'KIT_ISSUED',reason})).status,409);
 assert.equal(await db.ledgerTransaction.count(),ledgerAfterPayment);
 assert.equal((await db.driveDriverProfile.findUnique({where:{userId:driver.id}})).approvalStatus,'APPROVED','A withdrawn costume must not suspend normal driving approval');
});

test('supplier purchase segregates approval and receiving, credits once and reviews exact invoices without payment',async()=>{
 const before=await available(source.id),ledgerBefore=await db.ledgerTransaction.count(),request={centreId:source.id,packageId:kit.id,supplierReference:'SUPPLIER-FIXTURE-001',supplierName:'Isolated supplier',quoteReference:'Validated quote fixture 001',size:'M',quantity:2,unitMinor:150000,currency:'NGN',reason};
 assert.equal((await call('POST',base+'/purchases',outsider,request)).status,403);
 const key=randomUUID(),copies=await Promise.all([ok('POST',base+'/purchases',requester,request,key),ok('POST',base+'/purchases',requester,request,key)]);assert.equal(copies[0].id,copies[1].id);let row=copies[0];
 const decide=(action,user,extra={},idempotencyKey)=>ok('POST',base+'/purchases/'+row.id,user,{version:row.version,action,reason,...extra},idempotencyKey);
 assert.equal((await call('POST',base+'/purchases/'+row.id,requester,{version:1,action:'APPROVE',reason})).status,409);row=await decide('APPROVE',reviewer);assert.equal(await available(source.id),before);
 row=await decide('ORDER',requester,{reference:'Supplier confirmed order 001'});assert.equal((await call('POST',base+'/purchases/'+row.id,requester,{version:row.version,action:'CANCEL',reason})).status,409);
 for(const [user,count]of [[requester,2],[reviewer,2],[receiver,3]])assert.equal((await call('POST',base+'/purchases/'+row.id,user,{version:row.version,action:'RECEIVE',reason,reference:'Receipt counted fixture 001',receivedQuantity:count,completeKitsInspected:true})).status,409);
 const receiptKey=randomUUID(),receipt={version:row.version,action:'RECEIVE',reason,reference:'Receipt counted fixture 001',receivedQuantity:2,completeKitsInspected:true};
 const received=await Promise.all([ok('POST',base+'/purchases/'+row.id,receiver,receipt,receiptKey),ok('POST',base+'/purchases/'+row.id,receiver,receipt,receiptKey)]);assert.deepEqual(received[0],received[1]);row=received[0];assert.equal(await available(source.id),before+2);
 const financeRole=await db.role.create({data:{key:randomUUID(),name:'Isolated supplier invoice reviewer',permissions:{create:{permission:{connectOrCreate:{where:{key:'payout.manage'},create:{key:'payout.manage'}}}}}}});await db.userRole.create({data:{userId:reviewer.id,roleId:financeRole.id,scopeKey:'platform'}});
 assert.equal((await call('POST',base+'/purchases/'+row.id,reviewer,{version:row.version,action:'REVIEW_INVOICE',reason,reference:'SUPPLIER-INVOICE-001',invoiceTotalMinor:'299999'})).status,409);
 const invoiceKey=randomUUID(),invoices=await Promise.all([decide('REVIEW_INVOICE',reviewer,{reference:'SUPPLIER-INVOICE-001',invoiceTotalMinor:'300000'},invoiceKey),decide('REVIEW_INVOICE',reviewer,{reference:'SUPPLIER-INVOICE-001',invoiceTotalMinor:'300000'},invoiceKey)]);assert.deepEqual(invoices[0],invoices[1]);row=invoices[0];assert.equal(row.status,'INVOICE_REVIEWED');assert.equal(await db.ledgerTransaction.count(),ledgerBefore);
 const persisted=await db.driveCostumePurchase.findUnique({where:{id:row.id}});assert.equal(persisted.invoiceReviewedBy,reviewer.id);assert.equal(persisted.receivedBy,receiver.id);
});

test('partial purchase receipts retain delivery history, prevent over-receipt and block premature or self-reviewed invoices',async()=>{
 const ledgerBefore=await db.ledgerTransaction.count(),before=await available(source.id);let row=await ok('POST',base+'/purchases',requester,{centreId:source.id,packageId:kit.id,supplierReference:'PARTIAL-SUPPLIER-001',supplierName:'Partial delivery fixture supplier',quoteReference:'Approved partial delivery quote',size:'M',quantity:3,unitMinor:150000,currency:'NGN',reason});
 async function act(action,user,extra={},key){return ok('POST',base+'/purchases/'+row.id,user,{version:row.version,action,reason,...extra},key);}
 row=await act('APPROVE',reviewer);row=await act('ORDER',requester,{reference:'Confirmed partial order 001'});row=await act('RECEIVE',limited,{reference:'Delivery docket 001',receivedQuantity:1,completeKitsInspected:true});assert.equal(row.status,'PART_RECEIVED');assert.equal(await available(source.id),before+1);
 assert.equal((await call('POST',base+'/purchases/'+row.id,reviewer,{version:row.version,action:'REVIEW_INVOICE',reason,reference:'Partial invoice 001',invoiceTotalMinor:'450000'})).status,409);
 for(const [reference,count]of [['Delivery docket 002',3],['Delivery docket 001',2]])assert.equal((await call('POST',base+'/purchases/'+row.id,receiver,{version:row.version,action:'RECEIVE',reason,reference,receivedQuantity:count,completeKitsInspected:true})).status,409);
 const key=randomUUID(),payload={reference:'Delivery docket 002',receivedQuantity:2,completeKitsInspected:true};const copies=await Promise.all([act('RECEIVE',receiver,payload,key),act('RECEIVE',receiver,payload,key)]);assert.deepEqual(copies[0],copies[1]);row=copies[0];assert.equal(row.status,'RECEIVED');assert.equal(await available(source.id),before+3);assert.equal(await db.driveCostumePurchaseReceipt.count({where:{purchaseId:row.id}}),2);
 const financeRole=await db.role.create({data:{key:randomUUID(),name:'Test earlier receiver finance role',permissions:{create:{permission:{connectOrCreate:{where:{key:'payout.manage'},create:{key:'payout.manage'}}}}}}});await db.userRole.create({data:{userId:limited.id,roleId:financeRole.id,scopeKey:'platform'}});
 assert.equal((await call('POST',base+'/purchases/'+row.id,limited,{version:row.version,action:'REVIEW_INVOICE',reason,reference:'Partial invoice 001',invoiceTotalMinor:'450000'})).status,409);
 row=await act('REVIEW_INVOICE',reviewer,{reference:'Partial invoice 001',invoiceTotalMinor:'450000'});assert.equal(row.status,'INVOICE_REVIEWED');assert.equal((await db.driveCostumePurchase.findUnique({where:{id:row.id}})).receivedQuantity,3);assert.equal(await db.ledgerTransaction.count(),ledgerBefore);
});


test('supplier discrepancies hold invoice review without stock credit until independent replacement review',async()=>{
 const before=await available(source.id),ledger=await db.ledgerTransaction.count();let row=await ok('POST',base+'/purchases',requester,{centreId:source.id,packageId:kit.id,supplierReference:'DISCREPANCY-SUPPLIER',supplierName:'Discrepancy test supplier',quoteReference:'Approved quality review quote',size:'M',quantity:2,unitMinor:150000,currency:'NGN',reason});
 const endpoint=()=>base+'/purchases/'+row.id;
 row=await ok('POST',endpoint(),reviewer,{version:row.version,action:'APPROVE',reason});row=await ok('POST',endpoint(),limited,{version:row.version,action:'ORDER',reason,reference:'Supplier confirmed quality order'});
 const payload={version:row.version,kind:'DAMAGED',quantity:1,reference:'Supplier damaged docket 001',description:'One complete kit damaged and held separately',evidenceReference:'Restricted inspection evidence fixture 001'};
 assert.equal((await call('POST',endpoint()+'/discrepancies',requester,payload)).status,409);
 assert.equal((await call('POST',endpoint()+'/discrepancies',outsider,payload)).status,403);
 const key=randomUUID(),copies=await Promise.all([ok('POST',endpoint()+'/discrepancies',receiver,payload,key),ok('POST',endpoint()+'/discrepancies',receiver,payload,key)]);assert.deepEqual(copies[0],copies[1]);row=copies[0];const issueId=row.discrepancyId;assert.equal(await available(source.id),before);
 assert.equal((await call('POST',endpoint()+'/discrepancies',receiver,{...payload,version:row.version,quantity:2,reference:'Supplier additional damaged docket'})).status,409);
 assert.equal((await call('POST',endpoint()+'/discrepancies',receiver,{...payload,version:row.version})).status,409);

 const returnBase=endpoint()+'/discrepancies/'+issueId+'/returns',returnKey=randomUUID(),returnInput={version:row.version,reference:'Rejected kit return docket 001',quantity:1,evidenceReference:'Controlled rejected kit fixture evidence',reason};const requested=await Promise.all([ok('POST',returnBase,receiver,returnInput,returnKey),ok('POST',returnBase,receiver,returnInput,returnKey)]);assert.deepEqual(requested[0],requested[1]);row={...row,version:requested[0].version};const returnId=requested[0].returnId;
 assert.equal((await call('POST',returnBase,receiver,{...returnInput,version:row.version,reference:'Duplicate physical quantity docket'})).status,409);
 async function returned(action,user,extras={}){const physical=await db.driveCostumeSupplierReturn.findUniqueOrThrow({where:{id:returnId}});const result=await ok('POST',returnBase+'/'+returnId,user,{version:row.version,returnVersion:physical.version,action,reason,...extras});row={...row,version:result.version};return result;}
 let physical=await db.driveCostumeSupplierReturn.findUniqueOrThrow({where:{id:returnId}});assert.equal((await call('POST',returnBase+'/'+returnId,receiver,{version:row.version,returnVersion:physical.version,action:'APPROVE',reason})).status,409);
 assert.equal((await call('POST',returnBase+'/'+returnId,limited,{version:row.version,returnVersion:physical.version,action:'APPROVE',reason})).status,403);
 await returned('APPROVE',reviewer);await returned('DISPATCH',receiver,{reference:'Actual dispatch fixture docket'});physical=await db.driveCostumeSupplierReturn.findUniqueOrThrow({where:{id:returnId}});assert.equal((await call('POST',returnBase+'/'+returnId,reviewer,{version:row.version,returnVersion:physical.version,action:'CANCEL',reason})).status,409);assert.equal(await available(source.id),before);
 const resolvePath=endpoint()+'/discrepancies/'+issueId+'/resolve';
 assert.equal((await call('POST',resolvePath,reviewer,{version:row.version,reason,resolutionReference:'Replacement evidence verified fixture'})).status,409);
 assert.equal((await call('POST',endpoint(),requester,{version:row.version,action:'RECEIVE',reason,reference:'Own requested delivery cannot be received',receivedQuantity:2,completeKitsInspected:true})).status,409);
 row=await ok('POST',endpoint(),receiver,{version:row.version,action:'RECEIVE',reason,reference:'Original intact kit and inspected replacement docket',receivedQuantity:2,completeKitsInspected:true});assert.equal(await available(source.id),before+2);
 assert.equal((await call('POST',endpoint(),reviewer,{version:row.version,action:'REVIEW_INVOICE',reason,reference:'Quality invoice 001',invoiceTotalMinor:'300000'})).status,409);
 assert.equal((await call('POST',resolvePath,receiver,{version:row.version,reason,resolutionReference:'Self-review is not permitted'})).status,409);
 assert.equal((await call('POST',resolvePath,requester,{version:row.version,reason,resolutionReference:'Own order review not permitted'})).status,409);

 assert.equal((await call('POST',resolvePath,reviewer,{version:row.version,reason,resolutionReference:'Cannot resolve while shipped return unconfirmed'})).status,409);
 const finalReviewer=await db.user.create({data:{displayName:'Independent supplier receipt reviewer'}}),assignment=await db.userRole.findFirstOrThrow({where:{userId:reviewer.id}});await db.userRole.create({data:{userId:finalReviewer.id,roleId:assignment.roleId,scopeKey:'platform'}});physical=await db.driveCostumeSupplierReturn.findUniqueOrThrow({where:{id:returnId}});for(const [actor,extra,status]of [[receiver,{receivedBySupplier:true},409],[finalReviewer,{receivedBySupplier:false},409],[outsider,{receivedBySupplier:true},403]])assert.equal((await call('POST',returnBase+'/'+returnId,actor,{version:row.version,returnVersion:physical.version,action:'CONFIRM_RECEIPT',reason,reference:'Insufficient receipt verification evidence',...extra})).status,status);await returned('CONFIRM_RECEIPT',finalReviewer,{reference:'Verified actual supplier receipt fixture',receivedBySupplier:true});assert.equal(await available(source.id),before+2);
 const resolutionKey=randomUUID(),resolution={version:row.version,reason,resolutionReference:'Independent replacement and supplier correction fixture'};
 const reviewed=await Promise.all([ok('POST',resolvePath,reviewer,resolution,resolutionKey),ok('POST',resolvePath,reviewer,resolution,resolutionKey)]);assert.deepEqual(reviewed[0],reviewed[1]);row=reviewed[0];
 row=await ok('POST',endpoint(),reviewer,{version:row.version,action:'REVIEW_INVOICE',reason,reference:'Quality invoice 001',invoiceTotalMinor:'300000'});assert.equal(row.status,'INVOICE_REVIEWED');
 const issue=await db.driveCostumePurchaseDiscrepancy.findUniqueOrThrow({where:{id:issueId}});assert.equal(issue.status,'RESOLVED');assert.equal(issue.reportedBy,receiver.id);assert.equal(issue.resolvedBy,reviewer.id);assert.equal(await available(source.id),before+2);assert.equal(await db.ledgerTransaction.count(),ledger);
});

test('supplier credit review isolates authority, caps allocations and locks the independently reviewed net invoice without moving funds',async()=>{
 const stockBefore=await available(source.id),ledgerBefore=await db.ledgerTransaction.count();
 async function order(reference){let row=await ok('POST',base+'/purchases',requester,{centreId:source.id,packageId:kit.id,supplierReference:'CREDIT-SUPPLIER-001',supplierName:'Credit fixture supplier',quoteReference:'Reviewed credit fixture quote '+reference,size:'M',quantity:2,unitMinor:150000,currency:'NGN',reason});for(const [action,user,extra]of [['APPROVE',reviewer,{}],['ORDER',limited,{reference:'Supplier order '+reference}],['RECEIVE',receiver,{reference:'Independent receipt '+reference,receivedQuantity:2,completeKitsInspected:true}]])row=await ok('POST',base+'/purchases/'+row.id,user,{version:row.version,action,reason,...extra});return row;}
 let row=await order('001');const path=base+'/purchases/'+row.id,credits=path+'/credits',input={version:row.version,reference:'SUPPLIER-CREDIT-001',amountMinor:'50000',currency:'NGN',evidenceReference:'Controlled original credit document 001',reason},key=randomUUID();
 const replay=await Promise.all([ok('POST',credits,requester,input,key),ok('POST',credits,requester,input,key)]);assert.deepEqual(replay[0],replay[1]);row={...row,version:replay[0].version};const creditId=replay[0].creditId,decision={version:row.version,creditVersion:1,action:'APPROVE',documentVerified:true,reason};assert.equal(await db.driveCostumeSupplierCredit.count({where:{purchaseId:row.id}}),1);
 assert.equal((await call('POST',credits+'/'+creditId,receiver,decision)).status,403);assert.equal((await call('POST',credits+'/'+creditId,limited,decision)).status,409);assert.equal((await call('POST',credits+'/'+creditId,reviewer,{...decision,documentVerified:false})).status,409);
 for(const extra of [{reference:'Excess allocation credit',amountMinor:'250001'},{reference:'Wrong currency credit',currency:'GHS'},{reference:'Zero supplier credit',amountMinor:'0'}])assert.ok([400,409].includes((await call('POST',credits,requester,{...input,version:row.version,...extra})).status));
 assert.equal((await call('POST',path,reviewer,{version:row.version,action:'REVIEW_INVOICE',reference:'Pending credit invoice',invoiceTotalMinor:'300000',reason})).status,409);
 const approved=await ok('POST',credits+'/'+creditId,reviewer,decision);row={...row,version:approved.version};const second=await ok('POST',credits,reviewer,{...input,version:row.version,reference:'SUPPLIER-CREDIT-002',amountMinor:'20000'});row={...row,version:second.version};assert.equal((await call('POST',credits+'/'+second.creditId,reviewer,{version:row.version,creditVersion:1,action:'APPROVE',documentVerified:true,reason})).status,409);
 const finance=await db.user.create({data:{displayName:'Independent credit reviewer'}}),role=await db.role.create({data:{key:randomUUID(),name:'Credit fixture Finance',permissions:{create:['operations.mobility.manage','payout.manage'].map(key=>({permission:{connect:{key}}}))}}});await db.userRole.create({data:{userId:finance.id,roleId:role.id,scopeKey:'platform'}});const rejected=await ok('POST',credits+'/'+second.creditId,finance,{version:row.version,creditVersion:1,action:'REJECT',documentVerified:false,reason});row={...row,version:rejected.version};
 const listed=(await ok('GET',base+'/purchases',reviewer)).purchases.find(p=>p.id===row.id);assert.equal(listed.approvedCreditMinor,'50000');assert.equal(listed.netInvoiceMinor,'250000');assert.equal(listed.creditNotes[0].amountMinor,'50000');
 assert.equal((await call('POST',path,reviewer,{version:row.version,action:'REVIEW_INVOICE',reference:'Incorrect gross invoice',invoiceTotalMinor:'300000',reason})).status,409);row=await ok('POST',path,reviewer,{version:row.version,action:'REVIEW_INVOICE',reference:'Matched net invoice 001',invoiceTotalMinor:'250000',reason});assert.equal((await db.driveCostumePurchase.findUniqueOrThrow({where:{id:row.id}})).reviewedInvoiceMinor,250000n);assert.equal((await call('POST',credits,requester,{...input,version:row.version,reference:'Late invoice adjustment'})).status,409);
 let other=await order('002');const otherPath=base+'/purchases/'+other.id;assert.equal((await call('POST',otherPath+'/credits',requester,{...input,version:other.version})).status,409);await db.driveCostumePurchase.update({where:{id:other.id},data:{market:'GH'}});assert.equal((await call('POST',otherPath+'/credits',requester,{...input,version:other.version,reference:'Foreign credit note'})).status,409);await db.driveCostumePurchase.update({where:{id:other.id},data:{market:'NG'}});
 const full=await ok('POST',otherPath+'/credits',requester,{...input,version:other.version,reference:'Verified full credit note',amountMinor:'300000'}),fullReview=await ok('POST',otherPath+'/credits/'+full.creditId,reviewer,{version:full.version,creditVersion:1,action:'APPROVE',documentVerified:true,reason});await ok('POST',otherPath,reviewer,{version:fullReview.version,action:'REVIEW_INVOICE',reference:'Fully credited invoice',invoiceTotalMinor:'0',reason});assert.equal((await db.driveCostumePurchase.findUniqueOrThrow({where:{id:other.id}})).reviewedInvoiceMinor,0n);
 assert.equal(await available(source.id),stockBefore+4);assert.equal(await db.ledgerTransaction.count(),ledgerBefore);assert.ok(await db.auditLog.count({where:{resourceType:'DriveCostumeSupplierCredit',resourceId:creditId,action:'drive.costume.supplier-credit.approved'}}));
});

test('reviewed SKU bundle, stock minimums and free retained-kit reuse prevent repeat package charges',async()=>{
 const financeRole=await db.role.create({data:{key:randomUUID(),name:'Isolated catalogue Finance',permissions:{create:['operations.mobility.manage','admin.feature_flags','payout.manage'].map(key=>({permission:{connectOrCreate:{where:{key},create:{key}}}}))}}});await db.userRole.create({data:{userId:reviewer.id,roleId:financeRole.id,scopeKey:'platform'}});
 const clothing=await db.driveCostumePackage.create({data:{name:'Retained reusable clothing fixture',tier:'BASIC',event:'halloween',totalMinor:400000,currency:'NGN',vehicleClasses:['GO'],approved:true,requiresVehicleFitment:false,contents:['Driver-owned reusable clothing only'],terms:'Driver keeps every component. Free independent reuse inspection is included; no second kit charge and no new parts.'}});
 const catalogue={family:'HALLOWEEN',reuseEvents:['halloween'],components:[{sku:'REUSE-CLOTH-TEST',material:'Reviewed reusable cloth fixture',size:'M',supplierReference:'TEST-SUPPLIER',designVersion:'TEST-V1',ownership:'DRIVER',reuseClass:'REUSABLE',returnTerms:'Driver retains all items; return is not required.',quantity:1,unitLandedMinor:400000}],costEvidence:'Isolated complete cost review fixture',safetyEvidence:'Isolated material safety review fixture'};
 const proposal={version:1,catalogue,reason:'Isolated independent catalogue review'};
 assert.equal((await call('POST',base+'/packages/'+clothing.id+'/catalogue',requester,proposal)).status,403);
 assert.equal((await call('POST',base+'/packages/'+clothing.id+'/catalogue',reviewer,{...proposal,catalogue:{...catalogue,components:[{...catalogue.components[0],unitLandedMinor:1}]}})).status,409);
 assert.equal((await call('POST',base+'/packages/'+clothing.id+'/catalogue',reviewer,proposal)).status,200);
 const ownStock=await db.driveCostumeStock.create({data:{centreId:source.id,packageId:clothing.id,size:'M',available:2}}),old=await db.driveCostumeBooking.create({data:{userId:driver.id,vehicleId:vehicle.id,packageId:clothing.id,packageVersion:2,totalMinor:400000,currency:'NGN',stockId:ownStock.id,slotId:originalSlot.id,status:'CLOSED',catalogueSnapshot:catalogue,installedBy:requester.id,inspectedBy:reviewer.id}});
 const appointment=await slot(destination.id),beforeLedger=await db.ledgerTransaction.count();
 assert.equal((await call('POST','/v1/drive/costumes/book',driver,{stockId:ownStock.id,slotId:appointment.id,vehicleId:vehicle.id,packageVersion:2,totalMinor:400000,consent:true})).status,409,'retained eligible kit cannot trigger another full package payment');
 assert.equal((await call('POST',base+'/stock/'+ownStock.id+'/threshold',reviewer,{expectedMinimum:0,minimumAvailable:3,reason:'Reviewed reorder alert for fixture stock'})).status,200);
 const forecast=(await call('GET',base+'/forecast',reviewer)).body.stocks.find(s=>s.id===ownStock.id);assert.equal(forecast.belowMinimum,true);assert.equal(forecast.components[0].readyToPromiseUnits,2);
 const path='/v1/drive/costumes/'+old.id+'/reuse',request={event:'halloween',year:2027,slotId:appointment.id,consent:true};
 assert.equal((await call('POST',path,outsider,request)).status,409);const reuse=(await call('POST',path,driver,request)).body;assert.ok(reuse.id);assert.equal((await call('POST',path,driver,request)).status,409);
 const oldPass=(await call('GET',path,driver)).body.records[0];assert.ok(oldPass.token);
 assert.equal((await call('POST',path+'/'+reuse.id+'/cancel',outsider,{version:1,reason:'Unauthorized cancellation attempt fixture'})).status,409);
 assert.equal((await call('POST',path+'/'+reuse.id+'/cancel',driver,{version:1,reason:'Driver reschedules optional free inspection'})).status,200);
 assert.equal((await db.driveCostumeSlot.findUnique({where:{id:appointment.id}})).reserved,0);
 assert.equal((await call('POST',path,driver,{...request,version:2})).status,200);
 const pass=(await call('GET',path,driver)).body.records[0];assert.ok(pass.token);assert.notEqual(pass.token,oldPass.token);assert.equal((await call('GET',path,outsider)).status,409);
 const proof=await call('POST',base+'/bookings/'+old.id+'/evidence',reviewer,{uploadId:randomUUID(),stage:'REUSE',contentType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF1kAAAAASUVORK5CYII='});assert.equal(proof.status,200);
 const inspect={version:3,action:'INSPECT',token:pass.token,completeKitSafe:true,evidenceAssetIds:[proof.body.id],reason:'Independent retained complete kit inspection fixture'};
 assert.equal((await call('POST',base+'/reuse/'+reuse.id,requester,inspect)).status,409,'original installer cannot independently clear reuse');
 const copies=await Promise.all([call('POST',base+'/reuse/'+reuse.id,reviewer,inspect),call('POST',base+'/reuse/'+reuse.id,reviewer,inspect)]);assert.deepEqual(copies.map(r=>r.status).sort(),[200,409]);
 assert.equal((await db.driveCostumeSlot.findUnique({where:{id:appointment.id}})).reserved,0);assert.equal((await db.driveCostumeStock.findUnique({where:{id:ownStock.id}})).available,2);assert.equal(await db.ledgerTransaction.count(),beforeLedger);
 // A retained CLOSED kit remains reusable; unsafe evidence blocks reuse until a fresh review clears it.
 const next=await ok('POST',path,driver,{...request,year:2028}),nextPass=(await ok('GET',path,driver)).records.find(r=>r.id===next.id);
 const unsafePhoto=await ok('POST',base+'/bookings/'+old.id+'/evidence',reviewer,{uploadId:randomUUID(),stage:'REUSE',contentType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF1kAAAAASUVORK5CYII='});
 await ok('POST',base+'/reuse/'+next.id,reviewer,{version:1,action:'REJECT_UNSAFE',token:nextPass.token,completeKitSafe:false,evidenceAssetIds:[unsafePhoto.id],reason:'Synthetic inspection identifies a repairable defect'});assert.equal((await db.driveCostumeBooking.findUnique({where:{id:old.id}})).reuseBlocked,true);
 await ok('POST',path,driver,{...request,year:2028,version:2});const repairPass=(await ok('GET',path,driver)).records.find(r=>r.id===next.id),repairPhoto=await ok('POST',base+'/bookings/'+old.id+'/evidence',reviewer,{uploadId:randomUUID(),stage:'REUSE',contentType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF1kAAAAASUVORK5CYII='});
 await ok('POST',base+'/reuse/'+next.id,reviewer,{version:3,action:'INSPECT',token:repairPass.token,completeKitSafe:true,evidenceAssetIds:[repairPhoto.id],reason:'Synthetic independent repaired kit inspection'});assert.equal((await db.driveCostumeBooking.findUnique({where:{id:old.id}})).reuseBlocked,false);assert.equal(await db.ledgerTransaction.count(),beforeLedger);

});
