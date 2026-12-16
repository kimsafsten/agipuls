import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ClassLockNotice from "./ClassLockNotice";

const taken = { status: "taken", holderName: "bo", tookOver: false } as const;

function renderTaken(onTakeOver = vi.fn(async () => true)) {
  render(<ClassLockNotice lock={taken} onTakeOver={onTakeOver} />);
  return { onTakeOver, user: userEvent.setup() };
}

describe("ClassLockNotice", () => {
  it("shows that the class is being opened", () => {
    render(<ClassLockNotice lock={{ status: "checking" }} onTakeOver={vi.fn()} />);

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("says that it tries again when the class couldn't be opened", () => {
    render(<ClassLockNotice lock={{ status: "error" }} onTakeOver={vi.fn()} />);

    expect(screen.getByText(/försöker igen automatiskt/i)).toBeInTheDocument();
  });

  it("says who has the class open, and that waiting is enough once it is free", () => {
    renderTaken();

    expect(screen.getByRole("alert")).toHaveTextContent("bo har klassen öppen på en annan enhet.");
    expect(screen.getByRole("alert")).toHaveTextContent("Du kommer in automatiskt");
  });

  it("says who took the class from this device", () => {
    render(<ClassLockNotice lock={{ ...taken, tookOver: true }} onTakeOver={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("bo har tagit över klassen på en annan enhet.");
    expect(screen.getByRole("alert")).toHaveTextContent("Du kan inte längre ändra något här.");
  });

  it("takes over only after a confirmation", async () => {
    const { onTakeOver, user } = renderTaken();

    await user.click(screen.getByRole("button", { name: "Ta över" }));

    expect(onTakeOver).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Ta över klassen?" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Ja, ta över" }));
    expect(onTakeOver).toHaveBeenCalledOnce();
  });

  it("goes back without taking over on Avbryt", async () => {
    const { onTakeOver, user } = renderTaken();

    await user.click(screen.getByRole("button", { name: "Ta över" }));
    await user.click(screen.getByRole("button", { name: "Avbryt" }));

    expect(onTakeOver).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ta över" })).toBeInTheDocument();
  });

  it("says when taking over failed, and allows another try", async () => {
    const { user } = renderTaken(vi.fn(async () => false));

    await user.click(screen.getByRole("button", { name: "Ta över" }));
    await user.click(screen.getByRole("button", { name: "Ja, ta över" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Kunde inte ta över.");
    expect(screen.getByRole("button", { name: "Ja, ta över" })).toBeEnabled();
  });
});
