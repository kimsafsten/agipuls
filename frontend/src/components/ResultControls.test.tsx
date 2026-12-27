import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResultControls from "./ResultControls";
import type { ResultDto, ResultEntryDto } from "@/lib/secretary";

const baseResult: ResultDto = {
  refusals: 0,
  courseFaults: 0,
  timeSeconds: null,
  isDisqualified: false,
  isCompleted: false,
  attendanceStatus: 0,
  rowVersion: "v1",
};

function makeEntry(result: Partial<ResultDto> | null = {}): ResultEntryDto {
  return {
    entryId: "e1",
    startNumber: 3,
    dogName: "Rex",
    dogBreed: "Border Collie",
    handlerName: "Anna Andersson",
    result: result === null ? null : { ...baseResult, ...result },
    score: null,
    isStruck: false,
  };
}

function renderControls(
  props: Partial<React.ComponentProps<typeof ResultControls>> = {},
  onAction = vi.fn(),
) {
  render(
    <ResultControls
      entry={makeEntry()}
      showRefusals={true}
      showTime={true}
      referenceTime={35.5}
      maxRefusalsBeforeDQ={3}
      locked={false}
      busy={false}
      nextDisabled={false}
      onNext={vi.fn()}
      error={null}
      timeText=""
      onTimeTextChange={vi.fn()}
      onAction={onAction}
      {...props}
    />,
  );
  return onAction;
}

describe("ResultControls", () => {
  describe("the Nästa button", () => {
    it("sits next to the button that disqualifies", () => {
      renderControls();

      const next = screen.getByRole("button", { name: "Nästa" });
      expect(next.parentElement).toBe(screen.getByRole("button", { name: "Diskvalificera" }).parentElement);
    });

    it("calls onNext when pressed", async () => {
      const onNext = vi.fn();
      renderControls({ onNext });

      await userEvent.setup().click(screen.getByRole("button", { name: "Nästa" }));

      expect(onNext).toHaveBeenCalledTimes(1);
    });

    it("can't be pressed when it is disabled", () => {
      renderControls({ nextDisabled: true });

      expect(screen.getByRole("button", { name: "Nästa" })).toBeDisabled();
    });

    it("stays usable when the class is locked, since it only moves between dogs", () => {
      renderControls({ locked: true });

      expect(screen.getByRole("button", { name: "Nästa" })).toBeEnabled();
    });
  });

  it("shows the start number, dog and handler", () => {
    renderControls();

    expect(screen.getByRole("heading", { name: "3 · Rex" })).toBeInTheDocument();
    expect(screen.getByText("Anna Andersson")).toBeInTheDocument();
  });

  it("disables everything and explains why when the entry is struck", () => {
    renderControls({ entry: { ...makeEntry(), isStruck: true } });

    expect(screen.getByText(/anmälan är struken/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Öka Vägringar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeDisabled();
    expect(screen.getByText("Rex").closest("s")).not.toBeNull();
  });

  it("shows the refusal and 5-fel counters with their current values", () => {
    renderControls({ entry: makeEntry({ refusals: 2, courseFaults: 1 }) });

    expect(within(screen.getByRole("group", { name: "Vägringar" })).getByRole("status")).toHaveTextContent("2");
    expect(within(screen.getByRole("group", { name: "5-fel" })).getByRole("status")).toHaveTextContent("1");
  });

  describe("the total faults", () => {
    // The backend scores a run that is still going too, with a state of 2 (Unscored) and no placement.
    const unscored = { courseFaultPoints: 10, timeFaults: 0, totalFaults: 10, placement: null, state: 2 };

    function withScore(result: Partial<ResultDto>, score: ResultEntryDto["score"]): ResultEntryDto {
      return { ...makeEntry(result), score };
    }

    it("shows the faults so far while the run is still going", () => {
      renderControls({ entry: withScore({ courseFaults: 2 }, unscored) });

      expect(screen.getByText("Totalt: 10,00 fel")).toBeInTheDocument();
    });

    it("is a status region, so that a screen reader announces it when it changes", () => {
      renderControls({ entry: withScore({ courseFaults: 2 }, unscored) });

      expect(screen.getAllByRole("status")).toContain(screen.getByText("Totalt: 10,00 fel"));
    });

    it("writes a decimal with a comma", () => {
      renderControls({ entry: withScore({ isCompleted: true }, { ...unscored, totalFaults: 9.12, state: 0 }) });

      expect(screen.getByText("Totalt: 9,12 fel")).toBeInTheDocument();
    });

    it.each([
      ["disqualified", { isDisqualified: true }],
      ["not arrived", { attendanceStatus: 1 }],
    ])("shows nothing for a run that is %s", (_name, result) => {
      renderControls({ entry: withScore(result, unscored) });

      expect(screen.queryByText(/totalt/i)).not.toBeInTheDocument();
    });

    it("shows nothing for a struck entry, which has no score", () => {
      renderControls({ entry: { ...makeEntry(), isStruck: true } });

      expect(screen.queryByText(/totalt/i)).not.toBeInTheDocument();
    });
  });

  it("hides the refusal counter when the rule set does not count refusals", () => {
    renderControls({ showRefusals: false });

    expect(screen.queryByRole("group", { name: "Vägringar" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "5-fel" })).toBeInTheDocument();
  });

  it("sends +1 and -1 for each counter", async () => {
    const user = userEvent.setup();
    const onAction = renderControls({ entry: makeEntry({ refusals: 1, courseFaults: 1 }) });

    await user.click(screen.getByRole("button", { name: "Öka Vägringar" }));
    await user.click(screen.getByRole("button", { name: "Minska Vägringar" }));
    await user.click(screen.getByRole("button", { name: "Öka 5-fel" }));
    await user.click(screen.getByRole("button", { name: "Minska 5-fel" }));

    expect(onAction.mock.calls.map(([a]) => a)).toEqual([
      { type: "refusals", delta: 1 },
      { type: "refusals", delta: -1 },
      { type: "courseFaults", delta: 1 },
      { type: "courseFaults", delta: -1 },
    ]);
  });

  it("disables the minus buttons at zero", () => {
    renderControls();

    expect(screen.getByRole("button", { name: "Minska Vägringar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Minska 5-fel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeEnabled();
  });

  it("toggles disqualification with a text label, not just colour", async () => {
    const user = userEvent.setup();
    const onAction = renderControls();

    await user.click(screen.getByRole("button", { name: "Diskvalificera" }));

    expect(onAction).toHaveBeenCalledWith({ type: "disqualified", value: true });
  });

  it("outlines the disqualify button in red", () => {
    renderControls();

    expect(screen.getByRole("button", { name: "Diskvalificera" })).toHaveClass("border-red-700");
  });

  it("says only 'Disk' on the disqualify button, but is named in full for a screen reader", () => {
    renderControls();

    const button = screen.getByRole("button", { name: "Diskvalificera" });
    expect(button).toHaveTextContent(/^Disk$/);
  });

  it("says 'Ta bort disk' on the button that undoes it, and its name starts with that", () => {
    renderControls({ entry: makeEntry({ isDisqualified: true }) });

    const button = screen.getByRole("button", { name: "Ta bort diskvalificering" });
    expect(button).toHaveTextContent(/^Ta bort disk$/);
    expect(button.getAttribute("aria-label")).toMatch(/^Ta bort disk/);
  });

  it("shows a completed run as a green 'Klar' box", () => {
    renderControls({ entry: makeEntry({ timeSeconds: 32.45, isCompleted: true }) });

    expect(screen.getByText("Klar")).toHaveClass("bg-green-100", "border-green-700");
  });

  it("does not outline the button that undoes a disqualification in red", () => {
    renderControls({ entry: makeEntry({ isDisqualified: true }) });

    expect(screen.getByRole("button", { name: "Ta bort diskvalificering" })).not.toHaveClass("border-red-700");
  });

  it("shows 'Diskvalificerad' and offers to undo it for a disqualified entry", async () => {
    const user = userEvent.setup();
    const onAction = renderControls({ entry: makeEntry({ isDisqualified: true }) });

    expect(screen.getByText("Diskvalificerad")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ta bort diskvalificering" }));

    expect(onAction).toHaveBeenCalledWith({ type: "disqualified", value: false });
  });

  it("gives the refusal count as the reason when it has reached the limit", () => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals: 3 }) });

    expect(screen.getByText("Diskvalificerad (3 vägringar)")).toBeInTheDocument();
  });

  it("gives no reason for a disqualification below the limit", () => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals: 2 }) });

    expect(screen.getByText("Diskvalificerad")).toBeInTheDocument();
  });

  it("gives no reason when the rule set has no refusal limit", () => {
    renderControls({
      entry: makeEntry({ isDisqualified: true, refusals: 5 }),
      maxRefusalsBeforeDQ: null,
    });

    expect(screen.getByText("Diskvalificerad")).toBeInTheDocument();
  });

  it("does not offer to remove a disqualification that the refusals cause, and says why", () => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals: 3 }) });

    const button = screen.getByRole("button", { name: "Ta bort diskvalificering" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      "Diskvalificeringen beror på vägringarna. Minska antalet om det är fel.",
    );
  });

  it.each([
    ["below the limit", { refusals: 2 }, 3],
    ["without a limit", { refusals: 5 }, null],
  ])("lets a disqualification be removed %s", (_name, result, maxRefusalsBeforeDQ) => {
    renderControls({ entry: makeEntry({ isDisqualified: true, ...result }), maxRefusalsBeforeDQ });

    expect(screen.getByRole("button", { name: "Ta bort diskvalificering" })).toBeEnabled();
    expect(screen.queryByText(/beror på vägringarna/i)).not.toBeInTheDocument();
  });

  it("still allows disqualifying a dog at the limit that is not disqualified", () => {
    renderControls({ entry: makeEntry({ refusals: 3 }) });

    expect(screen.getByRole("button", { name: "Diskvalificera" })).toBeEnabled();
  });

  it.each([
    ["locked", { locked: true }],
    ["struck", { entry: { ...makeEntry({ isDisqualified: true, refusals: 3 }), isStruck: true } }],
  ])("does not ask to lower the count when the run is %s", (_name, props) => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals: 3 }), ...props });

    expect(screen.queryByText(/beror på vägringarna/i)).not.toBeInTheDocument();
  });

  const button = (name: string) => screen.getByRole("button", { name });

  it.each([
    ["with time", true, ["Spara tid"]],
    ["without time", false, ["Markera som klar"]],
  ])("disables the result controls of a disqualified run %s, and says why", (_name, showTime, timeButtons) => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals: 1, courseFaults: 1 }), showTime });

    for (const name of [
      "Minska Vägringar",
      "Öka Vägringar",
      "Minska 5-fel",
      "Öka 5-fel",
      "Markera ej ankommen: Rex",
      ...timeButtons,
    ]) {
      expect(button(name)).toBeDisabled();
    }
    if (showTime) expect(screen.getByLabelText("Tid (sekunder)")).toBeDisabled();
    expect(button("Ta bort diskvalificering")).toBeEnabled();
    expect(screen.getByText("Ta bort diskvalificeringen för att ändra resultatet.")).toBeInTheDocument();
  });

  it.each([
    ["with time", true, ["Spara tid"]],
    ["without time", false, ["Markera som klar"]],
  ])("leaves only the refusal minus enabled when the refusals disqualify %s", (_name, showTime, timeButtons) => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals: 3, courseFaults: 1 }), showTime });

    expect(button("Minska Vägringar")).toBeEnabled();
    for (const name of [
      "Öka Vägringar",
      "Minska 5-fel",
      "Öka 5-fel",
      "Ta bort diskvalificering",
      "Markera ej ankommen: Rex",
      ...timeButtons,
    ]) {
      expect(button(name)).toBeDisabled();
    }
    if (showTime) expect(screen.getByLabelText("Tid (sekunder)")).toBeDisabled();
  });

  it.each([
    ["with time", true, ["Spara tid"]],
    ["without time", false, ["Markera som klar"]],
  ])("disables the result controls of a dog that has not arrived %s, and says why", (_name, showTime, timeButtons) => {
    renderControls({ entry: makeEntry({ attendanceStatus: 1, refusals: 1, courseFaults: 1 }), showTime });

    for (const name of ["Minska Vägringar", "Öka Vägringar", "Minska 5-fel", "Öka 5-fel", ...timeButtons]) {
      expect(button(name)).toBeDisabled();
    }
    if (showTime) expect(screen.getByLabelText("Tid (sekunder)")).toBeDisabled();
    expect(button("Diskvalificera")).toBeDisabled();
    expect(button("Diskvalificera")).toHaveAccessibleDescription(
      "Markera hunden som ankommen för att ändra resultatet.",
    );
    expect(button("Markera ankommen: Rex")).toBeEnabled();
  });

  it("can still remove a disqualification from a dog that has not arrived", () => {
    renderControls({ entry: makeEntry({ attendanceStatus: 1, isDisqualified: true }) });

    expect(button("Ta bort diskvalificering")).toBeEnabled();
  });

  it("does not offer to mark a dog with a result as not arrived, and says why", () => {
    renderControls({ entry: makeEntry({ isCompleted: true, timeSeconds: 32.5 }) });

    expect(button("Markera ej ankommen: Rex")).toBeDisabled();
    expect(button("Markera ej ankommen: Rex")).toHaveAccessibleDescription(
      "Hunden har ett resultat och kan inte markeras som ej ankommen.",
    );
    // The result itself can still be corrected.
    expect(button("Öka 5-fel")).toBeEnabled();
    expect(button("Spara tid")).toBeEnabled();
  });

  it("keeps the reason out of sight until its hint is opened", async () => {
    const user = userEvent.setup();
    renderControls({ entry: makeEntry({ isCompleted: true, timeSeconds: 32.5 }) });
    const reason = "Hunden har ett resultat och kan inte markeras som ej ankommen.";

    expect(screen.getByText(reason)).not.toBeVisible();

    await user.hover(button("Förklaring: varför går det inte att markera ej ankommen"));
    expect(screen.getByText(reason)).toBeVisible();
  });

  it("shows the reason for the disabled result controls in a hint on the status line", async () => {
    const user = userEvent.setup();
    renderControls({ entry: makeEntry({ attendanceStatus: 1 }) });
    const reason = "Markera hunden som ankommen för att ändra resultatet.";

    expect(screen.getByText(reason)).not.toBeVisible();
    expect(button("Diskvalificera")).toHaveAccessibleDescription(reason);

    await user.hover(button("Förklaring: varför går det inte att ändra"));
    expect(screen.getByText(reason)).toBeVisible();
  });

  it.each([
    ["disqualified", 0],
    ["disqualified by refusals", 3],
  ])("says why the dog can't be marked as not arrived when the run is %s", (_name, refusals) => {
    renderControls({ entry: makeEntry({ isDisqualified: true, refusals }) });

    expect(button("Markera ej ankommen: Rex")).toHaveAccessibleDescription(
      "Hunden har ett resultat och kan inte markeras som ej ankommen.",
    );
  });

  it.each([
    ["disqualified", { isDisqualified: true }],
    ["completed", { isCompleted: true }],
  ])("can still undo not arrived on a %s run", (_name, result) => {
    renderControls({ entry: makeEntry({ attendanceStatus: 1, ...result }) });

    expect(button("Markera ankommen: Rex")).toBeEnabled();
  });

  it.each([
    ["locked", { locked: true }],
    ["struck", { entry: { ...makeEntry({ isCompleted: true }), isStruck: true } }],
  ])("gives no reason of its own when the run is %s", (_name, props) => {
    renderControls({ entry: makeEntry({ isDisqualified: true }), ...props });

    expect(screen.queryByText(/för att ändra resultatet|har ett resultat/i)).not.toBeInTheDocument();
  });

  it("toggles attendance", async () => {
    const user = userEvent.setup();
    const onAction = renderControls();

    await user.click(screen.getByRole("button", { name: "Markera ej ankommen: Rex" }));

    expect(onAction).toHaveBeenCalledWith({ type: "attendance", notArrived: true });
  });

  it("shows 'Ej ankommen' and offers to undo it for a not-arrived entry", async () => {
    const user = userEvent.setup();
    const onAction = renderControls({ entry: makeEntry({ attendanceStatus: 1 }) });

    expect(screen.getByText("Ej ankommen")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Markera ankommen: Rex" }));

    expect(onAction).toHaveBeenCalledWith({ type: "attendance", notArrived: false });
  });

  it("reports typed time changes", async () => {
    const user = userEvent.setup();
    const onTimeTextChange = vi.fn();
    renderControls({ onTimeTextChange });

    await user.type(screen.getByLabelText("Tid (sekunder)"), "3");

    expect(onTimeTextChange).toHaveBeenCalledWith("3");
  });

  it("saves a time typed with a decimal comma", async () => {
    const user = userEvent.setup();
    const onAction = renderControls({ timeText: "32,45" });

    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(onAction).toHaveBeenCalledWith({ type: "time", seconds: 32.45 });
  });

  it("clears the time when the field is empty", async () => {
    const user = userEvent.setup();
    const onAction = renderControls({ timeText: "  " });

    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(onAction).toHaveBeenCalledWith({ type: "time", seconds: null });
  });

  it.each(["abc", "0", "-3", "32,456", "1000", "4532"])("rejects the time %j with an inline error", async (text) => {
    const user = userEvent.setup();
    const onAction = renderControls({ timeText: text });

    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByText(/ange tiden i sekunder/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Tid (sekunder)")).toHaveAttribute("aria-invalid", "true");
  });

  it("clears the inline time error after a valid save", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ResultControls
        entry={makeEntry()}
        showRefusals={true}
        showTime={true}
        referenceTime={35.5}
        maxRefusalsBeforeDQ={3}
        locked={false}
        busy={false}
        nextDisabled={false}
        onNext={vi.fn()}
        error={null}
        timeText="abc"
        onTimeTextChange={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Spara tid" }));
    expect(screen.getByText(/ange tiden i sekunder/i)).toBeInTheDocument();

    rerender(
      <ResultControls
        entry={makeEntry()}
        showRefusals={true}
        showTime={true}
        referenceTime={35.5}
        maxRefusalsBeforeDQ={3}
        locked={false}
        busy={false}
        nextDisabled={false}
        onNext={vi.fn()}
        error={null}
        timeText="32,45"
        onTimeTextChange={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(screen.queryByText(/ange tiden i sekunder/i)).not.toBeInTheDocument();
  });

  it.each([
    ["locked", { locked: true }],
    ["busy", { busy: true }],
  ])("disables every control when %s", (_name, props) => {
    renderControls(props);

    for (const name of [
      "Öka Vägringar",
      "Öka 5-fel",
      "Spara tid",
      "Diskvalificera",
      "Markera ej ankommen: Rex",
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByLabelText("Tid (sekunder)")).toBeDisabled();
  });

  it("shows an error message as an alert", () => {
    renderControls({ error: "Kunde inte spara. Försök igen." });

    expect(screen.getByRole("alert")).toHaveTextContent("Kunde inte spara. Försök igen.");
  });

  it("scrolls a failed save's message into view, as it sits below the controls", () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");

    renderControls({ error: "Kunde inte spara. Försök igen." });

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole("alert"));
    scrollIntoView.mockRestore();
  });

  it("does not scroll when there is no error", () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");

    renderControls();

    expect(scrollIntoView).not.toHaveBeenCalled();
    scrollIntoView.mockRestore();
  });

  it("says the result is missing for an entry without one", () => {
    renderControls({ entry: makeEntry(null) });

    expect(screen.getByText(/resultat saknas/i)).toBeInTheDocument();
  });
  describe("when the time is far from the reference time", () => {
    const question = () => screen.queryByRole("group", { name: "Bekräfta tiden" });
    const save = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole("button", { name: "Spara tid" }));

    // The field is controlled by the parent, so typing needs a parent that keeps the text.
    function Typed({ onAction }: { onAction: () => void }) {
      const [timeText, setTimeText] = useState("453");
      return (
        <ResultControls
          entry={makeEntry()}
          showRefusals={true}
          showTime={true}
          referenceTime={45}
          maxRefusalsBeforeDQ={3}
          locked={false}
          busy={false}
          nextDisabled={false}
          onNext={vi.fn()}
          error={null}
          timeText={timeText}
          onTimeTextChange={setTimeText}
          onAction={onAction}
        />
      );
    }

    it.each([
      ["453", "Tiden 453,00 s är mer än dubbelt så lång som referenstiden 45,00 s. Stämmer den?"],
      ["90,01", "Tiden 90,01 s är mer än dubbelt så lång som referenstiden 45,00 s. Stämmer den?"],
      ["4,53", "Tiden 4,53 s är mindre än hälften av referenstiden 45,00 s. Stämmer den?"],
      ["22,49", "Tiden 22,49 s är mindre än hälften av referenstiden 45,00 s. Stämmer den?"],
    ])("asks before saving %s", async (timeText, text) => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText, referenceTime: 45 });

      await save(user);

      expect(screen.getByText(text)).toHaveFocus();
      expect(onAction).not.toHaveBeenCalled();
    });

    it("scrolls the answers into view, also when the time is submitted again", async () => {
      const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
      const user = userEvent.setup();
      renderControls({ timeText: "453", referenceTime: 45 });

      await save(user);
      await save(user);

      expect(scrollIntoView).toHaveBeenCalledTimes(2);
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(question());
      expect(screen.getByText(/stämmer den/i)).toHaveFocus();
      scrollIntoView.mockRestore();
    });

    it.each(["90", "22,5"])("saves %s, which is on the limit, without asking", async (timeText) => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText, referenceTime: 45 });

      await save(user);

      expect(question()).not.toBeInTheDocument();
      expect(onAction).toHaveBeenCalledTimes(1);
    });

    it("saves the longest time that is allowed", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText: "999,99", referenceTime: null });

      await save(user);

      expect(onAction).toHaveBeenCalledWith({ type: "time", seconds: 999.99 });
    });

    it("saves without asking when there is no reference time", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText: "453", referenceTime: null });

      await save(user);

      expect(onAction).toHaveBeenCalledWith({ type: "time", seconds: 453 });
    });

    it("saves the typed time unchanged once it is confirmed", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText: "453", referenceTime: 45 });

      await save(user);
      await user.click(screen.getByRole("button", { name: "Ja, spara tiden" }));

      expect(onAction.mock.calls).toEqual([[{ type: "time", seconds: 453 }]]);
      expect(question()).not.toBeInTheDocument();
    });

    it("does not take a second tap on the save button as a yes", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText: "453", referenceTime: 45 });

      await user.dblClick(screen.getByRole("button", { name: "Spara tid" }));

      expect(question()).toBeInTheDocument();
      expect(onAction).not.toHaveBeenCalled();
    });

    it("goes back to the field, keeping the text, when the answer is no", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ timeText: "453", referenceTime: 45 });

      await save(user);
      await user.click(screen.getByRole("button", { name: "Nej, ändra" }));

      expect(question()).not.toBeInTheDocument();
      expect(screen.getByLabelText("Tid (sekunder)")).toHaveFocus();
      expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("453");
      expect(onAction).not.toHaveBeenCalled();
    });

    it("drops the question when the text is changed, even back to the same time", async () => {
      const user = userEvent.setup();
      render(<Typed onAction={vi.fn()} />);

      await save(user);
      await user.type(screen.getByLabelText("Tid (sekunder)"), "1{Backspace}");

      expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("453");
      expect(question()).not.toBeInTheDocument();
    });
  });

  describe("when the rule set takes no time", () => {
    it("hides the time field and offers to mark the run as completed", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ showTime: false });

      expect(screen.queryByLabelText("Tid (sekunder)")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Spara tid" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Markera som klar" }));

      expect(onAction).toHaveBeenCalledWith({ type: "completed", value: true });
    });

    it("offers to undo a completed run", async () => {
      const user = userEvent.setup();
      const onAction = renderControls({ showTime: false, entry: makeEntry({ isCompleted: true }) });

      await user.click(screen.getByRole("button", { name: "Ångra klar" }));

      expect(onAction).toHaveBeenCalledWith({ type: "completed", value: false });
    });

    it("disables the completed button when locked", () => {
      renderControls({ showTime: false, locked: true });

      expect(screen.getByRole("button", { name: "Markera som klar" })).toBeDisabled();
    });
  });

  it("does not offer a completed button when the rule set takes a time", () => {
    renderControls();

    expect(screen.queryByRole("button", { name: "Markera som klar" })).not.toBeInTheDocument();
  });

  it("says when the run is completed", () => {
    renderControls({ entry: makeEntry({ isCompleted: true }) });

    expect(screen.getByText("Klar")).toBeInTheDocument();
  });
});
