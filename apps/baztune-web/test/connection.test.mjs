import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaOrigin,mediaState} from '../../../packages/media-bridge/protocol.mjs';
test('Auto address trust is exact, including port',()=>{
 assert.notEqual(mediaOrigin('http://localhost:3056'),mediaOrigin('http://localhost:3057'));
 assert.notEqual(mediaOrigin('https://auto.example'),mediaOrigin('https://auto.example.evil.test'));
 assert.equal(mediaOrigin('https://auto.example@evil.test'),'');
});
test('invalid metadata cannot become a playable connected session',()=>{
 assert.equal(mediaState(null),null);assert.equal(mediaState({id:'t1'}),null);
 assert.equal(mediaState({id:'t1',title:'Original',artist:'BTune',playing:true,elapsed:0,duration:120,volume:0})?.volume,0);
});
