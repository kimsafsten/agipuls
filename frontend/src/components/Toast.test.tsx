import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import Toast, { TOAST_DURATION_MS } from "./Toast";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

// Takes its message away when it is dismissed, as a page does.
function Host({
  first = "Sparat: Buster",
  action,
}: {
  first?: string | null;
  action?: { label: string; onClick: () => void };
}) {
  const [message, setMessage] = useState<string | null>(first);
  return (
    <>
      <Toast
        message={message}
        onDismiss={() => setMessage(null)}
        action={action}
      />
      <button type="button" onClick={() => setMessage("Sparat: Rex")}>
        Spara
      </button>
    </>
  );
}

describe("Toast", () => {
  it("shows the message in a live region", () => {
    render(<Host />);

    expect(screen.getByRole("status")).toHaveTextContent("Sparat: Buster");
  });

  it("has its live region before there is a message, so that it is announced when it comes", () => {
    render(<Host first={null} />);
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();

    fireEvent.click(screen.getByRole("button", { name: "Spara" }));

    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent("Sparat: Rex");
  });

  it("is gone after the time is up, and not before", () => {
    render(<Host />);

    advance(TOAST_DURATION_MS - 1);
    expect(screen.getByRole("status")).toHaveTextContent("Sparat: Buster");
    advance(1);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("gives a new message the whole time", () => {
    render(<Host />);
    advance(TOAST_DURATION_MS - 1000);

    fireEvent.click(screen.getByRole("button", { name: "Spara" }));
    advance(TOAST_DURATION_MS - 1);

    expect(screen.getByRole("status")).toHaveTextContent("Sparat: Rex");
    advance(1);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("waits while it is hovered, and starts over when the pointer leaves", () => {
    render(<Host />);
    const toast = screen.getByRole("status").parentElement!;

    fireEvent.pointerEnter(toast, { pointerType: "mouse" });
    advance(TOAST_DURATION_MS * 3);
    expect(screen.getByRole("status")).toHaveTextContent("Sparat: Buster");

    fireEvent.pointerLeave(toast, { pointerType: "mouse" });
    advance(TOAST_DURATION_MS - 1);
    expect(screen.getByRole("status")).toHaveTextContent("Sparat: Buster");
    advance(1);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("does not wait for a touch, which gives no pointer leaving until something else is tapped", () => {
    render(<Host />);

    fireEvent.pointerEnter(screen.getByRole("status").parentElement!, { pointerType: "touch" });
    advance(TOAST_DURATION_MS);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("waits while its action has focus", () => {
    render(<Host action={{ label: "Ångra", onClick: () => {} }} />);
    const button = screen.getByRole("button", { name: "Ångra" });

    fireEvent.focus(button);
    advance(TOAST_DURATION_MS * 3);
    expect(screen.getByRole("status")).toHaveTextContent("Sparat: Buster");

    fireEvent.blur(button);
    advance(TOAST_DURATION_MS);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("offers an action while the message is shown, and not after", () => {
    const onClick = vi.fn();
    render(<Host action={{ label: "Ångra", onClick }} />);

    fireEvent.click(screen.getByRole("button", { name: "Ångra" }));
    expect(onClick).toHaveBeenCalledOnce();

    advance(TOAST_DURATION_MS);
    expect(
      screen.queryByRole("button", { name: "Ångra" }),
    ).not.toBeInTheDocument();
  });

  it("leaves the announcing to another region when told so", () => {
    render(
      <Toast message="Sparat: Buster" announce={false} onDismiss={() => {}} />,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Sparat: Buster")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("does not start a timer without a message", () => {
    const onDismiss = vi.fn();
    render(<Toast message={null} onDismiss={onDismiss} />);

    advance(TOAST_DURATION_MS * 2);

    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("does not dismiss after it is unmounted", () => {
    const onDismiss = vi.fn();
    const { unmount } = render(
      <Toast message="Sparat: Buster" onDismiss={onDismiss} />,
    );

    unmount();
    advance(TOAST_DURATION_MS * 2);

    expect(onDismiss).not.toHaveBeenCalled();
  });
});
