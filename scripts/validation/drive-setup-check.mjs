import {createRequire} from 'node:module';
if(Number(process.versions.node.split('.')[0])<22)throw Error('Use the project-supported Node.js 22 or newer.');
const mode=process.argv[2],url=new URL(process.env.DATABASE_URL||'');
if(!['postgres:','postgresql:'].includes(url.protocol)||!url.pathname.slice(1))throw Error('Configure a PostgreSQL DATABASE_URL in the root .env.');
if(mode==='target'){console.log(JSON.stringify({host:url.hostname,port:url.port||'5432',database:decodeURIComponent(url.pathname.slice(1))}));process.exit(0);}
if(!['models','tables'].includes(mode))throw Error('Use target, models or tables.');
const {createPrismaClient}=await import('../../packages/db/src/client.ts'),client=createPrismaClient();
const tables=['DrivePoolCompetition','DrivePoolEntry','DrivePoolMatch','DrivePoolShot','DrivePoolAppeal','DrivePoolAward','DriveCostumeSupplierSettlement','DriveCostumeSupplierAllocation','DriveCostumeReuse','DriveDriversDayProgramme','DriveDriversDayNomination','DriveDriversDayTravel','DriveSeasonalProgramme','DriveSeasonalRuntime','DriveCostumeSupplierCredit','DriveCostumeSupplierReturn','DriveDriverDuty','DriveDriverDutyEvent','DriveSavedPlace','DriveWebsiteRevision','DriveSeasonalSchedule','DriveSeasonalControl','DriveCostumeCentre','DriveCostumePackage','DriveCostumeStock','DriveCostumeSlot','DriveCostumeBooking','DriveCostumePurchase','DriveCostumePurchaseReceipt','DriveCostumePurchaseDiscrepancy','DriveCostumeFitment','DriveCostumeTransfer','DriveCostumeReturn','DriveCostumeQuarantine','DriveCampaign','DriveCampaignDelivery','DriveCampaignInteraction','DriveSeasonalAudio'];
tables.push('DriveRecognitionProgramme','DriveRecognitionNomination');
try{
 const missing=tables.map(name=>name[0].toLowerCase()+name.slice(1)).filter(name=>typeof client[name]?.findMany!=='function');
 if(missing.length)throw Error('Missing generated models: '+missing.join(', ')+'. Stop the API, then run node infrastructure/database/db-command.mjs generate.');
 try{const qr=createRequire(new URL('../../packages/drive-ui/package.json',import.meta.url))('qrcode');if(typeof qr.toDataURL!=='function')throw Error();}
 catch{throw Error('Install the declared QR dependency: npm install --ignore-scripts --include=dev --workspace=@bazaara/drive-ui');}
 if(mode==='models')console.log('Generated Drive models and QR dependency: OK');
 else{
  // Parameterized names cannot change this read-only query into a migration.
  const rows=await client.$queryRaw`SELECT name, to_regclass(format('%I.%I',current_schema(),name))::text AS relation FROM unnest(${tables}::text[]) AS name`;
  const absent=rows.filter(row=>!row.relation).map(row=>row.name);
  if(absent.length)throw Error('Missing database tables: '+absent.join(', ')+'. Apply the existing migrations after backing up the database.');
  const columns={DrivePoolMatch:['reviewRequestedBy','reviewReason','reviewApprovedBy'],DriveCostumePackage:['catalogue','requiresVehicleFitment'],DriveCostumeStock:['minimumAvailable'],DriveCostumeBooking:['reuseBlocked','catalogueSnapshot','fitmentSnapshot'],DriveCampaign:['deliveryPolicy'],DriveSeasonalAudio:['playbackPolicy'],DriveCostumeSupplierCredit:['purchaseId','amountMinor','status','version','reviewedBy'],DriveCostumeSupplierReturn:['discrepancyId','quantity','status','version','supplierReceiptReference'],DriveDriverDuty:['workedMs','onlineSince','offlineSince','pauseRequested','policyId','version'],DriveSavedPlace:['encryptedData'],DriveCostumePurchase:['receivedQuantity','reviewedInvoiceMinor'],DriveCostumeFitment:['status','version','market','approvedBy'],DriveCostumeTransfer:['receivedQuantity','quarantinedQuantity','missingQuantity','missingResolved'],DriveCostumeReturn:['previousBookingStatus','inventoryCredited','version'],DriveCostumeQuarantine:['sourceReference','reviewedBy','version']};
  const present=await client.$queryRaw`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=ANY(${Object.keys(columns)}::text[])`;
  const names=new Set(present.map(row=>row.table_name+'.'+row.column_name));
  const missingColumns=Object.entries(columns).flatMap(([table,fields])=>fields.filter(field=>!names.has(table+'.'+field)).map(field=>table+'.'+field));
  if(missingColumns.length)throw Error('Missing database columns: '+missingColumns.join(', ')+'. Stop feature installation and apply the existing pending migrations after backing up the database.');
  console.log('Drive optional-feature database tables: OK');
 }
}finally{await client.$disconnect();}
