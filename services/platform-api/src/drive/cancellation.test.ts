import test from 'node:test';
import assert from 'node:assert/strict';
import {cancellationReview,CANCELLATION_GRACE_MS,CANCELLATION_REASONS} from './cancellation.js';
const start=new Date('2026-11-01T09:00:00Z');
const ride={riderUserId:'rider',driverUserId:'driver',createdAt:start,acceptedAt:new Date(+start+5*60_000),quote:{totalMinor:500001n,currency:'NGN'},fareHold:{legacy:false}};
test('rider breaking fee changes at the exact ten-minute booking boundary',()=>{
  assert.equal(cancellationReview(ride,'rider',new Date(+start+CANCELLATION_GRACE_MS-1)).feeMinor,0);
  const review=cancellationReview(ride,'rider',new Date(+start+CANCELLATION_GRACE_MS));
  assert.equal(review.feeBps,2000);assert.equal(review.feeMinor,100000);assert.equal(review.riderReturnedMinor,400001);
});
test('driver ten-minute clock starts at acceptance independently of rider booking',()=>{
  assert.equal(cancellationReview(ride,'driver',new Date(+start+14*60_000)).feeMinor,0);
  const review=cancellationReview(ride,'driver',new Date(+start+15*60_000));
  assert.equal(review.feeMinor,100000);assert.equal(review.riderReturnedMinor,500001);assert.equal(review.driverAssessment,true);
});
test('pickup PIN is not the breaking-fee clock and legacy funds retain their terms',()=>{
  assert.equal(cancellationReview({...ride,pickupVerifiedAt:start} as typeof ride,'rider',new Date(+start+60_000)).feeMinor,0);
  assert.equal(cancellationReview({...ride,fareHold:{legacy:true}},'rider',new Date(+start+60*60_000)).feeMinor,0);
});
test('cancellation reasons are role-specific and no-show is not a cancellation shortcut',()=>{
  assert.equal(Object.keys(CANCELLATION_REASONS.RIDER).length,8);assert.equal(Object.keys(CANCELLATION_REASONS.DRIVER).length,8);
  assert.ok(!Object.keys(CANCELLATION_REASONS.DRIVER).includes('NO_SHOW'));
  assert.throws(()=>cancellationReview(ride,'another-account',start));
});
