import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SortableList from "./SortableList";

// A row being dragged over a much taller one, which jsdom has no layout to produce.
vi.mock("@dnd-kit/sortable", async () => ({
  ...(await vi.importActual<typeof import("@dnd-kit/sortable")>("@dnd-kit/sortable")),
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    setActivatorNodeRef: () => {},
    transform: { x: 0, y: -40, scaleX: 1, scaleY: 11 },
    transition: undefined,
    isDragging: true,
  }),
}));

describe("SortableList", () => {
  it("moves a dragged row without stretching it", () => {
    render(
      <SortableList
        items={["Buster"]}
        getId={(dog) => dog}
        getLabel={(dog) => dog}
        reorderable
        onMove={() => {}}
        renderItem={(dog) => dog}
      />,
    );

    expect(screen.getByRole("listitem").style.transform).toBe("translate3d(0px, -40px, 0px)");
  });
});
