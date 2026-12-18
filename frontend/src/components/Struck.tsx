import type { ReactNode } from "react";

// A struck entry stays on every list, with its name crossed out. The strikethrough alone isn't
// announced by screen readers, so the state is also given as text that is only visible to them.
export default function Struck({ struck, children }: { struck: boolean; children: ReactNode }) {
  return struck ? (
    <>
      <s className="text-gray-600" title="Struken">
        {children}
      </s>
      <span className="sr-only"> (struken)</span>
    </>
  ) : (
    <>{children}</>
  );
}
