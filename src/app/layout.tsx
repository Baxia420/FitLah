import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "FitLah — Conversational Nutrition & Fitness",
  description:
    "Personal Malaysian meal and fitness tracker with reliable conversational logging and instant manual fallback.",
  applicationName: "FitLah",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "FitLah",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f766e",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f8faf9] text-slate-900 antialiased">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
