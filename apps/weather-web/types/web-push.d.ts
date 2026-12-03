declare module 'web-push'{
 type Subscription={endpoint:string;keys:{p256dh:string;auth:string}};
 type Options={TTL?:number;timeout?:number;vapidDetails?:{subject:string;publicKey:string;privateKey:string}};
 const webpush:{sendNotification:(subscription:Subscription,payload:string,options?:Options)=>Promise<{statusCode:number}>;generateVAPIDKeys:()=>{publicKey:string;privateKey:string}};
 export default webpush;
}
