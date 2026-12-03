import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as zod from 'zod';
async function setup({allow=true,failAudit=false}={}){
 const initial={key:'feature.demo',enabled:false,updatedAt:new Date('2026-10-29T00:00:00Z')};let state={flag:initial,logs:[]};let authCalls=0;const handlers=new Map();
 const db={$transaction:async work=>{const copy=structuredClone(state);const tx={featureFlag:{findUnique:async()=>copy.flag,updateMany:async({where,data})=>{if(where.updatedAt.getTime()!==copy.flag.updatedAt.getTime())return {count:0};copy.flag={...copy.flag,...data,updatedAt:new Date('2026-10-29T00:00:01Z')};return {count:1};},findUniqueOrThrow:async()=>copy.flag,upsert:async({update})=>{copy.flag={...copy.flag,...update};return copy.flag;}},auditLog:{create:async({data})=>{if(failAudit)throw new Error('Audit storage failed');copy.logs.push(data);return data;}}};const result=await work(tx);state=copy;return result;}};
 class AppError extends Error{constructor(code,message,status){super(message);this.code=code;this.status=status;}}
 const auth=async(request,permission)=>{authCalls++;assert.equal(permission,'admin.feature_flags');if(!allow)throw new AppError('FORBIDDEN','Denied',403);return {userId:'employee-1'};};
 const sources={'zod':zod,'@bazaara/db':{db,Prisma:{}},'../auth.js':{requireAuth:()=>{},resolveAuth:()=>{}},'../authorization.js':{requirePermission:auth},'../errors.js':{AppError},'../config.js':{env:{}},'../media/s3-signing.js':{presignObject:()=>{}}};
 const input=fs.readFileSync(new URL('../../../services/platform-api/src/platform/routes.ts',import.meta.url),'utf8');const code=ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const module=new vm.SourceTextModule(code);await module.link(async id=>{const value=sources[id];assert.ok(value,'Unexpected dependency '+id);return new vm.SyntheticModule(Object.keys(value),function(){for(const key of Object.keys(value))this.setExport(key,value[key]);});});await module.evaluate();const app={};for(const verb of ['get','post','patch','delete','put'])app[verb]=(path,...args)=>handlers.set(verb+':'+path,args.at(-1));await module.namespace.platformRoutes(app);
 return {handler:handlers.get('patch:/v1/platform/feature-flags/:key'),state:()=>state,authCalls:()=>authCalls};
}
const request=body=>({params:{key:'feature.demo'},body,id:'request-1',ip:'127.0.0.1'});
test('policy handler denies an unauthorized employee before touching the transaction',async()=>{const h=await setup({allow:false});await assert.rejects(h.handler(request({enabled:true})),e=>e.status===403);assert.equal(h.state().flag.enabled,false);assert.equal(h.state().logs.length,0);assert.equal(h.authCalls(),1);});
test('policy handler writes a concurrency-checked change and its actor/reason in the same transaction',async()=>{const h=await setup();await h.handler(request({enabled:true,reason:'Launch approval',expectedUpdatedAt:'2026-10-29T00:00:00.000Z'}));assert.equal(h.state().flag.enabled,true);assert.equal(h.state().logs.length,1);assert.equal(h.state().logs[0].actorUserId,'employee-1');assert.equal(h.state().logs[0].metadata.reason,'Launch approval');assert.equal(h.state().logs[0].metadata.previousEnabled,false);});
test('stale policy token produces conflict and no write or audit',async()=>{const h=await setup();await assert.rejects(h.handler(request({enabled:true,reason:'Launch approval',expectedUpdatedAt:'2026-10-28T00:00:00.000Z'})),e=>e.status===409);assert.equal(h.state().flag.enabled,false);assert.equal(h.state().logs.length,0);});
test('audit failure rolls back the policy change',async()=>{const h=await setup({failAudit:true});await assert.rejects(h.handler(request({enabled:true,reason:'Launch approval',expectedUpdatedAt:'2026-10-29T00:00:00.000Z'})),/Audit storage failed/);assert.equal(h.state().flag.enabled,false);assert.equal(h.state().logs.length,0);});
