import Link from "next/link";
import SiteShell from "@/components/SiteShell";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteShell title="AgiPuls" width="narrow">
        {children}
      </SiteShell>
      <footer className="print:hidden px-6 py-4 text-sm">
        {/* The same column as the header and the page, so the link shares their left edge. */}
        <div className="mx-auto max-w-2xl">
          <Link href="/integritet" className="text-purple underline">
            Integritet och personuppgifter
          </Link>
        </div>
      </footer>
    </>
  );
}
