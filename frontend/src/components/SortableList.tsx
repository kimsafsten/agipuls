"use client";

import { useId, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type ScreenReaderInstructions,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import InfoHint from "@/components/InfoHint";
import { firstAllowedPosition } from "@/lib/runningOrder";

type SortableListProps<T> = {
  items: T[];
  getId: (item: T) => string;
  // Names the item for screen readers and for the labels of its move buttons.
  getLabel: (item: T) => string;
  // A locked item has completed its run: it can't be moved, and nothing can go before it.
  isLocked?: (item: T) => boolean;
  // False shows the list as it is, without anything to move it with.
  reorderable: boolean;
  // A move is being saved; wait for it before the next one.
  busy?: boolean;
  // `newPosition` is 1-based.
  onMove: (id: string, newPosition: number) => void;
  renderItem: (item: T) => ReactNode;
  // Shown in full width above an item's row, inside its list item.
  renderAbove?: (item: T) => ReactNode;
  // True leaves out an item's drag handle; its move buttons stay.
  hideHandle?: (item: T) => boolean;
  // True leaves out an item's move buttons; its drag handle stays.
  hideMoveButtons?: (item: T) => boolean;
  // Makes the handle and the move buttons at least 44x44 px, for a screen used by touch.
  touch?: boolean;
  // Explains the handle and the buttons in a hint above the list. One for the list, not one for each row.
  hint?: string;
  className?: string;
};

const instructions: ScreenReaderInstructions = {
  draggable:
    "Tryck på mellanslag för att lyfta. Flytta med piltangenterna, släpp med mellanslag och avbryt med Escape.",
};

// A list that can be reordered with the mouse, with touch and with the keyboard. Each row has a
// handle to drag by, so scrolling the list with a finger doesn't move anything, and move up and
// move down buttons as a fallback.
export default function SortableList<T>({
  items,
  getId,
  getLabel,
  isLocked = () => false,
  reorderable,
  busy = false,
  onMove,
  renderItem,
  renderAbove,
  hideHandle,
  hideMoveButtons,
  touch = false,
  hint,
  className,
}: SortableListProps<T>) {
  // Next renders on the server too, so dnd-kit's generated ids would not match the browser's.
  const contextId = useId();
  const sensors = useSensors(
    // A few pixels of movement before a drag starts, so clicking a row still just clicks it.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (!reorderable) {
    return (
      <ul className={className}>
        {items.map((item) => (
          <li key={getId(item)}>
            {renderAbove?.(item)}
            {renderItem(item)}
          </li>
        ))}
      </ul>
    );
  }

  const ids = items.map(getId);
  const locked = items.map(isLocked);

  const labelOf = (id: string | number) => {
    const index = ids.indexOf(String(id));
    return index === -1 ? "" : getLabel(items[index]);
  };
  const positionOf = (id: string | number) => `${ids.indexOf(String(id)) + 1} av ${ids.length}`;

  // Where the entry ends up when dropped on `overId`: dropping on or above a dog that has run
  // puts it right after that dog.
  const landingPosition = (activeId: string, overId: string) =>
    Math.max(ids.indexOf(overId) + 1, firstAllowedPosition(locked, ids.indexOf(activeId)));

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Du lyfte ${labelOf(active.id)}, plats ${positionOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${labelOf(active.id)} är nu över plats ${positionOf(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${labelOf(active.id)} släpptes på plats ${landingPosition(String(active.id), String(over.id))} av ${ids.length}.`
        : `${labelOf(active.id)} släpptes och är kvar på plats ${positionOf(active.id)}.`,
    onDragCancel: ({ active }) => `Flytten avbröts. ${labelOf(active.id)} är kvar på plats ${positionOf(active.id)}.`,
  };

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    onMove(ids[from], landingPosition(ids[from], ids[to]));
  }

  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      accessibility={{ announcements, screenReaderInstructions: instructions }}
      onDragEnd={handleDragEnd}
    >
      {hint && (
        <div className="flex items-center justify-end gap-1 text-sm text-gray-700">
          Ändra ordning
          <InfoHint label="Förklaring: ändra ordning" align="right">
            {hint}
          </InfoHint>
        </div>
      )}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className={className}>
          {items.map((item, index) => (
            <SortableRow
              key={ids[index]}
              id={ids[index]}
              label={getLabel(item)}
              locked={locked[index]}
              busy={busy}
              canMoveUp={index + 1 > firstAllowedPosition(locked, index)}
              canMoveDown={index + 1 < items.length}
              onMoveUp={() => onMove(ids[index], index)}
              onMoveDown={() => onMove(ids[index], index + 2)}
              above={renderAbove?.(item)}
              noHandle={hideHandle?.(item) ?? false}
              noMoveButtons={hideMoveButtons?.(item) ?? false}
              touch={touch}
            >
              {renderItem(item)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

type SortableRowProps = {
  id: string;
  label: string;
  locked: boolean;
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  above: ReactNode;
  noHandle: boolean;
  noMoveButtons: boolean;
  touch: boolean;
  children: ReactNode;
};

function SortableRow({
  id,
  label,
  locked,
  busy,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  above,
  noHandle,
  noMoveButtons,
  touch,
  children,
}: SortableRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    // A locked row can still be dropped on, which then puts the entry after it.
    disabled: { draggable: locked || busy },
  });

  // The blank spaces are as wide as what they stand in for, so that the rows line up.
  const handleWidth = touch ? "w-11" : "w-8";
  const buttonsWidth = touch ? "w-13" : "w-10";
  const moveButtonClass = `${touch ? "h-11 w-11" : "h-7 w-8"} rounded text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-purple disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent`;

  return (
    <li
      ref={setNodeRef}
      // Translate only: Transform would also scale the dragged row to the height of the one it is over.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "relative z-10 bg-white shadow-lg" : undefined}
    >
      {above}
      <div className="flex items-center">
        {locked || noHandle ? (
          <span className={`${handleWidth} shrink-0`} aria-hidden="true" />
        ) : (
          // touch-none on the handle only: the rest of the row scrolls as usual under a finger.
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            disabled={busy}
            aria-label={`Dra för att flytta ${label}`}
            className={`flex h-11 ${handleWidth} shrink-0 cursor-grab touch-none items-center justify-center rounded text-gray-500 hover:text-navy focus-visible:outline-2 focus-visible:outline-purple active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
              <circle cx="3" cy="3" r="1.6" />
              <circle cx="9" cy="3" r="1.6" />
              <circle cx="3" cy="9" r="1.6" />
              <circle cx="9" cy="9" r="1.6" />
              <circle cx="3" cy="15" r="1.6" />
              <circle cx="9" cy="15" r="1.6" />
            </svg>
          </button>
        )}

        <div className="min-w-0 flex-1">{children}</div>

        {locked || noMoveButtons ? (
          <span className={`${buttonsWidth} shrink-0`} aria-hidden="true" />
        ) : (
          <div className={`flex shrink-0 flex-col px-1 ${touch ? "gap-2 py-1" : ""}`}>
            <button
              type="button"
              onClick={onMoveUp}
              disabled={busy || !canMoveUp}
              aria-label={`Flytta ${label} uppåt`}
              className={moveButtonClass}
            >
              ↑
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={busy || !canMoveDown}
              aria-label={`Flytta ${label} nedåt`}
              className={moveButtonClass}
            >
              ↓
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
