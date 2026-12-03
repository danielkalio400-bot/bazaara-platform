import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
export function identityVerifier(secret,audience){
  const used=new Map();
  return (token,method,path,body='')=>{
    const denied=()=>{throw Object.assign(new Error('Verified identity required.'),{status:401})};
    if(typeof secret!=='string'||secret.length<32||typeof token!=='string')return denied();
    const [payload,signature,...extra]=token.split('.');if(!payload||!signature||extra.length)return denied();
    const expected=createHmac('sha256',secret).update(payload).digest();const supplied=Buffer.from(signature,'base64url');
    if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return denied();
    let claims;try{claims=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'))}catch{return denied()}
if(!claims||typeof claims!=='object'||Array.isArray(claims))return denied();
    const now=Math.floor(Date.now()/1000);for(const [key,expiry]of used)if(expiry<now)used.delete(key);
    if(claims.aud!==audience||claims.method!==method||claims.path!==path||claims.hash!==createHash('sha256').update(body).digest('hex')||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>160||!Number.isInteger(claims.exp)||claims.exp<now||claims.exp>now+25||typeof claims.nonce!=='string'||claims.nonce.length<16||used.has(claims.nonce))return denied();
    used.set(claims.nonce,claims.exp);return claims.sub;
  };
}
