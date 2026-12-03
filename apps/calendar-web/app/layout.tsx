import './unified.css';
import '../../../packages/smart-ui/src/styles.css';
import '../../../packages/flagship-ui/src/styles.css';
import BazaaraHub from "./bazaara-hub";
import "./bazaara-hub.css";
import type {Metadata} from "next";import "./globals.css";export const metadata:Metadata={title:"BAZAARA Calendar",description:"BAZAARA Ecosystem 3"};export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body data-product-release="bazaara-unified-v17">{children}<BazaaraHub currentApp="calendar"/></body></html>}
