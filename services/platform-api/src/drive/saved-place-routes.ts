import {createHash,randomUUID} from 'node:crypto';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requireAuth} from '../auth.js';
import {AppError} from '../errors.js';
import {driveTransaction} from './transactions.js';
import {savedPlaceSchema,readSavedPlaces,sealSavedPlace,savedPlaceKey,type SavedPlaceValue} from './saved-place-storage.js';
export {savedPlaceSchema} from './saved-place-storage.js';
const idSchema=z.object({id:z.string().min(1).max(100)}).strict();
function revision(place:SavedPlaceValue){return createHash('sha256').update(JSON.stringify([place.name,place.label,place.latitude,place.longitude])).digest('hex');}
function serialize(place:SavedPlaceValue&{id:string}){return{...place,revision:revision(place)};}
const identical=(a:SavedPlaceValue,b:SavedPlaceValue)=>a.name===b.name&&a.label===b.label&&a.latitude===b.latitude&&a.longitude===b.longitude;
export async function driveSavedPlaceRoutes(app:FastifyInstance){
 app.get('/v1/drive/saved-places',async(request,reply)=>{const auth=await requireAuth(request);reply.header('Cache-Control','private, no-store');return{places:(await driveTransaction(tx=>readSavedPlaces(tx,auth.userId))).map(serialize)};});
 app.post('/v1/drive/saved-places',async(request,reply)=>{
  const auth=await requireAuth(request),input=savedPlaceSchema.parse(request.body);
  const place=await driveTransaction(async tx=>{
   const places=await readSavedPlaces(tx,auth.userId),existing=places.find(p=>p.name===input.name);
   if(existing){if(identical(existing,input))return existing;throw new AppError('CONFLICT','A place with this name is already saved. Edit it or choose a different name.',409);}
   if(places.length>=30)throw new AppError('CONFLICT','You can save up to 30 places.',409);
   const id=randomUUID();await tx.driveSavedPlace.create({data:{id,userId:auth.userId,...sealSavedPlace(id,auth.userId,input,savedPlaceKey())}});return{id,...input};
  });reply.header('Cache-Control','private, no-store');return reply.code(201).send({place:serialize(place)});
 });
 app.patch('/v1/drive/saved-places/:id',async(request,reply)=>{
  const auth=await requireAuth(request),{id}=idSchema.parse(request.params),{expectedRevision,...input}=savedPlaceSchema.extend({expectedRevision:z.string().regex(/^[a-f0-9]{64}$/)}).parse(request.body);
  reply.header('Cache-Control','private, no-store');return driveTransaction(async tx=>{
   const places=await readSavedPlaces(tx,auth.userId),existing=places.find(p=>p.id===id);if(!existing)throw new AppError('NOT_FOUND','Saved place not found.',404);
   if(places.some(p=>p.id!==id&&p.name===input.name))throw new AppError('CONFLICT','A place with this name is already saved.',409);
   // Lost-response retries succeed, but a stale edit never overwrites a newer one.
   if(identical(existing,input))return{place:serialize(existing)};
   if(revision(existing)!==expectedRevision)throw new AppError('CONFLICT','This place changed on another device. Go back, refresh and edit again.',409);
   await tx.driveSavedPlace.update({where:{id},data:sealSavedPlace(id,auth.userId,input,savedPlaceKey())});return{place:serialize({id,...input})};
  });
 });
 app.delete('/v1/drive/saved-places/:id',async(request,reply)=>{const auth=await requireAuth(request),{id}=idSchema.parse(request.params);if(!(await db.driveSavedPlace.deleteMany({where:{id,userId:auth.userId}})).count)throw new AppError('NOT_FOUND','Saved place not found.',404);reply.header('Cache-Control','private, no-store');return{deleted:true};});
}
