import {playMotion} from './motion-policy';
let backwards=false;
export function markDriveBackNavigation(){backwards=true;}
export function animateDrivePage(page:HTMLElement|null){
 const direction=backwards?-1:1;backwards=false;
 if(!page)return()=>{};
 const body=page.querySelector<HTMLElement>(':scope > .da-body');
 if(!body)return()=>{};
 return playMotion(body,[{opacity:.8,transform:`translateX(${direction*8}px)`},{opacity:1,transform:'translateX(0)'}],{duration:180,easing:'ease-out'});
}
