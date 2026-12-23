import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ClassGroupForm, { RuleSetDto } from "./ClassGroupForm";

const ruleSets: RuleSetDto[] = [
  { id: "rs-1", name: "Officiella regler", isDefault: true },
  { id: "rs-2", name: "Clear round", isDefault: false },
];

describe("ClassGroupForm", () => {
  it("shows a validation error when Level is Annat and no custom level name is given", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<ClassGroupForm ruleSets={ruleSets} onSubmit={onSubmit} />);

    await user.selectOptions(screen.getByLabelText("Nivå"), "Annat");
    await user.click(screen.getByRole("button", { name: "Skapa klass" }));

    expect(await screen.findByText(/krävs/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the entered values, with judge name optional", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ClassGroupForm ruleSets={ruleSets} onSubmit={onSubmit} />);

    await user.selectOptions(screen.getByLabelText("Typ"), "B");
    await user.selectOptions(screen.getByLabelText("Nivå"), "Hoppklass");
    await user.selectOptions(screen.getByLabelText("Regelset"), "Clear round");
    await user.click(screen.getByRole("button", { name: "Skapa klass" }));

    expect(onSubmit).toHaveBeenCalledWith({
      type: 1,
      level: 1,
      customLevelName: null,
      ruleSetId: "rs-2",
      judgeName: "",
    });
  });

  it("includes the custom level name when Level is Annat", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ClassGroupForm ruleSets={ruleSets} onSubmit={onSubmit} />);

    await user.selectOptions(screen.getByLabelText("Nivå"), "Annat");
    await user.type(screen.getByLabelText("Eget nivånamn"), "Nybörjare");
    await user.type(screen.getByLabelText("Domare (valfritt)"), "Sara Lindh");
    await user.click(screen.getByRole("button", { name: "Skapa klass" }));

    expect(onSubmit).toHaveBeenCalledWith({
      type: 0,
      level: 4,
      customLevelName: "Nybörjare",
      ruleSetId: "rs-1",
      judgeName: "Sara Lindh",
    });
  });

  it("starts with the default rule set even when it is not first in the list", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <ClassGroupForm
        ruleSets={[
          { id: "rs-five", name: "5 vägringar", isDefault: false },
          { id: "rs-official", name: "Officiella regler", isDefault: true },
        ]}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Skapa klass" }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ ruleSetId: "rs-official" }));
  });

  it("shows an error message when onSubmit rejects", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    render(<ClassGroupForm ruleSets={ruleSets} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Skapa klass" }));

    expect(await screen.findByText(/kunde inte skapa/i)).toBeInTheDocument();
  });

  it("limits how long the custom level name and the judge name can be", async () => {
    const user = userEvent.setup();
    render(<ClassGroupForm ruleSets={ruleSets} onSubmit={vi.fn()} />);

    await user.selectOptions(screen.getByLabelText("Nivå"), "Annat");

    expect(screen.getByLabelText("Eget nivånamn")).toHaveAttribute("maxlength", "50");
    expect(screen.getByLabelText("Domare (valfritt)")).toHaveAttribute("maxlength", "100");
  });
});
