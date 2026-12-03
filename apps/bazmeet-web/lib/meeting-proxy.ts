import { NextRequest, NextResponse } from "next/server";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
const origin = () => (process.env.PRODUCT_API_ORIGIN || "http://127.0.0.1:4037").replace(/\/$/,"");
const failure = (message: string,status:number) => NextResponse.json({error:message},{status,headers:{"cache-control":"no-store"}});
function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function guestToken(secret:string,raw?:string){if(!raw)return null;const pieces=raw.split(".");if(pieces.length!==3)return null;const [id,expiry,signature]=pieces;if(!id||!/^\d{13}$/.test(expiry)||!signature||!/^guest:[a-f0-9-]{36}$/.test(id)||Number(expiry)<=Date.now())return null;const expected=createHmac("sha256",secret).update(id+"."+expiry).digest("base64url");return equal(signature,expected)?id:null;}
export async function meetingProxy(req:NextRequest,path:string,allowGuest=false){
 const secret=process.env.PRODUCT_INTERNAL_SECRET;
 if(!secret||secret==="REPLACE_WITH_RANDOM_SECRET")return failure("The meeting service needs its server connection configured.",503);
 if(!["GET","HEAD"].includes(req.method)){
  const requestOrigin=new URL(req.url);const host=req.headers.get("host");
  const expected=host?requestOrigin.protocol+"//"+host:requestOrigin.origin;
  if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("origin")&&req.headers.get("origin")!==expected)return failure("Cross-site request rejected.",403);
 }
 let user:string|undefined,guestCookie:string|undefined;
 try{
  const identity=await fetch((process.env.API_BASE_URL||"http://127.0.0.1:4000").replace(/\/$/,"")+"/v1/bazid/me",{headers:{cookie:req.headers.get("cookie")||""},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  if(identity.ok){const value=await identity.json();if(typeof value?.user?.id==="string")user=value.user.id;}
 }catch{}
 if(!user&&allowGuest){
  user=guestToken(secret,req.cookies.get("bmeet_guest")?.value)||undefined;
  if(!user&&/\/(?:preview|join)$/.test(path)){
   user="guest:"+randomUUID();
   // Only joining establishes a browser identity; concurrent public previews cannot overwrite it.
   if(path.endsWith('/join')){const data=user+"."+(Date.now()+86400000);guestCookie=data+"."+createHmac("sha256",secret).update(data).digest("base64url");}
  }
 }
 if(!user)return failure("Sign in with BazID to create and manage your meetings.",401);
 if(!["GET","HEAD"].includes(req.method)&&!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")||""))return failure("Use application/json.",415);
 let body:Uint8Array|undefined;
 if(!["GET","HEAD"].includes(req.method)){
  const reader=req.body?.getReader(),chunks:Uint8Array[]=[];let size=0;
  if(reader)while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.length;if(size>65536){await reader.cancel();return failure("Request is too large.",413);}chunks.push(chunk.value);}
  body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
 }
 try{
  const response=await fetch(origin()+path,{method:req.method,headers:{"content-type":"application/json","x-bazaara-internal":secret,"x-bazaara-user":user},body:body as BodyInit|undefined,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  const result=new NextResponse(await response.text(),{status:response.status,headers:{"content-type":"application/json","cache-control":"no-store"}});
  if(guestCookie)result.cookies.set("bmeet_guest",guestCookie,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:86400});
  return result;
 }catch{return failure("The meeting service is temporarily unavailable.",503);}
}
