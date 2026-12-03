import type {DutyPolicy} from './duty-policy.js';
export type DutyState={policyId:string|null;workedMs:bigint;onlineSince:Date|null;offlineSince:Date|null;pauseRequested:boolean;observedAt:Date};
export function dutyStatus(state:DutyState|null,policy:DutyPolicy|null,now:Date){
 const invalidClock=Boolean(state&&(+state.observedAt>+now||state.onlineSince&&+state.onlineSince>+now||state.offlineSince&&+state.offlineSince>+now||state.onlineSince&&state.offlineSince));
 const elapsed=state?.onlineSince?Math.max(0,+now-+state.onlineSince):0;
 const workedMs=Math.min(Number.MAX_SAFE_INTEGER,Number(state?.workedMs??0n)+elapsed);
 const restMs=state?.offlineSince?Math.max(0,+now-+state.offlineSince):0;
 const breakRemainingMs=policy?Math.max(0,policy.minimumBreakMinutes*60000-restMs):0;
 const rested=Boolean(policy&&state?.offlineSince&&breakRemainingMs===0&&!invalidClock);
 const needsReconciliation=Boolean(policy&&(!state||state.policyId!==policy.id||invalidClock)&&!rested);
 const effectiveWorkedMs=rested?0:workedMs;
 const limitReached=Boolean(policy&&effectiveWorkedMs>=policy.maxDutyMinutes*60000);
 const newOffersAllowed=!state?.pauseRequested&&!needsReconciliation&&!limitReached&&!invalidClock;
 const warning=Boolean(policy&&!needsReconciliation&&effectiveWorkedMs>=policy.warningMinutes*60000&&!limitReached);
 const message=invalidClock?'Duty clock requires reconciliation. Take a verified offline break or contact Operations.':needsReconciliation?'Your duty history needs reconciliation under the current approved policy. Go offline and complete the displayed break.':limitReached?'Your approved duty limit has been reached. Finish any active trip safely, then complete an offline break.':state?.pauseRequested?'A break is requested. New offers are paused. Finish any active trip safely.':warning?'You are approaching your approved duty limit. Plan a safe offline break.':policy?'Duty clock confirmed by the server.':'No approved duty limit is currently active. You can still take a voluntary break.';
 return {canResume:!needsReconciliation&&!limitReached&&!invalidClock,clockValid:!invalidClock,mode:policy?'ENFORCED':'OBSERVATION_ONLY',newOffersAllowed,warning,limitReached,needsReconciliation,workedMs:effectiveWorkedMs,breakRemainingMs,breakReady:rested,pauseRequested:state?.pauseRequested??false,confirmedAt:now.toISOString(),message,policy:policy?{id:policy.id,name:policy.name,jurisdiction:policy.jurisdiction,maxDutyMinutes:policy.maxDutyMinutes,warningMinutes:policy.warningMinutes,minimumBreakMinutes:policy.minimumBreakMinutes,endsAt:policy.endsAt}:null};
}
