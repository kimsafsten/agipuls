import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ClassGroupEditForm from "./ClassGroupEditForm";
import { RuleSetDto } from "./ClassGroupForm";
import { ApiError } from "@/lib/api";

const ruleSets: RuleSetDto[] = [
  { id: "rs-1", name: "Officiella regler", isDefault: true },
  { id: "rs-2", name: "Clear round", isDefault: false },
];

function OpenableForm() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Redigera klass
      </button>
      {open && (
        <ClassGroupEditForm
          ruleSets={ruleSets}
          showCustomLevelName={false}
          ruleSetLocked={false}
          initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: null }}
          onSubmit={vi.fn()}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}

describe("ClassGroupEditForm", () => {
  it("puts focus back on the button that opened it when it is closed", async () => {
    const user = userEvent.setup();
    render(<OpenableForm />);

    await user.click(screen.getByRole("button", { name: "Redigera klass" }));
    await user.click(screen.getByRole("button", { name: "Avbryt" }));

    expect(screen.getByRole("button", { name: "Redigera klass" })).toHaveFocus();
  });

  it("pre-fills the fields from initialValues", () => {
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "Sara Lindh", customLevelName: null }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Regelset")).toHaveValue("rs-1");
    expect(screen.getByLabelText("Domare (valfritt)")).toHaveValue("Sara Lindh");
    expect(screen.queryByLabelText("Eget nivånamn")).not.toBeInTheDocument();
  });

  it("shows a validation error when the custom level name is required but blank", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: "" }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText(/krävs/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the updated values", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "Sara Lindh", customLevelName: null }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Regelset"), "Clear round");
    await user.clear(screen.getByLabelText("Domare (valfritt)"));
    await user.type(screen.getByLabelText("Domare (valfritt)"), "Ny Domare");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(onSubmit).toHaveBeenCalledWith({
      ruleSetId: "rs-2",
      judgeName: "Ny Domare",
      customLevelName: null,
    });
  });

  it("calls onCancel when Avbryt is clicked", async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: null }}
        onSubmit={vi.fn()}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Avbryt" }));

    expect(onCancel).toHaveBeenCalled();
  });

  it("shows an error message when onSubmit rejects", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: null }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText(/kunde inte spara/i)).toBeInTheDocument();
  });

  it("disables the rule set of a locked class and keeps it when saving", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: null }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    const select = screen.getByLabelText("Regelset");
    expect(select).toBeDisabled();
    expect(select).toHaveAccessibleDescription(/har startat eller avslutats/i);

    await user.type(screen.getByLabelText("Domare (valfritt)"), "Ny Domare");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(onSubmit).toHaveBeenCalledWith({ ruleSetId: "rs-1", judgeName: "Ny Domare", customLevelName: null });
  });

  it("explains a refused rule set change", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(409, "refused"));
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: null }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Regelset"), "Clear round");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText(/regelsetet kan inte ändras/i)).toBeInTheDocument();
  });

  it("shows the general message for a conflict when the rule set was not changed", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(409, "refused"));
    const user = userEvent.setup();
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName={false}
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: null }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText(/kunde inte spara/i)).toBeInTheDocument();
  });

  it("limits how long the custom level name and the judge name can be", () => {
    render(
      <ClassGroupEditForm
        ruleSets={ruleSets}
        showCustomLevelName
        ruleSetLocked={false}
        initialValues={{ ruleSetId: "rs-1", judgeName: "", customLevelName: "Veteran" }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Eget nivånamn")).toHaveAttribute("maxlength", "50");
    expect(screen.getByLabelText("Domare (valfritt)")).toHaveAttribute("maxlength", "100");
  });
});
