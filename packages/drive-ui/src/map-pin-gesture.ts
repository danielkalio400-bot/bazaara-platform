import type {Point} from './model';
// Wait for the second tap before treating a map gesture as a location choice.
export function mapPinGesture(select:(point:Point)=>void) {
 let timer:ReturnType<typeof setTimeout>|undefined;
 const cancel=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;};
 return {click:(point:Point)=>{cancel();timer=setTimeout(()=>{timer=undefined;select(point);},350);},doubleClick:cancel,cancel};
}
