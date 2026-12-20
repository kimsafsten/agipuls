import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ClassAwards from "./ClassAwards";
import { CLASS_STATUS } from "@/lib/classEnums";
import { UNSET_AWARD } from "@/lib/awards";

describe("ClassAwards", () => {
  it("moves focus into the form, and back to the button when it is cancelled", async () => {
    const user = userEvent.setup();
    render(
      <ClassAwards
        classId="class-1"
        status={CLASS_STATUS.StartListPublished}
        levelName="Blåbär"
        awards={{ prize: UNSET_AWARD, rosette: UNSET_AWARD }}
        onSaved={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Ange priser och rosetter" }));
    // The first choice that is made, in the first of the two groups.
    expect(screen.getAllByRole("radio", { checked: true })[0]).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Avbryt" }));
    expect(screen.getByRole("button", { name: "Ange priser och rosetter" })).toHaveFocus();
  });
});
