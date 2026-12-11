import { afterEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import SiteShell from "./SiteShell";
import { setSession } from "@/lib/auth";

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
