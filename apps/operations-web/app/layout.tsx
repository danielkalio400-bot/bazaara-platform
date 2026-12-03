import WebAppearance from "../../../packages/app-shell/src/WebAppearance";
import "../../../packages/app-shell/src/appearance.css";
import MotionRuntime from '../../../packages/drive-ui/src/MotionRuntime';
import '../../../packages/drive-ui/src/route-fallback.css';
import '../../../packages/management-console/src/motion.css';
import "./globals.css";
import "./operations-v4.css";
import "./operations-grocery-v5.css";
import "./operations-grocery-normal-v55.css";
import "./operations-reset.css";
import "../../../packages/management-console/src/design.css";
import "./operations-advanced.css";
import "./operations-premium.css";
import "./operations-desk.css";
import "./operations-specialists.css";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Bazaara Operations" };
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="en" style={{colorScheme:"dark",backgroundColor:"#091322"}}><body><WebAppearance app="operations"/><MotionRuntime/>{children}</body></html>; }
