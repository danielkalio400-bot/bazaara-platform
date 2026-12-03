export function supportPushTargets<T extends {deviceId:string|null}>(tokens:T[],supportCase:{channel:string;context:unknown}|null):T[]{
 if(supportCase?.channel==='DRIVE'){
  const context=supportCase.context&&typeof supportCase.context==='object'&&!Array.isArray(supportCase.context)?supportCase.context as Record<string,unknown>:{};
  const role=context.role==='RIDER'||context.role==='DRIVER'?context.role:null;
  return tokens.filter(token=>role?token.deviceId==='drive:'+role:token.deviceId==='drive:RIDER'||token.deviceId==='drive:DRIVER');
 }
 return tokens.filter(token=>!token.deviceId?.startsWith('drive:'));
}
