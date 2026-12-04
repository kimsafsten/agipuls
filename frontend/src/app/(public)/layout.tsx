import SiteShell from "@/components/SiteShell";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return <SiteShell title="AgiPuls">{children}</SiteShell>;
}
