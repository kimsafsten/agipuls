import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PublicLayout from "./layout";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

describe("PublicLayout", () => {
  it("renders the AgiPuls title and the children", () => {
    render(
      <PublicLayout params={Promise.resolve({})}>
        <p>Content</p>
      </PublicLayout>,
    );

    expect(screen.getByText("AgiPuls")).toBeInTheDocument();
    expect(screen.getByText("Content")).toBeInTheDocument();
  });
});
