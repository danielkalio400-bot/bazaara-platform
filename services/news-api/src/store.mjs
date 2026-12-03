import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const queues=new Map();
function root(){return path.resolve(process.env.DATA_DIR||'.data');}
function safeUser(value){if(typeof value!=='string'||value.length>96||!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(value))throw Object.assign(Error('valid user identity is required'),{status:400});return value;}
async function serialized(user,fn){const key=root()+'/'+safeUser(user),previous=queues.get(key)||Promise.resolve();const task=previous.catch(()=>{}).then(fn);queues.set(key,task);try{return await task;}finally{if(queues.get(key)===task)queues.delete(key);}}
async function read(user){const dir=root();await fs.mkdir(dir,{recursive:true});const file=path.join(dir,safeUser(user)+'.json');try{const value=JSON.parse(await fs.readFile(file,'utf8'));if(!Array.isArray(value))throw Error('invalid stored data');return value;}catch(error){if(error?.code==='ENOENT')return [];throw error;}}
async function write(user,items){const dir=root();await fs.mkdir(dir,{recursive:true});const file=path.join(dir,safeUser(user)+'.json'),tmp=file+'.'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(items,null,2),'utf8');await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}}
export async function ready(){try{await fs.mkdir(root(),{recursive:true});await fs.access(root(),fs.constants.R_OK|fs.constants.W_OK);return true;}catch{return false;}}
export async function list(user){return serialized(user,async()=>(await read(user)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))));}
export async function create(user,input){return serialized(user,async()=>{const items=await read(user);if(items.length>=200)throw Object.assign(Error('news library has reached its local limit'),{status:409});if(typeof input?.title!=='string'||!input.title.trim()||input.title.length>120||typeof input.body!=='string'||input.body.length>4000)throw Object.assign(Error('title and body must be text within the supported limits'),{status:400});const item={id:crypto.randomUUID(),title:input.title.trim(),body:input.body.trim(),createdAt:new Date().toISOString()};items.push(item);await write(user,items);return item;});}
export async function remove(user,id){return serialized(user,async()=>{const items=await read(user),next=items.filter(item=>item.id!==id);if(next.length===items.length)return false;await write(user,next);return true;});}
