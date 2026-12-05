import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "X Wrapped — Your year, in posts.",
  description: "A visual recap of your year on X. No login required.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}