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

    const column = screen.getByRole("main").firstElementChild;
    expect(column).toHaveClass("mx-auto", "max-w-5xl", "print:max-w-none");
    expect(column).toContainElement(screen.getByText("Content"));
  });

  it("puts the header content in the same column as the page content", () => {
    render(
      <SiteShell title="AgiPuls">
        <p>Content</p>
      </SiteShell>,
    );

    const headerColumn = screen.getByRole("banner").firstElementChild;
    expect(headerColumn).toHaveClass("mx-auto", "max-w-5xl");
    expect(headerColumn).toContainElement(screen.getByText("AgiPuls"));
  });

  it("uses a narrower column, for both the header and the content, when asked to", () => {
    render(
      <SiteShell title="AgiPuls" width="narrow">
        <p>Content</p>
      </SiteShell>,
    );

    expect(screen.getByRole("main").firstElementChild).toHaveClass("max-w-2xl");
    expect(screen.getByRole("main").firstElementChild).not.toHaveClass("max-w-5xl");
    expect(screen.getByRole("banner").firstElementChild).toHaveClass("max-w-2xl");
  });

  it("uses a wider column, for both the header and the content, when asked to", () => {
    render(
      <SiteShell title="AgiPuls" width="wide">
        <p>Content</p>
      </SiteShell>,
    );

    expect(screen.getByRole("main").firstElementChild).toHaveClass("max-w-7xl");
    expect(screen.getByRole("main").firstElementChild).not.toHaveClass("max-w-5xl");
    expect(screen.getByRole("banner").firstElementChild).toHaveClass("max-w-7xl");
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

  it("shows the logo for a dark background next to the title, without saying the name twice", () => {
    render(
      <SiteShell title="AgiPuls">
        <p>Content</p>
      </SiteShell>,
    );

    const logo = screen.getByRole("banner").querySelector("img");
    expect(logo).toHaveAttribute("src", "/logo-mark.png");
    expect(logo).toHaveAttribute("alt", "");
  });
});
