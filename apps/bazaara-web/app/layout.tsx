import WebAppearance from "../../../packages/app-shell/src/WebAppearance";
import "../../../packages/app-shell/src/appearance.css";
import "./globals.css";

export const metadata = {
  title: "BAZAARA — Platform Home",
  description: "Discover Bazaara apps for everyday life, creativity, communication and work.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body><WebAppearance app="website"/>{children}</body>
    </html>
  );
}
