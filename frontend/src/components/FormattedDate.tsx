import { formatDate, formatDateShort } from "@/lib/formatDate";

// A date written out in Swedish: in full from the sm breakpoint up, short ("Mån 28 dec -26") below
// it. The full text is always in the page for screen readers, and the date is kept on one line so
// that a line break falls before or after it, not in the middle.
export default function FormattedDate({ iso }: { iso: string }) {
  const full = formatDate(iso);
  if (full === iso) return <>{iso}</>;

  return (
    <time dateTime={iso} className="whitespace-nowrap">
      <span className="sr-only sm:not-sr-only">{full}</span>
      <span aria-hidden="true" className="sm:hidden">
        {formatDateShort(iso)}
      </span>
    </time>
  );
}
