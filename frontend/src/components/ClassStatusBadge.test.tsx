import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ClassStatusBadge from "./ClassStatusBadge";

describe("ClassStatusBadge", () => {
  it.each([
    [0, "Utkast"],
    [1, "Publicerad"],
    [2, "Pågår"],
    [3, "Avslutad"],
  ])("says the status in words for status %i", (status, label) => {
    render(<ClassStatusBadge status={status} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("says the whole status when asked, for a place with no word beside it", () => {
    render(<ClassStatusBadge status={1} full />);

    expect(screen.getByText("Startlista publicerad")).toBeInTheDocument();
  });

  it("shows nothing for a status it does not know", () => {
    const { container } = render(<ClassStatusBadge status={99} />);

    expect(container).toBeEmptyDOMElement();
  });
});
