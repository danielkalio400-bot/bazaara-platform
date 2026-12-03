import {createHash} from 'node:crypto';
import {driveResponseCycle} from './incident-response-cycle.js';
import {db} from '@bazaara/db';
import {env} from '../config.js';
import {driveCommand} from './finance.js';
import {queueNotificationTx} from '../notifications/service.js';
/** Internal response targets only. No emergency dispatch or change to ride/Wallet state. */
export async function runDriveIncidentEscalationPass(now=new Date()){
 let cursor:string|undefined,escalated=0;
 for(;;){
  const rows=await db.supportCase.findMany({where:{channel:'DRIVE',region:env.REGION,status:{notIn:['RESOLVED','CLOSED']},slaDueAt:{lte:now}},select:{id:true,userId:true,slaDueAt:true,assignedToUserId:true,context:true},orderBy:{id:'asc'},take:100,...(cursor?{cursor:{id:cursor},skip:1}:{})});
  for(const item of rows){
   const cycle=driveResponseCycle(item.context),legacyKey=item.id+':'+item.slaDueAt!.getTime()+':'+(item.assignedToUserId??'unassigned');
   const result=await driveCommand({actorId:item.userId,scope:'drive.support.deadline-breach',key:cycle?createHash('sha256').update(legacyKey+':'+cycle).digest('hex'):legacyKey,payload:{caseId:item.id,deadline:item.slaDueAt!.toISOString(),assignee:item.assignedToUserId,...(cycle?{cycle}:{})},execute:async tx=>{
    const row=await tx.supportCase.findUnique({where:{id:item.id},include:{driveRide:{select:{riderUserId:true,driverUserId:true}}}});
    if(!row||driveResponseCycle(row.context)!==cycle||row.channel!=='DRIVE'||row.region!==env.REGION||['RESOLVED','CLOSED'].includes(row.status)||row.slaDueAt?.getTime()!==item.slaDueAt!.getTime()||row.assignedToUserId!==item.assignedToUserId||row.slaDueAt>now)return {escalated:false};
    const excluded=[row.userId,row.driveRide?.riderUserId,row.driveRide?.driverUserId].filter((id):id is string=>Boolean(id));
    const permission=(key:string)=>({roleAssignments:{some:{organizationId:null,role:{permissions:{some:{permission:{key}}}}}}});
    const agents=await tx.user.findMany({where:{status:'ACTIVE',id:{notIn:excluded},AND:[permission('support.manage'),{OR:[...(row.assignedToUserId?[{id:row.assignedToUserId}]:[]),permission('admin.feature_flags')]}]},select:{id:true}});
    await tx.supportCase.update({where:{id:row.id},data:{status:'ESCALATED',escalationReason:row.escalationReason??'Configured response deadline exceeded; supervisor review required.'}});
    for(const agent of agents)await queueNotificationTx(tx,{userId:agent.id,category:'DRIVE_SUPPORT_ESCALATION',title:'Drive response deadline exceeded',body:'An assigned or supervised Drive case needs review. Open the private Drive incident queue.',resourceType:'SupportCase',resourceId:row.id,channels:['IN_APP']});
    await tx.auditLog.create({data:{action:'drive.support.deadline.exceeded',resourceType:'SupportCase',resourceId:row.id,metadata:{automated:true,region:env.REGION,deadline:row.slaDueAt.toISOString(),notificationRecipients:agents.length,...(cycle?{cycle}:{})}}});
    return {escalated:true};
   }});if(result.escalated)escalated++;
  }
  if(rows.length<100)break;cursor=rows.at(-1)!.id;
 }
 return {processedBreaches:escalated};
}

export function startDriveIncidentEscalationWorker(log:{warn:(...args:any[])=>void}){
 let stopped=false,running=false;const tick=async()=>{if(stopped||running)return;running=true;try{await runDriveIncidentEscalationPass();}catch{log.warn('Drive incident deadline checks will retry.');}finally{running=false;}};
 const timer=setInterval(()=>void tick(),60000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};
}
