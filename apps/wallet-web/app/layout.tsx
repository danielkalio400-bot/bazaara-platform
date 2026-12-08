import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./theme.css";
export const metadata: Metadata = { title: "Bazaara Wallet" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function Layout({ children }: {children: ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
