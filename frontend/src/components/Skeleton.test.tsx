import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Skeleton from "./Skeleton";

describe("Skeleton", () => {
  it("tells a screen reader that the page is loading, and hides the bars from it", () => {
    const { container } = render(<Skeleton rows={4} />);

    expect(screen.getByRole("status")).toHaveTextContent("Laddar…");
    expect(container.querySelectorAll("[aria-hidden] > div")).toHaveLength(4);
  });

  it("adds a bar for a heading when asked", () => {
    const { container } = render(<Skeleton rows={2} heading />);

    expect(container.querySelectorAll("[aria-hidden] > div")).toHaveLength(3);
  });

  it("takes its own label", () => {
    render(<Skeleton label="Laddar resultaten…" />);

    expect(screen.getByRole("status")).toHaveTextContent("Laddar resultaten…");
  });
});
