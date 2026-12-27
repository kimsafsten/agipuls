import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NotFound, { metadata } from "./not-found";

vi.mock("next/navigation", () => ({
  usePathname: () => "/finns-inte",
}));

describe("NotFound", () => {
  it("says in Swedish that the page does not exist, and links to the start page", () => {
    render(<NotFound />);

    expect(screen.getByRole("heading", { level: 1, name: "Sidan finns inte" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Till startsidan" })).toHaveAttribute("href", "/");
  });

  it("shows the logo", () => {
    render(<NotFound />);

    expect(screen.getByRole("img", { name: "AgiPuls" })).toHaveAttribute("src", "/logo.png");
  });

  it("titles the page", () => {
    expect(metadata.title).toBe("Sidan finns inte · AgiPuls");
  });
});
