import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompetitionForm from "./CompetitionForm";

describe("CompetitionForm", () => {
  it("shows a validation error and does not submit when required fields are blank", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Skapa" />);

    await user.click(screen.getByRole("button", { name: "Skapa" }));

    expect(await screen.findByText(/obligatoriska/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the entered values when the form is valid", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Skapa" />);

    await user.type(screen.getByLabelText("Namn"), "Club Championship");
    await user.type(screen.getByLabelText("Plats"), "Malmö");
    await user.type(screen.getByLabelText("Datum"), "2099-05-01");
    await user.type(screen.getByLabelText("Kontakt-e-post"), "admin@example.com");
    await user.click(screen.getByRole("button", { name: "Skapa" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Club Championship",
      location: "Malmö",
      date: "2099-05-01",
      contactEmail: "admin@example.com",
    });
  });

  it("does not submit a date that has passed", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Skapa" />);

    await user.type(screen.getByLabelText("Namn"), "Club Championship");
    await user.type(screen.getByLabelText("Plats"), "Malmö");
    await user.type(screen.getByLabelText("Datum"), "2020-05-01");
    await user.type(screen.getByLabelText("Kontakt-e-post"), "admin@example.com");
    await user.click(screen.getByRole("button", { name: "Skapa" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Datumet har passerat");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("saves a competition that has been held, as long as its date stays", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    const held = { name: "Held", location: "Lund", date: "2020-06-01", contactEmail: "a@b.com" };
    render(<CompetitionForm initialValues={held} onSubmit={onSubmit} submitLabel="Spara" />);

    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(onSubmit).toHaveBeenCalledWith(held);
  });

  it("pre-fills the fields from initialValues", () => {
    render(
      <CompetitionForm
        initialValues={{ name: "Existing", location: "Lund", date: "2027-06-01", contactEmail: "a@b.com" }}
        onSubmit={vi.fn()}
        submitLabel="Spara"
      />,
    );

    expect(screen.getByLabelText("Namn")).toHaveValue("Existing");
    expect(screen.getByLabelText("Plats")).toHaveValue("Lund");
  });

  it("shows an error message when onSubmit rejects", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    render(<CompetitionForm onSubmit={onSubmit} submitLabel="Skapa" />);

    await user.type(screen.getByLabelText("Namn"), "Club Championship");
    await user.type(screen.getByLabelText("Plats"), "Malmö");
    await user.type(screen.getByLabelText("Datum"), "2099-05-01");
    await user.type(screen.getByLabelText("Kontakt-e-post"), "admin@example.com");
    await user.click(screen.getByRole("button", { name: "Skapa" }));

    expect(await screen.findByText(/kunde inte spara/i)).toBeInTheDocument();
  });
});
