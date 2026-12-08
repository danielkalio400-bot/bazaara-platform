import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleMotion} from '../../packages/drive-ui/src/vehicle-motion.ts';

const epoch = Date.parse('2026-12-06T10:00:00Z');
const fix = (latitude, longitude, seconds) => ({
  label: 'Test position',
  latitude,
  longitude,
  recordedAt: new Date(epoch + seconds * 1000).toISOString(),
});

function setup(t) {
  t.mock.method(Date, 'now', () => epoch + 10_000);
  let callbacks = new Map();
  let sequence = 0;
  globalThis.requestAnimationFrame = callback => {
    const id = ++sequence;
    callbacks.set(id, callback);
    return id;
  };
  globalThis.cancelAnimationFrame = id => callbacks.delete(id);
  t.after(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; });
  const poses = [];
  let reduced = false;
  const motion = createVehicleMotion(pose=>poses.push(pose),()=>reduced);
  return {
    ...motion, poses, pending:()=>callbacks.size, reduce:()=>{reduced=true;},
    frame(ms) {
      const queued = [...callbacks.values()];
      callbacks = new Map();
      const time = performance.now() + ms;
      for(const callback of queued)callback(time);
    },
  };
}

test('the assigned marker glides between two fixes and stops at the last known position', t => {
  const motion = setup(t);
  const initial = fix(4.80, 7.02, 0);
  const target = fix(4.8005, 7.02, 4);
  motion.update(initial);
  motion.update(target);
  assert.equal(motion.poses.length, 1);
  motion.frame(250);
  assert.ok(motion.poses.at(-1).latitude > initial.latitude);
  assert.ok(motion.poses.at(-1).latitude < target.latitude);
  motion.frame(750);
  assert.deepEqual(motion.poses.at(-1),{...target,heading:0});
  assert.equal(motion.pending(),0);
  motion.update(initial);
  assert.equal(motion.poses.at(-1).latitude,target.latitude);
});

test('reduced motion, long gaps and discontinuities snap to confirmed fixes', t => {
  const motion = setup(t);
  motion.update(fix(4.80,7.02,-17));
  motion.update(fix(4.8003,7.02,0));
  assert.equal(motion.pending(),0);
  motion.update(fix(4.83,7.02,1));
  assert.equal(motion.poses.at(-1).latitude,4.83);
  motion.update(fix(4.8303,7.02,2));
  assert.equal(motion.pending(),1);
  motion.reduce();
  motion.frame(100);
  assert.equal(motion.poses.at(-1).latitude,4.8303);
  assert.equal(motion.pending(),0);
});

test('a fresh update interrupts old frames and removing the marker cancels rendering', t => {
  const motion=setup(t);
  motion.update(fix(4.80,7.02,0));
  motion.update(fix(4.8003,7.02,3));
  motion.frame(200);
  const visible=motion.poses.at(-1).latitude;
  motion.update(fix(4.8005,7.02,4));
  assert.equal(motion.pending(),1);
  assert.equal(motion.poses.at(-1).latitude,visible);
  motion.stop();
  motion.frame(1000);
  assert.equal(motion.poses.at(-1).latitude,visible);
  assert.equal(motion.pending(),0);
});
