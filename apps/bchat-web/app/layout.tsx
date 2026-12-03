import "@bazaara/social-ui/styles.css";
import "../src/styles/bchat.css";
import "../src/styles/heritage.css";
import "../src/styles/chat-apps.css";
import type {Metadata,Viewport} from "next";
export const metadata:Metadata={title:"BChat | Bazaara",description:"Messages, calls, updates, channels and communities",manifest:"/manifest.webmanifest",icons:{icon:"/bchat.svg",apple:"/bchat.svg"}};
export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#070b14"};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="en"><body>{children}</body></html>}
