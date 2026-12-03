import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignDeliveryPolicy,campaignQuietUntil,campaignLanguageMatches,campaignDayStart,campaignPolicyPublishable} from './campaign-policy.js';
const policy={language:'en-NG',quietHours:{start:22,end:7},minimumGapMinutes:60,maximumPerDay:1,artworkVersion:'2026.11.16.stage1'};
test('quiet window uses Nigeria and Ghana local clocks and midnight rollover',()=>{
 const now=new Date('2026-11-16T21:30:00Z');
 assert.equal(campaignQuietUntil(policy,'NG',now)?.toISOString(),'2026-11-17T06:00:00.000Z');
 assert.equal(campaignQuietUntil(policy,'GH',now),null);
 assert.equal(campaignQuietUntil(policy,'GH',new Date('2026-11-16T23:00:00Z'))?.toISOString(),'2026-11-17T07:00:00.000Z');
 assert.equal(campaignQuietUntil(policy,'NG',new Date('2026-11-17T06:00:00Z')),null);
 assert.equal(campaignDayStart('NG',new Date('2026-11-16T23:30:00Z')).toISOString(),'2026-11-16T23:00:00.000Z');
 assert.equal(campaignDayStart('GH',now).toISOString(),'2026-11-16T00:00:00.000Z');
});
test('reviewed daytime quiet windows and explicit no-quiet policy',()=>{
 assert.equal(campaignQuietUntil({...policy,quietHours:{start:12,end:14}},'NG',new Date('2026-11-16T12:30:00Z'))?.toISOString(),'2026-11-16T13:00:00.000Z');
 assert.equal(campaignQuietUntil({...policy,quietHours:null},'NG'),null);
});
test('language does not silently fall back to another locale; legacy records stay readable',()=>{
 assert.equal(campaignLanguageMatches(policy,'en-NG'),true);
 assert.equal(campaignLanguageMatches(policy,'en-GH'),false);
 assert.equal(campaignLanguageMatches(policy,'ha'),false);
 assert.equal(campaignLanguageMatches(null,'ha'),true);
 assert.equal(campaignLanguageMatches({language:'ha'},'ha'),false);
});
test('publishing requires complete installed artwork policy and bounded limits',()=>{
 assert.equal(campaignPolicyPublishable(policy),true);
 assert.equal(campaignPolicyPublishable({...policy,artworkVersion:'unknown'}),false);
 assert.equal(campaignPolicyPublishable(null),false);
 for(const change of [{maximumPerDay:0},{maximumPerDay:11},{minimumGapMinutes:-1},{quietHours:{start:7,end:7}},{quietHours:{start:22,end:24}}])assert.equal(campaignDeliveryPolicy.safeParse({...policy,...change}).success,false);
});
