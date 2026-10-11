import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/Layout/layout.css";
import "@/Context/context.css";
import "@/Documents/documents.css";
import "@/Diagram/panels.css";
import "@/Diagram/diagram.css";
import "@/Review/annotation.css";
import "@/Review/notifications.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "My AI Workspace",
  description: "Controlled Flow 工作台：品字布局 + Environment 描述",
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
        {children}
      </body>
    </html>
  );
}
