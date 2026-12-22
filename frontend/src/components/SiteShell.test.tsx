import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SiteShell from "./SiteShell";
import { setSession } from "@/lib/auth";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

describe("SiteShell", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("has a log out button in the header when there is a session", () => {
    setSession("abc123", "Admin");

    render(
      <SiteShell title="AgiPuls Admin">
        <p>Content</p>
      </SiteShell>,
    );

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "Logga ut" }));
  });

  it("has the main menu in the header", () => {
    render(
      <SiteShell title="AgiPuls">
        <p>Content</p>
      </SiteShell>,
    );

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("navigation", { name: "Huvudmeny" }));
  });

  it("keeps the content in one centred column of limited width", () => {
    render(
      <SiteShell title="AgiPuls">
        <p>Content</p>
      </SiteShell>,
    );

    const column = screen.getByText("Content").parentElement;
    expect(column).toHaveClass("mx-auto", "max-w-5xl");
    expect(screen.getByRole("main")).toContainElement(column);
  });

  it("renders the title and the children", () => {
    render(
      <SiteShell title="AgiPuls Admin">
        <p>Content</p>
      </SiteShell>,
    );

    expect(screen.getByText("AgiPuls Admin")).toBeInTheDocument();
    expect(screen.getByText("Content")).toBeInTheDocument();
  });
});
