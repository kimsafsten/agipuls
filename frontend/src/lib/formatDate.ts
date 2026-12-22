// The full form takes its weekday and month names from Intl, whose Swedish data is present in
// every browser and in the Node that runs the tests. The short form hard-codes its names, since
// Intl has no "Tors" or "-26" style to ask for.
const fullFormatter = new Intl.DateTimeFormat("sv-SE", { dateStyle: "full", timeZone: "UTC" });

const WEEKDAYS_SHORT = ["Sön", "Mån", "Tis", "Ons", "Tors", "Fre", "Lör"];
const MONTHS_SHORT = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

// The date is read as UTC, so the day does not shift with the reader's time zone. Null for a
// value that is not a date.
function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// "2026-12-24" -> "torsdag 24 december 2026". A value that is not a date is returned as it is,
// so that a bad value shows up in the page instead of crashing it.
export function formatDate(iso: string): string {
  const date = parseIsoDate(iso);
  return date ? fullFormatter.format(date) : iso;
}

// "2026-12-28" -> "Mån 28 dec -26", for narrow screens.
export function formatDateShort(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  const year = String(date.getUTCFullYear() % 100).padStart(2, "0");
  return `${WEEKDAYS_SHORT[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]} -${year}`;
}
