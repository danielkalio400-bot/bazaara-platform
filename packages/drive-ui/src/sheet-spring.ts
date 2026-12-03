/** Percent-height units; velocity is percent/second. No layout or network dependencies. */
export function chooseSheetSnap(height:number,velocity:number,min:number,max:number){
 const stops=[min,(min+max)/2,max],projected=Math.max(min,Math.min(max,height+Math.max(-240,Math.min(240,velocity))*.12));
 return stops.reduce((best,stop)=>Math.abs(stop-projected)<Math.abs(best-projected)?stop:best,stops[0]!);
}
export function resistSheetHeight(height:number,min:number,max:number){
 return height<min?min-(min-height)*.16:height>max?max+(height-max)*.16:height;
}
export function stepSheetSpring(position:number,velocity:number,target:number,elapsed:number){
 let remaining=Math.max(0,Math.min(.064,elapsed));
 while(remaining>0){const dt=Math.min(1/120,remaining);velocity+=(300*(target-position)-30*velocity)*dt;position+=velocity*dt;remaining-=dt;}
 const done=Math.abs(target-position)<.025&&Math.abs(velocity)<.1;
 return{position:done?target:position,velocity:done?0:velocity,done};
}
