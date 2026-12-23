import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CompetitionListItem } from "./CompetitionList";

const competition = { id: "7", name: "Vårcupen", location: "Lund", date: "2027-05-01" };

function renderItem(props: { pathSuffix?: string; href?: string } = {}) {
  render(
    <ul>
      <CompetitionListItem competition={competition} {...props} />
    </ul>,
  );
  return screen.getByRole("link", { name: /vårcupen/i });
}

describe("CompetitionListItem", () => {
  it("links to the public competition page by default", () => {
    expect(renderItem()).toHaveAttribute("href", "/competitions/7");
  });

  it("appends the path suffix", () => {
    expect(renderItem({ pathSuffix: "/results" })).toHaveAttribute("href", "/competitions/7/results");
  });

  it("uses href when given", () => {
    expect(renderItem({ href: "/admin/competitions/7" })).toHaveAttribute("href", "/admin/competitions/7");
  });
});
