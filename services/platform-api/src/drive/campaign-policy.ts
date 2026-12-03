import { z } from 'zod';
import { DRIVE_CELEBRATIONS,DRIVE_SEASONAL_ART_VERSION } from '@bazaara/contracts';

// Explicit reviewed delivery limits, never inferred from a commercial offer.
export const campaignDeliveryPolicy = z.object({
  serviceAreaIds:z.array(z.string().uuid()).max(50).default([]),
  language:z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/).max(24),
  quietHours:z.object({start:z.number().int().min(0).max(23),end:z.number().int().min(0).max(23)}).strict().refine(v=>v.start!==v.end).nullable(),
  minimumGapMinutes:z.number().int().min(0).max(10080),
  maximumPerDay:z.number().int().min(1).max(10),
  artworkVersion:z.string().min(1).max(80),
}).strict();
export function campaignQuietUntil(policy:unknown,market:string,now=new Date()):Date|null {
 const parsed=campaignDeliveryPolicy.safeParse(policy);if(!parsed.success||!parsed.data.quietHours)return null;
 const offset=market==='NG'?3600000:0,local=new Date(+now+offset),hour=local.getUTCHours(),{start,end}=parsed.data.quietHours;
 if(!(start<end?hour>=start&&hour<end:hour>=start||hour<end))return null;
 const next=new Date(local);next.setUTCHours(end,0,0,0);if(+next<=+local)next.setUTCDate(next.getUTCDate()+1);
 return new Date(+next-offset);
}
export function campaignLanguageMatches(policy:unknown,language:string):boolean {
 if(policy==null)return true;const parsed=campaignDeliveryPolicy.safeParse(policy);
 return parsed.success&&parsed.data.artworkVersion===DRIVE_SEASONAL_ART_VERSION&&parsed.data.language.toLowerCase()===language.toLowerCase();
}
export function campaignDayStart(market:string,now=new Date()):Date {
 const offset=market==='NG'?3600000:0,local=new Date(+now+offset);local.setUTCHours(0,0,0,0);return new Date(+local-offset);
}
export const driveCampaignInput = z.object({
  market: z.enum(['NG','GH']),
  event: z.enum(DRIVE_CELEBRATIONS),
  audience: z.enum(['RIDER','DRIVER','BOTH']),
  kind: z.enum(['GREETING','PROMOTION','GAME','PROGRAMME']),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(10).max(500),
  terms: z.string().trim().min(10).max(5000),
  websitePath: z.string().regex(/^\/(?:riders|drivers|download|achievements|help|legal(?:\/[a-z-]+)?)$/),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  deliveryPolicy:campaignDeliveryPolicy.optional(),
  reason: z.string().trim().min(10).max(500),
}).strict().refine(input => Date.parse(input.endsAt)>Date.parse(input.startsAt),'The campaign end must follow its start.');

export function campaignIsActive(campaign:{state:string;startsAt:Date;endsAt:Date},now=new Date()) {
  return campaign.state==='APPROVED' && campaign.startsAt<=now && campaign.endsAt>now;
}

export function campaignPolicyPublishable(value:unknown){
 const parsed=campaignDeliveryPolicy.safeParse(value);
 return parsed.success&&parsed.data.artworkVersion===DRIVE_SEASONAL_ART_VERSION;
}
