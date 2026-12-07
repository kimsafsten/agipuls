import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import SiteShell from "./SiteShell";

describe("SiteShell", () => {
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
