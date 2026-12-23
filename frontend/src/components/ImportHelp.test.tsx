import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImportHelp from "./ImportHelp";

// The headers the import looks for on the first row (EntriesController.RequiredColumns).
const REQUIRED_COLUMNS = [
  "Förarens förnamn",
  "Förarens efternamn",
  "Epost",
  "Hundens tilltalsnamn",
  "Hundens ras (valfri)",
  "Född",
  "Hundens storlek",
  "Klasser",
];

describe("ImportHelp", () => {
  it("is folded away until it is opened", async () => {
    const user = userEvent.setup();
    const { container } = render(<ImportHelp />);

    const details = container.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");

    await user.click(screen.getByText("Så fungerar importen"));

    expect(details).toHaveAttribute("open");
  });

  it("describes every column the import needs", () => {
    render(<ImportHelp />);

    for (const column of REQUIRED_COLUMNS) {
      expect(screen.getByText(column)).toBeInTheDocument();
    }
  });

  it("says how to write the classes and the size", () => {
    render(<ImportHelp />);

    expect(screen.getByText(/Hoppklass A, Agilityklass B/)).toBeInTheDocument();
    expect(screen.getByText("XS, S, M, L eller XL.")).toBeInTheDocument();
  });
});
