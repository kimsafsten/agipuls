import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoadError from "./LoadError";

describe("LoadError", () => {
  it("announces the message and offers to try again", () => {
    render(<LoadError onRetry={() => {}}>Kunde inte ladda tävlingen.</LoadError>);

    expect(screen.getByRole("alert")).toHaveTextContent("Kunde inte ladda tävlingen.");
    expect(screen.getByRole("button", { name: "Försök igen" })).toHaveClass("min-h-11");
  });

  it("calls onRetry when the button is clicked", async () => {
    const onRetry = vi.fn();
    render(<LoadError onRetry={onRetry}>Fel</LoadError>);

    await userEvent.click(screen.getByRole("button", { name: "Försök igen" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("says that it is trying while it waits, and ignores clicks until then", async () => {
    let finish: () => void = () => {};
    const onRetry = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<LoadError onRetry={onRetry}>Fel</LoadError>);

    await userEvent.click(screen.getByRole("button", { name: "Försök igen" }));
    const busy = screen.getByRole("button", { name: "Försöker igen…" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(busy);
    expect(onRetry).toHaveBeenCalledTimes(1);

    finish();
    expect(await screen.findByRole("button", { name: "Försök igen" })).toHaveAttribute("aria-disabled", "false");
  });

  it("says so when the message is still there after the retry", async () => {
    render(<LoadError onRetry={() => Promise.resolve()}>Kunde inte ladda tävlingen.</LoadError>);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Det gick inte nu heller");

    await userEvent.click(screen.getByRole("button", { name: "Försök igen" }));

    expect(await screen.findByText(/det gick inte nu heller/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Kunde inte ladda tävlingen.");
  });
});
