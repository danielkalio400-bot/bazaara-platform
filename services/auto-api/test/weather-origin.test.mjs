import test from 'node:test';
import assert from 'node:assert/strict';
import {AutoStore} from '../src/store.mjs';
import {createEcosystem} from '../src/ecosystem.mjs';
test('Weather public Origin remains independent of its internal loopback address',async()=>{
 for(const override of ['', 'https://weather.example']){
  const store=new AutoStore(':memory:');
  try{
   const api=createEcosystem({store,env:{WEATHER_APP_ORIGIN:'http://127.0.0.1:3079',...(override?{WEATHER_REQUEST_ORIGIN:override}:{})},fetcher:async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:3079/api/journey');assert.equal(options.headers.origin,override||'http://localhost:3079');assert.equal(options.headers.cookie,undefined);
    const {points}=JSON.parse(options.body);return Response.json({points:points.map(p=>({...p,available:false,error:'Fixture outage'})),notice:'No fabricated forecast.'});
   }});
   api.update('alice',{revision:0,scopes:['weather.route']});const at=new Date().toISOString();const out=await api.weather('alice',{points:[{name:'Start',lat:4.8,lon:7,at},{name:'End',lat:5.1,lon:7.1,at}]});assert.equal(out.points[0].available,false);
  }finally{store.close();}
 }
});
