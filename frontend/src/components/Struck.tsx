import type { ReactNode } from "react";

// A struck entry stays on every list, with its name crossed out.
export default function Struck({ struck, children }: { struck: boolean; children: ReactNode }) {
  return struck ? (
    <s className="text-gray-500" title="Struken">
      {children}
    </s>
  ) : (
    <>{children}</>
  );
}
