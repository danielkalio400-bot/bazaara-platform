import assert from 'node:assert/strict';
import test from 'node:test';
import { driveSeasonalPresentation } from '@bazaara/contracts';
import { activeDriveSeasonalRelease, DRIVE_CELEBRATIONS, driveCelebrationDate, driveSeasonalLocalDate, type DriveSeasonalRelease } from '@bazaara/contracts';

test('the 24 calendar entries resolve against reviewed annual dates', () => {
  const dates = ['01-01','02-14','03-08','05-10','04-01','03-29','04-03','04-05','04-06','05-01','05-25','05-27',
    '06-21','06-12','07-30','08-12','10-01','10-05','10-31','12-24','12-25','12-26','12-31','09-30'];
  assert.equal(new Set(DRIVE_CELEBRATIONS).size, 24);
  assert.deepEqual(DRIVE_CELEBRATIONS.map(event => driveCelebrationDate(event, 'NG', 2026, {
    mothersDay: '2026-05-10', easterSunday: '2026-04-05', christmasDay: '2026-12-25',
  })), dates.map(date => '2026-' + date));
  assert.equal(driveCelebrationDate('fathers-day', 'GH', 2026), null);
  assert.equal(driveCelebrationDate('mothers-day', 'GH', 2026, { mothersDay: '2026-02-30' }), null);
  assert.equal(driveCelebrationDate('good-friday', 'NG', 2026), '2026-04-03');
  assert.equal(driveCelebrationDate('easter-sunday', 'NG', 2026, { easterSunday: '2026-04-04' }), null);
});

test('market midnight, precedence, withdrawal and suspension select the correct release', () => {
  const base: DriveSeasonalRelease = {
    id: 'driver', version: 1, event: 'drivers-day', market: 'NG', localDate: '2026-09-30', priority: 10, state: 'APPROVED',
  };
  const midnight = new Date('2026-09-29T23:00:00Z');
  assert.equal(driveSeasonalLocalDate(midnight, 'NG'), '2026-09-30');
  assert.equal(driveSeasonalLocalDate(midnight, 'GH'), '2026-09-29');
  assert.equal(activeDriveSeasonalRelease([base], 'NG', new Date(+midnight - 1), false), null);
  assert.equal(activeDriveSeasonalRelease([base], 'NG', midnight, false), base);
  assert.equal(activeDriveSeasonalRelease([base], 'NG', new Date(+midnight + 86400000), false), null);
  assert.equal(activeDriveSeasonalRelease([base], 'GH', midnight, false), null);
  assert.equal(activeDriveSeasonalRelease([base], 'NG', midnight, true), null);
  const lower = { ...base, id: 'lower', priority: 2 };
  assert.equal(activeDriveSeasonalRelease([lower, base], 'NG', midnight, false), base);
  assert.equal(activeDriveSeasonalRelease([base, { ...base, version: 2, state: 'WITHDRAWN' }, lower], 'NG', midnight, false), lower);
  const gh = { ...base, market: 'GH' as const };
  assert.equal(activeDriveSeasonalRelease([gh], 'GH', midnight, false), null);
  assert.equal(activeDriveSeasonalRelease([gh], 'GH', new Date('2026-09-30T00:00:00Z'), false), gh);
  assert.equal(driveSeasonalPresentation(base, midnight)?.label, 'Bazaara Drivers’ Day');
  assert.equal(driveSeasonalPresentation(base, midnight)?.expiresAt, +midnight + 86_400_000);
  assert.equal(driveSeasonalPresentation(base, new Date(+midnight + 86_400_000)), null);
  assert.equal(driveSeasonalPresentation({ ...base, version: 0 }, midnight), null);
  assert.equal(driveSeasonalPresentation({ ...base, state: 'WITHDRAWN' }, midnight), null);
});
