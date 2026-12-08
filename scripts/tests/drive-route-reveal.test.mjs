import assert from 'node:assert/strict';
import test from 'node:test';
import {revealRoute} from '../../packages/drive-ui/src/route-reveal.ts';

test('route reveal uses only route segments, settles on the full route and stops when cancelled', t=>{
  let callback;
  let reduced=false;
  Object.assign(globalThis,{
    document:{visibilityState:'visible',documentElement:{dataset:{}}},
    window:{matchMedia:()=>({matches:reduced})},
    requestAnimationFrame:next=>{callback=next;return 1;},
    cancelAnimationFrame:()=>{callback=undefined;},
  });
  t.after(()=>{for(const key of ['document','window','requestAnimationFrame','cancelAnimationFrame'])delete globalThis[key];});
  const map={clientWidth:400,clientHeight:600,closest:()=>null};
  const coordinates=Array.from({length:12},(_,index)=>[7+index/1000,4.8]);
  const frames=[];
  const draw=value=>frames.push(value);

  revealRoute(map,coordinates,draw);
  assert.deepEqual(frames[0],coordinates.slice(0,2));
  callback(performance.now()+175);
  assert.ok(frames.at(-1).length>2&&frames.at(-1).length<coordinates.length);
  assert.deepEqual(frames.at(-1),coordinates.slice(0,frames.at(-1).length));
  reduced=true;
  callback(performance.now()+240);
  assert.deepEqual(frames.at(-1),coordinates);

  const before=frames.length;
  revealRoute(map,coordinates,draw);
  assert.deepEqual(frames.slice(before),[coordinates]);

  reduced=false;
  const stop=revealRoute(map,coordinates,draw);
  assert.equal(typeof callback,'function');
  stop();
  assert.equal(callback,undefined);
});
