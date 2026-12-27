import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import InfoHint from "./InfoHint";

// jsdom has no input types, and the test setup answers every query with a match, which is a mouse.
function mockInput(hover: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === "(hover: hover)" ? hover : true,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function renderHint() {
  render(
    <>
      <InfoHint label="Förklaring: pilarna">Flyttar hunden ett steg.</InfoHint>
      <button type="button">Utanför</button>
    </>,
  );
  return {
    trigger: screen.getByRole("button", { name: "Förklaring: pilarna" }),
    text: () => screen.getByRole("tooltip", { hidden: true }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("InfoHint", () => {
  it("names the button and keeps the text available when it is closed", () => {
    const { trigger, text } = renderHint();

    expect(trigger).toHaveAccessibleDescription("Flyttar hunden ett steg.");
    expect(text()).not.toBeVisible();
  });

  it("uses the id it is given, so that another control can point at the text", () => {
    render(
      <InfoHint label="Förklaring" id="the-reason">
        Därför.
      </InfoHint>,
    );

    expect(screen.getByRole("tooltip", { hidden: true })).toHaveAttribute("id", "the-reason");
  });

  describe("with a mouse", () => {
    it("shows the text on hover and hides it again when the pointer leaves", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.hover(trigger);
      expect(text()).toBeVisible();

      await user.unhover(trigger);
      expect(text()).not.toBeVisible();
    });

    it("keeps the text while the pointer is over the box itself", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.hover(trigger);
      await user.hover(text());

      expect(text()).toBeVisible();
    });

    it("shows the text on keyboard focus and hides it when the focus leaves", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { text } = renderHint();

      await user.tab();
      expect(text()).toBeVisible();

      await user.tab();
      expect(text()).not.toBeVisible();
    });

    it("closes on Escape", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.hover(trigger);
      await user.keyboard("{Escape}");

      expect(text()).not.toBeVisible();
    });

    it("is not toggled by a click, which the hover has already answered", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.click(trigger);

      expect(text()).toBeVisible();
    });
  });

  describe("with a finger on a device that says it can hover, like an iPad with a trackpad", () => {
    const tap = (user: ReturnType<typeof userEvent.setup>, target: Element) =>
      user.pointer({ keys: "[TouchA]", target });

    it("opens on a tap and closes on the next one", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await tap(user, trigger);
      expect(text()).toBeVisible();

      await tap(user, trigger);
      expect(text()).not.toBeVisible();
    });

    it("closes on a tap outside it", async () => {
      mockInput(true);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await tap(user, trigger);
      await tap(user, screen.getByRole("button", { name: "Utanför" }));

      expect(text()).not.toBeVisible();
    });
  });

  describe("on a touch screen", () => {
    it("opens on a tap and closes on the next one", async () => {
      mockInput(false);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.click(trigger);
      expect(text()).toBeVisible();

      await user.click(trigger);
      expect(text()).not.toBeVisible();
    });

    it("does not open on hover or focus alone", async () => {
      mockInput(false);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.hover(trigger);
      await user.tab();

      expect(text()).not.toBeVisible();
    });

    it("closes on a tap outside it", async () => {
      mockInput(false);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.click(trigger);
      await user.click(screen.getByRole("button", { name: "Utanför" }));

      expect(text()).not.toBeVisible();
    });

    it("stays open on a tap in the box itself", async () => {
      mockInput(false);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.click(trigger);
      await user.click(text());

      expect(text()).toBeVisible();
    });

    it("closes on Escape", async () => {
      mockInput(false);
      const user = userEvent.setup();
      const { trigger, text } = renderHint();

      await user.click(trigger);
      await user.keyboard("{Escape}");

      expect(text()).not.toBeVisible();
    });
  });
});
