import type { Metadata } from "next";

export const metadata: Metadata = { title: "Anmälningar · AgiPuls" };

export default function EntriesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
