import type { Metadata } from "next";
import SiteShell from "@/components/SiteShell";
import AuthGuard from "@/components/AuthGuard";

export const metadata: Metadata = { title: "Välj tävling · AgiPuls" };

export default function SecretaryLayout({ children }: LayoutProps<"/secretary">) {
  return (
    // Wide: the result screen puts the list and a 45rem result panel side by side, and in the usual column the list would be left with 280 px.
    <SiteShell title="AgiPuls Sekretariat" width="wide">
      <AuthGuard role="Secretary">{children}</AuthGuard>
    </SiteShell>
  );
}
