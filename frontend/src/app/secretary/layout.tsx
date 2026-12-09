import SiteShell from "@/components/SiteShell";
import AuthGuard from "@/components/AuthGuard";

export default function SecretaryLayout({ children }: LayoutProps<"/secretary">) {
  return (
    <SiteShell title="AgiPuls Sekretariat">
      <AuthGuard role="Secretary">{children}</AuthGuard>
    </SiteShell>
  );
}
