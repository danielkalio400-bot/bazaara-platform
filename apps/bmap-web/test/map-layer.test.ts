import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizedViewport,applyPublishedLayer} from '../lib/map-layer';

const layer={id:'fixture',name:'Fixture raster',kind:'satellite',available:true,url:'https://fixture.invalid/{z}/{x}/{y}.png'};
class RendererFixture {
  listeners=new Map<string,Set<(event?:unknown)=>void>>();sources=new Map();layers=new Map();sourceLoaded=false;tilesLoaded=false;styleLoaded=true;terrain:unknown=null;style:unknown={version:8,sources:{},layers:[]};
  on(name:string,fn:(event?:unknown)=>void){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name)!.add(fn);}
  off(name:string,fn:(event?:unknown)=>void){this.listeners.get(name)?.delete(fn);}
  emit(name:string,event?:unknown){for(const fn of [...this.listeners.get(name)||[]])fn(event);}
  getSource(id:string){return this.sources.get(id);}addSource(id:string,value:unknown){this.sources.set(id,value);}removeSource(id:string){this.sources.delete(id);}
  getLayer(id:string){return this.layers.get(id);}addLayer(value:{id:string}){this.layers.set(value.id,value);}removeLayer(id:string){this.layers.delete(id);}
  getStyle(){return this.style;}setStyle(value:unknown){this.style=value;this.styleLoaded=false;}isStyleLoaded(){return this.styleLoaded;}
  isSourceLoaded(){return this.sourceLoaded;}areTilesLoaded(){return this.tilesLoaded;}getTerrain(){return this.terrain;}setTerrain(value:unknown){this.terrain=value;}
  activeListeners(){return [...this.listeners.values()].reduce((sum,set)=>sum+set.size,0);}
}
test('viewport longitudes normalize while preserving date-line regions and full-world views',()=>{
 assert.deepEqual(normalizedViewport([170,-20,190,20]),[170,-20,-170,20]);
 assert.deepEqual(normalizedViewport([530,-20,550,20]),[170,-20,-170,20]);
 assert.deepEqual(normalizedViewport([-220,-95,220,95]),[-180,-90,180,90]);
 assert.deepEqual(normalizedViewport([170,-20,-170,20]),[170,-20,-170,20]);
 assert.equal(normalizedViewport([0,30,20,20]),null);assert.equal(normalizedViewport([NaN,0,20,20]),null);
});
test('adding a raster does not report success until the renderer loads visible tiles',async()=>{
 const map=new RendererFixture(),controller=new AbortController();let settled=false;
 const pending=applyPublishedLayer(map,layer,controller.signal).then(()=>{settled=true;});
 await new Promise(resolve=>setTimeout(resolve,5));assert.equal(settled,false);
 map.sourceLoaded=true;map.emit('sourcedata');assert.equal(settled,false);
 map.tilesLoaded=true;map.emit('idle');await pending;
 assert.equal(settled,true);assert.equal(map.activeListeners(),0);assert.ok(map.getSource('published-fixture'));
});
test('renderer source failure rolls back partial layers and removes listeners',async()=>{
 const map=new RendererFixture(),pending=applyPublishedLayer(map,layer,new AbortController().signal);
 map.emit('error',{sourceId:'other'});assert.ok(map.getSource('published-fixture'));
 map.emit('error',{sourceId:'published-fixture'});await assert.rejects(pending,/could not load/);
 assert.equal(map.getSource('published-fixture'),undefined);assert.equal(map.activeListeners(),0);
});
test('terrain cancellation restores the previous terrain and style timeout restores the previous style',async()=>{
 const map=new RendererFixture(),terrain={source:'previous'};map.terrain=terrain;
 const controller=new AbortController(),pending=applyPublishedLayer(map,{...layer,kind:'terrain',encoding:'terrarium'},controller.signal);
 controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(map.terrain,terrain);assert.equal(map.activeListeners(),0);
 const original=map.style;
 await assert.rejects(applyPublishedLayer(map,{...layer,kind:'style'},new AbortController().signal,5),/did not finish loading/);
 assert.equal(map.style,original);assert.equal(map.activeListeners(),0);
});
