import type { Metadata } from "next";
import Link from "next/link";
import StatusPage from "@/components/StatusPage";
import { PRIMARY_BUTTON_CLASS } from "@/lib/buttonStyles";

export const metadata: Metadata = { title: "Sidan finns inte · AgiPuls" };

export default function NotFound() {
  return (
    <StatusPage
      heading="Sidan finns inte"
      actions={
        <Link href="/" className={PRIMARY_BUTTON_CLASS}>
          Till startsidan
        </Link>
      }
    >
      Adressen kan vara felskriven, eller så har sidan flyttats eller tagits bort.
    </StatusPage>
  );
}
