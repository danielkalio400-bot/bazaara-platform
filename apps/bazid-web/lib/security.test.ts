import test from "node:test";
import assert from "node:assert/strict";
import { safeBazIdReturnTo } from "./return-destination";
import { bazIdBrowserOriginAllowed, proxyBazId } from "./native-api-proxy";
test("return destinations reject external origins, credentials and backslash host confusion", () => {
  for (const destination of ["https://evil.test", "//evil.test", "/\\evil.test", "http://user:secret@localhost:3004/"]) assert.equal(safeBazIdReturnTo(destination), "/");
  assert.equal(safeBazIdReturnTo("/bazid/authorize?state=abcdefgh"), "/bazid/authorize?state=abcdefgh");
  assert.equal(safeBazIdReturnTo(null, "search"), "http://localhost:3020");
});
test("identity proxy rejects foreign-origin mutations before reading secrets or contacting upstream", async () => {
  const response = await proxyBazId(new Request("http://localhost:3004/api/native-bazid/login", { method: "POST", headers: { origin: "https://evil.test" }, body: "password=secret" }), "/v1/bazid/login/email");
  assert.equal(response.status, 403);
});
test("same-origin checking uses browser Host across Next canonicalized loopback aliases", () => {
  assert.equal(bazIdBrowserOriginAllowed(new Request("http://localhost:3004/login", { headers: { host: "127.0.0.1:3004", origin: "http://127.0.0.1:3004" } })), true);
  assert.equal(bazIdBrowserOriginAllowed(new Request("http://localhost:3004/login", { headers: { host: "localhost:3004", origin: "http://127.0.0.1:3004" } })), false);
  assert.equal(bazIdBrowserOriginAllowed(new Request("http://localhost:3004/login", { headers: { host: "localhost:3004", origin: "https://evil.test", "x-forwarded-host": "evil.test" } })), false);
  assert.equal(bazIdBrowserOriginAllowed(new Request("http://localhost:3004/login", { headers: { host: "localhost:3004", origin: "http://localhost:3004", "x-forwarded-host": "evil.test" } })), true);
});
test("identity proxy bounds chunked requests without trusting declared length", async () => {
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(40_000)); controller.enqueue(new Uint8Array(40_000)); controller.close(); } });
  const request = new Request("http://localhost:3004/api/native-bazid/register", { method: "POST", body: stream, duplex: "half" } as RequestInit);
  assert.equal((await proxyBazId(request, "/v1/bazid/register/email")).status, 413);
});

test("Auto and Workspace return destinations remain explicit while unrelated ports stay rejected",()=>{
 assert.equal(safeBazIdReturnTo("http://localhost:3056/"),"http://localhost:3056/");
 assert.equal(safeBazIdReturnTo(null,"auto"),"http://localhost:3056");
 assert.equal(safeBazIdReturnTo("http://localhost:3021/?view=apps"),"http://localhost:3021/?view=apps");
 assert.equal(safeBazIdReturnTo("http://localhost:9999/"),"/");
});

test("local identity proxy uses IPv4 while preserving real session cookies and HTTPS host validation",async(t)=>{
 const previousFetch=globalThis.fetch,previousOrigin=process.env.API_BASE_URL;
 t.after(()=>{globalThis.fetch=previousFetch;if(previousOrigin===undefined)delete process.env.API_BASE_URL;else process.env.API_BASE_URL=previousOrigin;});
 process.env.API_BASE_URL="http://localhost:4000";
 globalThis.fetch=(async(url:any,options:any)=>{assert.equal(url,"http://127.0.0.1:4000/v1/bazid/me");assert.equal(options.headers.get("cookie"),"bazid_session=isolated-session");return Response.json({user:{id:"isolated-user"}});})as typeof fetch;
 const response=await proxyBazId(new Request("http://localhost:3004/api/native-bazid/me",{headers:{cookie:"bazid_session=isolated-session"}}),"/v1/bazid/me");assert.equal(response.status,200);
 process.env.API_BASE_URL="https://localhost:4000";
 globalThis.fetch=(async(url:any)=>{assert.equal(url,"https://localhost:4000/v1/bazid/me");return Response.json({error:{code:"UNAUTHENTICATED"}},{status:401});})as typeof fetch;
 assert.equal((await proxyBazId(new Request("http://localhost:3004/api/native-bazid/me"),"/v1/bazid/me")).status,401);
});
