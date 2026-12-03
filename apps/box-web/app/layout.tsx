import FeatureEntry from '../../../packages/internet-ui/src/expanded/FeatureEntry';
import '../../../packages/smart-ui/src/styles.css';
import '../../../packages/flagship-ui/src/styles.css';
import BazaaraHub from "./bazaara-hub";
import "./bazaara-hub.css";
import type {Metadata} from 'next';
import './globals.css';
import '../../../packages/internet-ui/src/native-refresh.css';
export const metadata:Metadata={title:'BAZAARA Box — Your space for what matters',description:'Private file management in BAZAARA Ecosystem 3.',robots:{index:false,follow:false}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body className="internet-product-page">{children}<BazaaraHub currentApp="box"/><FeatureEntry product="files"/></body></html>}
