import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SizeStartLists from "./SizeStartLists";

vi.mock("@/components/StartList", () => ({
  __esModule: true,
  default: ({ classId }: { classId: string }) => <div>stub-start-list {classId}</div>,
}));

const sizes = [
  { id: "c1", sizeCategory: 0 },
  { id: "c2", sizeCategory: 1 },
  { id: "c3", sizeCategory: 2 },
];

describe("SizeStartLists", () => {
  it("lists the sizes in the given order, each in its own row, with every start list closed", () => {
    render(<SizeStartLists sizes={sizes} />);

    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByRole("button").textContent)).toEqual([
      "XS · Startlista▼",
      "S · Startlista▼",
      "M · Startlista▼",
    ]);
    expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument();
  });

  it("opens a start list under its own row and closes it again", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} />);

    const toggle = screen.getByRole("button", { name: /^s · startlista/i });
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

    await user.click(screen.getByRole("button", { name: /^xs · startlista/i }));
    await user.click(screen.getByRole("button", { name: /^m · startlista/i }));

    expect(screen.getByText("stub-start-list c1")).toBeInTheDocument();
    expect(screen.getByText("stub-start-list c3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^xs · startlista/i }));

    expect(screen.queryByText("stub-start-list c1")).not.toBeInTheDocument();
    expect(screen.getByText("stub-start-list c3")).toBeInTheDocument();
  });

  it("opens from the keyboard", async () => {
    const user = userEvent.setup();
    render(<SizeStartLists sizes={sizes} />);

    await user.tab();
    expect(screen.getByRole("button", { name: /^xs · startlista/i })).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard(" ");

    expect(screen.getByText("stub-start-list c1")).toBeInTheDocument();
    expect(screen.getByText("stub-start-list c2")).toBeInTheDocument();
  });
});
