"use client";

import { useId, useState, type ReactNode } from "react";
import ClassStatusBadge from "@/components/ClassStatusBadge";
import StartList from "@/components/StartList";
import { SIZE_CATEGORIES } from "@/lib/classEnums";

// The sizes of one class, one below the other. Each start list opens right under its own row, and
// any number can be open at once, so opening one never moves the rows that are already on screen.
// renderActions puts extra controls (such as a delete button) at the end of a size's row.
export default function SizeStartLists<
  T extends { id: string; sizeCategory: number; status: number; entryCount: number },
>({
  sizes,
  renderActions,
  onStatusMayHaveChanged,
}: {
  sizes: T[];
  renderActions?: (size: T) => ReactNode;
  // Called when publishing a start list may have changed the status shown on its row.
  onStatusMayHaveChanged?: () => void;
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
        return (
          <li key={c.id}>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => toggle(c.id)}
                aria-expanded={isOpen}
                aria-controls={isOpen ? panelId : undefined}
                className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 px-3 text-left text-sm text-navy hover:bg-lavender focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-purple"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span>{sizeLabel} · Startlista</span>
                  {/* The space keeps the status a separate word in the name of the button. */}{" "}
                  <ClassStatusBadge status={c.status} />
                </span>
                {/* The space keeps the count a separate word from the status in the name of the button. */}{" "}
                <span className="flex items-center gap-3">
                  <span className="whitespace-nowrap text-gray-700">{c.entryCount} ekipage</span>
                  <span aria-hidden="true">{isOpen ? "▲" : "▼"}</span>
                </span>
              </button>
              {renderActions && <div className="shrink-0 px-2">{renderActions(c)}</div>}
            </div>
            {isOpen && (
              <div id={panelId} className="px-3 pb-3">
                <StartList classId={c.id} onStatusMayHaveChanged={onStatusMayHaveChanged} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
