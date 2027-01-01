import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Watch Together",
  description: "Watch a video together in a shared room.",
  manifest: "manifest.webmanifest",
  icons: {
    icon: "icon-192.png",
    apple: "apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Watch Together",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#171310",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
