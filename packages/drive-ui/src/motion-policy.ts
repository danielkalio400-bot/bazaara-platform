/** Presentation only: never holds navigation or a server command open. */
export function motionAllowed(element:Element){
 return document.visibilityState!=='hidden'&&document.documentElement.dataset.driveReduced!=='true'&&document.documentElement.dataset.driveSystemReducedMotion!=='true'&&!element.closest('.d-reduced-motion,[data-motion-quiet=true]')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export function playMotion(element:HTMLElement,frames:Keyframe[],options:KeyframeAnimationOptions){
 if(!motionAllowed(element)||typeof element.animate!=='function')return()=>{};
 const animation=element.animate(frames,options);
 return()=>animation.cancel();
}
