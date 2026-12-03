import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "../config.js";
import { AppError } from "../errors.js";
import type { PaymentProviderAdapter, ProviderPaymentRequest, ProviderPaymentResult, ProviderRefundRequest } from "./provider.js";

export const monnifyMethods = ["MONNIFY_CARD", "MONNIFY_BANK"] as const;
const envelope = z.object({ requestSuccessful:z.boolean(), responseBody:z.unknown() });
const reference = z.string().min(1).max(200);
const payment = z.object({
  transactionReference:reference,
  paymentStatus:z.string(),
  amountPaid:z.unknown().optional(),
  currency:z.string().optional(),
  currencyCode:z.string().optional(),
});
const unavailable = () => new AppError("PROVIDER_UNAVAILABLE", "Monnify could not complete the request.",503);

export function monnifyConfigured() {
  return Boolean(env.MONNIFY_API_KEY && env.MONNIFY_SECRET_KEY && env.MONNIFY_CONTRACT_CODE);
}

export function monnifyAmountMinor(value:unknown):number|undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const match = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return undefined;
  const minor=Number(match[1])*100+Number((match[2]??"").padEnd(2,"0"));
  return Number.isSafeInteger(minor) ? minor : undefined;
}

export function monnifySignatureMatches(raw:Buffer, signature:string) {
  if (!env.MONNIFY_SECRET_KEY || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const actual=Buffer.from(signature,"hex");
  // Monnify documents these signature formats across its webhook guides.
  // A signed notification only triggers a separate, authenticated verification request.
  const hmac=createHmac("sha512",env.MONNIFY_SECRET_KEY).update(raw).digest();
  const hash=createHash("sha512").update(env.MONNIFY_SECRET_KEY).update(raw).digest();
  return timingSafeEqual(actual,hmac) || timingSafeEqual(actual,hash);
}

const parse = <T>(schema:z.ZodType<T>, value:unknown):T => {
  const result=schema.safeParse(value);
  if (!result.success) throw unavailable();
  return result.data;
};
const stableReference = (prefix:string, value:string) => prefix+createHash("sha256").update(value).digest("hex").slice(0,40);

export class MonnifyProvider implements PaymentProviderAdapter {
  readonly key="MONNIFY";
  private authorization:Promise<{token:string;expiresAt:number}>|undefined;
  private token:{token:string;expiresAt:number}|undefined;
  private get origin() { return env.MONNIFY_ENVIRONMENT==="live"?"https://api.monnify.com":"https://sandbox.monnify.com"; }

  private async request(path:string, credentials:string, body?:object) {
    let response:Response;
    try {
      response=await fetch(this.origin+path,{
        method:body ? "POST" : "GET",signal:AbortSignal.timeout(8000),redirect:"error",
        headers:{Authorization:credentials,...(body?{"Content-Type":"application/json"}:{})},
        body:body?JSON.stringify(body):undefined,
      });
      if(!response.ok)throw unavailable();
      const result=parse(envelope,await response.json());
      if(!result.requestSuccessful || result.responseBody==null) throw unavailable();
      return result.responseBody;
    } catch { throw unavailable(); }
  }

  private async bearer() {
    if (!monnifyConfigured()) throw unavailable();
    if (this.token && this.token.expiresAt>Date.now()) return "Bearer "+this.token.token;
    if (!this.authorization) {
      const basic=Buffer.from(env.MONNIFY_API_KEY+":"+env.MONNIFY_SECRET_KEY).toString("base64");
      this.authorization=this.request("/api/v1/auth/login","Basic "+basic,{}).then(payload=>{
        const result=parse(z.object({accessToken:z.string().min(1),expiresIn:z.coerce.number().positive().default(3600)}),payload);
        return this.token={token:result.accessToken,expiresAt:Date.now()+Math.max(1,Math.min(result.expiresIn,3600)-30)*1000};
      }).finally(()=>{this.authorization=undefined;});
    }
    return "Bearer "+(await this.authorization).token;
  }

  async createPayment(input:ProviderPaymentRequest):Promise<ProviderPaymentResult> {
    if (!input.customerEmail || !input.callbackUrl || input.currency!=="NGN" || !Number.isSafeInteger(input.amountMinor) || input.amountMinor<=0) {
      throw new AppError("BAD_REQUEST","Monnify checkout requires a customer email, a return address and a valid NGN total.",400);
    }
    const paymentReference=stableReference("BZ-",input.paymentIntentId+":"+input.idempotencyKey);
    const result=parse(z.object({transactionReference:reference,paymentReference:reference,checkoutUrl:z.url()}),
      await this.request("/api/v1/merchant/transactions/init-transaction",await this.bearer(),{
        amount:input.amountMinor/100, customerName:input.customerName?.trim().slice(0,120) || "Bazaara customer",
        customerEmail:input.customerEmail, paymentReference, paymentDescription:"Bazaara payment",
        currencyCode:input.currency, contractCode:env.MONNIFY_CONTRACT_CODE, redirectUrl:input.callbackUrl,
        paymentMethods:[input.paymentMethod.endsWith("_CARD")?"CARD":"ACCOUNT_TRANSFER"],
      }));
    const url=new URL(result.checkoutUrl);
    if (result.paymentReference!==paymentReference || url.protocol!=="https:" || url.username || url.password || url.port ||
        !(url.hostname==="monnify.com" || url.hostname.endsWith(".monnify.com"))) throw unavailable();
    return {providerReference:result.transactionReference, status:"PENDING",checkoutUrl:url.href};
  }

  async reconcile(providerReference:string):Promise<ProviderPaymentResult> {
    const result=parse(payment,await this.request("/api/v2/transactions/"+encodeURIComponent(providerReference),await this.bearer()));
    if (result.transactionReference!==providerReference) throw unavailable();
    return {providerReference,status:result.paymentStatus==="PAID"?"CAPTURED":
      ["FAILED","EXPIRED","CANCELLED","REVERSED"].includes(result.paymentStatus)?"FAILED":"PENDING",
      amountMinor:monnifyAmountMinor(result.amountPaid),currency:result.currency??result.currencyCode};
  }

  async reconcileRefund(providerReference:string):Promise<{
    providerReference:string;status:"PENDING"|"SUCCEEDED"|"FAILED";amountMinor?:number;transactionReference:string;
  }> {
    const result=parse(z.object({refundReference:reference,transactionReference:reference,refundStatus:z.string(),refundAmount:z.unknown()}),
      await this.request("/api/v1/refunds/"+encodeURIComponent(providerReference),await this.bearer()));
    if (result.refundReference!==providerReference) throw unavailable();
    const status=result.refundStatus==="COMPLETED"?"SUCCEEDED":result.refundStatus==="FAILED"?"FAILED":"PENDING";
    return {providerReference,status,transactionReference:result.transactionReference,amountMinor:monnifyAmountMinor(result.refundAmount)};
  }

  async requestRefund(input:ProviderRefundRequest):Promise<ProviderPaymentResult> {
    if(!input.providerReference || input.currency!=="NGN" || !Number.isSafeInteger(input.amountMinor) || input.amountMinor<10000)
      throw new AppError("BAD_REQUEST","Monnify needs the original transaction and at least ₦100 per refund.",400);
    const refundReference=stableReference("BZR-",input.refundId);
    const result=parse(z.object({refundReference:reference}),
      await this.request("/api/v1/refunds/initiate-refund",await this.bearer(),{
        transactionReference:input.providerReference, refundReference, refundAmount:input.amountMinor/100,
        refundReason:input.reason.slice(0,64), customerNote:"Bazaara refund",
      }));
    if(result.refundReference!==refundReference) throw unavailable();
    return { providerReference:refundReference,status:"PENDING" };
  }
}
