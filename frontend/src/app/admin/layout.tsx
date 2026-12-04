import SiteShell from "@/components/SiteShell";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <SiteShell title="AgiPuls Admin">{children}</SiteShell>;
}
