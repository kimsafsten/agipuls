import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PublicLayout from "../layout";
import PrivacyPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/integritet",
}));

describe("PrivacyPage", () => {
  it("says who to contact and when names are replaced", () => {
    render(<PrivacyPage />);

    expect(screen.getByRole("link", { name: "agility4evigt@gmail.com" })).toHaveAttribute(
      "href",
      "mailto:agility4evigt@gmail.com",
    );
    expect(screen.getByText("10 dagar efter tävlingen")).toBeInTheDocument();
  });

  it("is linked from the foot of the public pages", () => {
    render(<PublicLayout params={Promise.resolve({})}>page</PublicLayout>);

    expect(screen.getByRole("link", { name: "Integritet och personuppgifter" })).toHaveAttribute("href", "/integritet");
  });
});
