import test from 'node:test';
import assert from 'node:assert/strict';
import {assertParcelOfferEligible as check} from './offer-eligibility.js';
const booking = {status: 'CONFIRMED', fundingStatus: 'FUNDED', assignedCourierUserId: null, scheduledFor: null};
test('accepts funded available jobs at the radius boundary', () => assert.doesNotThrow(() => check(booking, 5000, 5000)));
test('refuses unavailable, unfunded and already assigned jobs', () => {
  for (const value of [null, {...booking,status:'DELIVERED'}, {...booking,fundingStatus:'UNFUNDED'}, {...booking,assignedCourierUserId:'other'}]) assert.throws(() => check(value, 10, 5000));
});
test('refuses missing or out-of-range pickup coordinates', () => {
  for (const distance of [null, NaN, Infinity, 5001]) assert.throws(() => check(booking, distance, 5000));
});
test('refuses jobs scheduled beyond the offer window', () => assert.throws(() => check({...booking,scheduledFor:new Date(46*60_000)}, 10, 5000, 0)));
test('accepts jobs on the scheduled offer-window boundary', () => assert.doesNotThrow(() => check({...booking,scheduledFor:new Date(45*60_000)}, 10, 5000, 0)));
