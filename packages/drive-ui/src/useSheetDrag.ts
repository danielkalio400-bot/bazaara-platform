'use client';
import {useEffect,useRef,type Dispatch,type RefObject,type SetStateAction} from 'react';

// Cards keep their normal tap actions. A held pointer belongs to the sheet.
export function useSheetDrag(panel:RefObject<HTMLElement|null>,enabled:boolean,height:number,adjust:Dispatch<SetStateAction<number>>,handleOnly=false) {
 const latest=useRef({height,adjust});latest.current={height,adjust};
 useEffect(()=>{
  const element=panel.current;if(!enabled||!element)return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let gesture:{id:number;x:number;y:number;lastY:number;height:number;available:number;held:boolean;moved:boolean;scrolling:boolean}|null=null;
  let suppressUntil=0;
  const clear=()=>{clearTimeout(timer);timer=undefined;};
  const capture=()=>{if(gesture)try{element.setPointerCapture(gesture.id);}catch{/* Pointer already released. */}};
  const down=(event:PointerEvent)=>{
   if(!event.isPrimary||event.button!==0)return;
   if(gesture){clear();gesture=null;return;}
   const target=event.target as Element;
   if(target.closest('input,textarea,select,[contenteditable="true"]'))return;
   suppressUntil=0;
   const available=element.closest('.d-journey')?.getBoundingClientRect().height;if(!available)return;
   const immediate=Boolean(target.closest('.d-home-sheet-toggle'));
   if(handleOnly&&!immediate)return;
   gesture={id:event.pointerId,x:event.clientX,y:event.clientY,lastY:event.clientY,height:latest.current.height,available,held:immediate,moved:false,scrolling:false};
   if(immediate){capture();event.preventDefault();}
   else timer=setTimeout(()=>{if(!gesture)return;gesture.held=true;capture();element.dataset.dragging='true';},240);
  };
  const move=(event:PointerEvent)=>{
   const g=gesture;if(!g||g.id!==event.pointerId)return;
   const distance=Math.hypot(event.clientX-g.x,event.clientY-g.y);
   if(!g.held&&distance>8){clear();g.moved=true;g.scrolling=true;capture();}
   if(g.held){
    event.preventDefault();g.moved ||= distance>3;
    latest.current.adjust(Math.min(90,Math.max(24,g.height+(g.y-event.clientY)/g.available*100)));
   }else if(g.scrolling){
    // Short landscape windows retain access to overflowing panel content.
    event.preventDefault();element.scrollTop+=g.lastY-event.clientY;
   }
   g.lastY=event.clientY;
  };
  const end=(event:PointerEvent)=>{
   if(!gesture||event.pointerId!==gesture.id)return;
   if(gesture.held||gesture.moved)suppressUntil=performance.now()+700;
   clear();gesture=null;delete element.dataset.dragging;
   if(element.hasPointerCapture(event.pointerId))element.releasePointerCapture(event.pointerId);
  };
  const click=(event:MouseEvent)=>{if(event.detail!==0&&performance.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();}};
  const context=(event:Event)=>{event.preventDefault();};
  element.addEventListener('pointerdown',down);
  element.addEventListener('pointermove',move,{passive:false});
  element.addEventListener('pointerup',end);
  element.addEventListener('pointercancel',end);
  element.addEventListener('lostpointercapture',end);
  element.addEventListener('click',click,true);
  element.addEventListener('contextmenu',context);
  return()=>{clear();gesture=null;delete element.dataset.dragging;
   element.removeEventListener('pointerdown',down);element.removeEventListener('pointermove',move);
   element.removeEventListener('pointerup',end);element.removeEventListener('pointercancel',end);
   element.removeEventListener('lostpointercapture',end);element.removeEventListener('click',click,true);
   element.removeEventListener('contextmenu',context);
  };
 },[enabled,panel,handleOnly]);
}
