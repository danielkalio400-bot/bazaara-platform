export type Segment={left:number;top:number;width:number;height:number};
export type ViewportInput={width:number;height:number;visual?:{width:number;height:number;offsetLeft:number;offsetTop:number;scale:number}|null;segments?:readonly Segment[]|null;native?:boolean;fontScale?:number;editing?:boolean;nativeKeyboard?:boolean};
const positive=(n:unknown,fallback:number)=>typeof n==='number'&&Number.isFinite(n)&&n>0?n:fallback;
export function viewportLayout(input:ViewportInput){
 const layoutWidth=positive(input.width,320),layoutHeight=positive(input.height,568),v=input.visual,unzoomed=!!v&&Math.abs(v.scale-1)<.02;
 const width=unzoomed?Math.min(layoutWidth,positive(v.width,layoutWidth)):layoutWidth,height=unzoomed?Math.min(layoutHeight,positive(v.height,layoutHeight)):layoutHeight;
 const offsetX=unzoomed?Math.max(0,v.offsetLeft||0):0,offsetY=unzoomed?Math.max(0,v.offsetTop||0):0;
 const pieces=(input.segments??[]).filter(s=>[s.left,s.top,s.width,s.height].every(Number.isFinite)&&s.width>0&&s.height>0).map(s=>{const left=Math.max(offsetX,s.left),top=Math.max(offsetY,s.top),right=Math.min(offsetX+width,s.left+s.width),bottom=Math.min(offsetY+height,s.top+s.height);return{left,top,width:Math.max(0,right-left),height:Math.max(0,bottom-top)};}).filter(s=>s.width>0&&s.height>0);
 // Keep essential controls on one unobscured segment when a platform reports a fold.
 const segmented=(input.segments?.length??0)>1&&pieces.length>0;const pane=segmented?[...pieces].sort((a,b)=>b.width*b.height-a.width*a.height||a.top-b.top||a.left-b.left)[0]!:{left:offsetX,top:offsetY,width,height};
 const keyboard=!!input.nativeKeyboard||!!input.editing&&((unzoomed&&layoutHeight-height>120)||pane.height<480);
 return {...pane,segmented,keyboard,native:!!input.native,fontScale:positive(input.fontScale,1),size:pane.width<600?'compact':pane.width<840?'medium':pane.width<1200?'expanded':pane.width<1600?'large':'extra-large',short:pane.height<480,wide:pane.width>=840&&pane.height>=480};
}
export function panelHeight(content:number,available:number,header=0,requested?:number){if(!Number.isFinite(available)||available<=0)return 54;const max=Math.max(24,Math.min(92,(available-Math.max(0,header)-12)/available*100));const target=requested??Math.max(42,(Math.max(0,content)+2)/available*100);return Math.max(24,Math.min(max,Number.isFinite(target)?target:54));}
