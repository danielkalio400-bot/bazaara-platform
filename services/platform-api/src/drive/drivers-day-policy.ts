import {z} from 'zod';
import {driveSeasonalLocalDate} from '@bazaara/contracts';
const text=z.string().trim().min(10).max(1500);
export const driversDayProgrammeInput=z.object({
 market:z.enum(['NG','GH']),year:z.number().int().min(2026).max(2100),title:z.string().trim().min(5).max(120),
 startsAt:z.string().datetime(),endsAt:z.string().datetime(),hostCity:z.enum(['LAGOS','ABUJA']),venue:text,
 assessmentStartsAt:z.string().datetime(),assessmentEndsAt:z.string().datetime(),
 eligibility:text,selectionCriteria:text,tieRules:text,appealRules:text,selectionAuthority:text,finalSignatory:text,
 seats:z.number().int().min(1).max(10000),replyDeadline:z.string().datetime(),
 travel:z.object({coverage:z.enum(['ONE_WAY','RETURN']),departureAirports:text,travelDates:text,baggage:text,accommodation:text,localTransport:text,companions:text,bookingOwner:text,declinedInvitation:text,cancelledFlight:text}).strict(),
 reason:z.string().trim().min(10).max(500),
}).strict().superRefine((v,ctx)=>{
 if(driveSeasonalLocalDate(new Date(v.startsAt),v.market)!==`${v.year}-09-30`)ctx.addIssue({code:'custom',message:'Drivers’ Day starts on September 30 in the approved market timezone.'});
 if(Date.parse(v.endsAt)<=Date.parse(v.startsAt)||Date.parse(v.assessmentEndsAt)<Date.parse(v.assessmentStartsAt)||Date.parse(v.assessmentEndsAt)>Date.parse(v.startsAt)||Date.parse(v.replyDeadline)>=Date.parse(v.startsAt)||Date.parse(v.assessmentEndsAt)>=Date.parse(v.replyDeadline))ctx.addIssue({code:'custom',message:'Review the event, assessment and invitation response windows.'});
});
export const driversDayReason=z.string().trim().min(10).max(500);
