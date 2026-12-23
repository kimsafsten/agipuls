import { AWARD_COLOUR } from "@/components/AwardMark";
import RosetteIcon from "@/components/RosetteIcon";
import TrophyIcon from "@/components/TrophyIcon";
import { describeAward, type AwardsDto } from "@/lib/awards";

// Who gets a prize and a rosette in a class, on one line. Nothing is shown while no rule is set
// for either of them. coloured gives the icons the colours they have in the result list, which is what
// the line explains; the printed sheets leave it out.
export default function AwardRules({
  prize,
  rosette,
  className = "",
  coloured = false,
}: AwardsDto & { className?: string; coloured?: boolean }) {
  if (prize.rule === null && rosette.rule === null) return null;

  return (
    <p className={`flex flex-wrap gap-x-4 gap-y-1 ${className}`}>
      {prize.rule !== null && (
        <span className="flex items-center gap-1">
          <TrophyIcon className={`h-4 w-4 ${coloured ? AWARD_COLOUR.prize : ""}`} /> Pris: {describeAward(prize)}
        </span>
      )}
      {rosette.rule !== null && (
        <span className="flex items-center gap-1">
          <RosetteIcon className={`h-4 w-4 ${coloured ? AWARD_COLOUR.rosette : ""}`} /> Rosett: {describeAward(rosette)}
        </span>
      )}
    </p>
  );
}
