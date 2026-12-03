import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Bazaara Authenticator · Planning", description: "Independent staging frontend. Production providers disabled.", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
