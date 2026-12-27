import { Suspense } from "react";
import Image from "next/image";
import NavMenu from "@/components/NavMenu";

// Written out in full so that Tailwind finds the class names.
const COLUMN_WIDTHS = {
  narrow: "max-w-2xl",
  default: "max-w-5xl",
  wide: "max-w-7xl",
};

export default function SiteShell({
  title,
  width = "default",
  children,
}: {
  title: string;
  // The usual column fits the admin pages. "narrow" is for the public reading pages, and "wide" is for a page built for more room, such as the secretary's result screen with the list and the result panel side by side.
  width?: keyof typeof COLUMN_WIDTHS;
  children: React.ReactNode;
}) {
  // The header and the page content use the same column, so the title and the content share the same left edge on a wide screen.
  const column = `mx-auto w-full ${COLUMN_WIDTHS[width]}`;

  return (
    <>
      {/* The minimum height keeps the header at one row's height until the menu appears. On narrow screens the menu wraps onto a second row, so the header can still grow then. */}
      <header className="print:hidden flex min-h-15 items-center bg-navy px-6 py-2">
        <div className={`${column} flex flex-wrap items-center justify-between gap-x-4 gap-y-1`}>
          <span className="flex items-center gap-2 font-heading text-xl font-extrabold text-white">
            {/* The version of the logo for a dark background: light drawing, transparent around it. It repeats what the title says, so it has no text of its own. */}
            <Image src="/logo-mark.png" alt="" width={238} height={120} unoptimized preload className="h-10 w-auto" />
            {title}
          </span>
          {/* Required by the build: the menu reads the path, which is unknown when dynamic routes are prerendered. */}
          <Suspense fallback={null}>
            <NavMenu />
          </Suspense>
        </div>
      </header>
      <main className="flex-1 px-6 py-8 print:p-0">
        {/* One width for every page, so headings, buttons and lists share the same left and right edge on a wide screen. */}
        <div className={`${column} print:max-w-none`}>{children}</div>
      </main>
    </>
  );
}
