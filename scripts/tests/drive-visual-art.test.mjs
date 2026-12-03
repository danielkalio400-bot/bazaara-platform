import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DRIVE_CELEBRATIONS,driveSeasonalLocalDate} from '../../packages/contracts/src/drive-seasonal.ts';
import {driveSeasonalArtwork,driveSeasonalArtworkURL} from '../../packages/contracts/src/drive-seasonal-art.ts';
import {GET} from '../../apps/bazid-web/app/api/drive-seasonal/route.ts';

test('all 24 artwork assets are unique bounded local SVGs with no executable or remote content',()=>{
 const hashes=new Set();
 for(const event of DRIVE_CELEBRATIONS){
  const svg=driveSeasonalArtwork(event);assert.ok(svg.length<6000);
  assert.match(svg,/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.doesNotMatch(svg,/<(?:script|foreignObject|image|use)\b|\bon\w+=|javascript:|href=/i);
  hashes.add(createHash('sha256').update(svg).digest('hex'));
  const url=driveSeasonalArtworkURL(event);assert.equal(decodeURIComponent(url.slice(24,-2)),svg);
  assert.match(driveSeasonalArtwork(event,true),/opacity=".10"/);
 }
 assert.equal(hashes.size,24);assert.equal(driveSeasonalArtwork('not-an-event'),'');assert.equal(driveSeasonalArtworkURL('bad'),'none');
});
test('Security branding is optional, fetches no credentials and rejects invalid/withdrawn replies',async t=>{
 const old=process.env.API_BASE_URL;process.env.API_BASE_URL='https://api.example.invalid';
 t.after(()=>{if(old===undefined)delete process.env.API_BASE_URL;else process.env.API_BASE_URL=old;});
 let calls=0;
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  calls++;assert.equal(options.credentials,undefined);assert.equal(options.headers,undefined);assert.equal(options.redirect,'error');
  return Response.json({release:{id:'unapproved',event:'halloween',state:'WITHDRAWN'}});
 });
 assert.deepEqual(await(await GET()).json(),{release:null});assert.equal(calls,1);
 process.env.API_BASE_URL='https://user:secret@example.invalid';
 assert.deepEqual(await(await GET()).json(),{release:null});assert.equal(calls,1);
});
test('Security branding failure keeps security independently available',async t=>{
 const old=process.env.API_BASE_URL;process.env.API_BASE_URL='https://api.example.invalid';
 t.after(()=>{if(old===undefined)delete process.env.API_BASE_URL;else process.env.API_BASE_URL=old;});
 t.mock.method(globalThis,'fetch',async()=>{throw Error('Offline');});
 const response=await GET();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.deepEqual(await response.json(),{release:null});
});
test('Security accepts a current approved regional release without sharing authentication',async t=>{
 const old=process.env.API_BASE_URL;process.env.API_BASE_URL='https://api.example.invalid';
 t.after(()=>{if(old===undefined)delete process.env.API_BASE_URL;else process.env.API_BASE_URL=old;});
 const release={id:'reviewed-release',event:'halloween',market:'NG',version:1,priority:0,state:'APPROVED',localDate:driveSeasonalLocalDate(new Date(),'NG')};
 t.mock.method(globalThis,'fetch',async()=>Response.json({release}));
 assert.deepEqual(await(await GET()).json(),{release});
});

test('all 24 header compositions are distinct, local and bounded',async()=>{
 const {driveSeasonalSurfaceArtwork,driveSeasonalSurfaceURL}=await import('../../packages/contracts/src/drive-seasonal-art.ts');const hashes=new Set();
 for(const event of DRIVE_CELEBRATIONS){const svg=driveSeasonalSurfaceArtwork(event);assert.ok(svg.length<8000);assert.doesNotMatch(svg,/<(?:script|foreignObject|image|use)\b|\bon\w+=|javascript:|href=/i);hashes.add(createHash('sha256').update(svg).digest('hex'));assert.ok(driveSeasonalSurfaceURL(event).startsWith('url("data:image/svg+xml,'));}assert.equal(hashes.size,24);assert.equal(driveSeasonalSurfaceArtwork('invalid'),'');
});
test('accessible action colours meet contrast for every event',async()=>{
 const {DRIVE_SEASONAL_DESIGN}=await import('../../packages/contracts/src/drive-seasonal-design.ts');const lum=hex=>{const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};for(const event of DRIVE_CELEBRATIONS){const d=DRIVE_SEASONAL_DESIGN[event],a=lum(d.accent),b=lum(d.onAccent);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,event);}
});
