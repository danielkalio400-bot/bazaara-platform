import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync,sign } from "node:crypto";
import { base32,totpCode,validateDevicePublicKey as validDeviceKey,verifyDeviceSignature } from "./factor-crypto.js";
test("RFC6238 SHA1 vectors and RFC4648 setup encoding",()=>{
 const secret=Buffer.from("12345678901234567890");
 assert.equal(base32(secret),"GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
 for(const [time,expected]of [[59,"94287082"],[1111111109,"07081804"],[1111111111,"14050471"],[1234567890,"89005924"],[2000000000,"69279037"],[20000000000,"65353130"]] as const)assert.equal(totpCode(secret,BigInt(Math.floor(time/30)),8),expected);
 assert.equal(totpCode(secret,1n),"287082");
});
test("trusted-device proof uses real scoped P256 signatures, never cookie or a public key alone",()=>{
 const pair=generateKeyPairSync("ec",{namedCurve:"prime256v1"}),other=generateKeyPairSync("ec",{namedCurve:"prime256v1"}),publicKey=pair.publicKey.export({format:"jwk"});
 const value="bazid-recovery:unique-nonce:allow",signature=sign("sha256",Buffer.from(value),{key:pair.privateKey,dsaEncoding:"ieee-p1363"}).toString("base64url");
 assert.equal(verifyDeviceSignature(publicKey,value,signature),true);assert.equal(verifyDeviceSignature(publicKey,value+":deny",signature),false);assert.equal(verifyDeviceSignature(other.publicKey.export({format:"jwk"}),value,signature),false);assert.equal(verifyDeviceSignature(publicKey,value,"browser-cookie"),false);
 assert.throws(()=>validDeviceKey(pair.privateKey.export({format:"jwk"})));assert.throws(()=>validDeviceKey({kty:"RSA",crv:"P-256",x:"x",y:"y"}));
});
