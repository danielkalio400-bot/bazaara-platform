import {isNative,nativeCall} from './client';

export type WalletAction='fund'|'withdraw'|'history'|'help'|'send'|'request';
const paths:Record<WalletAction,string>={
 send:'/?section=wallet&action=send',request:'/?section=wallet&action=request',
 fund:'/?section=wallet&action=fund',
 withdraw:'/?section=wallet&action=withdraw',
 history:'/?section=activity',
 help:'/?section=support&category=PAYMENT',
};

export function walletPath(action:WalletAction){
 const path=paths[action];
 if(typeof path!=='string')throw new Error('Unknown Wallet action.');
 return path;
}

export function walletHref(action:WalletAction){
 const base=process.env.NEXT_PUBLIC_WALLET_BASE_URL||'http://localhost:3010';
 const url=new URL(base);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Check the Bazaara Wallet address.');
 return url.origin+url.pathname.replace(/\/$/,'')+walletPath(action);
}

// Web anchors open another tab so the current Drive trip stays mounted.
// The existing native bridge opens the configured central Wallet in the browser.
export function openNativeWallet(action:WalletAction):Promise<unknown>|null{
 return isNative()?nativeCall('external',{service:'WALLET',path:walletPath(action)}):null;
}
