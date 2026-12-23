"use client";

import { useId, useState, type ReactNode } from "react";
import ClassStatusBadge from "@/components/ClassStatusBadge";
import StartList from "@/components/StartList";
import { CLASS_STATUS, SIZE_CATEGORIES } from "@/lib/classEnums";

// What the row of a size says it opens: the participants until the start order is drawn, and the start list
// from then on. It is the same list, which is where the start order is drawn.
export function panelLabel({ status, isDrawn }: { status: number; isDrawn: boolean }) {
  return status === CLASS_STATUS.Draft && !isDrawn ? "Deltagare" : "Startlista";
}

// The sizes of one class, one below the other. Each start list opens right under its own row, and
// any number can be open at once, so opening one never moves the rows that are already on screen.
// renderActions puts extra controls (such as a delete button) at the end of a size's row.
export default function SizeStartLists<
  T extends { id: string; sizeCategory: number; status: number; entryCount: number; isDrawn: boolean },
>({
  sizes,
  renderActions,
  onClassMayHaveChanged,
}: {
  sizes: T[];
  renderActions?: (size: T) => ReactNode;
  // Called when drawing or publishing a start list may have changed what its row shows.
  onClassMayHaveChanged?: () => void;
}) {
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const panelIdPrefix = useId();

  function toggle(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <ul className="mt-2 divide-y border-y">
      {sizes.map((c) => {
        const sizeLabel = SIZE_CATEGORIES.find((s) => s.value === c.sizeCategory)?.label;
        const isOpen = openIds.has(c.id);
        const panelId = `${panelIdPrefix}-${c.id}`;
        // A size with nobody entered is set apart, not hidden: the secretariat can still open it, take a late
        // entry and finish it (#173).
        const isEmpty = c.entryCount === 0;
        return (
          <li key={c.id}>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => toggle(c.id)}
                aria-expanded={isOpen}
                aria-controls={isOpen ? panelId : undefined}
                className={`flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 px-3 text-left text-sm hover:bg-lavender focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-purple ${
                  isEmpty ? "text-gray-600" : "text-navy"
                }`}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span>
                    {sizeLabel} · <span className={isEmpty ? undefined : "text-gray-700"}>{isEmpty ? "Inga ekipage" : `${c.entryCount} ekipage`}</span>
                  </span>
                  {/* The space keeps the status a separate word in the name of the button. */}{" "}
                  <ClassStatusBadge status={c.status} />
                </span>
                {/* The space keeps what the row opens a separate word from the status in the name of the button. */}{" "}
                <span className="flex items-center gap-3">
                  <span className="whitespace-nowrap">{panelLabel(c)}</span>
                  <span aria-hidden="true">{isOpen ? "▲" : "▼"}</span>
                </span>
              </button>
              {renderActions && <div className="shrink-0 px-2">{renderActions(c)}</div>}
            </div>
            {isOpen && (
              <div id={panelId} className="px-3 pb-3">
                <StartList classId={c.id} onClassMayHaveChanged={onClassMayHaveChanged} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
