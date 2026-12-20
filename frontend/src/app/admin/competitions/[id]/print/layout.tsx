import type { Metadata } from "next";

export const metadata: Metadata = { title: "Skriv ut listor · AgiPuls" };

export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return children;
}
