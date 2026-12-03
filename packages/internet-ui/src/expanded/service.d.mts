export const SERVICE_OPERATIONS:Record<string,string[]>;
export function providerConfiguration(env:Record<string,string|undefined>):Record<string,{url:string|null;token:string;configured:boolean}>;
export function publicProviderStatus(env:Record<string,string|undefined>):Record<string,{configured:boolean;operations:string[]}>;
export function validateServiceRequest(body:unknown):{service:string;operation:string;input:Record<string,string|number|boolean>};
export function sameOrigin(request:{url:string;headers:Pick<Headers,'get'>},publicOrigin?:string):boolean;
export function consumeRateLimit(key:string,now?:number):boolean;
export function boundedBody(source: Pick<Request | Response, 'headers' | 'body'>, limit: number, timeoutMs?: number): Promise<string>;
