import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import EditCompetitionPage from "./page";
import { ApiError, apiFetch } from "@/lib/api";

// Each test gets its own SWR cache so a never-resolving fetch from one test
// can't be deduped into (and hang) a later test that reuses the same key. Pass the same cache twice
// to visit the page again. Deduping and the focus throttle are off so that a refetch starts at once.
function renderPage(cache = new Map()) {
  return render(
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0, focusThrottleInterval: 0 }}>
      <EditCompetitionPage />
    </SWRConfig>,
  );
}

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "comp-1" }),
  useRouter: () => ({ push }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

vi.mock("@/components/ClassGroupForm", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: (values: unknown) => Promise<void> }) => (
    <button
      onClick={() =>
        onSubmit({ type: 0, level: 0, customLevelName: null, ruleSetId: "rs-1", judgeName: "Ny Domare" })
      }
    >
      stub-create-class
    </button>
  ),
}));

vi.mock("@/components/ClassGroupEditForm", () => ({
  __esModule: true,
  default: ({
    ruleSetLocked,
    onSubmit,
    onCancel,
  }: {
    ruleSetLocked: boolean;
    onSubmit: (values: unknown) => Promise<void>;
    onCancel: () => void;
  }) => (
    <div>
      {ruleSetLocked && <p>stub-rule-set-locked</p>}
      <button
        onClick={() =>
          // The real form catches a failed save and shows a message.
          onSubmit({ ruleSetId: "rs-1", judgeName: "Uppdaterad", customLevelName: null }).catch(() => {})
        }
      >
        stub-save-class
      </button>
      <button onClick={onCancel}>stub-cancel</button>
    </div>
  ),
}));

vi.mock("@/components/StartList", () => ({
  __esModule: true,
  default: ({ classId, onClassMayHaveChanged }: { classId: string; onClassMayHaveChanged?: () => void }) => (
    <div>
      stub-start-list {classId}
      <button onClick={onClassMayHaveChanged}>stub-publish {classId}</button>
    </div>
  ),
}));

const competition = {
  id: "comp-1",
  name: "Club Championship",
  location: "Malmö",
  date: "2027-05-01",
  contactEmail: "admin@example.com",
};

const classes = [
  { id: "c1", type: 0, level: 0, customLevelName: "", sizeCategory: 0, ruleSetId: "rs-1", judgeName: "Kim", status: 0, entryCount: 0, struckEntryCount: 0, isDrawn: false },
];

const ruleSets = [{ id: "rs-1", name: "Standard 2024" }];

const allSizes = [0, 1, 2, 3, 4].map((sizeCategory) => ({ ...classes[0], id: `size-${sizeCategory}`, sizeCategory }));

function mockApi(classList: typeof classes = classes) {
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    if (path === "/api/competitions/comp-1" && method === "GET") return competition;
    if (path === "/api/competitions/comp-1/classes" && method === "GET") return classList;
    if (path === "/api/rulesets" && method === "GET") return ruleSets;
    if (path === "/api/competitions/comp-1" && method === "PUT") return undefined;
    if (path === "/api/competitions/comp-1" && method === "DELETE") return undefined;
    if (path === "/api/competitions/comp-1/classes" && method === "POST") return undefined;
    if (path === "/api/competitions/comp-1/classes/group" && method === "PUT") return undefined;
    if (path.startsWith("/api/competitions/comp-1/classes/group?") && method === "DELETE") return undefined;
    if (/^\/api\/classes\/[^/]+$/.test(path) && method === "DELETE") return undefined;
    if (/^\/api\/classes\/[^/]+\/sizes$/.test(path) && method === "POST") return undefined;
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
}

// Makes the next request with this method and path fail the way the API does.
function failWith(status: number, matches: (path: string, method: string) => boolean) {
  const normal = vi.mocked(apiFetch).getMockImplementation()!;
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    if (matches(path, options.method ?? "GET")) throw new ApiError(status, "refused");
    return normal(path, options);
  });
}

describe("EditCompetitionPage", () => {
  afterEach(() => {
    push.mockReset();
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the competition fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText(/kunde inte ladda tävlingen/i)).toBeInTheDocument();
  });

  it("keeps the page but warns that it may be outdated when it can't be refreshed", async () => {
    const cache = new Map();
    mockApi();
    const firstVisit = renderPage(cache);
    await screen.findByRole("heading", { name: "Club Championship" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    firstVisit.unmount();

    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    renderPage(cache);

    // The classes are fetched again too, and fail too.
    expect(await screen.findByText(/sidan kunde inte uppdateras och kan vara inaktuell/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Club Championship" })).toBeInTheDocument();
    expect(screen.queryByText(/kunde inte ladda tävlingen/i)).not.toBeInTheDocument();
  });

  // The form is a stub, so this shows that the form isn't unmounted (which is what lost the typed
  // text), not that the text survives.
  it("keeps an open form when a refetch on focus fails", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: "Club Championship" });
    await user.click(screen.getByRole("button", { name: "+ Ny klass" }));
    expect(screen.getByRole("button", { name: "stub-create-class" })).toBeInTheDocument();

    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    fireEvent.focus(window);

    // The classes are fetched again too, and fail too.
    expect(await screen.findByText(/sidan kunde inte uppdateras och kan vara inaktuell/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "stub-create-class" })).toBeInTheDocument();
  });

  it("says that the competition is gone when a refetch gets a 404", async () => {
    const cache = new Map();
    mockApi();
    renderPage(cache).unmount();
    failWith(404, (path) => path === "/api/competitions/comp-1");

    renderPage(cache);

    expect(await screen.findByRole("alert")).toHaveTextContent(/finns inte längre/i);
    expect(screen.getByRole("heading", { name: "Club Championship" })).toBeInTheDocument();
  });

  it("warns that the classes may be outdated when only they can't be refreshed", async () => {
    mockApi();
    renderPage();
    await screen.findByText(/Domare: Kim/);

    failWith(500, (path) => path === "/api/competitions/comp-1/classes");
    fireEvent.focus(window);

    expect(await screen.findByRole("alert")).toHaveTextContent(/klasserna kunde inte uppdateras/i);
    expect(screen.getByText(/Domare: Kim/)).toBeInTheDocument();
    expect(screen.queryByText(/sidan kunde inte uppdateras/i)).not.toBeInTheDocument();
  });

  it("says that the classes could not be loaded when there are none to show", async () => {
    mockApi();
    failWith(500, (path) => path === "/api/competitions/comp-1/classes");

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte ladda klasserna/i);
    expect(screen.getByRole("heading", { name: "Club Championship" })).toBeInTheDocument();
  });

  it("says why a class can't be added when the rule sets could not be loaded", async () => {
    const user = userEvent.setup();
    mockApi();
    failWith(500, (path) => path === "/api/rulesets");
    renderPage();
    await screen.findByRole("heading", { name: "Club Championship" });

    await user.click(screen.getByRole("button", { name: "+ Ny klass" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte ladda regelverken/i);
    expect(screen.queryByRole("button", { name: "stub-create-class" })).not.toBeInTheDocument();
  });

  it("shows the competition and the grouped class list, with the form folded away", async () => {
    mockApi();

    renderPage();

    expect(await screen.findByRole("heading", { name: "Club Championship" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Namn")).not.toBeInTheDocument();
    expect(screen.getByText(/blåbär a/i)).toBeInTheDocument();
    expect(screen.getByText(/kim/i)).toBeInTheDocument();
    expect(screen.getByText(/standard 2024/i)).toBeInTheDocument();
    expect(screen.getByText(/xs/i)).toBeInTheDocument();
  });

  it("says what to do first when the competition has no classes", async () => {
    mockApi([]);

    renderPage();

    expect(await screen.findByText(/inga klasser än/i)).toHaveTextContent(/\+ Ny klass/);
  });

  it("does not point at the new-class button while the form it opens is shown", async () => {
    mockApi([]);
    const user = userEvent.setup();

    renderPage();

    await screen.findByText(/inga klasser än/i);
    await user.click(screen.getByRole("button", { name: "+ Ny klass" }));

    expect(screen.getByRole("button", { name: "stub-create-class" })).toBeInTheDocument();
    expect(screen.queryByText(/inga klasser än/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stäng" }));

    expect(screen.getByText(/inga klasser än/i)).toBeInTheDocument();
  });

  it("does not say that there are no classes while they are loading or when there are some", async () => {
    mockApi();

    renderPage();

    expect(screen.queryByText(/inga klasser än/i)).not.toBeInTheDocument();
    await screen.findByText(/blåbär a/i);
    expect(screen.queryByText(/inga klasser än/i)).not.toBeInTheDocument();
  });

  it("does not say that there are no classes when they could not be loaded", async () => {
    mockApi();
    failWith(500, (path) => path === "/api/competitions/comp-1/classes");

    renderPage();

    await screen.findByRole("alert");
    expect(screen.queryByText(/inga klasser än/i)).not.toBeInTheDocument();
  });

  it("links to printing the lists of the whole competition", async () => {
    mockApi();

    renderPage();

    expect(await screen.findByRole("link", { name: /skriv ut listor/i })).toHaveAttribute(
      "href",
      "/admin/competitions/comp-1/print",
    );
  });

  it("links to correcting the results of finished sizes only", async () => {
    mockApi(allSizes.map((c) => (c.id === "size-2" ? { ...c, status: 3 } : c)));

    renderPage();

    const link = await screen.findByRole("link", { name: "Rätta resultat för M i Blåbär A" });
    expect(link).toHaveAttribute("href", "/admin/competitions/comp-1/results/size-2");
    expect(screen.getAllByRole("link", { name: /rätta resultat/i })).toHaveLength(1);
  });

  it("fills only the button that leads on to the entries", async () => {
    mockApi();

    renderPage();

    expect(await screen.findByRole("link", { name: /hantera anmälningar/i })).toHaveClass("bg-purple");
    for (const other of [
      screen.getByRole("button", { name: "+ Ny klass" }),
      screen.getByRole("link", { name: /skriv ut listor/i }),
      screen.getByRole("button", { name: "Redigera tävling" }),
    ]) {
      expect(other).not.toHaveClass("bg-purple");
    }
  });

  it("makes every button in a class at least 44 px high, and the delete icons 44 px wide too", async () => {
    mockApi();

    renderPage();

    await screen.findByRole("heading", { name: "Club Championship" });
    const classCard = screen.getByRole("heading", { level: 3, name: /blåbär a/i }).closest("li")!;
    for (const button of within(classCard).getAllByRole("button")) {
      expect(button).toHaveClass("min-h-11");
    }
    for (const name of ["Ta bort klassen Blåbär A", "Ta bort XS i Blåbär A"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("min-h-11", "min-w-11");
    }
  });

  it("shows each class as a card with its name as a heading", async () => {
    mockApi(allSizes.map((c) => (c.id === "size-1" ? { ...c, level: 1 } : c)));

    renderPage();

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings).toHaveLength(2);
    for (const heading of headings) expect(heading.closest("li")).not.toBeNull();
  });

  it("names the class in the buttons that are repeated in every card", async () => {
    mockApi(allSizes.map((c) => (c.id === "size-1" ? { ...c, level: 1 } : c)));
    const user = userEvent.setup();

    renderPage();

    const edit = await screen.findAllByRole("button", { name: /^redigera klassen /i });
    const addSize = screen.getAllByRole("button", { name: /^\+ lägg till storlek i /i });
    expect(edit).toHaveLength(2);
    expect(new Set(edit.map((b) => b.getAttribute("aria-label"))).size).toBe(2);
    expect(new Set(addSize.map((b) => b.getAttribute("aria-label"))).size).toBe(2);

    // The name says what the button does now, so the state is not also given by aria-expanded.
    await user.click(edit[0]);
    expect(screen.getByRole("button", { name: /^stäng redigeringen av /i })).not.toHaveAttribute("aria-expanded");
  });

  it("saves the competition, stays on the page and shows the new details", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Redigera tävling" }));
    const name = screen.getByLabelText("Namn");
    expect(name).toHaveValue("Club Championship");
    await user.clear(name);
    await user.type(name, "Vårtävlingen");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1", {
      method: "PUT",
      body: JSON.stringify({
        name: "Vårtävlingen",
        location: "Malmö",
        date: "2027-05-01",
        contactEmail: "admin@example.com",
      }),
    });
    await waitFor(() => expect(screen.queryByLabelText("Namn")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Redigera tävling" })).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Vårtävlingen" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Tävlingen är sparad.");
  });

  it("creates a class via the create form", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "+ Ny klass" }));
    await user.click(screen.getByText("stub-create-class"));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1/classes", {
        method: "POST",
        body: JSON.stringify({ type: 0, level: 0, customLevelName: null, ruleSetId: "rs-1", judgeName: "Ny Domare" }),
      }),
    );
  });

  it("toggles the edit form and saves an updated class group", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /^redigera klassen /i }));
    expect(screen.getByText("stub-save-class")).toBeInTheDocument();

    await user.click(screen.getByText("stub-save-class"));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1/classes/group", {
        method: "PUT",
        body: JSON.stringify({ ids: ["c1"], ruleSetId: "rs-1", judgeName: "Uppdaterad", customLevelName: null }),
      }),
    );
    expect(screen.queryByText("stub-save-class")).not.toBeInTheDocument();
  });

  it.each([
    [1, false],
    [2, true],
    [3, true],
  ])("locks the rule set when one size has status %i: %s", async (status, locked) => {
    mockApi(allSizes.map((c, i) => (i === 4 ? { ...c, status } : c)));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /^redigera klassen /i }));

    expect(screen.queryByText("stub-rule-set-locked") !== null).toBe(locked);
  });

  it("locks the rule set after a save refused because the class has started", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^redigera klassen /i }));

    mockApi([{ ...classes[0], status: 2 }]);
    failWith(409, (path, method) => method === "PUT" && path === "/api/competitions/comp-1/classes/group");
    await user.click(screen.getByText("stub-save-class"));

    expect(await screen.findByText("stub-rule-set-locked")).toBeInTheDocument();
  });

  it("closes the edit form when cancelled", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /^redigera klassen /i }));
    await user.click(screen.getByText("stub-cancel"));

    expect(screen.queryByText("stub-save-class")).not.toBeInTheDocument();
  });

  it("toggles the start list for a size", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    const toggle = await screen.findByRole("button", { name: /xs · .*deltagare/i });
    await user.click(toggle);

    expect(screen.getByText(/stub-start-list c1/)).toBeInTheDocument();

    await user.click(toggle);

    expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument();
  });

  it("shows the status of each size in the class list", async () => {
    mockApi(allSizes.map((c) => ({ ...c, status: c.sizeCategory === 1 ? 2 : 0 })));

    renderPage();

    expect(await screen.findByRole("button", { name: /^xs · .*utkast deltagare/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^s · .*pågår startlista/i })).toBeInTheDocument();
    expect(screen.getAllByText("Utkast")).toHaveLength(4);
  });

  it("shows how many are entered in each size of the class list", async () => {
    mockApi(allSizes.map((c) => ({ ...c, entryCount: c.sizeCategory === 0 ? 12 : c.sizeCategory === 1 ? 1 : 0 })));

    renderPage();

    const xs = (await screen.findByRole("button", { name: /^xs · .*deltagare/i })).closest("li")!;
    const s = screen.getByRole("button", { name: /^s · .*deltagare/i }).closest("li")!;
    expect(within(xs).getByText("12 ekipage")).toBeInTheDocument();
    expect(within(s).getByText("1 ekipage")).toBeInTheDocument();
    expect(screen.getAllByText("Inga ekipage")).toHaveLength(3);
  });

  it("changes the status of a size once its start list is published", async () => {
    mockApi();
    const normal = vi.mocked(apiFetch).getMockImplementation()!;
    let current = classes;
    // The class list is what the server has at the moment, so it can change under the page.
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) =>
      path === "/api/competitions/comp-1/classes" && (options.method ?? "GET") === "GET" ? current : normal(path, options),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /^xs · .*utkast deltagare/i }));
    expect(screen.queryByText("Publicerad")).not.toBeInTheDocument();
    current = [{ ...classes[0], status: 1 }];
    await user.click(screen.getByRole("button", { name: "stub-publish c1" }));

    expect(await screen.findByText("Publicerad")).toBeInTheDocument();
    expect(screen.queryByText("Utkast")).not.toBeInTheDocument();
  });

  it("calls a size Startlista once its start order is drawn, although it is still a draft", async () => {
    mockApi();
    const normal = vi.mocked(apiFetch).getMockImplementation()!;
    let current = classes;
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) =>
      path === "/api/competitions/comp-1/classes" && (options.method ?? "GET") === "GET" ? current : normal(path, options),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /^xs · .*utkast deltagare/i }));
    current = [{ ...classes[0], isDrawn: true }];
    // The stub tells the page the same way the start list does after a draw.
    await user.click(screen.getByRole("button", { name: "stub-publish c1" }));

    expect(await screen.findByRole("button", { name: /^xs · .*utkast startlista/i })).toBeInTheDocument();
  });

  describe("deleting", () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    const deleteCalls = () =>
      vi.mocked(apiFetch).mock.calls.filter(([, options]) => (options as RequestInit | undefined)?.method === "DELETE");

    afterEach(() => confirmSpy.mockReset());

    it("deletes the competition after confirming, naming it and its classes, and returns to the list", async () => {
      mockApi();
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

      expect(confirmSpy).toHaveBeenCalledWith(
        'Ta bort tävlingen "Club Championship" och 1 klass? Det går inte att ångra.',
      );
      expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1", { method: "DELETE" });
      await waitFor(() => expect(push).toHaveBeenCalledWith("/admin"));
    });

    it("removes the deleted competition from the cached list before going back to it", async () => {
      mockApi();
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      const cache = new Map();
      cache.set("/api/competitions", { data: [{ id: "comp-1" }, { id: "comp-2" }] });
      render(
        <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>
          <EditCompetitionPage />
        </SWRConfig>,
      );

      await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/admin"));
      expect(cache.get("/api/competitions").data).toEqual([{ id: "comp-2" }]);
    });

    it("does nothing when the competition deletion is not confirmed", async () => {
      mockApi();
      confirmSpy.mockReturnValue(false);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

      expect(deleteCalls()).toHaveLength(0);
      expect(push).not.toHaveBeenCalled();
    });

    it("explains that a competition with active entries cannot be deleted and stays on the page", async () => {
      mockApi();
      failWith(409, (path, method) => path === "/api/competitions/comp-1" && method === "DELETE");
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/har aktiva anmälningar/i);
      expect(alert).toHaveTextContent(/stryk dem först/i);
      // Struck entries can't be removed, so the page must not ask for that.
      expect(alert).not.toHaveTextContent(/ta först bort/i);
      expect(push).not.toHaveBeenCalled();
    });

    it("says that the competition can be deleted once every entry is struck and refunded", async () => {
      mockApi();
      renderPage();

      expect(
        await screen.findByText("Går att ta bort när alla anmälningar är strukna och återbetalade. Det går inte att ångra."),
      ).toBeInTheDocument();
    });

    describe("with struck entries", () => {
      // Two classes with 3 + 2 struck entries, so the competition's number is the sum.
      const withStruck = [
        { ...classes[0], id: "s1", sizeCategory: 0, struckEntryCount: 3 },
        { ...classes[0], id: "s2", sizeCategory: 1, struckEntryCount: 2 },
        { ...classes[0], id: "s3", sizeCategory: 2, struckEntryCount: 0 },
      ];
      const refundQuestion = "Har alla fått pengarna tillbaka?";

      it("asks whether every struck entry of the competition is refunded, and deletes it on yes", async () => {
        mockApi(withStruck);
        confirmSpy.mockReturnValue(true);
        const user = userEvent.setup();
        renderPage();

        await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

        const question = confirmSpy.mock.calls[0][0] as string;
        expect(question).toContain('Ta bort tävlingen "Club Championship" och 1 klass? Det går inte att ångra.');
        expect(question).toContain("Tävlingen har 5 strukna anmälningar.");
        expect(question).toContain(refundQuestion);
        expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1", { method: "DELETE" });
      });

      it("keeps the competition when the refunds are not confirmed", async () => {
        mockApi(withStruck);
        confirmSpy.mockReturnValue(false);
        const user = userEvent.setup();
        renderPage();

        await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

        expect(deleteCalls()).toHaveLength(0);
        expect(push).not.toHaveBeenCalled();
      });

      it("uses the singular for one struck entry", async () => {
        mockApi([{ ...classes[0], struckEntryCount: 1 }]);
        confirmSpy.mockReturnValue(false);
        const user = userEvent.setup();
        renderPage();

        await user.click(await screen.findByRole("button", { name: "Ta bort tävling" }));

        expect(confirmSpy.mock.calls[0][0]).toContain("Tävlingen har 1 struken anmälan.");
      });

      it("asks the same of a class group, counting all its sizes", async () => {
        mockApi(withStruck);
        confirmSpy.mockReturnValue(true);
        const user = userEvent.setup();
        renderPage();

        await user.click(await screen.findByRole("button", { name: "Ta bort klassen Blåbär A" }));

        const question = confirmSpy.mock.calls[0][0] as string;
        expect(question).toContain("Ta bort klassen Blåbär A med alla storlekar? Det går inte att ångra.");
        expect(question).toContain("Klassen har 5 strukna anmälningar.");
        expect(question).toContain(refundQuestion);
      });

      it("asks the same of a single size, with only its own entries", async () => {
        mockApi(withStruck);
        confirmSpy.mockReturnValue(true);
        const user = userEvent.setup();
        renderPage();

        await user.click(await screen.findByRole("button", { name: "Ta bort S i Blåbär A" }));

        const question = confirmSpy.mock.calls[0][0] as string;
        expect(question).toContain("Storleken har 2 strukna anmälningar.");
        expect(question).toContain(refundQuestion);
      });

      it("does not ask about refunds for a size without struck entries", async () => {
        mockApi(withStruck);
        confirmSpy.mockReturnValue(true);
        const user = userEvent.setup();
        renderPage();

        await user.click(await screen.findByRole("button", { name: "Ta bort M i Blåbär A" }));

        expect(confirmSpy).toHaveBeenCalledWith("Ta bort storleken M i klassen Blåbär A? Det går inte att ångra.");
      });
    });

    it("deletes a whole class group by the ids of all its sizes", async () => {
      mockApi(allSizes);
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort klassen Blåbär A" }));

      expect(confirmSpy).toHaveBeenCalledWith("Ta bort klassen Blåbär A med alla storlekar? Det går inte att ångra.");
      expect(apiFetch).toHaveBeenCalledWith(
        "/api/competitions/comp-1/classes/group?ids=size-0&ids=size-1&ids=size-2&ids=size-3&ids=size-4",
        { method: "DELETE" },
      );
    });

    it("does not delete the class group when it is not confirmed", async () => {
      mockApi();
      confirmSpy.mockReturnValue(false);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort klassen Blåbär A" }));

      expect(deleteCalls()).toHaveLength(0);
    });

    it("deletes a single size and refetches the classes", async () => {
      mockApi(allSizes);
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort S i Blåbär A" }));

      expect(confirmSpy).toHaveBeenCalledWith("Ta bort storleken S i klassen Blåbär A? Det går inte att ångra.");
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/size-1", { method: "DELETE" });
      await waitFor(() =>
        expect(vi.mocked(apiFetch).mock.calls.filter(([path]) => path === "/api/competitions/comp-1/classes")).toHaveLength(2),
      );
    });

    it("drops the row, and its open start list, of a size that was deleted", async () => {
      mockApi(allSizes);
      // Like the real API, the classes no longer include the size once it is deleted.
      const normal = vi.mocked(apiFetch).getMockImplementation()!;
      let deleted = false;
      vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
        const method = options.method ?? "GET";
        if (path === "/api/classes/size-1" && method === "DELETE") deleted = true;
        if (path === "/api/competitions/comp-1/classes" && method === "GET" && deleted) {
          return allSizes.filter((c) => c.id !== "size-1");
        }
        return normal(path, options);
      });
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: /^S · .*deltagare/i }));
      expect(screen.getByText(/stub-start-list size-1/)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Ta bort S i Blåbär A" }));

      await waitFor(() => expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: /^S · .*deltagare/i })).not.toBeInTheDocument();
    });

    it("explains that a size with active entries cannot be deleted", async () => {
      mockApi(allSizes);
      failWith(409, (path, method) => path === "/api/classes/size-2" && method === "DELETE");
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort M i Blåbär A" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/har aktiva anmälningar/i);
      expect(alert).not.toHaveTextContent(/ta först bort/i);
    });

    it("explains that a class with active entries cannot be deleted", async () => {
      mockApi(allSizes);
      failWith(409, (path, method) => path.startsWith("/api/competitions/comp-1/classes/group?") && method === "DELETE");
      confirmSpy.mockReturnValue(true);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta bort klassen Blåbär A" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/har aktiva anmälningar/i);
      expect(alert).toHaveTextContent(/stryk dem först/i);
    });
  });

  describe("adding a size back", () => {
    const twoSizes = [
      { ...classes[0], id: "size-0", sizeCategory: 0 },
      { ...classes[0], id: "size-3", sizeCategory: 3 },
    ];

    it("offers only the sizes the class is missing and adds the chosen one", async () => {
      mockApi(twoSizes);
      const user = userEvent.setup();
      renderPage();

      const toggle = await screen.findByRole("button", { name: /^\+ lägg till storlek i /i });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(screen.queryByRole("button", { name: "Lägg till XS i Blåbär A" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Lägg till L i Blåbär A" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /^Lägg till .* i Blåbär A$/ })).toHaveLength(3);

      await user.click(screen.getByRole("button", { name: "Lägg till M i Blåbär A" }));

      await waitFor(() =>
        expect(apiFetch).toHaveBeenCalledWith("/api/classes/size-0/sizes", {
          method: "POST",
          body: JSON.stringify({ sizeCategory: 2 }),
        }),
      );
    });

    it("does not offer to add a size when the class has all five", async () => {
      mockApi(allSizes);
      renderPage();

      await screen.findByRole("button", { name: "Ta bort klassen Blåbär A" });

      expect(screen.queryByRole("button", { name: /^\+ lägg till storlek i /i })).not.toBeInTheDocument();
    });

    it("shows an error when the size could not be added", async () => {
      mockApi(twoSizes);
      failWith(409, (path, method) => path.endsWith("/sizes") && method === "POST");
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: /^\+ lägg till storlek i /i }));
      await user.click(screen.getByRole("button", { name: "Lägg till M i Blåbär A" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/har redan den storleken/i);
      expect(alert).not.toHaveTextContent(/anmälningar/i);
      // The list is refetched, since the size is most likely there already.
      await waitFor(() =>
        expect(vi.mocked(apiFetch).mock.calls.filter(([path]) => path === "/api/competitions/comp-1/classes")).toHaveLength(2),
      );
    });

    it("clears an earlier error when another form is opened", async () => {
      mockApi(twoSizes);
      failWith(409, (path, method) => path.endsWith("/sizes") && method === "POST");
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: /^\+ lägg till storlek i /i }));
      await user.click(screen.getByRole("button", { name: "Lägg till M i Blåbär A" }));
      await screen.findByRole("alert");

      await user.click(screen.getByRole("button", { name: /^redigera klassen /i }));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
