import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import EntriesPage, { translateSkipReason } from "./page";
import { apiFetch, ApiError, NetworkError, REQUEST_TIMEOUT_MS, type ApiOptions } from "@/lib/api";

// Pass the same cache twice to visit the page again. Deduping and the focus throttle are off so that
// a refetch starts at once.
function renderPage(cache = new Map()) {
  return render(
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0, focusThrottleInterval: 0 }}>
      <EntriesPage />
    </SWRConfig>,
  );
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "comp-1" }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

vi.mock("@/components/AddEntryForm", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: (values: unknown) => Promise<void> }) => (
    <button
      onClick={() =>
        onSubmit({
          handlerName: "Anna Andersson",
          handlerEmail: "anna@example.com",
          dogName: "Rex",
          dogBreed: "",
          dateOfBirth: "2022-06-05",
          classIds: ["c1"],
        })
      }
    >
      stub-add-entry
    </button>
  ),
  classLabel: () => "Blåbär A M",
}));

const classes = [{ id: "c1", type: 0, level: 0, customLevelName: "", sizeCategory: 2 }];

const entries = [
  {
    id: "e1",
    classId: "c1",
    classType: 0,
    classLevel: 0,
    classCustomLevelName: "",
    classSizeCategory: 2,
    classStatus: 0,
    dogId: "d1",
    dogName: "Rex",
    dogBreed: "Border Collie",
    dateOfBirth: "2022-06-05",
    handlerName: "Anna Andersson",
    handlerEmail: "anna@example.com",
    startNumber: null,
    isStruck: false,
  },
  {
    id: "e2",
    classId: "c1",
    classType: 0,
    classLevel: 0,
    classCustomLevelName: "",
    classSizeCategory: 2,
    classStatus: 2,
    dogId: "d2",
    dogName: "Buster",
    dogBreed: "",
    dateOfBirth: "2021-01-01",
    handlerName: "Erik Eriksson",
    handlerEmail: "erik@example.com",
    startNumber: 3,
    isStruck: false,
  },
];

function mockApi(served: typeof entries = entries) {
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    if (path === "/api/competitions/comp-1/entries" && method === "GET") return served;
    if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
    if (path === "/api/competitions/comp-1/entries" && method === "POST") return undefined;
    if (path === "/api/entries/e1/strike" && method === "POST") return undefined;
    if (path === "/api/entries/e1/unstrike" && method === "POST") return undefined;
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
}

describe("EntriesPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the entries fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText(/kunde inte ladda anmälningarna/i)).toBeInTheDocument();
  });

  it("keeps the list but warns that it may be outdated when it can't be refreshed", async () => {
    const cache = new Map();
    mockApi();
    const firstVisit = renderPage(cache);
    await screen.findByText("Rex");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    firstVisit.unmount();

    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    renderPage(cache);

    expect(await screen.findByRole("alert")).toHaveTextContent(/kan vara inaktuell/i);
    expect(screen.getByText("Rex")).toBeInTheDocument();
    expect(screen.queryByText(/kunde inte ladda anmälningarna/i)).not.toBeInTheDocument();
  });

  it("says that the competition is gone when a refetch gets a 404", async () => {
    const cache = new Map();
    mockApi();
    const firstVisit = renderPage(cache);
    await screen.findByText("Rex");
    firstVisit.unmount();

    vi.mocked(apiFetch).mockRejectedValue(new ApiError(404, "not found"));
    renderPage(cache);

    expect(await screen.findByRole("alert")).toHaveTextContent(/finns inte längre/i);
    expect(screen.getByText("Rex")).toBeInTheDocument();
  });

  // The form is a stub, so this shows that the form isn't unmounted (which is what lost the typed
  // text), not that the text survives.
  it("keeps an open form when a refetch on focus fails", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Rex");
    await user.click(screen.getByRole("button", { name: "+ Lägg till anmälan" }));
    expect(await screen.findByRole("button", { name: "stub-add-entry" })).toBeInTheDocument();

    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    fireEvent.focus(window);

    expect(await screen.findByRole("alert")).toHaveTextContent(/kan vara inaktuell/i);
    expect(screen.getByRole("button", { name: "stub-add-entry" })).toBeInTheDocument();
    expect(screen.getByText("Rex")).toBeInTheDocument();
  });

  it("renders the entries with a Stryk button, and never a delete button", async () => {
    mockApi();

    renderPage();

    expect(await screen.findByText("Rex")).toBeInTheDocument();
    expect(screen.getByText("Buster")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ta bort" })).not.toBeInTheDocument();
    const strikeButtons = screen.getAllByRole("button", { name: "Stryk" });
    expect(strikeButtons).toHaveLength(2);
    expect(strikeButtons[0]).not.toBeDisabled();
    expect(strikeButtons[1]).not.toBeDisabled();
  });

  it("disables Stryk for an entry in a finished class", async () => {
    mockApi([{ ...entries[0], classStatus: 3 }]);

    renderPage();

    expect(await screen.findByRole("button", { name: "Stryk" })).toBeDisabled();
  });

  it("shows a struck entry crossed out, with its email, and offers to undo the strike", async () => {
    mockApi([{ ...entries[0], isStruck: true }]);

    renderPage();

    const name = await screen.findByText("Rex");
    expect(name.closest("s")).not.toBeNull();
    expect(screen.getByText(/anna@example\.com/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stryk" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Flytta/kopiera" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ångra strykning" })).not.toBeDisabled();
  });

  it("does not cross out an entry that is not struck", async () => {
    mockApi();

    renderPage();

    expect((await screen.findByText("Rex")).closest("s")).toBeNull();
  });

  it("leaves out the email and its separator for an anonymized entry", async () => {
    mockApi([{ ...entries[0], handlerName: "A.A.", handlerEmail: "" }]);

    renderPage();

    expect(await screen.findByText(/A\.A\./)).toHaveTextContent(/^Blåbär A M · A\.A\.$/);
  });

  it("shows an error message when the classes fetch fails while the add form is open", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === "/api/competitions/comp-1/entries") return entries;
      if (path === "/api/competitions/comp-1/classes") throw new Error("boom");
      throw new Error(`Unexpected request: ${path}`);
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "+ Lägg till anmälan" }));

    expect(await screen.findByText(/kunde inte ladda klasserna/i)).toBeInTheDocument();
  });

  it("adds an entry via the form and refetches the list", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "+ Lägg till anmälan" }));
    await user.click(await screen.findByText("stub-add-entry"));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1/entries", {
        method: "POST",
        body: JSON.stringify({
          handlerName: "Anna Andersson",
          handlerEmail: "anna@example.com",
          dogName: "Rex",
          dogBreed: "",
          dateOfBirth: "2022-06-05",
          classIds: ["c1"],
        }),
      }),
    );
  });

  it("strikes an entry after confirmation", async () => {
    mockApi();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Stryk" }))[0]);

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Stryka anmälan för Rex?"));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/entries/e1/strike", { method: "POST" }));
  });

  it("does not strike when the confirmation is cancelled", async () => {
    mockApi();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Stryk" }))[0]);

    expect(apiFetch).not.toHaveBeenCalledWith("/api/entries/e1/strike", { method: "POST" });
  });

  it("undoes a strike without asking for confirmation", async () => {
    mockApi([{ ...entries[0], isStruck: true }]);
    const confirmSpy = vi.spyOn(window, "confirm");
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Ångra strykning" }));

    expect(confirmSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/entries/e1/unstrike", { method: "POST" }));
  });

  it("shows a specific message when striking is rejected because the class is finished", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
      if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
      if (path === "/api/entries/e1/strike" && method === "POST") throw new ApiError(409, "conflict");
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Stryk" }))[0]);

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        "Anmälan kan inte ändras eftersom klassen är avslutad eller har ändrats. Listan har uppdaterats.",
      ),
    );
  });

  it("explains the import and offers the template for download", async () => {
    mockApi();
    renderPage();

    const template = await screen.findByRole("link", { name: "Ladda ner mall (.xlsx)" });
    expect(template).toHaveAttribute("href", "/anmalningsmall.xlsx");
    expect(template).toHaveAttribute("download", "anmalningsmall.xlsx");
    expect(screen.getByText("Så fungerar importen")).toBeInTheDocument();
  });

  it("imports entries from a spreadsheet and shows the result", async () => {
    mockApi();
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
      if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
      if (path === "/api/competitions/comp-1/import" && method === "POST") {
        return { importedCount: 2, skippedRows: [{ row: 5, reason: "Missing dog name." }] };
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    const user = userEvent.setup();
    renderPage();

    const file = new File(["dummy"], "entries.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    // Hidden from sight only: with display: none, Tab would skip past the import.
    expect(input).toHaveClass("sr-only");
    await user.upload(input, file);

    const imported = await screen.findByText("2 anmälningar importerades.");
    expect(imported.closest('[role="status"]')).not.toBeNull();
    expect(screen.getByText("Rad 5: Hundens namn saknas.")).toBeInTheDocument();

    const [path, options] = vi.mocked(apiFetch).mock.calls.find(([p]) => p === "/api/competitions/comp-1/import")!;
    expect(path).toBe("/api/competitions/comp-1/import");
    expect((options as RequestInit).method).toBe("POST");
    expect((options as RequestInit).body).toBeInstanceOf(FormData);
    // A file takes longer to read and save than an ordinary request.
    expect((options as ApiOptions).timeoutMs).toBeGreaterThan(REQUEST_TIMEOUT_MS);
  });

  it("does nothing when the file dialog is cancelled without a file", async () => {
    mockApi();
    renderPage();

    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });

    await waitFor(() => expect(apiFetch).not.toHaveBeenCalledWith(expect.stringContaining("/import"), expect.anything()));
  });

  it("shows an error message when the import fails", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
      if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
      if (path === "/api/competitions/comp-1/import" && method === "POST") throw new ApiError(400, "The file could not be read as a valid .xlsx spreadsheet.");
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    const user = userEvent.setup();
    renderPage();

    const file = new File(["dummy"], "entries.xlsx", { type: "text/plain" });
    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    await user.upload(input, file);

    expect(
      await screen.findByText("Kunde inte importera anmälningslistan. Kontrollera att filen är en giltig .xlsx-fil."),
    ).toBeInTheDocument();
  });

  it.each([
    [
      "The spreadsheet holds too much data.",
      "Filen innehåller för mycket data. Kopiera anmälningarna till en ny fil och importera den.",
    ],
    ["The spreadsheet has more than 2000 rows.", "Filen har fler än 2000 rader. Dela upp den i flera filer."],
    [
      "Missing required column: 'Klasser'.",
      'Kolumnen "Klasser" saknas på första raden. Kontrollera rubrikerna i filen.',
    ],
    [
      "Missing required column: 'Hundens ras (valfri)'.",
      'Kolumnen "Hundens ras (valfri)" saknas på första raden. Kontrollera rubrikerna i filen.',
    ],
    ["A file is required.", "Ingen fil valdes, eller så är filen tom."],
    ["The spreadsheet is empty.", "Filen är tom. Första raden ska innehålla kolumnrubrikerna."],
    ["The spreadsheet has no worksheets.", "Filen är tom. Första raden ska innehålla kolumnrubrikerna."],
    ["The file is too large. Maximum allowed size is 1 MB.", "Filen är för stor. Den får vara högst 1 MB."],
    [
      "Only .xlsx files are supported.",
      "Bara .xlsx-filer kan importeras. Spara filen som Excel-arbetsbok (.xlsx).",
    ],
  ])("says why the file was refused: %s", async (answer, message) => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options?: RequestInit) => {
      if (path === "/api/competitions/comp-1/import" && options?.method === "POST") {
        throw new ApiError(400, answer);
      }
      return [];
    });
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    await user.upload(input, new File(["dummy"], "entries.xlsx"));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("does not upload a file that is too large", async () => {
    vi.mocked(apiFetch).mockClear();
    vi.mocked(apiFetch).mockImplementation(async () => []);
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    await user.upload(input, new File(["a".repeat(1024 * 1024 + 1)], "entries.xlsx"));

    expect(await screen.findByText("Filen är för stor. Den får vara högst 1 MB.")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/competitions/comp-1/import", expect.anything());
  });

  it("says the import may have gone through when the answer never arrived", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options?: RequestInit) => {
      if (path === "/api/competitions/comp-1/import" && options?.method === "POST") throw new NetworkError();
      return [];
    });
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    await user.upload(input, new File(["dummy"], "entries.xlsx"));

    expect(await screen.findByText(/ingen anslutning.*kontrollera anmälningslistan/i)).toBeInTheDocument();
    expect(screen.queryByText(/giltig \.xlsx-fil/i)).not.toBeInTheDocument();
  });

  it("asks to retry when a class changed during the import", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options?: RequestInit) => {
      if (path === "/api/competitions/comp-1/import" && options?.method === "POST") {
        throw new ApiError(409, "A class changed while the entries were being added. Try again.");
      }
      return [];
    });

    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByLabelText(/importera från excel/i)) as HTMLInputElement;
    await user.upload(input, new File(["dummy"], "entries.xlsx"));

    expect(await screen.findByText("En klass ändrades under importen. Försök igen.")).toBeInTheDocument();
  });

  it("shows a generic message when striking fails for another reason", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
      if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
      if (path === "/api/entries/e1/strike" && method === "POST") throw new Error("network down");
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Stryk" }))[0]);

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Kunde inte stryka anmälan."));
  });
});

describe("EntriesPage search", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  const searchLabel = "Sök hund, förare, e-post eller klass";

  it("narrows the list as a search is typed, and says how many are shown", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("2 anmälningar")).toHaveAttribute("role", "status");
    await user.type(screen.getByLabelText(searchLabel), "erik");

    expect(screen.getByText("Buster")).toBeInTheDocument();
    expect(screen.queryByText("Rex")).not.toBeInTheDocument();
    expect(await screen.findByText("Visar 1 av 2 anmälningar")).toBeInTheDocument();
  });

  it("finds an entry by words from different fields", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText(searchLabel), "anna blåbär");

    expect(screen.getByText("Rex")).toBeInTheDocument();
    expect(screen.queryByText("Buster")).not.toBeInTheDocument();
  });

  it("finds an entry by email", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText(searchLabel), "erik@example");

    expect(screen.getByText("Buster")).toBeInTheDocument();
    expect(screen.queryByText("Rex")).not.toBeInTheDocument();
  });

  it("says so when no entry matches, and clears the search on request", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    const field = await screen.findByLabelText(searchLabel);
    await user.type(field, "finns inte");

    expect(screen.getByText(/Ingen anmälan matchar sökningen/)).toBeInTheDocument();
    expect(await screen.findByText("Visar 0 av 2 anmälningar")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Rensa sökningen" }));

    expect(field).toHaveValue("");
    expect(screen.getByText("Rex")).toBeInTheDocument();
    expect(screen.getByText("Buster")).toBeInTheDocument();
    expect(screen.queryByText(/Ingen anmälan matchar sökningen/)).not.toBeInTheDocument();
  });

  it("counts the struck entries among the ones shown", async () => {
    mockApi([{ ...entries[0], isStruck: true }, entries[1]]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("2 anmälningar, varav 1 struken")).toBeInTheDocument();
    await user.type(screen.getByLabelText(searchLabel), "rex");
    expect(await screen.findByText("Visar 1 av 2 anmälningar, varav 1 struken")).toBeInTheDocument();

    await user.clear(screen.getByLabelText(searchLabel));
    await user.type(screen.getByLabelText(searchLabel), "buster");
    expect(await screen.findByText("Visar 1 av 2 anmälningar")).toBeInTheDocument();
  });

  it("clears the search after an entry is added, so that the new entry can't be hidden by it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText(searchLabel), "buster");
    expect(screen.queryByText("Rex")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+ Lägg till anmälan" }));
    await user.click(await screen.findByText("stub-add-entry"));

    await waitFor(() => expect(screen.getByLabelText(searchLabel)).toHaveValue(""));
    expect(screen.getByText("Rex")).toBeInTheDocument();
  });

  it("says 'strukna' for several struck entries", async () => {
    mockApi([
      { ...entries[0], isStruck: true },
      { ...entries[1], isStruck: true },
    ]);
    renderPage();
    expect(await screen.findByText("2 anmälningar, varav 2 strukna")).toBeInTheDocument();
  });

  it("says '1 anmälan' for a single entry", async () => {
    mockApi([entries[0]]);
    renderPage();
    expect(await screen.findByText("1 anmälan")).toBeInTheDocument();
  });

  it("has no search field when there are no entries", async () => {
    mockApi([]);
    renderPage();

    expect(await screen.findByText("Inga anmälningar än.")).toBeInTheDocument();
    expect(screen.queryByLabelText(searchLabel)).not.toBeInTheDocument();
  });
});

describe("EntriesPage moving an entry", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  const twoClasses = [
    { ...classes[0], status: 0 },
    { id: "c2", type: 0, level: 1, customLevelName: "", sizeCategory: 2, status: 1 },
  ];

  it("opens the panel for an entry in a finished class too", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) =>
      path.endsWith("/classes") ? twoClasses : [{ ...entries[0], classStatus: 3 }],
    );

    const user = userEvent.setup();
    renderPage();

    const button = await screen.findByRole("button", { name: "Flytta/kopiera" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(screen.getByText(/kan bara kopieras/i)).toBeInTheDocument();
  });

  it("keeps the row with an open panel when a search would hide it, with what was filled in", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) =>
      path.endsWith("/classes") ? twoClasses : entries,
    );
    const user = userEvent.setup();
    renderPage();

    const buttons = await screen.findAllByRole("button", { name: "Flytta/kopiera" });
    await waitFor(() => expect(buttons[0]).toBeEnabled());
    await user.click(buttons[0]);
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "c2");

    await user.type(screen.getByLabelText("Sök hund, förare, e-post eller klass"), "buster");

    expect(screen.getByText("Rex")).toBeInTheDocument();
    expect(screen.getByLabelText(/ny klass/i)).toHaveValue("c2");
    expect(await screen.findByText("Visar 2 av 2 anmälningar")).toBeInTheDocument();
  });

  it("duplicates an entry and says where the dog was added", async () => {
    const newEntry = { ...entries[0], id: "e9", classId: "c2", startNumber: 4 };
    let added = false;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.endsWith("/classes")) return twoClasses;
      if (path === "/api/entries/e1/duplicate") {
        added = true;
        return [newEntry];
      }
      return added ? [entries[0], newEntry] : [entries[0]];
    });
    const user = userEvent.setup();
    renderPage();

    const button = await screen.findByRole("button", { name: "Flytta/kopiera" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "c2");
    await user.click(screen.getByRole("button", { name: "Kopiera" }));

    expect(await screen.findByText("Rex lades även till i Blåbär A M (startnummer 4).")).toHaveAttribute("role", "status");
    expect(screen.getAllByRole("button", { name: "Flytta/kopiera" })).toHaveLength(2);
  });

  it("moves an entry, says where it went and refetches the list", async () => {
    let moved = false;
    const newEntry = { ...entries[0], id: "e9", classId: "c2", startNumber: 4 };
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.endsWith("/classes")) return twoClasses;
      if (path === "/api/entries/e1/move") {
        moved = true;
        return [newEntry];
      }
      return moved ? [newEntry] : [entries[0]];
    });
    const user = userEvent.setup();
    renderPage();

    const moveButton = await screen.findByRole("button", { name: "Flytta/kopiera" });
    await waitFor(() => expect(moveButton).toBeEnabled());
    await user.click(moveButton);
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "c2");
    await user.click(screen.getByRole("button", { name: "Byt klass" }));

    expect(await screen.findByText("Rex flyttades till Blåbär A M (startnummer 4).")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("button", { name: "Byt klass" })).not.toBeInTheDocument();
    expect(vi.mocked(apiFetch).mock.calls.filter(([path]) => path === "/api/competitions/comp-1/entries")).toHaveLength(2);
  });
});

describe("EntriesPage after a failed move", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  const twoClasses = [
    { ...classes[0], status: 0 },
    { id: "c2", type: 0, level: 1, customLevelName: "", sizeCategory: 2, status: 1 },
  ];

  const callsTo = (end: string) => vi.mocked(apiFetch).mock.calls.filter(([path]) => path.endsWith(end)).length;

  async function failMove(error: Error, entriesAfter = [entries[0]]) {
    let failed = false;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.endsWith("/classes")) return twoClasses;
      if (path === "/api/entries/e1/move") {
        failed = true;
        throw error;
      }
      return failed ? entriesAfter : [entries[0]];
    });
    const user = userEvent.setup();
    renderPage();

    const button = await screen.findByRole("button", { name: "Flytta/kopiera" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await user.selectOptions(screen.getByLabelText(/ny klass/i), "c2");
    await user.click(screen.getByRole("button", { name: "Byt klass" }));
  }

  it("refetches both lists when the server refuses the move", async () => {
    await failMove(new ApiError(409, JSON.stringify({ reason: "ClassStarted", classId: "c1" })));

    await waitFor(() => expect(callsTo("/entries")).toBe(2));
    expect(callsTo("/classes")).toBe(2);
    expect(screen.getByText(/inget flyttades/i)).toBeInTheDocument();
  });

  it("says that the entry is gone and takes it off the list", async () => {
    await failMove(new ApiError(404, "Not Found"), []);

    expect(await screen.findByText("Anmälan finns inte längre. Listan har uppdaterats.")).toHaveAttribute("role", "status");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Flytta/kopiera" })).not.toBeInTheDocument(),
    );
  });

  it("keeps the lists when the server could not be reached", async () => {
    await failMove(new Error("offline"));

    expect(await screen.findByText("Kunde inte flytta anmälan. Försök igen.")).toBeInTheDocument();
    expect(callsTo("/entries")).toBe(1);
    expect(callsTo("/classes")).toBe(1);
  });
});

describe("translateSkipReason", () => {
  it("translates a finished class", () => {
    expect(translateSkipReason("Class is finished: 'Blåbär A'")).toBe('Klassen är avslutad: "Blåbär A"');
  });

  it("translates a cell that is too long", () => {
    expect(translateSkipReason("A cell is too long.")).toBe("En cell på raden har för lång text (högst 500 tecken).");
  });

  it("translates a missing dog name", () => {
    expect(translateSkipReason("Missing dog name.")).toBe("Hundens namn saknas.");
  });

  it("translates a missing handler name", () => {
    expect(translateSkipReason("Missing handler name.")).toBe("Förarens namn saknas.");
  });

  it("translates a missing email", () => {
    expect(translateSkipReason("Missing email.")).toBe("E-postadress saknas.");
  });

  it("translates a missing class", () => {
    expect(translateSkipReason("Missing class.")).toBe("Klass saknas.");
  });

  it("translates an unknown size", () => {
    expect(translateSkipReason("Unknown size: 'XXL'")).toBe('Okänd storlek: "XXL"');
  });

  it("translates an unparseable date of birth", () => {
    expect(translateSkipReason("Unparseable date of birth: '32/13/2022'")).toBe(
      'Kunde inte tolka födelsedatum: "32/13/2022"',
    );
  });

  it("translates an unknown class", () => {
    expect(translateSkipReason("Unknown class: 'Hoppklass C'")).toBe('Okänd klass: "Hoppklass C"');
  });

  it("translates a duplicate", () => {
    expect(translateSkipReason("Duplicate: dog 'Rex' already entered in 'Blåbär A'")).toBe(
      'Dubblett: hunden "Rex" är redan anmäld i "Blåbär A"',
    );
  });

  it("translates a struck entry", () => {
    expect(translateSkipReason("Struck: dog 'Rex' has a struck entry in 'Blåbär A'")).toBe(
      'Struken anmälan: hunden "Rex" har en struken anmälan i "Blåbär A". Ångra strykningen först.',
    );
  });

  it("falls back to the raw text for an unrecognized reason", () => {
    expect(translateSkipReason("Something else entirely")).toBe("Something else entirely");
  });
});
