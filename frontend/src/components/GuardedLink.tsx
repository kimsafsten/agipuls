"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { hasUnsavedChanges } from "@/lib/unsavedChanges";

// A link that asks before leaving a page with unsaved input. The beforeunload warning does not
// fire on in-app navigation. The flag is left alone: it is cleared when the form unmounts.
export default function GuardedLink(props: Omit<ComponentProps<typeof Link>, "onNavigate">) {
  return (
    <Link
      {...props}
      onNavigate={(e) => {
        if (hasUnsavedChanges() && !window.confirm("Det finns en tid som inte är sparad. Lämna sidan ändå?")) {
          e.preventDefault();
        }
      }}
    />
  );
}
