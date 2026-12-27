import type { ReactNode } from "react";
import InfoHint from "@/components/InfoHint";

// Says what the handle and the arrows of a running order do, without the text taking room all the time.
export default function ReorderHint({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-1 text-sm text-gray-700 ${className}`}>
      Ändra ordning
      <InfoHint label="Förklaring: ändra ordning">{children}</InfoHint>
    </div>
  );
}
