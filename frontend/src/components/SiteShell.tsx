import { Suspense } from "react";
import NavMenu from "@/components/NavMenu";

export default function SiteShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      {/* The minimum height keeps the header at one row's height until the menu appears. On narrow screens the menu wraps onto a second row, so the header can still grow then. */}
      <header className="print:hidden flex min-h-15 flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-navy px-6 py-2">
        <span className="font-heading text-xl font-extrabold text-white">
          {title}
        </span>
        {/* Required by the build: the menu reads the path, which is unknown when dynamic routes are prerendered. */}
        <Suspense fallback={null}>
          <NavMenu />
        </Suspense>
      </header>
      <main className="flex-1 px-6 py-8 print:p-0">
        {/* One width for every page, so headings, buttons and lists share the same left and right edge on a wide screen. */}
        <div className="mx-auto w-full max-w-5xl print:max-w-none">{children}</div>
      </main>
    </>
  );
}
