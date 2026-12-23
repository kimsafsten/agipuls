"use client";

import Link from "next/link";
import StatusPage from "@/components/StatusPage";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/lib/buttonStyles";

// Shown when a page fails while it renders. The message of the error is left out on purpose: it is
// in English and meant for developers. Logging it is part of #127.
// retry fetches the page again and renders it anew, which reset alone would not do.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <StatusPage
      heading="Något gick fel"
      actions={
        <>
          <button type="button" onClick={retry} className={PRIMARY_BUTTON_CLASS}>
            Försök igen
          </button>
          <Link href="/" className={SECONDARY_BUTTON_CLASS}>
            Till startsidan
          </Link>
        </>
      }
    >
      Sidan kunde inte visas. Försök igen, eller gå till startsidan om det inte hjälper.
    </StatusPage>
  );
}
