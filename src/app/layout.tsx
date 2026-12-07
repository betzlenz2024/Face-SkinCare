import type { Metadata, Viewport } from "next";
import { Fraunces, Geist } from "next/font/google";
import { PwaBootstrap } from "@/components/pwa-bootstrap";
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
  title: "SkinSight AI by Bebet — Unawain ang Kalagayan ng Iyong Balat",
  description:
    "Ang SkinSight AI by Bebet ay katulong na gumagamit ng AI para suriin ang balat ng mukha at magmungkahi ng personalisadong pangangalaga. May gabay na pagkuha ng larawan mula sa iba't ibang anggulo, mga obserbasyong biswal, at banayad na rutin.",
};

export const viewport: Viewport = {
  themeColor: "#315f4c",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="fil"
      className={`${geistSans.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        {children}
        <PwaBootstrap />
      </body>
    </html>
  );
}
