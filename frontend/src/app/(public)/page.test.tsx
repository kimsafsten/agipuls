import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "./page";

describe("Home", () => {
  it("renders the AgiPuls heading", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { name: "AgiPuls" })).toBeInTheDocument();
  });
});
