import type { Viewport } from "next";
import localFont from "next/font/local";
import "../globals.css";

const geist = localFont({ src: "../../../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2", variable: "--font-geist", weight: "100 900", display: "swap" });
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
/** Pages are made when somebody first asks for them, then kept. */
export const generateStaticParams = () => [];

export default async function RootLayout({ params, children }: { params: Promise<{ view: string }>; children: React.ReactNode }) {
  const { view } = await params;
  return <html lang={view.startsWith("bn") ? "bn" : "en"} className={geist.variable}><body>{children}</body></html>;
}
