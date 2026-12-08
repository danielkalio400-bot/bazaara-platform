import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';

test('the Logistics production API binds Marketplace seller orders to their Shopping checkout', async () => {
  const database = new URL(process.env.DRIVE_TEST_DATABASE_URL);
  assert.equal(database.hostname, '127.0.0.1');
  assert.match(database.pathname, /^\/drive_test_[a-f0-9]+$/);
  Object.assign(process.env, {
    DATABASE_URL: database.href, NODE_ENV: 'test', LOGISTICS_V2_ENABLED: 'true',
    LOGISTICS_V2_CODE_SECRET: randomUUID(),
  });
  const {db} = await import('@bazaara/db');
  const {default: Fastify} = await import('fastify');
  const {logisticsV2Routes} = await import('../../services/platform-api/src/logistics-v2/production.ts');
  const app = Fastify();
  app.addHook('onRequest', async request => {
    if (request.headers['x-fixture-user']) {
      request.auth = {userId: request.headers['x-fixture-user'], channel: 'WEB', sessionId: 'isolated'};
    }
  });
  app.setErrorHandler((error, _request, reply) => {
    reply.code(error.statusCode ?? error.status ?? (error.name === 'ZodError' ? 400 : 500))
      .send({message: error.message, code: error.code});
  });
  try {
    await app.register(logisticsV2Routes);
    const [buyer, staff] = await Promise.all([db.user.create({data:{}}), db.user.create({data:{}})]);
    const role = await db.role.create({data:{
      key: randomUUID(), name:'Transport QA', permissions:{create:{permission:{connectOrCreate:{
        where:{key:'operations.mobility.manage'}, create:{key:'operations.mobility.manage'},
      }}}},
    }});
    await db.userRole.create({data:{userId:staff.id,roleId:role.id,scopeKey:'platform'}});
    const org = await db.organization.create({data:{type:'SELLER',legalName:'QA seller',displayName:'QA seller',country:'NG'}});
    const merchant = await db.merchant.create({data:{organizationId:org.id,slug:randomUUID(),vertical:'SHOPPING'}});
    const store = await db.store.create({data:{merchantId:merchant.id,name:'QA store'}});
    const cart = await db.cart.create({data:{userId:buyer.id,vertical:'SHOPPING',currency:'NGN'}});
    const amounts = {userId:buyer.id,vertical:'SHOPPING',currency:'NGN',subtotalMinor:120_000n,
      shippingMinor:15_000n,totalMinor:135_000n,paymentMethod:'WALLET',shippingAddress:{label:'QA address'}};
    const checkout = await db.shoppingCheckout.create({data:{...amounts,cartId:cart.id,expiresAt:new Date(Date.now()+60_000)}});
    const order = await db.shoppingOrder.create({data:{...amounts,checkoutId:checkout.id,orderNumber:randomUUID(),paymentStatus:'PAID'}});
    const sellerOrder = await db.shoppingSellerOrder.create({data:{orderId:order.id,merchantId:merchant.id,storeId:store.id,
      subtotalMinor:120_000n,shippingMinor:15_000n,totalMinor:135_000n}});
    const body = {origin:'SHOPPING',originId:sellerOrder.id,zoneId:'qa-zone',verificationReference:'QA checkout',
      pickup:{label:'QA pickup',latitude:4.8,longitude:7},dropoff:{label:'QA dropoff',latitude:4.81,longitude:7.01},
      distance:1800,weight:1000,perishable:false,foodSafety:null};
    const verify = (user, data=body) => app.inject({method:'POST',url:'/v2/logistics/commands/verify-source',
      payload:data,headers:{'idempotency-key':randomUUID(),'x-fixture-user':user}});
    assert.equal((await verify(buyer.id)).statusCode,403);
    const verified = await verify(staff.id);
    assert.equal(verified.statusCode,201,verified.body);
    assert.deepEqual(verified.json().source,{...body,id:'SHOPPING:'+sellerOrder.id,
      customerId:buyer.id,merchantId:merchant.id,value:120_000,verifiedBy:staff.id,premium:false,deliveryAlreadyPaid:true});
    assert.equal((await verify(staff.id,{...body,origin:'GROCERY'})).statusCode,409);
    await db.shoppingSellerOrder.update({where:{id:sellerOrder.id},data:{shippedAt:new Date()}});
    const duplicate = await verify(staff.id);
    assert.equal(duplicate.statusCode,409,duplicate.body);
    assert.equal(duplicate.json().code,'ORIGIN_ALREADY_DISPATCHED');
  } finally {
    await app.close();
    await db.$disconnect();
  }
});
