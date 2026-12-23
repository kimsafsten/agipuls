import RosetteIcon from "@/components/RosetteIcon";
import TrophyIcon from "@/components/TrophyIcon";
import { describeAward, type AwardsDto } from "@/lib/awards";

// Who gets a prize and a rosette in a class, on one line. Nothing is shown while no rule is set
// for either of them.
export default function AwardRules({ prize, rosette, className = "" }: AwardsDto & { className?: string }) {
  if (prize.rule === null && rosette.rule === null) return null;

  return (
    <p className={`flex flex-wrap gap-x-4 gap-y-1 ${className}`}>
      {prize.rule !== null && (
        <span className="flex items-center gap-1">
          <TrophyIcon /> Pris: {describeAward(prize)}
        </span>
      )}
      {rosette.rule !== null && (
        <span className="flex items-center gap-1">
          <RosetteIcon /> Rosett: {describeAward(rosette)}
        </span>
      )}
    </p>
  );
}
