import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const enabled = process.env.DRIVE_RENEWAL_QA_DATABASE === '1';

test('Drive Wallet renewal uses the updated schema and charges at most once per expiry', {skip:!enabled}, async t => {
  const target = new URL(process.env.DATABASE_URL);
  assert.equal(target.hostname,'127.0.0.1');
  assert.equal(target.port,'55438');
  assert.equal(target.pathname,'/postgres');
  assert.equal(process.env.NODE_ENV,'test');
  assert.equal(process.env.DRIVE_DRIVER_PLAN_PURCHASE_ENABLED,'true');

  const {db} = await import('@bazaara/db');
  const {renewDriverPlan} = await import('../../services/platform-api/src/drive/driver-renewal.ts');
  const {walletAccount,ledgerBalance} = await import('../../services/platform-api/src/drive/wallet-ledger.ts');
  const {postJournal} = await import('@bazaara/ledger');

  const now = new Date('2026-12-06T10:30:00Z');
  const expires = new Date('2026-12-06T10:29:00Z');
  const priceMinor = 300_000n;
  async function fixture({funded=true,autoRenew=true,price=priceMinor} = {}) {
    const userId = randomUUID();
    return db.$transaction(async tx => {
      await tx.user.create({data:{id:userId}});
      await tx.driveDriverProfile.create({data:{userId,approvalStatus:'APPROVED'}});
      await tx.drivePlusSubscription.create({data:{
        userId,plan:'Plus',period:'Daily',priceMinor:price,commissionBps:500,autoRenew,
        startsAt:new Date('2026-12-05T10:29:00Z'),endsAt:expires,
      }});
      const {account} = await walletAccount(tx,'user:'+userId,'NGN',userId);
      if(funded){
        const cash = await tx.ledgerAccount.create({data:{code:'qa-cash:'+userId,currency:'NGN',kind:'QA_ASSET'}});
        await postJournal(tx,{reference:'qa-opening:'+userId,kind:'QA_OPENING',currency:'NGN',description:'Isolated test opening balance',lines:[
          {accountId:cash.id,direction:'DEBIT',amountMinor:priceMinor*2n},
          {accountId:account.id,direction:'CREDIT',amountMinor:priceMinor*2n},
        ]});
      }
      return {userId,accountId:account.id,reference:'drive-renew:'+userId+':'+expires.toISOString()};
    });
  }

  try {
    await t.test('two concurrent attempts renew one term and post one debit',async()=>{
      const {userId,accountId,reference}=await fixture();
      await Promise.all([renewDriverPlan(userId,now),renewDriverPlan(userId,now)]);
      const subscription=await db.drivePlusSubscription.findUniqueOrThrow({where:{userId}});
      assert.equal(subscription.endsAt.toISOString(),'2026-12-07T10:30:00.000Z');
      assert.equal(subscription.autoRenew,true);
      assert.equal(await db.ledgerTransaction.count({where:{reference}}),1);
      assert.equal(await ledgerBalance(db,accountId),priceMinor);
    });
    await t.test('insufficient funds turn off renewal and leave the expired term uncharged',async()=>{
      const {userId,reference}=await fixture({funded:false});
      await renewDriverPlan(userId,now);
      const subscription=await db.drivePlusSubscription.findUniqueOrThrow({where:{userId}});
      assert.equal(subscription.autoRenew,false);
      assert.equal(+subscription.endsAt,+expires);
      assert.equal(await db.ledgerTransaction.count({where:{reference}}),0);
    });
    await t.test('disabled renewal and changed subscription terms leave money available in Wallet',async()=>{
      for(const settings of [{autoRenew:false},{price:100_000n}]){
        const {userId,accountId,reference}=await fixture(settings);
        await renewDriverPlan(userId,now);
        const subscription=await db.drivePlusSubscription.findUniqueOrThrow({where:{userId}});
        assert.equal(subscription.autoRenew,false);
        assert.equal(+subscription.endsAt,+expires);
        assert.equal(await db.ledgerTransaction.count({where:{reference}}),0);
        assert.equal(await ledgerBalance(db,accountId),priceMinor*2n);
      }
    });
  } finally {
    await db.$disconnect();
  }
});
