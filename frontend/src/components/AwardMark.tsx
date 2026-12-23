import RosetteIcon from "@/components/RosetteIcon";
import TrophyIcon from "@/components/TrophyIcon";

export type AwardKind = "prize" | "rosette";

// The colour of each award wherever it is shown in colour (not on the printed sheets), so a legend and the
// marks it explains match. amber-700 rather than 600: it has more contrast against a white row.
export const AWARD_COLOUR: Record<AwardKind, string> = { prize: "text-amber-700", rosette: "text-purple" };

const LABEL: Record<AwardKind, string> = { prize: "Pris", rosette: "Rosett" };

// The icon is the only thing sighted users get, so the label is also its tooltip; screen readers get it as text.
// className goes to the icon (size and colour).
export default function AwardMark({ kind, className }: { kind: AwardKind; className?: string }) {
  const Icon = kind === "prize" ? TrophyIcon : RosetteIcon;
  return (
    <span title={LABEL[kind]} className="inline-flex">
      <Icon className={className} />
      <span className="sr-only">{LABEL[kind]}</span>
    </span>
  );
}
