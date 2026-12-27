"use client";

import { usePathname } from "next/navigation";
import GuardedLink from "@/components/GuardedLink";
import LogoutButton from "@/components/LogoutButton";
import { useSession } from "@/lib/useSession";

// leavesClass: not a way back from a class, so it asks before leaving one this device has open.
// newTab: opens beside the page, which stays as it is, so that a class this device has open is not left.
type Item = { href: string; label: string; leavesClass?: boolean; newTab?: boolean };

const SIGNED_OUT: Item[] = [
  { href: "/competitions", label: "Tävlingar" },
  { href: "/results", label: "Resultat" },
  { href: "/login", label: "Logga in" },
];

const BY_ROLE: Record<string, Item[]> = {
  Admin: [
    { href: "/admin", label: "Tävlingar" },
    { href: "/admin/settings", label: "Sekreterarkonton" },
    { href: "/guide", label: "Guide", newTab: true },
    { href: "/", label: "Publik vy", leavesClass: true },
  ],
  Secretary: [
    { href: "/secretary", label: "Välj tävling" },
    { href: "/guide", label: "Guide", newTab: true },
    { href: "/", label: "Publik vy", leavesClass: true },
  ],
};

// A competition's results pages live under /competitions/{id}/results, but belong to "Resultat".
function isCompetitionResults(pathname: string): boolean {
  return /^\/competitions\/[^/]+\/results(\/|$)/.test(pathname);
}

function isInSection(pathname: string, href: string): boolean {
  // The whole public side, for the "Publik vy" link.
  if (href === "/") {
    return pathname === "/" || pathname.startsWith("/competitions") || pathname.startsWith("/results");
  }
  if (href === "/competitions") {
    return (pathname === href || pathname.startsWith(`${href}/`)) && !isCompetitionResults(pathname);
  }
  if (href === "/results") {
    return pathname === href || pathname.startsWith(`${href}/`) || isCompetitionResults(pathname);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

// The longest match wins, so that /admin/settings does not also mark /admin.
function currentHref(pathname: string, items: Item[]): string | undefined {
  return items
    .filter((item) => isInSection(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

export default function NavMenu() {
  const pathname = usePathname();
  const { token, role } = useSession();

  // Nothing until the session is read, so a signed-in user never sees "Logga in" flash by.
  if (token === undefined) return null;

  const items = (token && role && BY_ROLE[role]) || SIGNED_OUT;
  const current = currentHref(pathname, items);

  return (
    <nav aria-label="Huvudmeny">
      <ul className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((item) => (
          <li key={item.href}>
            <GuardedLink
              href={item.href}
              confirmLeavingClass={item.leavesClass}
              {...(item.newTab && { target: "_blank", rel: "noopener" })}
              // "page" for the page itself, "true" for a page further down in the same section.
              aria-current={item.href === current ? (pathname === item.href ? "page" : "true") : undefined}
              className="inline-flex min-h-11 items-center whitespace-nowrap rounded px-2 font-medium text-white underline-offset-8 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-[current]:font-extrabold aria-[current]:underline aria-[current]:decoration-4"
            >
              {item.label}
            </GuardedLink>
          </li>
        ))}
        {token && (
          <li>
            <LogoutButton />
          </li>
        )}
      </ul>
    </nav>
  );
}
