import {createHash, randomBytes, randomInt, timingSafeEqual} from "node:crypto";
import type {FastifyInstance} from "fastify";
import {db, Prisma} from "@bazaara/db";
import {z} from "zod";
import {requireAuth} from "../auth.js";
import {requirePermission} from "../authorization.js";
import {env} from "../config.js";
import {AppError} from "../errors.js";
import {queueNotificationTx} from "../notifications/service.js";
import {placeOrder} from "./checkout.js";

const staff = "/v1/operations/shopping/checkout-recovery";
const buyer = "/v1/shopping/checkout-recovery";
const manage = "operations.shopping.manage";
const idInput = z.object({id:z.string().min(1).max(100)});
const maxFailures = 4;
const notFound = () => new AppError("NOT_FOUND","Checkout recovery was not found.",404);
const conflict = (message = "This checkout changed or expired. Review a fresh checkout before paying.") => new AppError("CONFLICT",message,409);
const include = {items:{orderBy:{id:"asc" as const}}};
type Checkout = Prisma.ShoppingCheckoutGetPayload<{include:typeof include}>;
function quote(checkout: Checkout) {
  return createHash("sha256").update(JSON.stringify([
    checkout.id,checkout.userId,checkout.currency,String(checkout.totalMinor),String(checkout.discountMinor),String(checkout.shippingMinor),
    checkout.shippingAddress,checkout.deliveryMode,checkout.scheduledFor,checkout.promotionId,
    checkout.items.map(item=>[item.variantId,item.productTitle,item.variantTitle,item.quantity,String(item.lineTotalMinor)]),
  ])).digest("hex");
}
const digest = (token:string, code:string) => createHash("sha256").update(token+":"+code).digest("hex");
const sameDigest = (a:string|null,b:string) => Boolean(a && timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex")));

async function checkoutFor(tx:Prisma.TransactionClient, id:string) {
  return tx.shoppingCheckout.findFirst({where:{id,vertical:"SHOPPING"},include});
}
function assertCurrent(checkout:Checkout|null, now:Date): asserts checkout is Checkout {
  if (!checkout || checkout.status!=="ACTIVE" || checkout.expiresAt<=now || !checkout.items.length || checkout.totalMinor<=0n) throw conflict();
}

function requireRecoveryEnabled() {
  if (env.NODE_ENV==="production" && !env.SHOPPING_WALLET_RECOVERY_ENABLED) {
    throw new AppError("CONFIGURATION_REQUIRED","Wallet checkout recovery is awaiting production payment configuration.",503);
  }
}

export async function shoppingRecoveryRoutes(app:FastifyInstance) {
  app.get(staff, async request=>{
    await requirePermission(request,manage);
    const now=new Date();
    const enabled = env.NODE_ENV !== "production" || env.SHOPPING_WALLET_RECOVERY_ENABLED;
    const since=new Date(now.getTime()-30*86400000);
    const [checkouts,paymentFailures]=await Promise.all([
      db.shoppingCheckout.findMany({
        where:{vertical:"SHOPPING",updatedAt:{gte:since},OR:[{status:{in:["ABANDONED","EXPIRED","ACTIVE"]}},{recovery:{isNot:null}}]},
        orderBy:{updatedAt:"desc"},take:75,select:{id:true,status:true,currency:true,totalMinor:true,expiresAt:true,updatedAt:true,
          recovery:{select:{generation:true,status:true,expiresAt:true,orderId:true}},user:{select:{displayName:true}}},
      }),
      db.shoppingOrder.findMany({
        where:{vertical:"SHOPPING",updatedAt:{gte:since},paymentStatus:"FAILED"},orderBy:{updatedAt:"desc"},take:75,
        select:{id:true,orderNumber:true,currency:true,totalMinor:true,updatedAt:true,user:{select:{displayName:true}}},
      }),
    ]);
    return {
      checkouts:checkouts.map(({user,totalMinor,...row})=>({...row,customer:user.displayName,amountMinor:String(totalMinor),eligible:enabled && row.status==="ACTIVE" && row.expiresAt>now && !row.recovery})),
      failedPayments:paymentFailures.map(({user,totalMinor,...row})=>({...row,customer:user.displayName,amountMinor:String(totalMinor)})),
    };
  });

  app.post(staff+"/contact",{config:{rateLimit:{max:20,timeWindow:"1 minute"}}},async request=>{
    const actor=await requirePermission(request,manage);
    const {id,kind,reason}=idInput.extend({kind:z.enum(["checkout","failedPayment"]),reason:z.string().trim().min(3).max(300)}).strict().parse(request.body);
    const scope={id,vertical:"SHOPPING",updatedAt:{gte:new Date(Date.now()-30*86400000)}};
    const result=await db.$transaction(async tx=>{
      const row = kind==="checkout"
        ? await tx.shoppingCheckout.findFirst({where:{...scope,status:{in:["ACTIVE","ABANDONED","EXPIRED"]}},select:{userId:true}})
        : await tx.shoppingOrder.findFirst({where:{...scope,paymentStatus:"FAILED"},select:{userId:true}});
      if (!row) throw notFound();
      const phone=await tx.userPhone.findFirst({where:{userId:row.userId,verifiedAt:{not:null}},orderBy:{isPrimary:"desc"},select:{e164:true}});
      await tx.auditLog.create({data:{actorUserId:actor.userId,action:"shopping.checkout_recovery.contact_viewed",resourceType:kind==="checkout"?"ShoppingCheckout":"ShoppingOrder",resourceId:id,requestId:request.id,metadata:{reason}}});
      return {phone:phone?.e164 ?? null};
    });
    return result;
  });

  app.post(staff+"/request",{config:{rateLimit:{max:15,timeWindow:"1 minute"}}},async(request,reply)=>{
    const actor=await requirePermission(request,manage);
    requireRecoveryEnabled();
    const {id}=idInput.strict().parse(request.body);
    const result=await db.$transaction(async tx=>{
      const now=new Date();
      const checkout=await checkoutFor(tx,id);
      assertCurrent(checkout,now);
      if (checkout.userId===actor.userId) throw new AppError("FORBIDDEN","An agent cannot request approval for their own checkout.",403);
      const existing=await tx.shoppingCheckoutRecovery.findUnique({where:{checkoutId:id}});
      if (existing?.expiresAt && existing.expiresAt>now && existing.status==="PENDING") return {status:"PENDING",expiresAt:existing.expiresAt};
      // A checkout gets one confirmation window. An expired or locked request requires a new checkout.
      if (existing) throw conflict("The approval window ended. Ask the buyer to start a fresh checkout.");
      const recovery=await tx.shoppingCheckoutRecovery.create({data:{checkoutId:id,customerId:checkout.userId,requestedById:actor.userId,quote:quote(checkout),
        expiresAt:new Date(Math.min(checkout.expiresAt.getTime(),now.getTime()+10*60_000))}});
      await queueNotificationTx(tx,{userId:checkout.userId,category:"ORDER",title:"Review your Shopping checkout",
        body:"Operations prepared a checkout for you. Open Shopping Checkout Recovery to review the order and decide whether to pay from Wallet.",
        resourceType:"ShoppingCheckoutRecovery",resourceId:recovery.generation,channels:["PUSH"]});
      await tx.auditLog.create({data:{actorUserId:actor.userId,action:"shopping.checkout_recovery.requested",resourceType:"ShoppingCheckout",resourceId:id,requestId:request.id}});
      return {status:recovery.status,expiresAt:recovery.expiresAt};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    return reply.code(201).send(result);
  });

  app.get(buyer,async request=>{
    const auth=await requireAuth(request);
    const pending=await db.shoppingCheckoutRecovery.findMany({where:{customerId:auth.userId,status:"PENDING",expiresAt:{gt:new Date()}},take:20,orderBy:{updatedAt:"desc"},include:{checkout:{include}}});
    return {requests:pending.filter(row=>row.checkout.status==="ACTIVE" && row.checkout.expiresAt>new Date() && row.quote===quote(row.checkout))
      .map(({checkout,...row})=>({id:row.generation,expiresAt:row.expiresAt,currency:checkout.currency,amountMinor:String(checkout.totalMinor),
        deliveryMinor:String(checkout.shippingMinor),deliveryMode:checkout.deliveryMode,address:checkout.shippingAddress,
        items:checkout.items.map(item=>({id:item.id,product:item.productTitle,variant:item.variantTitle,quantity:item.quantity,lineMinor:String(item.lineTotalMinor)}))}))};
  });

  app.post(buyer+"/:id/code",{config:{rateLimit:{max:10,timeWindow:"1 minute"}}},async request=>{
    const auth=await requireAuth(request);
    const {id}=idInput.parse(request.params);
    const now=new Date();
    const recovery=await db.shoppingCheckoutRecovery.findFirst({where:{generation:id,customerId:auth.userId,status:"PENDING"},include:{checkout:{include}}});
    if (!recovery) throw notFound();
    assertCurrent(recovery.checkout,now);
    requireRecoveryEnabled();
    if (recovery.expiresAt<=now || recovery.failures>=maxFailures || quote(recovery.checkout)!==recovery.quote) throw conflict();
    const code=String(randomInt(0,10000)).padStart(4,"0");
    const token=randomBytes(32).toString("base64url");
    const expiresAt=new Date(Math.min(now.getTime()+2*60_000,recovery.expiresAt.getTime()));
    const updated=await db.shoppingCheckoutRecovery.updateMany({
      where:{generation:id,customerId:auth.userId,status:"PENDING",failures:{lt:maxFailures},expiresAt:{gt:now},updatedAt:recovery.updatedAt},
      data:{challengeHash:digest(token,code),challengeUntil:expiresAt},
    });
    if (!updated.count) throw conflict();
    return {code,token,expiresAt};
  });

  app.post(buyer+"/:id/approve",{config:{rateLimit:{max:12,timeWindow:"1 minute"}}},async request=>{
    const auth=await requireAuth(request);
    const {id}=idInput.parse(request.params);
    requireRecoveryEnabled();
    const {code,token}=z.object({code:z.string().regex(/^\d{4}$/),token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().parse(request.body);
    const recovery=await db.shoppingCheckoutRecovery.findFirst({where:{generation:id,customerId:auth.userId}});
    if (!recovery) throw notFound();
    if (recovery.status==="APPROVED" && recovery.orderId) return {orderId:recovery.orderId};
    const now=new Date();
    const hash=digest(token,code);
    if (recovery.status!=="PENDING" || !recovery.challengeHash || !recovery.challengeUntil || recovery.challengeUntil<=now ||
        recovery.expiresAt<=now || recovery.failures>=maxFailures) throw conflict("The confirmation code expired or was locked. Review the checkout and request a new code if available.");
    if (!sameDigest(recovery.challengeHash,hash)) {
      await db.shoppingCheckoutRecovery.updateMany({where:{generation:id,status:"PENDING",challengeHash:recovery.challengeHash,failures:{lt:maxFailures}},data:{failures:{increment:1}}});
      throw new AppError("FORBIDDEN","The confirmation code was incorrect.",403);
    }
    const order=await placeOrder(auth.userId,recovery.checkoutId,"SHOPPING",{
      verify:async tx=>{
        const locked=await tx.shoppingCheckoutRecovery.findUnique({where:{generation:id}});
        const current=await checkoutFor(tx,recovery.checkoutId);
        const time=new Date();
        assertCurrent(current,time);
        const cart=await tx.cart.findUnique({where:{id:current.cartId},include:{items:true}});
        const quantities=new Map(current.items.map(item=>[item.variantId,item.quantity]));
        if (!cart || cart.status!=="ACTIVE" || cart.items.length!==quantities.size ||
          cart.items.some(item=>quantities.get(item.variantId)!==item.quantity)) throw conflict("Your cart changed. Create a new checkout before paying.");
        if (!locked || locked.customerId!==auth.userId || locked.status!=="PENDING" || locked.failures>=maxFailures ||
          locked.expiresAt<=time || !locked.challengeUntil || locked.challengeUntil<=time || !sameDigest(locked.challengeHash,hash) ||
          quote(current)!==locked.quote) throw conflict();
      },
      complete:async(tx,orderId)=>{
        const updated=await tx.shoppingCheckoutRecovery.updateMany({where:{generation:id,customerId:auth.userId,status:"PENDING",challengeHash:hash},data:{
          status:"APPROVED",orderId,challengeHash:null,challengeUntil:null,
        }});
        if (!updated.count) throw conflict();
        await tx.auditLog.create({data:{actorUserId:auth.userId,action:"shopping.checkout_recovery.approved",resourceType:"ShoppingOrder",resourceId:orderId,
          requestId:request.id,metadata:{checkoutId:recovery.checkoutId,requestedBy:recovery.requestedById}}});
      },
    });
    return {orderId:order.id};
  });

  app.post(buyer+"/:id/decline",async request=>{
    const auth=await requireAuth(request);
    const {id}=idInput.parse(request.params);
    const result=await db.shoppingCheckoutRecovery.updateMany({where:{generation:id,customerId:auth.userId,status:"PENDING"},data:{status:"DECLINED",challengeHash:null,challengeUntil:null}});
    if (!result.count) throw notFound();
    return {status:"DECLINED"};
  });
}
