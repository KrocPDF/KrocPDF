import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { BackgroundEffects } from "@/components/BackgroundEffects";
import { Analytics } from "@vercel/analytics/next";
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
  title: "KrocPDF — Every Document Tool You Need",
  description: "Privacy-first document conversion platform. Convert JPG, PNG, JPEG, and WebP images to PDF locally on your device. Free, open source, no watermarks.",
  metadataBase: new URL('https://krocpdf.app'),
  openGraph: {
    title: "KrocPDF — Private On-Device Document Conversion",
    description: "Convert images to PDF, merge, compress, and extract PDF pages directly in your browser. Files stay on your device.",
    type: "website",
    siteName: "KrocPDF",
    images: [
      {
        url: "/icon.png",
        width: 512,
        height: 512,
        alt: "KrocPDF",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "KrocPDF — Private On-Device Document Conversion",
    description: "Convert images to PDF, merge, compress, and extract PDF pages directly in your browser.",
    images: ["/icon.png"],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.png', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-[#060608] text-neutral-100 relative"
      >
        <BackgroundEffects />
        <Navbar />
        <main className="flex-1 pt-16 relative z-10">{children}</main>
        <Footer />
        <Analytics />
      </body>
    </html>
  );
}
