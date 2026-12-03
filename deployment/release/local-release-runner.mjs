import {createHash,timingSafeEqual} from "node:crypto";
import {createReadStream,existsSync} from "node:fs";
import {cp,mkdir,readFile,rename,rm,stat} from "node:fs/promises";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {dirname,join,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";

const workspace = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const website = join(workspace,"apps","bazaara-web");
const state = resolve(process.env.BAZAARA_LOCAL_RELEASE_STATE || join(workspace,".admin-local-releases"));
const token = process.env.BAZAARA_RELEASE_RUNNER_TOKEN;
const port = Number(process.env.BAZAARA_LOCAL_RELEASE_PORT ?? 4370);
const platform = new URL(process.env.BAZAARA_LOCAL_RELEASE_API ?? "http://127.0.0.1:4000");
if (platform.protocol!=="http:" || !["127.0.0.1","localhost","[::1]"].includes(platform.hostname) ||
    platform.pathname!=="/" || platform.username || platform.password || platform.search || platform.hash) {
  throw new Error("The preview API must be a loopback origin.");
}
if (!token || token.length < 32) throw new Error("Set a release runner token of at least 32 characters.");
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Choose a valid local release runner port.");

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const digest = value => createHash("sha256").update(value).digest();
const expected = digest("Bearer " + token);
const targets = new Set(["test","staging"]);
const artifacts = join(state,"artifacts");
await mkdir(artifacts,{recursive:true,mode:0o700});
const store = new DatabaseSync(join(state,"runs.sqlite"));
store.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS job (id TEXT PRIMARY KEY, body TEXT NOT NULL, status TEXT NOT NULL, previous TEXT);
  CREATE TABLE IF NOT EXISTS active (target TEXT PRIMARY KEY, artifact TEXT NOT NULL, deployment TEXT NOT NULL);
`);
const lookup = store.prepare("SELECT * FROM job WHERE id=?");
const active = store.prepare("SELECT * FROM active WHERE target=?");
const mark = store.prepare("UPDATE job SET status=? WHERE id=?");
const selectArtifact = store.prepare("INSERT INTO active(target,artifact,deployment) VALUES(?,?,?) ON CONFLICT(target) DO UPDATE SET artifact=excluded.artifact,deployment=excluded.deployment");
const firstQueued = store.prepare("SELECT id,body FROM job WHERE status='QUEUED' ORDER BY rowid LIMIT 1");
const phase = (id,status) => ({providerRunId:id,status});

function transaction(operation) {
  store.exec("BEGIN IMMEDIATE");
  try { operation(); store.exec("COMMIT"); }
  catch (error) { store.exec("ROLLBACK"); throw error; }
}

async function build(id) {
  const exportName = ".release-" + id;
  const output = join(website,exportName);
  const temporary = join(artifacts,".copy-"+id);
  const artifact = join(artifacts,id);
  if (existsSync(join(artifact,"index.html"))) return;
  // Only the fixed website build runs. Submitted URLs are kept as review evidence.
  const environment = {PATH:process.env.PATH, SystemRoot:process.env.SystemRoot, TEMP:process.env.TEMP,
    TMP:process.env.TMP, NODE_ENV:"production", NEXT_TELEMETRY_DISABLED:"1", BAZAARA_WEBSITE_EXPORT:exportName,
    NEXT_PUBLIC_API_BASE_URL:"http://127.0.0.1:"+port};
  try {
    await new Promise((done,fail)=>{
      const child=spawn(process.execPath,[join(workspace,"node_modules","next","dist","bin","next"),"build"],{
        cwd:website,env:environment,stdio:"inherit",timeout:180000,
      });
      child.once("error",fail);
      child.once("exit",(code,signal)=>code===0 ? done() : fail(new Error("Website build stopped with "+(signal ?? code))));
    });
    if (!(await stat(join(output,"index.html"))).isFile()) throw new Error("Missing website export");
    await cp(output,temporary,{recursive:true,errorOnExist:true,force:false});
    await rename(temporary,artifact);
  } finally {
    await rm(output,{recursive:true,force:true});
    await rm(temporary,{recursive:true,force:true});
  }
}

function apply(job) {
  const {jobId:id,action,reviewedPayload:{environment:target,artifactId,rollbackTarget}} = job;
  const current = active.get(target);
  if (action==="deploy") {
    if (lookup.get(artifactId)?.status!=="SUCCEEDED" || JSON.parse(lookup.get(artifactId).body).action!=="verify" ||
        !existsSync(join(artifacts,artifactId,"index.html"))) throw new Error("Choose an artifact from a successful verification run.");
    if ((current?.artifact ?? "") !== (rollbackTarget ?? "")) throw new Error("The approved rollback target must match the active artifact.");
    selectArtifact.run(target,artifactId,id);
    store.prepare("UPDATE job SET previous=?,status='SUCCEEDED' WHERE id=?").run(current?.artifact ?? null,id);
    return;
  }
  const parent = lookup.get(job.parentRunId);
  if (!parent || parent.status!=="SUCCEEDED" || !current || current.deployment!==parent.id) throw new Error("The parent deployment is no longer active.");
  const deployment = JSON.parse(parent.body);
  if (!uuid.test(rollbackTarget ?? "") || parent.previous!==rollbackTarget || deployment.action!=="deploy" ||
      deployment.reviewedPayload.environment!==target || !existsSync(join(artifacts,rollbackTarget,"index.html"))) {
    throw new Error("The approved rollback artifact is unavailable.");
  }
  selectArtifact.run(target,rollbackTarget,id);
  mark.run("SUCCEEDED",id);
}

async function drain() {
  if (processing) return;
  processing=true;
  try {
    for (let next=firstQueued.get(); next; next=firstQueued.get()) {
      const job=JSON.parse(next.body);
      mark.run("RUNNING",next.id);
      try {
        if (job.action==="verify") {
          await build(next.id);
          mark.run("SUCCEEDED",next.id);
        } else transaction(()=>apply(job));
      } catch(error) {
        console.error("Release run",next.id,error.message);
        mark.run("FAILED",next.id);
      }
    }
  } finally { processing=false; }
}

function valid(job,key) {
  if (!job || !uuid.test(job.jobId ?? "") || key!==job.jobId || !uuid.test(job.recordId ?? "") ||
      !Number.isSafeInteger(job.revision) || job.revision<1 || job.appId!=="website" || job.market!=="NG") return false;
  if (job.action==="verify") return true;
  const payload=job.reviewedPayload;
  return ["deploy","rollback"].includes(job.action) && payload?.channel==="website" && targets.has(payload.environment) &&
    (job.action==="deploy" ? uuid.test(payload.artifactId ?? "") &&
      (!payload.rollbackTarget || uuid.test(payload.rollbackTarget)) : uuid.test(job.parentRunId ?? "") && uuid.test(payload.rollbackTarget ?? ""));
}

const types = {".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",
  ".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".jpeg":"image/jpeg",".jpg":"image/jpeg",
  ".webp":"image/webp",".woff2":"font/woff2",".ico":"image/x-icon",".txt":"text/plain; charset=utf-8"};

let processing=false;
const server=createServer(async(req,res)=>{
  const send=(status,value)=>{
    res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    res.end(JSON.stringify(value));
  };
  try {
    const url=new URL(req.url ?? "/","http://localhost");
    const path=url.pathname;
    const match=path.match(/^\/v1\/preview\/(test|staging)\/([^/]+)$/);
    // Only reviewed HTML is served here. Assets use the active artifact, with names from Next's export.
    if (req.method==="GET" && match?.[2]==="index.html") {
      const current=active.get(match[1]);
      if(!current)return send(404,{error:"No active website release"});
      const html=await readFile(join(artifacts,current.artifact,"index.html"),"utf8");
      res.writeHead(200,{"Content-Type":types[".html"],"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
      return res.end(html);
    }
    const file=path.match(/^\/v1\/preview-assets\/([a-f\d-]{36})\/(_next\/[a-zA-Z0-9/_.~-]+)$/i);
    if(req.method==="GET" && file && uuid.test(file[1]) && activeByArtifact.get(file[1])){
      const root=join(artifacts,file[1]);
      const filename=resolve(root,file[2]);
      const ext=filename.slice(filename.lastIndexOf("."));
      if(!filename.startsWith(root+sep) || !types[ext] || ext===".html")return send(404,{error:"Asset not found"});
      const asset=await stat(filename).catch(()=>null);
      if(!asset?.isFile())return send(404,{error:"Asset not found"});
      res.writeHead(200,{"Content-Type":types[ext],"X-Content-Type-Options":"nosniff"});
      return createReadStream(filename).on("error",()=>res.destroy()).pipe(res);
    }
    if (req.method==="GET" && ["/v1/ecosystem/content/website","/v1/ecosystem/apps/website"].includes(path)) {
      const upstream=await fetch(new URL(path,platform),{redirect:"error",signal:AbortSignal.timeout(4000)});
      const body=await upstream.text();
      if (!upstream.ok || body.length>2000000) return send(503,{error:"Website content unavailable"});
      return send(200,JSON.parse(body));
    }
    if (!timingSafeEqual(digest(req.headers.authorization ?? ""),expected)) return send(401,{error:"Release runner access required"});
    if (req.method==="GET" && path.startsWith("/v1/jobs/")) {
      const id=path.slice("/v1/jobs/".length);
      const row=uuid.test(id)?lookup.get(id):null;
      return row ? send(200,phase(id,row.status)) : send(404,{error:"Run unavailable"});
    }
    if (req.method!=="POST" || path!=="/v1/jobs") return send(404,{error:"Unknown runner route"});
    const parts=[];
    let length=0;
    for await (const part of req) {
      length+=part.length;
      if(length>16000)return send(413,{error:"Run request too large"});
      parts.push(part);
    }
    const job=JSON.parse(Buffer.concat(parts).toString("utf8"));
    if(!valid(job,req.headers["idempotency-key"]))return send(422,{error:"Unsupported local release job"});
    const encoded=JSON.stringify(job);
    const found=lookup.get(job.jobId);
    if (found) return found.body===encoded ? send(200,phase(job.jobId,found.status)) : send(409,{error:"Run key was reused for a different request"});
    store.prepare("INSERT INTO job(id,body,status) VALUES(?,?,'QUEUED')").run(job.jobId,encoded);
    send(202,phase(job.jobId,"QUEUED"));
    void drain();
  } catch(error) {
    if (!res.headersSent) send(error instanceof SyntaxError ? 400 : 500,{error:"Release runner request failed"});
    else res.destroy();
  }
});
const activeByArtifact=store.prepare("SELECT artifact FROM active WHERE artifact=?");
server.listen(port,"127.0.0.1",()=>{
  // Activation and job completion share a transaction. Accepted builds can resume after restart.
  store.exec("UPDATE job SET status='QUEUED' WHERE status='RUNNING'");
  console.log("Local release runner ready at http://127.0.0.1:"+port);
  void drain();
});
