import SiteShell from "@/components/SiteShell";
import AuthGuard from "@/components/AuthGuard";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <SiteShell title="AgiPuls Admin">
      <AuthGuard role="Admin">{children}</AuthGuard>
    </SiteShell>
  );
}
