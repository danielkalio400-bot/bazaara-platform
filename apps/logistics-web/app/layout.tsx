import WebAppearance from "../../../packages/app-shell/src/WebAppearance";
import "../../../packages/app-shell/src/appearance.css";
import './_logistics-shell/styles.css';
import BazaaraHub from "./bazaara-hub";
import "./bazaara-hub.css";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "GO",
  description: "Bazaara courier cockpit for Food, parcel delivery and the wider Bazaara ecosystem.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><WebAppearance app="logistics"/>{children}<BazaaraHub currentApp="logistics"/></body>
    </html>
  );
}