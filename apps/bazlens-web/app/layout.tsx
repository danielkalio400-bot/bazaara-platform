import FeatureEntry from '../../../packages/internet-ui/src/expanded/FeatureEntry';
import "../../../packages/smart-ui/src/styles.css";
import InternetDock from "../components/InternetDock";
import "./internet-neon-v6.css";
import "./internet-research-v8.css";
import "./ai-select-v17.css";
import type { Metadata } from "next";
import "./globals.css";
import "./standalone.css";
import "./standalone-v5.css";
import "./bazlens-v4.css";
import "./bazlens-v5.css";
import '../../../packages/internet-ui/src/native-refresh.css';
export const metadata: Metadata = {
  title: "BazLenz — Select, understand and create",
  description:
    "Visual selection, camera search, text recognition and explicit image cleanup with the original preserved.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="internet-product-page" data-product-release="bazaara-unified-v17">
        <InternetDock current="bazlens" />
        {children}
      <FeatureEntry product="lens"/></body>
    </html>
  );
}
