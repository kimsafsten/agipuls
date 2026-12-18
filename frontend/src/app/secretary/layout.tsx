import type { Metadata } from "next";
import SiteShell from "@/components/SiteShell";
import AuthGuard from "@/components/AuthGuard";

export const metadata: Metadata = { title: "Välj klass · AgiPuls" };

export default function SecretaryLayout({ children }: LayoutProps<"/secretary">) {
  return (
    <SiteShell title="AgiPuls Sekretariat">
      <AuthGuard role="Secretary">{children}</AuthGuard>
    </SiteShell>
  );
}
