import type { Metadata, Viewport } from "next";
import { adminDocumentStyle } from "./document-theme";
import AdminRouteShell from "../components/AdminRouteShell";
import WebAppearance from "../../../packages/app-shell/src/WebAppearance";
import "../../../packages/app-shell/src/appearance.css";
import MotionRuntime from '../../../packages/drive-ui/src/MotionRuntime';
import '../../../packages/drive-ui/src/route-fallback.css';
import '../../../packages/management-console/src/motion.css';
import './globals.css';
import '../../../packages/management-console/src/design.css';
import '../../../packages/management-console/src/admin-advanced.css';
import '../../../packages/management-console/src/sidebar-toggle.css';
import '../components/admin-overview.css';
import './admin-workspace.css';
export const metadata: Metadata = {
  title: "Bazaara Admin",
  description: "Internal company governance, reporting and Operations oversight.",
};

export const viewport: Viewport = { colorScheme: "dark", themeColor: adminDocumentStyle.backgroundColor };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" style={adminDocumentStyle}>
    <body>
      <WebAppearance app="admin"/>
      <MotionRuntime/>
      <AdminRouteShell>{children}</AdminRouteShell>
    </body>
  </html>;
}
