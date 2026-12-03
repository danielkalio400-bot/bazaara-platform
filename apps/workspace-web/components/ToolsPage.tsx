'use client';
import Workbench from '../../../packages/internet-ui/src/expanded/Workbench';
export default function ToolsPage({product}:{product:string}){return <main><a href="/?view=apps" style={{display:'inline-flex',padding:'12px 20px',minHeight:44}}>← Workspace apps</a><Workbench product={product} close={()=>{}} standalone/></main>;}
