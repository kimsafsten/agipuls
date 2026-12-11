import type { ComponentProps } from "react";
import { vi } from "vitest";

// Stand-in for next/link. Outside Next's build, next/link is the Pages Router's Link, which does
// nothing without a router, and the app router's Link can't be loaded. This keeps the contract the
// app relies on: onNavigate runs first and can cancel the navigation.
export const navigate = vi.fn();

type Props = ComponentProps<"a"> & {
  href: string;
  onNavigate?: (e: { preventDefault: () => void }) => void;
};

export default function Link({ href, onNavigate, children, ...props }: Props) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        let cancelled = false;
        onNavigate?.({ preventDefault: () => (cancelled = true) });
        if (!cancelled) navigate(href);
      }}
    >
      {children}
    </a>
  );
}
