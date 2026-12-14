import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import EntriesPage, { translateSkipReason } from "./page";
import { apiFetch, ApiError } from "@/lib/api";

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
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
  },
];

function mockApi() {
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
    if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
    if (path === "/api/competitions/comp-1/entries" && method === "POST") return undefined;
    if (path === "/api/entries/e1" && method === "DELETE") return undefined;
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

  it("renders the entries and disables delete for a started class", async () => {
    mockApi();

    renderPage();

    expect(await screen.findByText("Rex")).toBeInTheDocument();
    expect(screen.getByText("Buster")).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole("button", { name: "Ta bort" });
    expect(deleteButtons[0]).not.toBeDisabled();
    expect(deleteButtons[1]).toBeDisabled();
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

  it("deletes an entry after confirmation", async () => {
    mockApi();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Ta bort" }))[0]);

    expect(window.confirm).toHaveBeenCalledWith("Ta bort anmälan för Rex?");
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/entries/e1", { method: "DELETE" }));
  });

  it("does not delete when the confirmation is cancelled", async () => {
    mockApi();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Ta bort" }))[0]);

    expect(apiFetch).not.toHaveBeenCalledWith("/api/entries/e1", { method: "DELETE" });
  });

  it("shows a specific message when deletion is rejected because the class has started", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
      if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
      if (path === "/api/entries/e1" && method === "DELETE") throw new ApiError(409, "conflict");
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Ta bort" }))[0]);

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Anmälan kan inte tas bort eftersom klassen redan har startat."),
    );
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
    await user.upload(input, file);

    expect(await screen.findByText("2 anmälningar importerades.")).toBeInTheDocument();
    expect(screen.getByText("Rad 5: Hundens namn saknas.")).toBeInTheDocument();

    const [path, options] = vi.mocked(apiFetch).mock.calls.find(([p]) => p === "/api/competitions/comp-1/import")!;
    expect(path).toBe("/api/competitions/comp-1/import");
    expect((options as RequestInit).method).toBe("POST");
    expect((options as RequestInit).body).toBeInstanceOf(FormData);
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
      if (path === "/api/competitions/comp-1/import" && method === "POST") throw new ApiError(400, "Only .xlsx files are supported.");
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

  it("shows a generic message when deletion fails for another reason", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/competitions/comp-1/entries" && method === "GET") return entries;
      if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
      if (path === "/api/entries/e1" && method === "DELETE") throw new Error("network down");
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();

    await user.click((await screen.findAllByRole("button", { name: "Ta bort" }))[0]);

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Kunde inte ta bort anmälan."));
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

    expect(await screen.findByRole("status")).toHaveTextContent("Rex lades även till i Blåbär A M (startnummer 4).");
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

    expect(await screen.findByRole("status")).toHaveTextContent("Rex flyttades till Blåbär A M (startnummer 4).");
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

    expect(await screen.findByRole("status")).toHaveTextContent("Anmälan finns inte längre. Listan har uppdaterats.");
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

  it("translates a missing dog name", () => {
    expect(translateSkipReason("Missing dog name.")).toBe("Hundens namn saknas.");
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

  it("falls back to the raw text for an unrecognized reason", () => {
    expect(translateSkipReason("Something else entirely")).toBe("Something else entirely");
  });
});
