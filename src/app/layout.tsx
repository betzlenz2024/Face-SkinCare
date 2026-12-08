import type { Metadata, Viewport } from "next";
import { Fraunces, Geist } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { PwaBootstrap } from "@/components/pwa-bootstrap";
import { LanguageProvider } from "@/components/language-provider";
import { getLanguage } from "@/lib/language-server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SkinSight AI by Bebet",
  description:
    "SkinSight AI by Bebet helps you understand visible skin characteristics and build a gentle skincare routine.",
};

export const viewport: Viewport = {
  themeColor: "#315f4c",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const language = await getLanguage();

  return (
    <html
      lang={language === "en" ? "en" : "fil"}
      className={`${geistSans.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <LanguageProvider initialLanguage={language}>
          {children}
        <Analytics />
          <PwaBootstrap />
        </LanguageProvider>
      </body>
    </html>
  );
}
