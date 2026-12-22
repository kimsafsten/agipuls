import { CLASS_STATUS, CLASS_STATUSES } from "@/lib/classEnums";

// The text says the status; the colour only helps to tell the rows apart at a glance.
const STATUS_COLORS: Record<number, string> = {
  [CLASS_STATUS.Draft]: "border-gray-300 bg-gray-100 text-gray-800",
  [CLASS_STATUS.StartListPublished]: "border-purple/30 bg-lavender text-purple",
  [CLASS_STATUS.Started]: "border-amber-300 bg-amber-100 text-amber-900",
  [CLASS_STATUS.Finished]: "border-green-300 bg-green-100 text-green-900",
};

// The badge sits next to the word "Startlista", so the full label would say it twice.
const SHORT_LABELS: Partial<Record<number, string>> = {
  [CLASS_STATUS.StartListPublished]: "Publicerad",
};

// full: for a place with no word like "Startlista" beside it, where the short label would say too little.
export default function ClassStatusBadge({ status, full = false }: { status: number; full?: boolean }) {
  const label = (!full && SHORT_LABELS[status]) || CLASS_STATUSES.find((s) => s.value === status)?.label;
  if (!label) return null;

  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[status]}`}>{label}</span>
  );
}
