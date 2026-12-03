import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
function root(){return path.resolve(process.env.DATA_DIR||'.data')}
function safeUser(v){return crypto.createHash('sha256').update(String(v)).digest('hex')}
async function read(user){const dir=root();await fs.mkdir(dir,{recursive:true,mode:0o700});const file=path.join(dir,safeUser(user)+'.json');try{return JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e?.code==='ENOENT')return [];throw e}}
async function write(user,items){const dir=root();await fs.mkdir(dir,{recursive:true,mode:0o700});const file=path.join(dir,safeUser(user)+'.json');const tmp=file+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(items,null,2),{encoding:'utf8',mode:0o600});await fs.rename(tmp,file)}
export async function list(user){return (await read(user)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))}
const locks=new Map();
async function serialized(user,fn){const previous=locks.get(user)||Promise.resolve();const next=previous.catch(()=>{}).then(fn);locks.set(user,next);try{return await next;}finally{if(locks.get(user)===next)locks.delete(user);}}
export async function create(user,input){return serialized(user,async()=>{
 const title=typeof input?.title==='string'?input.title.trim():'';
 const body=typeof input?.body==='string'?input.body:'';
 if(!title||title.length>120||body.length>9000)throw Object.assign(new Error('Provide a title up to 120 characters and body up to 9,000 characters.'),{status:400});
 const items=await read(user);
 if(items.length>=200)throw Object.assign(new Error('Library limit reached. Remove an entry before saving.'),{status:409});
 const item={id:crypto.randomUUID(),title,body,createdAt:new Date().toISOString()};
 items.push(item);await write(user,items);return item;
});}
export async function remove(user,id){return serialized(user,async()=>{const items=await read(user);const next=items.filter(x=>x.id!==id);if(next.length===items.length)return false;await write(user,next);return true});}

export async function ready(){try{await fs.mkdir(root(),{recursive:true,mode:0o700});await fs.access(root(),constants.W_OK);return true;}catch{return false;}}
