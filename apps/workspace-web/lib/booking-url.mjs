export function bookingURL(env=process.env){
  let configured;
  try{configured=JSON.parse(env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}')?.booking;}catch{}
  for(const value of [env.BOOKING_APP_ORIGIN,configured,'http://localhost:3072/']){
    if(typeof value!=='string'||value.length>2048)continue;
    try{
      const url=new URL(value);
      if(!['https:','http:'].includes(url.protocol)||url.username||url.password)continue;
      // An older app map can still name the Workspace route. Never redirect back to it.
      if(url.pathname.replace(/\/+$/,'')==='/internet/booking')continue;
      return url.href;
    }catch{}
  }
  return 'http://localhost:3072/';
}
