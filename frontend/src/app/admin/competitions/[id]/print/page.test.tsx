import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import PrintCompetitionPage from "./page";
import { apiFetch } from "@/lib/api";

// Pass the same cache twice to visit the page again. Deduping is off so that the second visit
// fetches at once.
function renderPage(cache = new Map()) {
  return render(
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}>
      <PrintCompetitionPage />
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

const classInfo = {
  type: 0,
  level: 0,
  customLevelName: "",
  sizeCategory: 2,
  judgeName: "Kim Säfsten",
  status: 1,
  competitionId: "comp-1",
  competitionName: "Club Championship",
};

// In running order: Buster (start number 2) has been moved ahead of Rex.
const published = {
  classId: "class-1",
  classInfo,
  entries: [
    { entryId: "e2", startNumber: 2, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson" },
    { entryId: "e1", startNumber: 1, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson" },
  ],
};

const draft = {
  classId: "class-2",
  classInfo: { ...classInfo, sizeCategory: 3, status: 0 },
  entries: [{ entryId: "e3", startNumber: null, dogName: "Alfa", dogBreed: "", handlerName: "Lisa Larsson" }],
};

const empty = { classId: "class-3", classInfo: { ...classInfo, sizeCategory: 4 }, entries: [] };

function mockLists(lists: unknown[] = [published]) {
  vi.mocked(apiFetch).mockResolvedValue(lists);
}

const sheetHeadings = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const tableOf = (heading: RegExp) => screen.getByRole("heading", { name: heading }).closest("table")!;

// The rows with a dog in them, i.e. without the two heading rows.
const entryRows = (table: HTMLElement) => within(table).getAllByRole("row").slice(2);

describe("PrintCompetitionPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText(/kunde inte ladda startlistorna/i)).toBeInTheDocument();
  });

  it("keeps the lists printable but warns that they may be outdated when they can't be refreshed", async () => {
    const cache = new Map();
    mockLists();
    const firstVisit = renderPage(cache);
    await screen.findByRole("heading", { name: /startlista ·/i });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    firstVisit.unmount();

    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    renderPage(cache);

    expect(await screen.findByRole("alert")).toHaveTextContent(/kan vara inaktuella/i);
    expect(screen.getByRole("button", { name: "Skriv ut" })).toBeEnabled();
  });

  it("asks for the lists of the whole competition", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /startlista ·/i });
    expect(apiFetch).toHaveBeenCalledWith("/api/competitions/comp-1/start-lists");
  });

  it("shows all start lists first and then all secretary forms, both selected", async () => {
    mockLists([published, { ...published, classId: "class-4", classInfo: { ...classInfo, sizeCategory: 0 } }]);

    renderPage();

    expect(await screen.findByRole("checkbox", { name: "Startlistor" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Sekretariatslistor" })).toBeChecked();
    expect(sheetHeadings()).toEqual([
      "Startlista · Blåbär A M",
      "Startlista · Blåbär A XS",
      "Sekretariatslista · Blåbär A M",
      "Sekretariatslista · Blåbär A XS",
    ]);
  });

  it("shows the competition and the judge on a list", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /startlista ·/i });
    expect(tableOf(/startlista ·/i)).toHaveTextContent("Club Championship · Domare: Kim Säfsten");
  });

  it("orders both lists by start number, not by running order", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /startlista ·/i });
    for (const heading of [/startlista ·/i, /sekretariatslista ·/i]) {
      const [first, second] = entryRows(tableOf(heading));
      expect(first).toHaveTextContent("Rex");
      expect(second).toHaveTextContent("Buster");
    }
  });

  it("leaves the cells for the results empty on the secretary form", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /sekretariatslista/i });
    const table = tableOf(/sekretariatslista/i);
    const headers = within(table).getAllByRole("columnheader").slice(1);
    expect(headers.map((h) => h.textContent)).toEqual([
      "Nr",
      "Hund och förare",
      "Vägringar",
      "5-fel",
      "Tid",
      "Status",
    ]);
    const cells = within(entryRows(table)[0]).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("1");
    expect(cells[1]).toHaveTextContent("Rex (Border Collie)Anna Andersson");
    expect(cells.slice(2).map((c) => c.textContent)).toEqual(["", "", "", ""]);
  });

  it("has room for the course length and reference time on the secretary form only", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /sekretariatslista/i });
    expect(tableOf(/sekretariatslista/i)).toHaveTextContent("Banlängd (meter):");
    expect(tableOf(/sekretariatslista/i)).toHaveTextContent("Referenstid (sekunder):");
    expect(tableOf(/startlista ·/i)).not.toHaveTextContent(/banlängd|referenstid/i);
  });

  it("prints only the selected kind of list", async () => {
    mockLists();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("checkbox", { name: "Startlistor" }));

    expect(sheetHeadings()).toEqual(["Sekretariatslista · Blåbär A M"]);
  });

  it("opens the print dialog", async () => {
    mockLists();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Skriv ut" }));

    expect(print).toHaveBeenCalledOnce();
  });

  it("disables printing when neither kind of list is selected", async () => {
    mockLists();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("checkbox", { name: "Startlistor" }));
    await user.click(screen.getByRole("checkbox", { name: "Sekretariatslistor" }));

    expect(screen.getByRole("button", { name: "Skriv ut" })).toBeDisabled();
  });

  it("leaves out unpublished classes and says which they are", async () => {
    mockLists([published, draft]);

    renderPage();

    expect(await screen.findByText(/inte är publicerad/i)).toHaveTextContent("Blåbär A L");
    expect(screen.queryByText("Alfa")).not.toBeInTheDocument();
  });

  it("includes classes that have started or finished", async () => {
    mockLists([
      { ...published, classId: "class-4", classInfo: { ...classInfo, sizeCategory: 0, status: 2 } },
      { ...published, classId: "class-5", classInfo: { ...classInfo, sizeCategory: 1, status: 3 } },
    ]);

    renderPage();

    await screen.findByRole("heading", { name: "Startlista · Blåbär A XS" });
    expect(sheetHeadings()).toEqual([
      "Startlista · Blåbär A XS",
      "Startlista · Blåbär A S",
      "Sekretariatslista · Blåbär A XS",
      "Sekretariatslista · Blåbär A S",
    ]);
  });

  it("leaves out classes without entries", async () => {
    mockLists([published, empty]);

    renderPage();

    await screen.findByRole("heading", { name: /startlista ·/i });
    expect(sheetHeadings()).toEqual(["Startlista · Blåbär A M", "Sekretariatslista · Blåbär A M"]);
    expect(screen.queryByText(/inte är publicerad/i)).not.toBeInTheDocument();
  });

  it("says so when there is nothing to print", async () => {
    mockLists([draft, empty]);

    renderPage();

    expect(await screen.findByText(/inga publicerade startlistor/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skriv ut" })).toBeDisabled();
  });

  it("links back to the competition", async () => {
    mockLists();

    renderPage();

    expect(await screen.findByRole("link", { name: /tillbaka till tävlingen/i })).toHaveAttribute(
      "href",
      "/admin/competitions/comp-1",
    );
  });
});
