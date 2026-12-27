import type { Metadata } from "next";
import { Nunito, Inter } from "next/font/google";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  weight: ["700", "800"],
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// The sharing image is given as an address, and without a base it would point at localhost.
// The address of the live site is the default; set SITE_URL to build for another one.
const siteUrl = process.env.SITE_URL ?? "https://agipuls.se";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "AgiPuls",
  description: "Tävlingssystem för inofficiella agilitytävlingar",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="sv"
      className={`${nunito.variable} ${inter.variable} h-full antialiased`}
    >
      {/* Page breaks inside a flex container are unreliable in print, so it is a plain block there. */}
      <body className="min-h-full flex flex-col print:block">{children}</body>
    </html>
  );
}
