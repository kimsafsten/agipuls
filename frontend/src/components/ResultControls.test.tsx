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
      maxRefusalsBeforeDQ={3}
      locked={false}
      busy={false}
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

  it("toggles attendance", async () => {
    const user = userEvent.setup();
    const onAction = renderControls();

    await user.click(screen.getByRole("button", { name: "Markera som ej ankommen" }));

    expect(onAction).toHaveBeenCalledWith({ type: "attendance", notArrived: true });
  });

  it("shows 'Ej ankommen' and offers to undo it for a not-arrived entry", async () => {
    const user = userEvent.setup();
    const onAction = renderControls({ entry: makeEntry({ attendanceStatus: 1 }) });

    expect(screen.getByText("Ej ankommen")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Markera som ankommen" }));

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

  it.each(["abc", "0", "-3", "32,456", "10000"])("rejects the time %j with an inline error", async (text) => {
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
        maxRefusalsBeforeDQ={3}
        locked={false}
        busy={false}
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
        maxRefusalsBeforeDQ={3}
        locked={false}
        busy={false}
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
      "Markera som ej ankommen",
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
