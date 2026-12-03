export function providerURL(operation:string,params:URLSearchParams,env?:Record<string,string|undefined>):URL;
export function clearProviderCache():void;
export function weatherRequest(operation:string,params:URLSearchParams,env?:Record<string,string|undefined>,fetcher?:typeof fetch):Promise<{data:unknown;retrievedAt:string;source:string;cached:boolean}>;
