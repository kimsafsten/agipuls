import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ErrorPage from "./error";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

describe("ErrorPage", () => {
  it("says in Swedish that something went wrong, and links to the start page", () => {
    render(<ErrorPage retry={() => {}} />);

    expect(screen.getByRole("heading", { level: 1, name: "Något gick fel" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Till startsidan" })).toHaveAttribute("href", "/");
  });

  it("shows the logo", () => {
    render(<ErrorPage retry={() => {}} />);

    expect(screen.getByRole("img", { name: "AgiPuls" })).toHaveAttribute("src", "/logo.png");
  });

  it("tries the page again when the button is clicked", async () => {
    const retry = vi.fn();
    render(<ErrorPage retry={retry} />);

    await userEvent.click(screen.getByRole("button", { name: "Försök igen" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });
});
