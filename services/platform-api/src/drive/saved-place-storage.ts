import {createCipheriv,createDecipheriv,createHmac,hkdfSync,randomBytes} from 'node:crypto';
import {z} from 'zod';
import type {Prisma} from '@bazaara/db';
import {env} from '../config.js';
import {AppError} from '../errors.js';
export const savedPlaceSchema=z.object({name:z.string().trim().min(1).max(60),label:z.string().trim().min(2).max(240),latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict();
const storageSchema=savedPlaceSchema.extend({name:z.string().min(1).max(60),label:z.string().min(2).max(240)});
export type SavedPlaceValue=z.infer<typeof savedPlaceSchema>;
type StoredPlace=SavedPlaceValue&{id:string;userId:string;encryptedData:string|null};
type Store=Pick<Prisma.TransactionClient,'driveSavedPlace'>;
export function savedPlaceKey(){
 const secret=process.env.DRIVE_SAVED_PLACES_KEY||process.env.DRIVE_PRIVATE_MEDIA_KEY||env.DRIVE_PIN_ENCRYPTION_KEY;
 if(!secret||secret.length<32)throw new AppError('CONFIGURATION_REQUIRED','Restore the persistent Drive saved-place encryption key before accessing saved addresses.',503);
 return Buffer.from(hkdfSync('sha256',secret,'bazaara-drive-saved-places-v1','authenticated-storage',32));
}
export function sealSavedPlace(id:string,userId:string,value:SavedPlaceValue,key:Buffer){
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(Buffer.from(JSON.stringify(['drive-saved-place-v1',userId,id])));
 const sealed=Buffer.concat([nonce,cipher.update(JSON.stringify(storageSchema.parse(value)),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
 return {name:'sealed:'+createHmac('sha256',Buffer.from(hkdfSync('sha256',key,'bazaara-saved-place-name-v1','blind-index',32))).update(JSON.stringify(['saved-place-name-v1',userId,value.name])).digest('hex'),label:'',latitude:0,longitude:0,encryptedData:'BSP1:'+sealed};
}
export function openSavedPlace(row:StoredPlace,key:Buffer):SavedPlaceValue{
 if(!row.encryptedData)return storageSchema.parse({name:row.name,label:row.label,latitude:row.latitude,longitude:row.longitude});
 try{
  if(!row.encryptedData.startsWith('BSP1:'))throw Error();const packed=Buffer.from(row.encryptedData.slice(5),'base64');if(packed.length<29)throw Error();
  const decipher=createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));decipher.setAAD(Buffer.from(JSON.stringify(['drive-saved-place-v1',row.userId,row.id])));decipher.setAuthTag(packed.subarray(-16));
  return storageSchema.parse(JSON.parse(Buffer.concat([decipher.update(packed.subarray(12,-16)),decipher.final()]).toString('utf8')));
 }catch{throw new AppError('STORAGE_UNAVAILABLE','Saved addresses could not be unlocked. Restore the original persistent encryption key or the protected backup; do not replace the saved records.',503);}
}
// Run inside the existing serializable transaction. Legacy conversion does not
// change the user's place ID or semantic revision and never logs address data.
export async function readSavedPlaces(tx:Store,userId:string){
 const key=savedPlaceKey(),rows=await tx.driveSavedPlace.findMany({where:{userId},orderBy:{id:'asc'}}),places=[];
 for(const row of rows){const value=openSavedPlace(row,key);if(!row.encryptedData)await tx.driveSavedPlace.update({where:{id:row.id},data:sealSavedPlace(row.id,userId,value,key)});places.push({id:row.id,...value});}
 return places.sort((a,b)=>a.name.localeCompare(b.name));
}
