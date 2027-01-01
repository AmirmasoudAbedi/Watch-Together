import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Watch Together",
  description: "Watch a video together in a shared room.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
