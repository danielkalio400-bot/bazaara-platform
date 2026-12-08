import type {CSSProperties} from 'react';

export function SkeletonBlock({width='100%',height=14,round=false}:{
  width?:string|number; height?:number; round?:boolean;
}){
  return <span aria-hidden="true" className="drive-skeleton-block" style={{width,height,borderRadius:round?'50%':undefined} as CSSProperties}/>;
}

export function DriveSkeleton({label,rows=3,shape='list'}:{
  label:string; rows?:number; shape?:'list'|'vehicle'|'profile';
}){
  return <div className={'drive-skeleton drive-skeleton-'+shape} role="status" aria-label={label}>
    {Array.from({length:rows},(_,index)=><div className="drive-skeleton-row" key={index} aria-hidden="true">
      <SkeletonBlock width={shape==='vehicle'?62:44} height={44} round={shape==='profile'}/>
      <span className="drive-skeleton-copy"><SkeletonBlock width="76%"/><SkeletonBlock width="52%" height={10}/></span>
      {shape!=='profile'&&<SkeletonBlock width={46}/>}
    </div>)}
  </div>;
}
