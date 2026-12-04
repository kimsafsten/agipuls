import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompetitionForm from "./CompetitionForm";

describe("CompetitionForm", () => {
  it("shows a validation error and does not submit when required fields are blank", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Create" />);

    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText(/all required/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the entered values when the form is valid", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Create" />);

    await user.type(screen.getByLabelText("Name"), "Club Championship");
    await user.type(screen.getByLabelText("Location"), "Malmö");
    await user.type(screen.getByLabelText("Date"), "2027-05-01");
    await user.type(screen.getByLabelText("Contact email"), "admin@example.com");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Club Championship",
      location: "Malmö",
      date: "2027-05-01",
      contactEmail: "admin@example.com",
    });
  });

  it("pre-fills the fields from initialValues", () => {
    render(
      <CompetitionForm
        initialValues={{ name: "Existing", location: "Lund", date: "2027-06-01", contactEmail: "a@b.com" }}
        onSubmit={vi.fn()}
        submitLabel="Save"
      />,
    );

    expect(screen.getByLabelText("Name")).toHaveValue("Existing");
    expect(screen.getByLabelText("Location")).toHaveValue("Lund");
  });

  it("shows an error message when onSubmit rejects", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Create" />);

    await user.type(screen.getByLabelText("Name"), "Club Championship");
    await user.type(screen.getByLabelText("Location"), "Malmö");
    await user.type(screen.getByLabelText("Date"), "2027-05-01");
    await user.type(screen.getByLabelText("Contact email"), "admin@example.com");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText(/could not save/i)).toBeInTheDocument();
  });
});
