import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import FormattedDate from "@/components/FormattedDate";

describe("FormattedDate", () => {
  it("has the full date for screen readers and the short one hidden from them", () => {
    render(<FormattedDate iso="2026-12-28" />);

    expect(screen.getByText("måndag 28 december 2026")).toBeVisible();
    expect(screen.getByText("Mån 28 dec -26")).toHaveAttribute("aria-hidden", "true");
  });

  it("is a time element with the ISO date", () => {
    const { container } = render(<FormattedDate iso="2026-12-28" />);

    expect(container.querySelector("time")).toHaveAttribute("datetime", "2026-12-28");
  });

  it("shows a value that is not a date as it is", () => {
    const { container } = render(<FormattedDate iso="snart" />);

    expect(container).toHaveTextContent("snart");
    expect(container.querySelector("time")).toBeNull();
  });
});
