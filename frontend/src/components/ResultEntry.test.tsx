import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import ResultEntry from "./ResultEntry";
import { TOAST_DURATION_MS } from "./Toast";
import { ApiError, apiFetch, NetworkError } from "@/lib/api";
import { setOnline } from "@/lib/connection";
import type { ClassResultsDto, ResultDto, ScoreDto } from "@/lib/secretary";
import { hasUnsavedChanges, setUnsavedChanges } from "@/lib/unsavedChanges";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const RESULTS_PATH = "/api/classes/class-1/results";

const baseResult: ResultDto = {
  refusals: 0,
  courseFaults: 0,
  timeSeconds: null,
  isDisqualified: false,
  isCompleted: false,
  attendanceStatus: 0,
  rowVersion: "v1",
};

function makeData(
  options: {
    status?: number;
    refusalCounts?: boolean;
    maxRefusalsBeforeDQ?: number | null;
    allowNoTimeResults?: boolean;
    first?: Partial<ResultDto>;
    second?: Partial<ResultDto>;
    firstScore?: ScoreDto;
    firstStruck?: boolean;
  } = {},
): ClassResultsDto {
  // Saving a time completes the run, as it does on the server.
  const completed = (r: Partial<ResultDto> = {}): Partial<ResultDto> => ({
    isCompleted: r.timeSeconds != null,
    ...r,
  });
  return {
    classInfo: {
      type: 0,
      level: 0,
      customLevelName: "",
      sizeCategory: 2,
      judgeName: "",
      status: options.status ?? 2,
      courseLength: 120,
      referenceTime: 35.5,
      competitionId: "comp-1",
      competitionName: "Club Championship",
      refusalCounts: options.refusalCounts ?? true,
      maxRefusalsBeforeDQ: options.maxRefusalsBeforeDQ === undefined ? 3 : options.maxRefusalsBeforeDQ,
      allowNoTimeResults: options.allowNoTimeResults ?? false,
      usesReferenceTime: !options.allowNoTimeResults,
      referenceTimeConfirmed: true,
      referenceTimeDue: false,
    },
    entries: [
      {
        entryId: "e1",
        startNumber: 1,
        dogName: "Buster",
        dogBreed: "",
        handlerName: "Erik Eriksson",
        result: { ...baseResult, ...completed(options.first) },
        score: options.firstScore ?? null,
        isStruck: options.firstStruck ?? false,
      },
      {
        entryId: "e2",
        startNumber: 2,
        dogName: "Rex",
        dogBreed: "Border Collie",
        handlerName: "Anna Andersson",
        result: { ...baseResult, ...completed(options.second) },
        score: null,
        isStruck: false,
      },
    ],
  };
}

// Serves the results GET, and answers every action with `actionResponse` (or rejects with it).
// The served class follows the saved result, so a refetch after an action shows it, as the server would.
function mockApi(data: ClassResultsDto, actionResponse: ResultDto | Error | Promise<never> = baseResult) {
  let served = data;
  vi.mocked(apiFetch).mockImplementation(async (path: string) => {
    if (path === RESULTS_PATH) return served;
    if (actionResponse instanceof Error) throw actionResponse;
    const entryId = /^\/api\/entries\/([^/]+)\//.exec(path)?.[1];
    if (entryId && !(actionResponse instanceof Promise)) {
      const saved = actionResponse;
      served = { ...served, entries: served.entries.map((e) => (e.entryId === entryId ? { ...e, result: saved } : e)) };
    }
    return actionResponse;
  });
}

function getCalls() {
  return vi.mocked(apiFetch).mock.calls.filter(([path]) => path === RESULTS_PATH);
}

function actionCalls() {
  return vi.mocked(apiFetch).mock.calls.filter(([path]) => path !== RESULTS_PATH);
}

// Each test gets its own SWR cache so state from one test can't leak into the next.
function renderResultEntry(props: { isCorrection?: boolean } = {}) {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ResultEntry classId="class-1" {...props} />
    </SWRConfig>,
  );
}

function counterValue(name: string) {
  return within(screen.getByRole("group", { name })).getByRole("status");
}

describe("ResultEntry", () => {
  // A guard entry pushed by an earlier test would otherwise still be the current history entry.
  beforeEach(() => {
    window.history.replaceState(null, "");
  });

  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("lists the entries in start order with their status", async () => {
    mockApi(makeData({ first: { timeSeconds: 32.45 }, second: { isDisqualified: true } }));

    renderResultEntry();

    const rows = await screen.findAllByRole("button", { name: /·.*(erik|anna)/i });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("1Buster · Erik Eriksson32,45 s");
    expect(rows[1]).toHaveTextContent("2Rex · Anna AnderssonDiskvalificerad");
  });

  it("puts the handler on a line of its own, apart from the dog", async () => {
    mockApi(makeData());

    renderResultEntry();

    const row = await screen.findByRole("button", { name: /Buster ·/ });
    const handler = within(row).getByText("Erik Eriksson");
    expect(handler).toHaveClass("block");
    expect(handler).not.toContainElement(within(row).getByText("Buster"));
  });

  describe("the progress line", () => {
    it("says how many dogs are left to run", async () => {
      mockApi(makeData());

      renderResultEntry();

      expect(await screen.findByText("2 kvar att köra")).toBeInTheDocument();
    });

    it("does not count a dog that has finished its run", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.45 } }));

      renderResultEntry();

      expect(await screen.findByText("1 kvar att köra")).toBeInTheDocument();
    });

    it("does not count a dog that has not arrived, nor take it for one that has run", async () => {
      mockApi(makeData({ second: { attendanceStatus: 1 } }));

      renderResultEntry();

      expect(await screen.findByText("1 kvar att köra")).toBeInTheDocument();
      expect(screen.queryByText(/klara/)).not.toBeInTheDocument();
    });

    it("does not count a disqualified run, which is over", async () => {
      mockApi(makeData({ second: { isDisqualified: true } }));

      renderResultEntry();

      expect(await screen.findByText("1 kvar att köra")).toBeInTheDocument();
    });

    it("does not count a struck entry", async () => {
      mockApi(makeData({ firstStruck: true }));

      renderResultEntry();

      expect(await screen.findByText("1 kvar att köra")).toBeInTheDocument();
    });

    it("says 0 when every dog is dealt with", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.45 }, second: { attendanceStatus: 1 } }));

      renderResultEntry();

      expect(await screen.findByText("0 kvar att köra")).toBeInTheDocument();
    });

    it("counts down when a run is disqualified", async () => {
      mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
      const user = userEvent.setup();
      renderResultEntry();
      await screen.findByText("2 kvar att köra");

      await user.click(screen.getByRole("button", { name: "Diskvalificera" }));

      expect(await screen.findByText("1 kvar att köra")).toBeInTheDocument();
    });

    it.each([
      ["has not started", 1],
      ["is finished", 3],
    ])("is left out when the class %s", async (_, status) => {
      mockApi(makeData({ status }));

      renderResultEntry();

      await screen.findAllByRole("button", { name: /·/ });
      expect(screen.queryByText(/kvar att köra/)).not.toBeInTheDocument();
    });
  });

  describe("the colour of a row", () => {
    async function rows() {
      return screen.findAllByRole("button", { name: /·.*(erik|anna)/i });
    }

    it("is green for a dog that has finished its run, and red for one that did not come", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.45 }, second: { attendanceStatus: 1 } }));

      renderResultEntry();

      const [first, second] = await rows();
      expect(first).toHaveClass("bg-green-100");
      expect(second).toHaveClass("bg-red-100");
    });

    it("is green for a disqualified run too, as the dog is done", async () => {
      mockApi(makeData({ second: { isDisqualified: true } }));

      renderResultEntry();

      const [first, second] = await rows();
      expect(second).toHaveClass("bg-green-100");
      expect(first).not.toHaveClass("bg-green-100");
    });

    it("leaves a dog that is still to run uncoloured", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.45 } }));

      renderResultEntry();

      const [, second] = await rows();
      expect(second).not.toHaveClass("bg-green-100");
      expect(second).not.toHaveClass("bg-red-100");
    });

    it("leaves a struck entry uncoloured", async () => {
      mockApi(makeData({ firstStruck: true, first: { timeSeconds: 32.45 } }));

      renderResultEntry();

      const [first] = await rows();
      expect(first).not.toHaveClass("bg-green-100");
      expect(first).not.toHaveClass("bg-red-100");
    });

    it("turns a row green once its run has been saved", async () => {
      mockApi(makeData(), { ...baseResult, timeSeconds: 32.45, isCompleted: true, rowVersion: "v2" });
      const user = userEvent.setup();
      renderResultEntry();
      const [first] = await rows();
      expect(first).not.toHaveClass("bg-green-100");

      await user.type(screen.getByLabelText("Tid (sekunder)"), "32,45");
      await user.click(screen.getByRole("button", { name: "Spara tid" }));

      await waitFor(() => expect(first).toHaveClass("bg-green-100"));
    });
  });

  it("shows a dash for an entry that has not been scored and marks not-arrived ones", async () => {
    mockApi(makeData({ second: { attendanceStatus: 1 } }));

    renderResultEntry();

    const rows = await screen.findAllByRole("button", { name: /·.*(erik|anna)/i });
    expect(rows[0]).toHaveTextContent("1Buster · Erik Eriksson–");
    expect(rows[1]).toHaveTextContent("Ej ankommen");
  });

  it("selects the first entry that has not been scored", async () => {
    mockApi(makeData({ first: { timeSeconds: 32.45 } }));

    renderResultEntry();

    expect(await screen.findByRole("heading", { name: "2 · Rex" })).toBeInTheDocument();
  });

  it("skips disqualified and not-arrived entries when choosing the first to score", async () => {
    mockApi(makeData({ first: { isDisqualified: true }, second: { attendanceStatus: 1 } }));

    renderResultEntry();

    // Nothing left to score, so it falls back to the first entry.
    expect(await screen.findByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
  });

  it("shows a struck entry crossed out and skips it when choosing the first to score", async () => {
    mockApi(makeData({ firstStruck: true }));

    renderResultEntry();

    expect(await screen.findByRole("heading", { name: "2 · Rex" })).toBeInTheDocument();
    const row = screen.getByRole("button", { name: /buster.*struken.*·/i });
    expect(row).toHaveTextContent("1Buster (struken) · Erik ErikssonStruken");
    expect(screen.getAllByText("Buster")[0].closest("s")).not.toBeNull();
  });

  it("selects another entry when its row is clicked", async () => {
    mockApi(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    const rexRow = await screen.findByRole("button", { name: /rex ·/i });
    await user.click(rexRow);

    expect(screen.getByRole("heading", { name: "2 · Rex" })).toBeInTheDocument();
    expect(rexRow).toHaveAttribute("aria-current", "true");
  });

  it("adds a refusal, updates the count and refetches the class so placements stay current", async () => {
    mockApi(makeData(), { ...baseResult, refusals: 1, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka Vägringar" }));

    await waitFor(() => expect(counterValue("Vägringar")).toHaveTextContent("1"));
    expect(actionCalls()).toEqual([
      ["/api/entries/e1/result/refusals", { method: "POST", body: JSON.stringify({ delta: 1 }) }],
    ]);
    await waitFor(() => expect(getCalls()).toHaveLength(2));
  });

  it("adds a 5-fel", async () => {
    mockApi(makeData(), { ...baseResult, courseFaults: 1, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

    await waitFor(() => expect(counterValue("5-fel")).toHaveTextContent("1"));
    expect(actionCalls()).toEqual([
      ["/api/entries/e1/result/course-faults", { method: "POST", body: JSON.stringify({ delta: 1 }) }],
    ]);
  });

  it("hides the refusal counter when the class's rule set does not count refusals", async () => {
    mockApi(makeData({ refusalCounts: false, maxRefusalsBeforeDQ: null }));

    renderResultEntry();

    expect(await screen.findByRole("group", { name: "5-fel" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Vägringar" })).not.toBeInTheDocument();
  });

  it("shows the refusal counter when refusals only disqualify and add no faults", async () => {
    mockApi(makeData({ refusalCounts: false, maxRefusalsBeforeDQ: 3, first: { refusals: 2 } }));

    renderResultEntry();

    expect(await screen.findByRole("group", { name: "Vägringar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Vägringar 2");
  });

  it("disqualifies an entry using the RowVersion it last saw", async () => {
    mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Diskvalificera" }));

    expect(await screen.findByText(/sparat: buster/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Diskvalificerad");
    expect(actionCalls()).toEqual([
      [
        "/api/entries/e1/result/disqualified",
        { method: "PUT", body: JSON.stringify({ isDisqualified: true, rowVersion: "v1" }) },
      ],
    ]);
  });

  it("marks an entry as not arrived", async () => {
    mockApi(makeData(), { ...baseResult, attendanceStatus: 1, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Markera ej ankommen: Buster" }));

    expect(await screen.findByText(/sparat: buster/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Ej ankommen");
    expect(actionCalls()).toEqual([
      [
        "/api/entries/e1/result/attendance",
        { method: "PUT", body: JSON.stringify({ attendanceStatus: 1, rowVersion: "v1" }) },
      ],
    ]);
  });

  it("saves a time typed with a decimal comma and shows it in the list", async () => {
    mockApi(makeData(), { ...baseResult, timeSeconds: 32.45, isCompleted: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.type(await screen.findByLabelText("Tid (sekunder)"), "32,45");
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(await screen.findByText(/sparat: buster/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("32,45 s");
    expect(actionCalls()).toEqual([
      ["/api/entries/e1/result/time", { method: "PUT", body: JSON.stringify({ timeSeconds: 32.45, rowVersion: "v1" }) }],
    ]);
  });

  it("clears a saved time when the field is emptied and saved", async () => {
    mockApi(makeData({ first: { timeSeconds: 32.45 } }), { ...baseResult, timeSeconds: null, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.clear(screen.getByLabelText("Tid (sekunder)"));
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    await waitFor(() => expect(actionCalls()).toHaveLength(1));
    expect(actionCalls()[0]).toEqual([
      "/api/entries/e1/result/time",
      { method: "PUT", body: JSON.stringify({ timeSeconds: null, rowVersion: "v1" }) },
    ]);
  });

  it("explains a 409 and reloads the class", async () => {
    mockApi(makeData(), new ApiError(409, "Conflict"));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ändrats av någon annan/i);
    await waitFor(() => expect(getCalls().length).toBeGreaterThanOrEqual(2));
  });

  it("says that the session has ended and keeps the typed time when the save is refused with a 401", async () => {
    mockApi(makeData(), new ApiError(401, ""));
    const user = userEvent.setup();
    renderResultEntry();

    await user.type(await screen.findByLabelText("Tid (sekunder)"), "32,5");
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Du har loggats ut. Skriv upp tiden, ladda om sidan och bekräfta att du lämnar den.");
    expect(alert).not.toHaveTextContent(/kunde inte spara/i);
    expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("32,5");
    expect(hasUnsavedChanges()).toBe(true);
    // The class is not refetched: that would be refused too.
    expect(getCalls()).toHaveLength(1);
  });

  it("does not ask for a time to be written down when a count is refused with a 401", async () => {
    mockApi(makeData(), new ApiError(401, ""));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Du har loggats ut. Skriv upp ändringen och ladda om sidan.");
    expect(alert).not.toHaveTextContent(/tiden/i);
    expect(counterValue("5-fel")).toHaveTextContent("0");
  });

  it("shows a generic error for other failures and keeps the count", async () => {
    mockApi(makeData(), new Error("boom"));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte spara/i);
    expect(counterValue("5-fel")).toHaveTextContent("0");
  });

  describe("when the connection is lost", () => {
    afterEach(() => {
      act(() => setOnline(true));
    });

    it("says a count may need checking, does not retry it and keeps what was saved", async () => {
      mockApi(makeData({ first: { courseFaults: 2 } }), new NetworkError());
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning.*kontrollera antalet/i);
      expect(counterValue("5-fel")).toHaveTextContent("2");
      expect(actionCalls()).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeEnabled();
    });

    it("keeps a typed time in the field and asks to try again when the save gets no answer", async () => {
      mockApi(makeData(), new NetworkError());
      const user = userEvent.setup();
      renderResultEntry();

      await user.type(await screen.findByLabelText("Tid (sekunder)"), "32,5");
      await user.click(screen.getByRole("button", { name: "Spara tid" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning.*försök igen/i);
      expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("32,5");
      expect(hasUnsavedChanges()).toBe(true);
    });

    it("shows that the connection is gone between saves, and that it is back", async () => {
      mockApi(makeData());
      renderResultEntry();
      await screen.findByRole("heading", { name: "1 · Buster" });

      act(() => setOnline(false));
      expect(await screen.findByText(/ingen anslutning\. ändringar sparas inte/i)).toBeInTheDocument();

      const before = getCalls().length;
      act(() => setOnline(true));

      expect(await screen.findByText("Anslutningen är tillbaka.")).toBeInTheDocument();
      expect(screen.queryByText(/ingen anslutning/i)).not.toBeInTheDocument();
      // What the screen shows is checked against the server.
      await waitFor(() => expect(getCalls().length).toBeGreaterThan(before));
    });
  });

  it("clears the error when another entry is selected", async () => {
    mockApi(makeData(), new Error("boom"));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: /rex ·/i }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("disables the controls while a request is in flight", async () => {
    mockApi(makeData(), new Promise<never>(() => {}));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Diskvalificera" })).toBeDisabled();
  });

  it("says so and leaves out the controls once the class is finished", async () => {
    mockApi(makeData({ status: 3 }));

    renderResultEntry();

    expect(await screen.findByText(/klassen är avslutad\. resultaten är låsta/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Öka 5-fel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Spara tid" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Diskvalificera" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "1 · Buster" })).not.toBeInTheDocument();
    // The list is all there is, so it has the whole width: its grid has one column at every size.
    const grid = screen.getByRole("button", { name: /buster ·/i }).closest("ul")?.parentElement;
    expect(grid).toHaveClass("grid", "grid-cols-[minmax(0,1fr)]");
    expect(grid?.className).not.toContain("lg:grid-cols-");
    // No dog is marked as the one shown, as nothing is shown.
    expect(screen.queryByRole("button", { current: "true" })).not.toBeInTheDocument();
  });

  it("takes the old confirmation away when the class is finished", async () => {
    let finished = false;
    const started = makeData({ second: { timeSeconds: 30 } });
    const dq: ResultDto = { ...baseResult, isDisqualified: true, rowVersion: "v2" };
    const afterDq: ClassResultsDto = {
      ...started,
      entries: started.entries.map((e) => (e.entryId === "e1" ? { ...e, result: dq } : e)),
    };
    const finishedData: ClassResultsDto = { ...afterDq, classInfo: { ...afterDq.classInfo, status: 3 } };
    let served = started;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === RESULTS_PATH) return finished ? finishedData : served;
      if (path.endsWith("/finish")) {
        finished = true;
        return {};
      }
      served = afterDq;
      return dq;
    });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Diskvalificera" }));
    expect(await screen.findByText("Sparat: Buster · Diskvalificerad")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Avsluta klassen" }));
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByText(/klassen är avslutad\. resultaten är låsta/i)).toBeInTheDocument();
    expect(screen.queryByText(/sparat:/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId("saved-confirmation")).not.toBeInTheDocument();
  });

  it("says so when the class has no entries", async () => {
    const data = makeData();
    mockApi({ ...data, entries: [] });

    renderResultEntry();

    expect(await screen.findByText(/inga anmälningar i den här klassen/i)).toBeInTheDocument();
  });

  it("still says the class is finished when nobody who arrived is left to list", async () => {
    const data = makeData({ status: 3 });
    mockApi({ ...data, entries: [] });

    renderResultEntry();

    expect(await screen.findByText(/klassen är avslutad\. resultaten är låsta/i)).toBeInTheDocument();
    expect(screen.getByText(/inga ankomna anmälningar i den här klassen/i)).toBeInTheDocument();
  });

  describe("finishing the class", () => {
    it("offers to finish a started class once every dog has a result", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.5 }, second: { timeSeconds: 33 } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
    });

    it.each([
      ["not started", 1],
      ["finished", 3],
    ])("does not offer to finish a class that is %s", async (_label, status) => {
      mockApi(makeData({ status }));

      renderResultEntry();

      await screen.findByRole("button", { name: /buster ·/i });
      expect(screen.queryByRole("button", { name: "Avsluta klassen" })).not.toBeInTheDocument();
    });

    it("says how many entries that did not arrive will be struck, without a missing-result warning", async () => {
      // Buster is scored and Rex is not arrived, so nothing is left unscored.
      mockApi(makeData({ first: { timeSeconds: 32.5 }, second: { attendanceStatus: 1 } }));
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Avsluta klassen" }));

      expect(screen.getByText(/ej ankomna anmälningar \(1\) stryks från resultatlistan/i)).toBeInTheDocument();
      expect(screen.queryByText(/saknar resultat/i)).not.toBeInTheDocument();
    });

    it("keeps the finish button disabled, and says why, while an entry has no result yet", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.5 } }));
      renderResultEntry();

      expect(await screen.findByRole("button", { name: "Avsluta klassen (1 kvar)" })).toBeDisabled();
      expect(screen.getByText(/1 hund saknar resultat\. Ge den ett resultat/)).toBeInTheDocument();
    });

    it("shows in its label the same number as the progress line", async () => {
      mockApi(makeData());

      renderResultEntry();

      expect(await screen.findByRole("button", { name: "Avsluta klassen (2 kvar)" })).toBeInTheDocument();
      expect(screen.getByText("2 kvar att köra")).toBeInTheDocument();
    });

    it("leaves a disqualified dog and a dog that did not arrive out of the number in its label", async () => {
      // Buster is disqualified and Rex did not arrive, so neither is left to run.
      mockApi(makeData({ first: { isDisqualified: true }, second: { attendanceStatus: 1 } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
      expect(screen.getByText("0 kvar att köra")).toBeInTheDocument();
    });

    it("leaves a struck dog out of the number in its label", async () => {
      // Buster is struck and has no result, Rex has run, so nobody is left to run.
      mockApi(makeData({ firstStruck: true, second: { timeSeconds: 30 } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
      expect(screen.getByText("0 kvar att köra")).toBeInTheDocument();
    });

    it("counts down in its label when a run is disqualified", async () => {
      mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
      const user = userEvent.setup();
      renderResultEntry();
      await screen.findByRole("button", { name: "Avsluta klassen (2 kvar)" });

      await user.click(screen.getByRole("button", { name: "Diskvalificera" }));

      expect(await screen.findByRole("button", { name: "Avsluta klassen (1 kvar)" })).toBeInTheDocument();
    });

    it("offers to finish a started class that has no entries", async () => {
      mockApi({ ...makeData(), entries: [] });

      renderResultEntry();

      expect(await screen.findByText(/inga anmälningar i den här klassen/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Avsluta klassen" })).toBeEnabled();
    });

    it("keeps the finish button disabled for runs that are not completed when the rule set takes no time", async () => {
      // Neither dog is marked completed, so both are still to be done.
      mockApi(makeData({ allowNoTimeResults: true }));
      renderResultEntry();

      expect(await screen.findByRole("button", { name: "Avsluta klassen (2 kvar)" })).toBeDisabled();
      expect(screen.getByText(/2 hundar saknar resultat\. Ge dem ett resultat/)).toBeInTheDocument();
    });

    it("does not warn when every run is completed under a rule set that takes no time", async () => {
      mockApi(makeData({ allowNoTimeResults: true, first: { isCompleted: true }, second: { isCompleted: true } }));
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Avsluta klassen" }));

      expect(screen.getByText(/avsluta klassen\?/i)).toBeInTheDocument();
      expect(screen.queryByText(/saknar resultat/i)).not.toBeInTheDocument();
    });

    it("fetches the class again when finishing it is rejected with a conflict", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.5 }, second: { timeSeconds: 33 } }), new ApiError(409, "Conflict"));
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Avsluta klassen" }));
      await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

      await waitFor(() => expect(getCalls()).toHaveLength(2));
    });

    it("is disabled while a time has been typed but not saved", async () => {
      mockApi(makeData());
      const user = userEvent.setup();
      renderResultEntry();

      await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");

      expect(screen.getByRole("button", { name: "Avsluta klassen (2 kvar)" })).toBeDisabled();
    });

    it("locks the screen and drops the entries that did not arrive once the class is finished", async () => {
      let finished = false;
      const started = makeData({ first: { timeSeconds: 32.5 }, second: { attendanceStatus: 1 } });
      const finishedData: ClassResultsDto = {
        classInfo: { ...started.classInfo, status: 3 },
        entries: [started.entries[0]],
      };
      vi.mocked(apiFetch).mockImplementation(async (path: string) => {
        if (path === RESULTS_PATH) return finished ? finishedData : started;
        finished = true;
        return {};
      });
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Avsluta klassen" }));
      await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

      expect(await screen.findByText(/klassen är avslutad\. resultaten är låsta/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /rex ·/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Avsluta klassen" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Öka 5-fel" })).not.toBeInTheDocument();
      expect(actionCalls()).toEqual([["/api/classes/class-1/finish", { method: "POST" }]]);
    });
  });

  describe("faults in the list", () => {
    it("shows refusals and 5-fel under the time", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.45, refusals: 2, courseFaults: 1 } }));

      renderResultEntry();

      const row = await screen.findByRole("button", { name: /buster ·/i });
      expect(row).toHaveTextContent("32,45 sVägringar 2 · 5-fel 1");
    });

    it("shows nothing extra for an entry without faults", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.45 } }));

      renderResultEntry();

      const row = await screen.findByRole("button", { name: /buster ·/i });
      expect(row).not.toHaveTextContent(/vägringar|5-fel/i);
    });

    it("shows only the counts that are above zero", async () => {
      mockApi(makeData({ first: { courseFaults: 1 }, second: { refusals: 3 } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: /buster ·/i })).toHaveTextContent("5-fel 1");
      expect(screen.getByRole("button", { name: /buster ·/i })).not.toHaveTextContent(/vägringar/i);
      expect(screen.getByRole("button", { name: /rex ·/i })).toHaveTextContent("Vägringar 3");
      expect(screen.getByRole("button", { name: /rex ·/i })).not.toHaveTextContent(/5-fel/i);
    });

    it("leaves refusals out when the rule set does not count them", async () => {
      mockApi(makeData({ refusalCounts: false, maxRefusalsBeforeDQ: null, first: { refusals: 2, courseFaults: 1 } }));

      renderResultEntry();

      const row = await screen.findByRole("button", { name: /buster ·/i });
      expect(row).toHaveTextContent("5-fel 1");
      expect(row).not.toHaveTextContent(/vägringar/i);
    });

    it("shows the faults of a disqualified entry too", async () => {
      mockApi(makeData({ second: { isDisqualified: true, refusals: 3 } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: /rex ·/i })).toHaveTextContent("DiskvalificeradVägringar 3");
    });

    it("updates the row once a fault is added", async () => {
      mockApi(makeData(), { ...baseResult, courseFaults: 1, rowVersion: "v2" });
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Öka 5-fel" }));

      await waitFor(() => expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("5-fel 1"));
    });

    it("shows the disqualification once a refusal tap reaches the limit", async () => {
      // The server disqualifies automatically; the response to the tap already carries it.
      mockApi(makeData({ first: { refusals: 2 } }), {
        ...baseResult,
        refusals: 3,
        isDisqualified: true,
        rowVersion: "v2",
      });
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Öka Vägringar" }));

      expect(await screen.findByText(/sparat: buster/i)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("DiskvalificeradVägringar 3");
      await user.click(screen.getByRole("button", { name: /buster ·/i }));
      expect(screen.getByText("Diskvalificerad (3 vägringar)", { selector: "p" })).toBeInTheDocument();
    });

    it("gives no reason below the class's own limit, even at 3 refusals", async () => {
      mockApi(makeData({ maxRefusalsBeforeDQ: 5, first: { isDisqualified: true, refusals: 3 } }));
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: /buster ·/i }));

      expect(screen.getByText("Diskvalificerad", { selector: "p" })).toBeInTheDocument();
    });
  });

  describe("completed runs and placement", () => {
    const ranked: ScoreDto = { courseFaultPoints: 5, timeFaults: 4.12, totalFaults: 9.12, placement: 1, state: 0 };

    it("shows the placement and total faults of a ranked entry", async () => {
      mockApi(makeData({ first: { timeSeconds: 39.62 }, firstScore: ranked }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: /buster ·/i })).toHaveTextContent("Plats 1 · 9,12 fel");
    });

    it("shows no placement for an entry that has none", async () => {
      mockApi(makeData({ first: { timeSeconds: 39.62 } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: /buster ·/i })).not.toHaveTextContent(/plats/i);
    });

    it("shows Klar for a completed run under a rule set that takes no time", async () => {
      mockApi(makeData({ allowNoTimeResults: true, first: { isCompleted: true } }));

      renderResultEntry();

      expect(await screen.findByRole("button", { name: /buster ·/i })).toHaveTextContent("1Buster · Erik ErikssonKlar");
    });

    it("selects the first run that is not completed when the rule set takes no time", async () => {
      mockApi(makeData({ allowNoTimeResults: true, first: { isCompleted: true } }));

      renderResultEntry();

      expect(await screen.findByRole("heading", { name: "2 · Rex" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Tid (sekunder)")).not.toBeInTheDocument();
    });

    it("marks a run as completed using the RowVersion it last saw", async () => {
      mockApi(makeData({ allowNoTimeResults: true }), { ...baseResult, isCompleted: true, rowVersion: "v2" });
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Markera som klar" }));

      expect(await screen.findByText(/sparat: buster/i)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Klar");
      expect(actionCalls()).toEqual([
        [
          "/api/entries/e1/result/completed",
          { method: "PUT", body: JSON.stringify({ isCompleted: true, rowVersion: "v1" }) },
        ],
      ]);
    });
  });

  describe("unsaved time", () => {
    it("marks the entry in the list and warns before the page is left", async () => {
      mockApi(makeData());
      const user = userEvent.setup();
      renderResultEntry();

      await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");

      expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Tid ej sparad");
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(hasUnsavedChanges()).toBe(true);
    });

    describe("back button", () => {
      afterEach(() => {
        vi.restoreAllMocks();
      });

      it("asks before leaving and keeps the typed time when declined", async () => {
        const pushState = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
        const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
        mockApi(makeData());
        const user = userEvent.setup();
        renderResultEntry();

        await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");
        act(() => {
          window.dispatchEvent(new PopStateEvent("popstate"));
        });

        expect(confirm).toHaveBeenCalledWith("Det finns en tid som inte är sparad. Lämna sidan ändå?");
        expect(back).not.toHaveBeenCalled();
        expect(pushState).toHaveBeenCalledTimes(2); // the guard, and again after declining
        expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("31,5");
      });

      it("leaves when confirmed", async () => {
        vi.spyOn(window.history, "pushState").mockImplementation(() => {});
        const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
        vi.spyOn(window, "confirm").mockReturnValue(true);
        mockApi(makeData());
        const user = userEvent.setup();
        renderResultEntry();

        await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");
        act(() => {
          window.dispatchEvent(new PopStateEvent("popstate"));
        });

        expect(back).toHaveBeenCalledTimes(1);
      });

      it("does not ask when nothing has been typed", async () => {
        const pushState = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
        mockApi(makeData());
        renderResultEntry();
        await screen.findByLabelText("Tid (sekunder)");

        act(() => {
          window.dispatchEvent(new PopStateEvent("popstate"));
        });

        expect(pushState).not.toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
      });
    });

    it("does not warn again once the log out button has confirmed leaving", async () => {
      mockApi(makeData());
      const user = userEvent.setup();
      renderResultEntry();
      await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");

      // What LogoutButton does when the user confirms.
      setUnsavedChanges(false);

      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });

    it("does not warn when nothing has been typed", async () => {
      mockApi(makeData());
      renderResultEntry();
      await screen.findByLabelText("Tid (sekunder)");

      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });

    it("does not flag a typed time that equals the saved one", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.5 } }));
      const user = userEvent.setup();
      renderResultEntry();

      // Buster is already scored, so the first unscored dog (Rex) is selected by default.
      await user.click(await screen.findByRole("button", { name: /buster ·/i }));
      const input = screen.getByLabelText("Tid (sekunder)");
      await user.clear(input);
      await user.type(input, "32,5");

      expect(screen.getByRole("button", { name: /buster ·/i })).not.toHaveTextContent("Tid ej sparad");
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });

    it("flags a cleared field when a time was saved", async () => {
      mockApi(makeData({ first: { timeSeconds: 32.5 } }));
      const user = userEvent.setup();
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: /buster ·/i }));
      await user.clear(screen.getByLabelText("Tid (sekunder)"));

      expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Tid ej sparad");
    });

    it("stops warning once the time has been saved", async () => {
      mockApi(makeData(), { ...baseResult, timeSeconds: 31.5, isCompleted: true, rowVersion: "v2" });
      const user = userEvent.setup();
      renderResultEntry();

      await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");
      await user.click(screen.getByRole("button", { name: "Spara tid" }));

      await waitFor(() =>
        expect(screen.getByRole("button", { name: /buster ·/i })).not.toHaveTextContent("Tid ej sparad"),
      );
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(hasUnsavedChanges()).toBe(false);
    });

    it("keeps a typed time when the secretary looks at another entry and comes back", async () => {
      mockApi(makeData());
      const user = userEvent.setup();
      renderResultEntry();

      await user.type(await screen.findByLabelText("Tid (sekunder)"), "31,5");
      await user.click(screen.getByRole("button", { name: /rex ·/i }));
      expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("");
      await user.click(screen.getByRole("button", { name: /buster ·/i }));

      expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("31,5");
    });
  });
});

describe("ResultEntry saving a time far from the reference time", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it.each([
    ["the secretary", 2, false],
    ["the admin correcting", 3, true],
  ])("sends nothing until %s has confirmed it", async (_who, status, isCorrection) => {
    mockApi(makeData({ status }), { ...baseResult, timeSeconds: 355, isCompleted: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection });

    await user.type(await screen.findByLabelText("Tid (sekunder)"), "355");
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(actionCalls()).toEqual([]);
    // Still the same dog, with the time flagged as unsaved.
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Tid ej sparad");

    await user.click(screen.getByRole("button", { name: "Ja, spara tiden" }));

    expect(actionCalls()).toEqual([
      ["/api/entries/e1/result/time", { method: "PUT", body: JSON.stringify({ timeSeconds: 355, rowVersion: "v1" }) }],
    ]);
  });
});

describe("ResultEntry correcting a finished class", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("leaves the controls open and says to print the result list again", async () => {
    mockApi(makeData({ status: 3 }));

    renderResultEntry({ isCorrection: true });

    expect(await screen.findByText(/skriv ut resultatlistan igen/i)).toBeInTheDocument();
    expect(screen.queryByText(/resultaten är låsta/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Spara tid" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Ändra referenstid" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Avsluta klassen" })).not.toBeInTheDocument();
  });

  it("warns that a dog without a result is left out of the result list", async () => {
    mockApi(makeData({ status: 3 }));

    renderResultEntry({ isCorrection: true });

    expect(await screen.findByText("2 hundar saknar resultat och visas inte i resultatlistan.")).toBeInTheDocument();
  });

  it("warns once a dog is marked as arrived, since it has no result yet", async () => {
    const scored = { isCompleted: true, timeSeconds: 30 };
    mockApi(makeData({ status: 3, first: scored, second: { attendanceStatus: 1 } }), { ...baseResult, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection: true });

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    expect(screen.queryByText(/saknar resultat/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Markera ankommen: Rex" }));

    expect(await screen.findByText("1 hund saknar resultat och visas inte i resultatlistan.")).toBeInTheDocument();
  });

  it("marks a dog that was marked as not arrived by mistake as arrived", async () => {
    mockApi(makeData({ status: 3, second: { attendanceStatus: 1 } }), { ...baseResult, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection: true });

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    await user.click(screen.getByRole("button", { name: "Markera ankommen: Rex" }));

    expect(actionCalls()).toEqual([
      [
        "/api/entries/e2/result/attendance",
        { method: "PUT", body: JSON.stringify({ attendanceStatus: 0, rowVersion: "v1" }) },
      ],
    ]);
  });
});

describe("ResultEntry confirming a correction", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("says that the correction of a finished run was saved", async () => {
    mockApi(makeData({ status: 3, first: { timeSeconds: 32.45 } }), {
      ...baseResult,
      timeSeconds: 33,
      isCompleted: true,
      rowVersion: "v2",
    });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection: true });

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.clear(screen.getByLabelText("Tid (sekunder)"));
    await user.type(screen.getByLabelText("Tid (sekunder)"), "33");
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    // In the live region, so that a screen reader announces it.
    expect(await screen.findByText("Ändringen sparad: Buster · 33,00 s")).toHaveAttribute("role", "status");
  });

  it("changes the line when the same counter is tapped again", async () => {
    // The refetch after a save has to return what was saved, as the server would.
    let courseFaults = 0;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      const saved = { ...baseResult, timeSeconds: 32.45, isCompleted: true, courseFaults, rowVersion: `v${courseFaults}` };
      if (path === RESULTS_PATH) {
        const data = makeData({ status: 3 });
        return { ...data, entries: [{ ...data.entries[0], result: saved }, data.entries[1]] };
      }
      courseFaults += 1;
      return { ...saved, courseFaults, rowVersion: `v${courseFaults}` };
    });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection: true });

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.click(screen.getByRole("button", { name: "Öka 5-fel" }));
    expect(await screen.findByText("Ändringen sparad: Buster · 32,45 s · 5-fel 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Öka 5-fel" }));

    expect(await screen.findByText("Ändringen sparad: Buster · 32,45 s · 5-fel 2")).toBeInTheDocument();
  });

  it("says so also when the correction leaves the dog without a result", async () => {
    mockApi(makeData({ status: 3, first: { timeSeconds: 32.45 } }), { ...baseResult, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection: true });

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.clear(screen.getByLabelText("Tid (sekunder)"));
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    expect(await screen.findByText("Ändringen sparad: Buster")).toBeInTheDocument();
  });

  it("says that the dog was disqualified by its refusals in a correction too", async () => {
    mockApi(makeData({ status: 3, first: { refusals: 2 } }), {
      ...baseResult,
      refusals: 3,
      isDisqualified: true,
      rowVersion: "v2",
    });
    const user = userEvent.setup();
    renderResultEntry({ isCorrection: true });

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.click(screen.getByRole("button", { name: "Öka Vägringar" }));

    expect(await screen.findByText("Ändringen sparad: Buster · Diskvalificerad (3 vägringar)")).toBeInTheDocument();
  });
});

describe("ResultEntry going to the next dog", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  const disqualified: ResultDto = { ...baseResult, isDisqualified: true, rowVersion: "v2" };

  // Adds a third dog last in the running order.
  function makeThreeDogs(options: Parameters<typeof makeData>[0] = {}): ClassResultsDto {
    const data = makeData(options);
    const mille = { ...data.entries[1], entryId: "e3", startNumber: 3, dogName: "Mille", result: { ...baseResult } };
    return { ...data, entries: [...data.entries, mille] };
  }

  function dogHeading(name: string) {
    return screen.findByRole("heading", { name: new RegExp(`· ${name}$`) });
  }

  function nextButton() {
    return screen.getByRole("button", { name: "Nästa" });
  }

  async function disqualify(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "Diskvalificera" }));
  }

  it.each([
    ["a time is saved", "Spara tid", { timeSeconds: 32.45, isCompleted: true }, "Sparat: Buster · 32,45 s"],
    ["the dog is disqualified", "Diskvalificera", { isDisqualified: true }, "Sparat: Buster · Diskvalificerad"],
    ["the dog is marked as not arrived", "Markera ej ankommen: Buster", { attendanceStatus: 1 }, "Sparat: Buster · Ej ankommen"],
  ])("stays on the dog and says what was saved when %s", async (_name, button, change, confirmation) => {
    mockApi(makeThreeDogs(), { ...baseResult, ...change, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.type(await screen.findByLabelText("Tid (sekunder)"), "32,45");
    await user.click(screen.getByRole("button", { name: button }));

    expect(await screen.findByText(confirmation)).toBeInTheDocument();
    expect(await dogHeading("Buster")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveAttribute("aria-current", "true");
  });

  it("stays on the dog when a refusal disqualifies it", async () => {
    mockApi(makeThreeDogs({ first: { refusals: 2 } }), { ...baseResult, refusals: 3, isDisqualified: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Öka Vägringar" }));

    expect(await screen.findByText("Sparat: Buster · Diskvalificerad (3 vägringar)")).toBeInTheDocument();
    expect(await dogHeading("Buster")).toBeInTheDocument();
  });

  it("does not blame the refusals for a disqualification the secretary made", async () => {
    mockApi(makeThreeDogs({ first: { refusals: 1 } }), { ...baseResult, refusals: 1, isDisqualified: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);

    expect(await screen.findByText("Sparat: Buster · Diskvalificerad")).toBeInTheDocument();
  });

  it("stays on the dog when it is marked as completed under a rule set without time", async () => {
    mockApi(makeThreeDogs({ allowNoTimeResults: true }), { ...baseResult, isCompleted: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Markera som klar" }));

    expect(await screen.findByText("Sparat: Buster · Klar")).toBeInTheDocument();
    expect(await dogHeading("Buster")).toBeInTheDocument();
    expect(nextButton()).toBeEnabled();
  });

  it("has a Nästa button that can't be pressed while the dog's run is not over", async () => {
    mockApi(makeThreeDogs());
    renderResultEntry();

    expect(await dogHeading("Buster")).toBeInTheDocument();
    expect(nextButton()).toBeDisabled();
  });

  it("goes to the next dog in running order with Nästa", async () => {
    mockApi(makeThreeDogs(), disqualified);
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);
    await user.click(await waitFor(() => {
      expect(nextButton()).toBeEnabled();
      return nextButton();
    }));

    expect(await dogHeading("Rex")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /rex ·/i })).toHaveAttribute("aria-current", "true");
    expect(screen.queryByText(/sparat:/i)).not.toBeInTheDocument();
    expect(nextButton()).toBeDisabled();
  });

  it("skips dogs that are already scored", async () => {
    mockApi(makeThreeDogs({ second: { timeSeconds: 30 } }), disqualified);
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);
    await waitFor(() => expect(nextButton()).toBeEnabled());
    await user.click(nextButton());

    expect(await dogHeading("Mille")).toBeInTheDocument();
  });

  it("goes back to a skipped dog after the last one in the order", async () => {
    mockApi(makeThreeDogs(), disqualified);
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /mille ·/i }));
    await disqualify(user);
    await waitFor(() => expect(nextButton()).toBeEnabled());
    await user.click(nextButton());

    expect(await dogHeading("Buster")).toBeInTheDocument();
  });

  it("can't be pressed when no dog is left to score", async () => {
    mockApi(makeData({ second: { timeSeconds: 30 } }), disqualified);
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);

    expect(await screen.findByRole("button", { name: "Ta bort diskvalificering" })).toBeInTheDocument();
    expect(await dogHeading("Buster")).toBeInTheDocument();
    expect(nextButton()).toBeDisabled();
  });

  it("can be pressed on a dog that was scored earlier", async () => {
    mockApi(makeThreeDogs({ first: { timeSeconds: 32.45 } }));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.click(nextButton());

    expect(await dogHeading("Rex")).toBeInTheDocument();
  });

  it("can't be pressed while a save is on its way", async () => {
    mockApi(makeThreeDogs({ first: { timeSeconds: 32.45 } }), new Promise<never>(() => {}));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    expect(nextButton()).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Öka 5-fel" }));

    expect(nextButton()).toBeDisabled();
  });

  it("takes the confirmation away when the disqualification is undone", async () => {
    mockApi(makeThreeDogs(), disqualified);
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);
    expect(await screen.findByText("Sparat: Buster · Diskvalificerad")).toBeInTheDocument();
    mockApi(makeThreeDogs(), { ...baseResult, rowVersion: "v3" });
    await user.click(screen.getByRole("button", { name: "Ta bort diskvalificering" }));

    await waitFor(() => expect(screen.queryByText(/sparat:/i)).not.toBeInTheDocument());
    expect(nextButton()).toBeDisabled();
  });

  it("stays when a scored time is corrected", async () => {
    mockApi(makeData({ first: { timeSeconds: 32.45 } }), {
      ...baseResult,
      timeSeconds: 33,
      isCompleted: true,
      rowVersion: "v2",
    });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.clear(screen.getByLabelText("Tid (sekunder)"));
    await user.type(screen.getByLabelText("Tid (sekunder)"), "33");
    await user.click(screen.getByRole("button", { name: "Spara tid" }));

    await waitFor(() => expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("33,00 s"));
    expect(await dogHeading("Buster")).toBeInTheDocument();
  });

  it("stays when a disqualification is undone", async () => {
    mockApi(makeData({ first: { isDisqualified: true } }), { ...baseResult, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    await user.click(screen.getByRole("button", { name: "Ta bort diskvalificering" }));

    expect(await screen.findByRole("button", { name: "Diskvalificera" })).toBeInTheDocument();
    expect(await dogHeading("Buster")).toBeInTheDocument();
  });

  it.each([
    ["the save fails", new Error("boom")],
    ["someone else changed the result", new ApiError(409, "Conflict")],
  ])("stays when %s", async (_, failure) => {
    mockApi(makeData(), failure);
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await dogHeading("Buster")).toBeInTheDocument();
    expect(screen.queryByText(/sparat:/i)).not.toBeInTheDocument();
  });

  it("stays on the row the secretary selected while the save was in flight", async () => {
    let finishSave: (result: ResultDto) => void = () => {};
    const pending = new Promise<ResultDto>((resolve) => {
      finishSave = resolve;
    });
    mockApi(makeThreeDogs(), pending as Promise<never>);
    const user = userEvent.setup();
    renderResultEntry();

    await disqualify(user);
    await user.click(screen.getByRole("button", { name: /mille ·/i }));
    finishSave(disqualified);

    await waitFor(() => expect(screen.getByRole("button", { name: "Diskvalificera" })).toBeEnabled());
    expect(await dogHeading("Mille")).toBeInTheDocument();
    expect(screen.queryByText(/sparat:/i)).not.toBeInTheDocument();
  });

  it("does not carry a time error over to the next dog", async () => {
    mockApi(makeData(), disqualified);
    const user = userEvent.setup();
    renderResultEntry();

    await user.type(await screen.findByLabelText("Tid (sekunder)"), "abc");
    await user.click(screen.getByRole("button", { name: "Spara tid" }));
    expect(screen.getByText(/ange tiden i sekunder/i)).toBeInTheDocument();
    await disqualify(user);
    await waitFor(() => expect(nextButton()).toBeEnabled());
    await user.click(nextButton());

    expect(await dogHeading("Rex")).toBeInTheDocument();
    expect(screen.queryByText(/ange tiden i sekunder/i)).not.toBeInTheDocument();
  });

  it.each([
    ["disqualifying", "Diskvalificera", { isDisqualified: true }, "Ta bort diskvalificering"],
    ["not arrived", "Markera ej ankommen: Buster", { attendanceStatus: 1 }, "Markera ankommen: Buster"],
  ])("keeps a typed time aside after %s, and brings it back once undone", async (_name, action, change, undo) => {
    mockApi(makeData(), { ...baseResult, ...change, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.type(await screen.findByLabelText("Tid (sekunder)"), "32,45");
    await user.click(screen.getByRole("button", { name: action }));

    // It can't be saved, so it is neither shown nor warned about.
    const undoButton = await screen.findByRole("button", { name: undo });
    expect(await dogHeading("Buster")).toBeInTheDocument();
    expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("");
    expect(screen.getByRole("button", { name: /buster ·/i })).not.toHaveTextContent("Tid ej sparad");
    expect(hasUnsavedChanges()).toBe(false);
    expect(screen.getByText(/sparat: buster/i)).toBeInTheDocument();

    mockApi(makeData(), { ...baseResult, rowVersion: "v3" });
    await user.click(undoButton);

    await waitFor(() => expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("32,45"));
    expect(screen.getByRole("button", { name: /buster ·/i })).toHaveTextContent("Tid ej sparad");
  });
});

describe("ResultEntry running order", () => {
  const MOVE_PATH = "/api/classes/class-1/running-order/move";

  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  // Serves the results, and answers a move like the backend: the second entry goes first.
  function mockMove(data: ClassResultsDto, moveError?: Error) {
    let served = data;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === RESULTS_PATH) return served;
      if (path === MOVE_PATH) {
        if (moveError) throw moveError;
        served = { ...served, entries: [served.entries[1], served.entries[0]] };
        return { entryIds: served.entries.map((e) => e.entryId) };
      }
      throw new Error(`Unexpected request: ${path}`);
    });
  }

  async function dogsInOrder() {
    const rows = await screen.findAllByRole("button", { name: /·.*(erik|anna)/i });
    return rows.map((row) => row.textContent ?? "");
  }

  it("explains the handle and the arrows in a hint, which opens on hover", async () => {
    mockMove(makeData());
    const user = userEvent.setup();
    renderResultEntry();
    const text = "Dra i handtaget eller använd pilarna för att ändra löpordningen. Hundar som redan gått går inte att flytta.";

    const hint = await screen.findByRole("button", { name: "Förklaring: ändra ordning" });
    expect(hint).toHaveAccessibleDescription(text);
    expect(screen.getByText(text)).not.toBeVisible();

    await user.hover(hint);
    expect(screen.getByText(text)).toBeVisible();
  });

  it("moves an entry that has not run with the button", async () => {
    mockMove(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    await user.click(screen.getByRole("button", { name: "Flytta Rex uppåt" }));

    expect(apiFetch).toHaveBeenCalledWith(MOVE_PATH, {
      method: "POST",
      body: JSON.stringify({ entryId: "e2", newPosition: 1 }),
    });
    await waitFor(async () => expect((await dogsInOrder())[0]).toContain("Rex"));
  });

  it("keeps the result controls on the dog being scored when it is moved behind another", async () => {
    mockMove(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    // Buster is the first dog not yet scored, so the controls start out on Buster.
    expect(await screen.findByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Flytta Buster nedåt" }));

    await waitFor(async () => expect((await dogsInOrder())[0]).toContain("Rex"));
    expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
  });

  it("has move buttons on the selected dog only, to leave room for large ones", async () => {
    mockMove(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    expect(await screen.findByRole("button", { name: "Flytta Buster nedåt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^flytta rex/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /rex ·/i }));

    expect(screen.getByRole("button", { name: "Flytta Rex uppåt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^flytta buster/i })).not.toBeInTheDocument();
  });

  it("offers neither a handle nor buttons for an entry that has completed its run", async () => {
    mockMove(makeData({ first: { timeSeconds: 32.45 } }));
    renderResultEntry();

    await screen.findByRole("button", { name: /buster ·/i });
    expect(screen.queryByRole("button", { name: /flytta buster|dra för att flytta buster/i })).not.toBeInTheDocument();
  });

  it("does not let an entry be moved before one that has completed its run", async () => {
    mockMove(makeData({ first: { timeSeconds: 32.45 } }));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    expect(screen.getByRole("button", { name: "Flytta Rex uppåt" })).toBeDisabled();
  });

  it("puts the old order back and says so when the class changed", async () => {
    mockMove(makeData(), new ApiError(409, "conflict"));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    await user.click(screen.getByRole("button", { name: "Flytta Rex uppåt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Klassen har ändrats eller så har hunden redan gått");
    expect((await dogsInOrder())[0]).toContain("Buster");
  });

  it("puts the old order back and says that the session has ended on a 401", async () => {
    mockMove(makeData(), new ApiError(401, ""));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    await user.click(screen.getByRole("button", { name: "Flytta Rex uppåt" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Du har loggats ut. Skriv upp ändringen och ladda om sidan.");
    expect((await dogsInOrder())[0]).toContain("Buster");
  });

  it("offers neither a handle nor buttons for a disqualified entry, which has run too", async () => {
    mockMove(makeData({ first: { isDisqualified: true, refusals: 3 } }));
    const user = userEvent.setup();
    renderResultEntry();

    // Buster is selected to see that the buttons, which only the selected dog has, are left out too.
    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    expect(screen.queryByRole("button", { name: /flytta buster|dra för att flytta buster/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dra för att flytta Rex" })).toBeInTheDocument();
  });

  it("lets an entry be moved before a disqualified one, which sets no limit as one that has run does", async () => {
    mockMove(makeData({ first: { isDisqualified: true, refusals: 3 } }));
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /rex ·/i }));
    expect(screen.getByRole("button", { name: "Flytta Rex uppåt" })).toBeEnabled();
  });

  it("gives the handle back when the disqualification is removed", async () => {
    mockApi(makeData({ first: { isDisqualified: true } }), { ...baseResult, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: /buster ·/i }));
    expect(screen.queryByRole("button", { name: "Dra för att flytta Buster" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ta bort diskvalificering" }));

    expect(await screen.findByRole("button", { name: "Dra för att flytta Buster" })).toBeInTheDocument();
  });

  it("offers no way to move entries once the class is finished", async () => {
    mockMove(makeData({ status: 3 }));
    renderResultEntry();

    await screen.findByRole("button", { name: /buster ·/i });
    expect(screen.queryByRole("button", { name: /flytta|dra för att/i })).not.toBeInTheDocument();
  });
});

describe("ResultEntry layout", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  function mockNarrowScreen() {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: false,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  }

  function listItemOf(element: HTMLElement) {
    return element.closest("li");
  }

  async function rowOf(dog: string) {
    return screen.findByRole("button", { name: new RegExp(`${dog} ·`, "i") });
  }

  function watchScrolling() {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    return {
      scrollIntoView,
      lastScrolled: () => scrollIntoView.mock.contexts.at(-1) as HTMLElement,
    };
  }

  it("puts the panel beside the list only from the lg breakpoint, as the grid does", async () => {
    const matchMedia = vi.spyOn(window, "matchMedia");
    mockApi(makeData());

    renderResultEntry();

    await rowOf("buster");
    expect(matchMedia).toHaveBeenCalledWith("(min-width: 64rem)");
  });

  it("scrolls to the selected row when another dog is selected on a wide screen", async () => {
    const { scrollIntoView, lastScrolled } = watchScrolling();
    mockApi(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    const rexRow = await rowOf("rex");
    await user.click(rexRow);

    expect(lastScrolled()).toBe(rexRow);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
  });

  it("scrolls to the top of the controls when another dog is selected on a narrow screen", async () => {
    mockNarrowScreen();
    const { scrollIntoView, lastScrolled } = watchScrolling();
    mockApi(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await rowOf("rex"));

    expect(lastScrolled()).toContainElement(screen.getByRole("heading", { name: "2 · Rex" }));
    expect(listItemOf(lastScrolled())).toBe(listItemOf(await rowOf("rex")));
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "start" });
  });

  it("does not scroll when the same dog's result is saved", async () => {
    const { scrollIntoView } = watchScrolling();
    mockApi(makeData(), { ...baseResult, courseFaults: 1, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();
    await rowOf("buster");
    scrollIntoView.mockClear();

    await user.click(screen.getByRole("button", { name: "Öka 5-fel" }));

    await waitFor(() => expect(counterValue("5-fel")).toHaveTextContent("1"));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("does not scroll when the class is opened on its first dog", async () => {
    mockNarrowScreen();
    const { scrollIntoView } = watchScrolling();
    mockApi(makeData());
    renderResultEntry();

    await rowOf("buster");

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  // The class page has fetched the results before it shows this component, so the list is there at
  // once, and in development React then runs the effects twice.
  it("does not scroll either when the results have already been fetched", async () => {
    const { scrollIntoView } = watchScrolling();
    const data = makeData();
    mockApi(data);
    render(
      <StrictMode>
        <SWRConfig value={{ provider: () => new Map(), fallback: { [RESULTS_PATH]: data } }}>
          <ResultEntry classId="class-1" />
        </SWRConfig>
      </StrictMode>,
    );

    await rowOf("buster");

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls to the current dog when the class is opened further down the list", async () => {
    mockNarrowScreen();
    const { lastScrolled } = watchScrolling();
    mockApi(makeData({ first: { isDisqualified: true } }));
    renderResultEntry();

    const row = await rowOf("rex");

    await waitFor(() => expect(listItemOf(lastScrolled())).toBe(listItemOf(row)));
  });

  it("starts the next dog from the top of the panel on a wide screen", async () => {
    mockApi(makeData());
    const user = userEvent.setup();
    renderResultEntry();
    // The panel is the element around the confirmation and the controls.
    const panel = (await screen.findByTestId("saved-confirmation")).parentElement!;
    panel.scrollTop = 200;

    await user.click(await rowOf("rex"));

    expect(panel.scrollTop).toBe(0);
  });

  it.each([
    ["wide", false],
    ["narrow", true],
  ])("has room for the confirmation, and Nästa next to Diskvalificera, on a %s screen", async (_, narrow) => {
    if (narrow) mockNarrowScreen();
    mockApi(makeData());
    renderResultEntry();

    expect(await screen.findByTestId("saved-confirmation")).toHaveTextContent(/^$/);
    const next = screen.getByRole("button", { name: "Nästa" });
    expect(next).toBeDisabled();
    expect(next.parentElement).toBe(screen.getByRole("button", { name: "Diskvalificera" }).parentElement);
  });

  it("keeps the space the same when a dog is saved and when its confirmation goes", async () => {
    mockNarrowScreen();
    mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();
    const space = await screen.findByTestId("saved-confirmation");

    await user.click(screen.getByRole("button", { name: "Diskvalificera" }));
    await waitFor(() => expect(space).toHaveTextContent("Sparat: Buster · Diskvalificerad"));
    mockApi(makeData(), { ...baseResult, rowVersion: "v3" });
    await user.click(screen.getByRole("button", { name: "Ta bort diskvalificering" }));

    // The same element throughout, so that the controls below it never move.
    await waitFor(() => expect(space).toHaveTextContent(/^$/));
    expect(screen.getByTestId("saved-confirmation")).toBe(space);
  });

  it("puts the confirmation under the buttons that were pressed, and takes it away after a few seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderResultEntry();

      await user.click(await screen.findByRole("button", { name: "Diskvalificera" }));

      const confirmation = await screen.findByText("Sparat: Buster · Diskvalificerad");
      const next = screen.getByRole("button", { name: "Nästa" });
      expect(next.compareDocumentPosition(confirmation) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await act(() => vi.advanceTimersByTimeAsync(TOAST_DURATION_MS - 1000));
      expect(confirmation).toHaveTextContent("Sparat: Buster · Diskvalificerad");
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(screen.queryByText("Sparat: Buster · Diskvalificerad")).not.toBeInTheDocument();
      // What it confirmed is still there, and so is the way to undo it.
      expect(screen.getByRole("button", { name: "Ta bort diskvalificering" })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["wide", false],
    ["narrow", true],
  ])("announces a confirmation once, in one live region, on a %s screen", async (_, narrow) => {
    if (narrow) mockNarrowScreen();
    mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Diskvalificera" }));

    await waitFor(() => expect(screen.getAllByText(/Sparat: Buster · Diskvalificerad/)).not.toHaveLength(0));
    const announcing = screen.getAllByRole("status").filter((el) => /Sparat: Buster/.test(el.textContent ?? ""));
    expect(announcing).toHaveLength(1);
  });

  it("keeps the controls outside the list on a wide screen", async () => {
    mockApi(makeData());
    renderResultEntry();

    expect(listItemOf(await screen.findByRole("heading", { name: "1 · Buster" }))).toBeNull();
  });

  it("puts the controls above the selected dog's row on a narrow screen", async () => {
    mockNarrowScreen();
    mockApi(makeData());
    renderResultEntry();

    const heading = await screen.findByRole("heading", { name: "1 · Buster" });
    const row = await rowOf("buster");
    expect(listItemOf(heading)).toBe(listItemOf(row));
    expect(heading.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("moves the controls along when another dog is selected", async () => {
    mockNarrowScreen();
    mockApi(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await rowOf("rex"));

    expect(listItemOf(screen.getByRole("heading", { name: "2 · Rex" }))).toBe(listItemOf(await rowOf("rex")));
    expect(screen.queryByRole("heading", { name: "1 · Buster" })).not.toBeInTheDocument();
  });

  // A finished class has no drag and drop, so its list is rendered another way.
  it("puts the controls in the list of a finished class when it is corrected", async () => {
    mockNarrowScreen();
    mockApi(makeData({ status: 3 }));
    renderResultEntry({ isCorrection: true });

    expect(listItemOf(await screen.findByRole("heading", { name: "1 · Buster" }))).toBe(
      listItemOf(await rowOf("buster")),
    );
  });

  it("has no drag handle on the selected row on a narrow screen", async () => {
    mockNarrowScreen();
    mockApi(makeData());
    const user = userEvent.setup();
    renderResultEntry();

    await rowOf("buster");
    expect(screen.queryByRole("button", { name: "Dra för att flytta Buster" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Flytta Buster nedåt" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Dra för att flytta Rex" })).toBeInTheDocument();

    await user.click(await rowOf("rex"));

    expect(screen.getByRole("button", { name: "Dra för att flytta Buster" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dra för att flytta Rex" })).not.toBeInTheDocument();
  });

  it("keeps the drag handle on the selected row on a wide screen", async () => {
    mockApi(makeData());
    renderResultEntry();

    expect(await screen.findByRole("button", { name: "Dra för att flytta Buster" })).toBeInTheDocument();
  });

  it("announces a saved run outside the list, and follows the controls to the next dog", async () => {
    mockNarrowScreen();
    mockApi(makeData(), { ...baseResult, isDisqualified: true, rowVersion: "v2" });
    const user = userEvent.setup();
    renderResultEntry();
    // The region has to be there before the message, or screen readers may not announce it.
    const region = (await screen.findAllByRole("status")).find(
      (element) => element.tagName === "P" && element.classList.contains("sr-only"),
    );

    await user.click(screen.getByRole("button", { name: "Diskvalificera" }));

    await waitFor(() => expect(region).toHaveTextContent("Sparat: Buster · Diskvalificerad."));
    expect(listItemOf(region!)).toBeNull();
    expect(listItemOf(screen.getByRole("heading", { name: "1 · Buster" }))).toBe(listItemOf(await rowOf("buster")));

    await user.click(screen.getByRole("button", { name: "Nästa" }));

    expect(listItemOf(screen.getByRole("heading", { name: "2 · Rex" }))).toBe(listItemOf(await rowOf("rex")));
    expect(region).toHaveTextContent("");
  });

  it.each([
    ["above the controls on a wide screen", false],
    ["below the controls on a narrow screen", true],
  ])("shows the reference time warning %s", async (_, narrow) => {
    if (narrow) mockNarrowScreen();
    const data = makeData();
    mockApi({ ...data, classInfo: { ...data.classInfo, referenceTimeConfirmed: false, referenceTimeDue: true } });
    renderResultEntry();

    const confirm = await screen.findByRole("button", { name: "Fastställ referenstid" });
    const heading = screen.getByRole("heading", { name: "1 · Buster" });
    const position = confirm.compareDocumentPosition(heading);

    // In the panel: with the selected dog on a narrow screen, outside the list on a wide one.
    expect(listItemOf(confirm)).toBe(narrow ? listItemOf(await rowOf("buster")) : null);
    expect(position).toBe(narrow ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe("ResultEntry reference time", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it.each([
    [false, 0],
    [true, 1],
  ])("shows the confirm button only when the time is due (%s)", async (referenceTimeDue, buttons) => {
    const data = makeData();
    mockApi({ ...data, classInfo: { ...data.classInfo, referenceTimeConfirmed: false, referenceTimeDue } });
    renderResultEntry();

    expect(await screen.findByText(/bana 120 m · referenstid 35,50 s/i)).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "Fastställ referenstid" })).toHaveLength(buttons);
  });

  it.each([
    ["an unconfirmed time", { referenceTimeConfirmed: false }, 1],
    ["a confirmed time", { referenceTimeConfirmed: true }, 0],
    ["a rule set without time faults", { referenceTimeConfirmed: false, usesReferenceTime: false }, 0],
  ])("tells the finish dialog whether there is a time to confirm: %s", async (_, changes, mentions) => {
    const data = makeData({ first: { timeSeconds: 32.5 }, second: { timeSeconds: 33 } });
    mockApi({ ...data, classInfo: { ...data.classInfo, ...changes } });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Avsluta klassen" }));

    expect(screen.queryAllByText(/referenstiden 35,50 s fastställs samtidigt/i)).toHaveLength(mentions);
  });

  it("shows the warning that the run made due before the dog can be left", async () => {
    const data = makeData();
    const before: ClassResultsDto = { ...data, classInfo: { ...data.classInfo, referenceTimeConfirmed: false } };
    const saved: ResultDto = { ...baseResult, isDisqualified: true, rowVersion: "v2" };
    const after: ClassResultsDto = {
      classInfo: { ...before.classInfo, referenceTimeDue: true },
      entries: before.entries.map((e) => (e.entryId === "e1" ? { ...e, result: saved } : e)),
    };
    let finishRefetch!: (data: ClassResultsDto) => void;
    let fetches = 0;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path !== RESULTS_PATH) return saved;
      if (++fetches === 1) return before;
      return new Promise<ClassResultsDto>((resolve) => (finishRefetch = resolve));
    });
    const user = userEvent.setup();
    renderResultEntry();

    await user.click(await screen.findByRole("button", { name: "Diskvalificera" }));

    // Nästa waits for the refetch, so that the warning doesn't push it down under a finger.
    await waitFor(() => expect(finishRefetch).toBeDefined());
    expect(screen.getByRole("button", { name: "Nästa" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Fastställ referenstid" })).not.toBeInTheDocument();

    finishRefetch(after);

    expect(await screen.findByRole("button", { name: "Fastställ referenstid" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Nästa" })).toBeEnabled());
    expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
  });
});
