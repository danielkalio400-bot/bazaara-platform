import WebAppearance from "../../../packages/app-shell/src/WebAppearance";
import "../../../packages/app-shell/src/appearance.css";
import '../../../packages/smart-ui/src/styles.css';
import BazaaraHub from "./bazaara-hub";
import "./bazaara-hub.css";
import './globals.css';
export const metadata={title:'Analytics — BAZAARA',description:'Product, business and audience analytics.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><WebAppearance app="analytics"/>{children}<BazaaraHub currentApp="analytics"/></body></html>}
