import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const writers=new Map();
function root(){return path.resolve(process.env.DATA_DIR||'.data');}
function safeUser(value){if(typeof value!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value)||value==='local-dev')throw Object.assign(Error('A verified account subject is required.'),{status:401});return value;}
async function read(user){const directory=root();await fs.mkdir(directory,{recursive:true});const file=path.join(directory,safeUser(user)+'.json');try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(error){if(error?.code==='ENOENT')return [];throw error;}}
async function write(user,items){
 const directory=root();await fs.mkdir(directory,{recursive:true});const file=path.join(directory,safeUser(user)+'.json'),temporary=file+'.'+crypto.randomUUID()+'.tmp';
 try{await fs.writeFile(temporary,JSON.stringify(items,null,2),'utf8');await fs.rename(temporary,file);}finally{await fs.rm(temporary,{force:true});}
}
function transaction(user,change){
 const key=path.join(root(),safeUser(user));
 const previous=writers.get(key)||Promise.resolve(),current=previous.catch(()=>{}).then(change);
 writers.set(key,current);
 return current.finally(()=>{if(writers.get(key)===current)writers.delete(key);});
}
export async function list(user){safeUser(user);return (await read(user)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));}
export async function create(user,input){
 safeUser(user);
 if(typeof input?.title!=='string'||!input.title.trim()||input.title.length>120||/[\u0000-\u001f\u007f]/u.test(input.title)||typeof input?.body!=='string'||input.body.length>4000)throw Object.assign(Error('Use a title of at most 120 characters and notes of at most 4000 characters.'),{status:400});
 return transaction(user,async()=>{
  const items=await read(user);if(items.length>=300)throw Object.assign(Error('Saved scan limit reached.'),{status:409});
  const item={id:crypto.randomUUID(),title:input.title.trim(),body:input.body.trim(),createdAt:new Date().toISOString()};items.push(item);await write(user,items);return item;
 });
}
export async function remove(user,id){return transaction(user,async()=>{const items=await read(user),next=items.filter(item=>item.id!==id);if(next.length===items.length)return false;await write(user,next);return true;});}
