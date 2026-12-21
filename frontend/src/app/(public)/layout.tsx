import Link from "next/link";
import SiteShell from "@/components/SiteShell";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteShell title="AgiPuls">{children}</SiteShell>
      <footer className="print:hidden px-6 py-4 text-sm">
        <Link href="/integritet" className="text-purple underline">
          Integritet och personuppgifter
        </Link>
      </footer>
    </>
  );
}
