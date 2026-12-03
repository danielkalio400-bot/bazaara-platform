import assert from 'node:assert/strict';
import test from 'node:test';
import {chooseSheetSnap,resistSheetHeight,stepSheetSpring} from '../../packages/drive-ui/src/sheet-spring.ts';
test('panel velocity selects bounded collapsed, half and full snap heights',()=>{
 assert.equal(chooseSheetSnap(25,0,24,92),24);
 assert.equal(chooseSheetSnap(58,0,24,92),58);
 assert.equal(chooseSheetSnap(40,240,24,92),58);
 assert.equal(chooseSheetSnap(75,240,24,92),92);
 assert.equal(chooseSheetSnap(40,-240,24,92),24);
 assert.equal(resistSheetHeight(14,24,92),22.4);
 assert.equal(resistSheetHeight(102,24,92),93.6);
});
test('spring converges with carried velocity at phone refresh rates and long-frame bounds',()=>{
 for(const dt of [1/30,1/60,1/120,.5])for(const velocity of [-240,0,240]){
  let state={position:30,velocity,done:false};let n=0;
  for(;n<2000&&!state.done;n++)state=stepSheetSpring(state.position,state.velocity,92,dt);
  assert.ok(state.done);assert.equal(state.position,92);assert.equal(state.velocity,0);assert.ok(n<2000);
 }
});
