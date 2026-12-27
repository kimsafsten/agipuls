import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SizeStartLists, { panelLabel } from "./SizeStartLists";

vi.mock("@/components/StartList", () => ({
  __esModule: true,
  // The real start list has buttons and links of its own, so the stub has a button too.
  default: ({ classId, onClassMayHaveChanged }: { classId: string; onClassMayHaveChanged?: () => void }) => (
    <div>
      stub-start-list {classId}
      <button type="button">stub-action {classId}</button>
      <button type="button" onClick={onClassMayHaveChanged}>
        stub-publish {classId}
      </button>
    </div>
  ),
}));

const sizes = [
  { id: "c1", sizeCategory: 0, status: 0, entryCount: 12, isDrawn: false },
  { id: "c2", sizeCategory: 1, status: 1, entryCount: 1, isDrawn: true },
  { id: "c3", sizeCategory: 2, status: 3, entryCount: 0, isDrawn: true },
];

describe("SizeStartLists", () => {
  it("lists the sizes in the given order, each in its own row, with every start list closed", () => {
    render(<SizeStartLists sizes={sizes} />);

    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByRole("button").textContent)).toEqual([
      "XS · 12 ekipage Utkast Deltagare▼",
      "S · 1 ekipage Publicerad Startlista▼",
      "M · Inga ekipage Avslutad Startlista▼",
    ]);
    expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument();
  });

  it.each([
    [0, false, "Deltagare"],
    [0, true, "Startlista"],
    [1, true, "Startlista"],
    [2, true, "Startlista"],
    [3, true, "Startlista"],
  ])("calls a size with status %i, drawn %s, %s", (status, isDrawn, label) => {
    expect(panelLabel({ status, isDrawn })).toBe(label);
  });

  it("says Startlista, not Deltagare, once the start order is drawn, although the size is still a draft", () => {
    render(<SizeStartLists sizes={[{ id: "c1", sizeCategory: 0, status: 0, entryCount: 12, isDrawn: true }]} />);

    expect(screen.getByRole("button", { name: /^xs · .*utkast startlista/i })).toBeInTheDocument();
  });

  it("says how many are entered in each size, in the row of that size", () => {
    render(<SizeStartLists sizes={sizes} />);

    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]).getByText("12 ekipage")).toBeInTheDocument();
    expect(within(rows[1]).getByText("1 ekipage")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Inga ekipage")).toBeInTheDocument();
  });

  it("sets a size with nobody entered apart, but keeps it open to the secretariat", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} />);

    const rows = screen.getAllByRole("listitem");
    const empty = within(rows[2]).getByRole("button");
    expect(empty).toHaveClass("text-gray-600");
    expect(empty).not.toHaveClass("text-navy");
    expect(within(rows[0]).getByRole("button")).toHaveClass("text-navy");
    // The count is muted along with the row, not left darker than the size label next to it.
    expect(within(rows[2]).getByText("Inga ekipage")).not.toHaveClass("text-gray-700");
    expect(within(rows[0]).getByText("12 ekipage")).toHaveClass("text-gray-700");

    await user.click(empty);
    expect(screen.getByText("stub-start-list c3")).toBeInTheDocument();
  });

  // Drawing an empty class numbers nothing, so it stays "Deltagare" and open to the start list, where it is
  // drawn and published (#278).
  it("opens an empty draft size, which stays Deltagare, to the start list where it is drawn and published", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={[{ id: "c1", sizeCategory: 0, status: 0, entryCount: 0, isDrawn: false }]} />);

    await user.click(screen.getByRole("button", { name: /^xs · inga ekipage utkast deltagare/i }));

    expect(screen.getByText("stub-start-list c1")).toBeInTheDocument();
  });

  it("says the status of each size in words, as part of the name of its button", () => {
    render(<SizeStartLists sizes={sizes} />);

    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]).getByRole("button", { name: /^xs · .*utkast deltagare/i })).toBeInTheDocument();
    expect(within(rows[1]).getByText("Publicerad")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Avslutad")).toBeInTheDocument();
  });

  it("tells the page when a start list has been published", async () => {
    const onClassMayHaveChanged = vi.fn();
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} onClassMayHaveChanged={onClassMayHaveChanged} />);

    await user.click(screen.getByRole("button", { name: /^xs · .*deltagare/i }));
    expect(onClassMayHaveChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "stub-publish c1" }));

    expect(onClassMayHaveChanged).toHaveBeenCalledTimes(1);
  });

  it("opens a start list under its own row and closes it again", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} />);

    const toggle = screen.getByRole("button", { name: /^s · .*startlista/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const row = screen.getAllByRole("listitem")[1];
    expect(within(row).getByText("stub-start-list c2")).toBeInTheDocument();
    expect(screen.getAllByText(/stub-start-list/)).toHaveLength(1);
    // The button points at the start list it opened.
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toContainElement(
      screen.getByText("stub-start-list c2"),
    );

    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument();
  });

  it("keeps one start list open when another is opened", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} />);

    await user.click(screen.getByRole("button", { name: /^xs · .*deltagare/i }));
    await user.click(screen.getByRole("button", { name: /^m · .*startlista/i }));

    expect(screen.getByText("stub-start-list c1")).toBeInTheDocument();
    expect(screen.getByText("stub-start-list c3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^xs · .*deltagare/i }));

    expect(screen.queryByText("stub-start-list c1")).not.toBeInTheDocument();
    expect(screen.getByText("stub-start-list c3")).toBeInTheDocument();
  });

  it("opens from the keyboard", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} />);

    await user.tab();
    expect(screen.getByRole("button", { name: /^xs · .*deltagare/i })).toHaveFocus();
    await user.keyboard("{Enter}");
    // The start list comes right after its own row, before the next size.
    await user.tab();
    expect(screen.getByRole("button", { name: "stub-action c1" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "stub-publish c1" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: /^s · .*startlista/i })).toHaveFocus();
    await user.keyboard(" ");

    expect(screen.getByText("stub-start-list c1")).toBeInTheDocument();
    expect(screen.getByText("stub-start-list c2")).toBeInTheDocument();
  });

  it("puts the extra actions of each size at the end of its own row, outside the toggle button", async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();
    render(
      <SizeStartLists
        sizes={sizes}
        renderActions={(size) => (
          <button type="button" onClick={() => onRemove(size.id)}>
            remove {size.id}
          </button>
        )}
      />,
    );

    const secondRow = screen.getAllByRole("listitem")[1];
    await user.click(within(secondRow).getByRole("button", { name: "remove c2" }));

    expect(onRemove).toHaveBeenCalledWith("c2");
    expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument();
  });
});
