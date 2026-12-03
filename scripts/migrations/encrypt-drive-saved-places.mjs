// Invoke with node --import tsx after deploying the additive schema and backing up
// the database. Dry-run by default; --apply converts legacy rows in transactions.
import {db} from '../../packages/db/src/index.ts';
import {savedPlaceKey,readSavedPlaces} from '../../services/platform-api/src/drive/saved-place-storage.ts';
import {driveTransaction} from '../../services/platform-api/src/drive/transactions.ts';
const args=process.argv.slice(2);if(args.some(arg=>arg!=='--apply'))throw Error('Only --apply is supported. With no arguments this is read-only.');
try{
 const legacyBefore=await db.driveSavedPlace.count({where:{encryptedData:null}});
 if(!args.includes('--apply')){console.log(JSON.stringify({mode:'DRY_RUN',legacyRecords:legacyBefore,changed:0}));}
 else{
  savedPlaceKey();let users=0,cursor='';
  for(;;){const batch=await db.driveSavedPlace.findMany({where:{encryptedData:null,userId:{gt:cursor}},select:{userId:true},distinct:['userId'],orderBy:{userId:'asc'},take:100});if(!batch.length)break;
   for(const row of batch){await driveTransaction(tx=>readSavedPlaces(tx,row.userId));users++;cursor=row.userId;}
  }
  console.log(JSON.stringify({mode:'APPLY',processedAccounts:users,legacyBefore,legacyRemaining:await db.driveSavedPlace.count({where:{encryptedData:null}})}));
 }
}finally{await db.$disconnect();}
