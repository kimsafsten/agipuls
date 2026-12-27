import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import PublicLayout from "../layout";
import GuidePage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/guide",
}));

describe("GuidePage", () => {
  it("has one part for the secretary and one for the admin", () => {
    render(<GuidePage />);

    expect(screen.getByRole("region", { name: "Sekreteraren: poängsätt en klass" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Administratören: förbered och leda tävlingen" })).toBeInTheDocument();
  });

  it("takes the secretary from starting a class to finishing it", () => {
    render(<GuidePage />);

    const steps = within(screen.getByRole("region", { name: /Sekreteraren/ })).getAllByRole("heading", { level: 3 });

    expect(steps.map((step) => step.textContent)).toEqual([
      "Välj klass",
      "Starta klassen",
      "Poängsätt varje ekipage",
      "Fastställ referenstiden",
      "Rätta ett misstag",
      "En enhet i taget",
      "Avsluta klassen",
    ]);
  });

  it("links to the import template that the entries page offers", () => {
    render(<GuidePage />);

    expect(screen.getByRole("link", { name: "mallen" })).toHaveAttribute("href", "/anmalningsmall.xlsx");
  });

  it("jumps to each part", () => {
    render(<GuidePage />);

    expect(screen.getByRole("link", { name: "sekreteraren" })).toHaveAttribute("href", "#sekreterare");
    expect(screen.getByRole("link", { name: "administratören" })).toHaveAttribute("href", "#administrator");
  });

  it("is linked from the foot of the public pages", () => {
    render(<PublicLayout params={Promise.resolve({})}>page</PublicLayout>);

    expect(screen.getByRole("link", { name: "Guide" })).toHaveAttribute("href", "/guide");
  });
});
