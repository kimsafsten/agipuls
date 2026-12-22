import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompetitionHeader from "./CompetitionHeader";

const competition = {
  id: "comp-1",
  name: "Club Championship",
  location: "Malmö",
  date: "2027-05-01",
  contactEmail: "admin@example.com",
};

describe("CompetitionHeader", () => {
  it("shows the name and details, with the form folded away", () => {
    render(<CompetitionHeader competition={competition} onSave={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Club Championship" })).toBeInTheDocument();
    expect(screen.getByText("lördag 1 maj 2027")).toBeInTheDocument();
    expect(screen.getByText(/· malmö · admin@example.com/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("Namn")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Redigera tävling" })).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the pre-filled form and closes it again", async () => {
    const user = userEvent.setup();
    render(<CompetitionHeader competition={competition} onSave={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Redigera tävling" }));

    expect(screen.getByLabelText("Namn")).toHaveValue("Club Championship");
    const toggle = screen.getByRole("button", { name: "Redigera tävling" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "false");

    expect(screen.queryByLabelText("Namn")).not.toBeInTheDocument();
  });

  it("opens from the keyboard", async () => {
    const user = userEvent.setup();
    render(<CompetitionHeader competition={competition} onSave={vi.fn()} />);

    await user.tab();
    expect(screen.getByRole("button", { name: "Redigera tävling" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.getByLabelText("Namn")).toBeInTheDocument();
  });

  it("saves, closes the form, says so and puts the focus back on the button", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<CompetitionHeader competition={competition} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: "Redigera tävling" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(onSave).toHaveBeenCalledWith({
      name: "Club Championship",
      location: "Malmö",
      date: "2027-05-01",
      contactEmail: "admin@example.com",
    });
    await waitFor(() => expect(screen.queryByLabelText("Namn")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Redigera tävling" })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Tävlingen är sparad.");

    // Opening the form again clears the message.
    await user.click(screen.getByRole("button", { name: "Redigera tävling" }));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("keeps the form open with an error message when saving fails", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    render(<CompetitionHeader competition={competition} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: "Redigera tävling" }));
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText(/kunde inte spara/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Namn")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
