import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { UpdateNotice } from "@/components/update-notice";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Sigma 20 — 20-Question Math Gauntlet",
  description:
    "Solve 20 escalating free-form math questions across Algebra, Geometry, Statistics, Linear Equations, and Calculus.",
  appleWebApp: {
    capable: true,
    title: "Sigma 20",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0D9488",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[#070B16] text-slate-100">
        {children}
        <UpdateNotice />
        <Analytics />
      </body>
    </html>
  );
}
