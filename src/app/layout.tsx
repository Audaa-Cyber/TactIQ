import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Yearbook — Your year on X, in posts.",
  description: "A visual year-in-review made from your public X posts. No login or account connection required.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}