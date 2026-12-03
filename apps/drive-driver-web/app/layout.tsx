import '../../../packages/drive-ui/src/route-fallback.css';
import {appearanceBootstrap} from '@bazaara/drive-ui/appearance';
import '@bazaara/drive-ui/map.css';
import '@bazaara/drive-ui/styles.css';
import './globals.css';
import type {Metadata,Viewport} from 'next';
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',interactiveWidget:'resizes-content'};
export const metadata:Metadata={title:'Bazaara Drive Driver',description:'Manage Bazaara Drive requests, trips and earnings.',robots:{index:false,follow:false}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en-NG" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:appearanceBootstrap}}/></head><body>{children}</body></html>;}
