import test from 'node:test';
import assert from 'node:assert/strict';
import {driveRegionalInstant} from '../../packages/contracts/src/drive-regional-time.ts';
test('Operations schedules use market wall time independently of browser timezone',()=>{
 assert.equal(driveRegionalInstant('2026-01-01T00:00','NG'),'2025-12-31T23:00:00.000Z');
 assert.equal(driveRegionalInstant('2026-01-01T00:00','GH'),'2026-01-01T00:00:00.000Z');
 assert.equal(driveRegionalInstant('2026-10-31T18:00','NG'),'2026-10-31T17:00:00.000Z');
 for(const date of ['2026-02-30T12:00','2026-13-01T10:00','2026-10-01T24:00','2026-10-01T10:65','12/12/2026'])assert.throws(()=>driveRegionalInstant(date,'NG'));
});
