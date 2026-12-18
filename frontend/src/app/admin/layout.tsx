import type { Metadata } from "next";
import SiteShell from "@/components/SiteShell";
import AuthGuard from "@/components/AuthGuard";

// Admin pages with a layout of their own replace this title.
export const metadata: Metadata = { title: "Admin · AgiPuls" };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <SiteShell title="AgiPuls Admin">
      <AuthGuard role="Admin">{children}</AuthGuard>
    </SiteShell>
  );
}
