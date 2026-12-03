import {createApiClient as createClient, type ApiClientOptions} from '@bazaara/api-client';
export function createApiClient(options:ApiClientOptions){return createClient({...options,baseUrl:'http://operations.invalid',credentials:'same-origin',fetchImpl:(input,init)=>{const url=new URL(String(input));return fetch('/api/operations'+url.pathname+url.search,{...init,credentials:'same-origin'});}});}
