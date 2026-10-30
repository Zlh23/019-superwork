import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/WorkspaceLayout/layout.css";
import "@/ProjectExplorer/documents.css";
import { GlobalHoverTooltip } from "@/WorkspaceLayout/components/GlobalHoverTooltip";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "019 Superwork",
  description: "019 Superwork 项目工作区",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full overflow-hidden">
      <body
        className={`${geistSans.variable} ${geistMono.variable} h-full overflow-hidden antialiased`}
      >
        <GlobalHoverTooltip />
        {children}
      </body>
    </html>
  );
}
