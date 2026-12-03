import type {FastifyInstance} from "fastify";
import {db,Prisma} from "@bazaara/db";
import {z} from "zod";
import {requirePermission} from "../authorization.js";
import {env} from "../config.js";
import {AppError} from "../errors.js";

const base="/v1/admin/workspace/records/:id/release-runs";
const recordInput=z.object({id:z.uuid()});
const jobInput=z.object({id:z.uuid(),runId:z.uuid()});
const statusInput=z.object({
  providerRunId:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  status:z.enum(["QUEUED","RUNNING","SUCCEEDED","FAILED"]),
});
const terminal=(status:string)=>["SUCCEEDED","FAILED"].includes(status);
const unavailable=()=>new AppError("PROVIDER_UNAVAILABLE","The release runner could not be reached. Retry the same run or check the runner.",503);
const conflict=(description:string)=>new AppError("CONFLICT",description,409);
const missing=()=>new AppError("NOT_FOUND","Release record not found.",404);

function runner() {
  const value=env.BAZAARA_RELEASE_RUNNER_ORIGIN;
  const token=env.BAZAARA_RELEASE_RUNNER_TOKEN;
  if (!value || !token) return null;
  const url=new URL(value);
  const local=env.NODE_ENV!=="production" && ["127.0.0.1","localhost","[::1]"].includes(url.hostname) && url.protocol==="http:";
  if (!(url.protocol==="https:" || local) || url.pathname!=="/" || url.search || url.hash || url.username || url.password) return null;
  return {url,token};
}
async function callRunner(connection:NonNullable<ReturnType<typeof runner>>,path:string, options:RequestInit={}, jobId?:string) {
  try {
    const response=await fetch(new URL(path,connection.url),{
      ...options,
      headers:{Authorization:"Bearer "+connection.token,...(options.body?{"Content-Type":"application/json"}:{}),...(jobId?{"Idempotency-Key":jobId}:{})},
      signal:AbortSignal.timeout(4500),redirect:"error",cache:"no-store",
    });
    if(!response.ok)throw unavailable();
    const text=await response.text();
    if(text.length>4096)throw unavailable();
    return statusInput.parse(JSON.parse(text));
  }catch{throw unavailable();}
}
async function record(id:string) {
  const release=await db.adminRecord.findFirst({where:{id,kind:{in:["development","release"]}}});
  if (!release) throw missing();
  return release;
}
const audit = (action:string,actorUserId:string,resourceId:string,requestId:string,metadata:Prisma.InputJsonValue) =>
  ({action:"admin.release."+action,actorUserId,resourceType:"AdminReleaseRun",resourceId,requestId,metadata});

export async function releaseDispatchRoutes(app:FastifyInstance) {
  app.get(base,async request=>{
    await requirePermission(request,"admin.feature_flags");
    const {id}=recordInput.parse(request.params);
    await record(id);
    const runs=await db.adminReleaseRun.findMany({where:{recordId:id},orderBy:{createdAt:"desc"},take:20});
    return {configured:Boolean(runner()),runs};
  });

  app.post(base,{config:{rateLimit:{max:15,timeWindow:"1 minute"}}},async request=>{
    const actor=await requirePermission(request,"admin.feature_flags");
    const {id}=recordInput.parse(request.params);
    const input=z.object({action:z.enum(["verify","deploy","rollback"]),version:z.number().int().positive(),note:z.string().trim().min(3).max(500)}).strict().parse(request.body);
    const connection=runner();
    if (!connection) throw new AppError("CONFIGURATION_REQUIRED","Connect an approved release runner to use automation.",503);
    const run=await db.$transaction(async tx=>{
      const current=await tx.adminRecord.findFirst({where:{id,kind:{in:["development","release"]}}});
      if(!current)throw missing();
      if(current.version!==input.version || !["APPROVED","RECORDED"].includes(current.status) || !current.approvedBy || current.approvedBy===current.submittedBy){
        throw conflict("A current second-person approval is required.");
      }
      if ((input.action==="verify") !== (current.kind==="development")) throw conflict("This action belongs to a different Admin tool.");
      const version={recordId:id,revision:current.version,action:input.action};
      const prior=await tx.adminReleaseRun.findUnique({where:{recordId_revision_action:version}});
      if(prior)return {run:prior,appId:current.appId,market:current.market};
      const anyActive=await tx.adminReleaseRun.findFirst({where:{recordId:id,status:{in:["QUEUED","RUNNING"]}},select:{id:true}});
      if(anyActive)throw conflict("Check the active run before starting another action.");
      const parent=input.action==="rollback"?await tx.adminReleaseRun.findFirst({where:{recordId:id,revision:current.version,action:"deploy",status:"SUCCEEDED",providerRunId:{not:null}}}):null;
      if (input.action==="rollback" && !z.object({rollbackTarget:z.string().trim().min(1)}).safeParse(current.payload).success) {
        throw conflict("The approved release needs a rollback target.");
      }
      if(input.action==="rollback" && !parent)throw conflict("Rollback requires a successful deployment for this approved revision.");
      const created=await tx.adminReleaseRun.create({data:{...version,actorId:actor.userId,parentId:parent?.id}});
      await tx.auditLog.create({data:audit("queued",actor.userId,created.id,request.id,{...version,note:input.note,parentId:parent?.id??null})});
      return {run:created,appId:current.appId,market:current.market};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if (!run.run.providerRunId) {
      const previous=run.run.parentId ? await db.adminReleaseRun.findUniqueOrThrow({where:{id:run.run.parentId}}) : null;
      const snapshot=await db.adminRevision.findUniqueOrThrow({where:{recordId_version:{recordId:id,version:run.run.revision}}});
      const accepted=await callRunner(connection,"/v1/jobs",{method:"POST",body:JSON.stringify({
        jobId:run.run.id, action:run.run.action, appId:run.appId, market:run.market,
        recordId:id,revision:run.run.revision,parentRunId:previous?.providerRunId??null,reviewedPayload:snapshot.payload,
      })},run.run.id);
      await db.$transaction(async tx=>{
        const saved=await tx.adminReleaseRun.updateMany({where:{id:run.run.id,providerRunId:null},data:accepted});
        if(saved.count) await tx.auditLog.create({data:audit("accepted",actor.userId,run.run.id,request.id,{...accepted})});
      });
    }
    return {run:await db.adminReleaseRun.findUniqueOrThrow({where:{id:run.run.id}})};
  });

  app.post(base+"/:runId/refresh",{config:{rateLimit:{max:30,timeWindow:"1 minute"}}},async request=>{
    const actor=await requirePermission(request,"admin.feature_flags");
    const {id,runId}=jobInput.parse(request.params);
    const current=await db.adminReleaseRun.findFirst({where:{id:runId,recordId:id}});
    if(!current)throw missing();
    if(!current.providerRunId||terminal(current.status))return {run:current};
    const connection=runner();
    if(!connection)throw new AppError("CONFIGURATION_REQUIRED","Connect the release runner to refresh status.",503);
    const result=await callRunner(connection,"/v1/jobs/"+encodeURIComponent(current.providerRunId));
    if(result.providerRunId!==current.providerRunId)throw unavailable();
    if(result.status!==current.status && !(current.status==="RUNNING"&&result.status==="QUEUED")){
      await db.$transaction(async tx=>{
        const update=await tx.adminReleaseRun.updateMany({where:{id:runId,status:current.status},data:{status:result.status}});
        if(update.count)await tx.auditLog.create({data:audit("status",actor.userId,runId,request.id,{...result})});
      });
    }
    return {run:await db.adminReleaseRun.findUniqueOrThrow({where:{id:runId}})};
  });
}
