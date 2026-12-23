import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DraftAwards from "./DraftAwards";
import { AWARD_RULE, UNSET_CHOICE } from "@/lib/awards";

const countOf = (count: string) => ({
  prize: UNSET_CHOICE,
  rosette: { rule: AWARD_RULE.Count, count, clearOnly: false },
});

describe("DraftAwards", () => {
  it("opens by itself for a choice that isn't complete, and stays open once it is", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DraftAwards choices={countOf("")} onChange={vi.fn()} />);

    expect(screen.getByRole("group", { name: "Rosett" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Klar" })).toBeDisabled();

    // Filling the count in must not fold the form away under the admin's hands.
    rerender(<DraftAwards choices={countOf("2")} onChange={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Rosett" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Klar" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Klar" }));
    expect(screen.queryByRole("group", { name: "Rosett" })).not.toBeInTheDocument();
    expect(screen.getByText("Rosett: Antal: 2")).toBeInTheDocument();
  });
});
