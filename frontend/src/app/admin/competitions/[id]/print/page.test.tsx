import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import PrintCompetitionPage from "./page";
import { apiFetch } from "@/lib/api";

// Pass the same cache twice to visit the page again. Deduping and the focus throttle are off, so
// that the second visit, and a refetch when the window gets focus, happen at once.
function renderPage(cache = new Map()) {
  return render(
    <SWRConfig value={{ provider: () => cache, dedupingInterval: 0, focusThrottleInterval: 0 }}>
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
  competitionDate: "2026-12-24",
  courseLength: null,
  referenceTime: null,
  referenceTimeConfirmed: false,
  prize: { rule: null, count: null, clearOnly: false },
  rosette: { rule: null, count: null, clearOnly: false },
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

  it("shows the competition, its date and the judge on a list", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /startlista ·/i });
    expect(tableOf(/startlista ·/i)).toHaveTextContent(
      "Club Championship · torsdag 24 december 2026 · Domare: Kim Säfsten",
    );
  });

  it("shows the date on the secretary form too", async () => {
    mockLists();

    renderPage();

    await screen.findByRole("heading", { name: /sekretariatslista ·/i });
    expect(tableOf(/sekretariatslista ·/i)).toHaveTextContent("torsdag 24 december 2026");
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

  it("fills in the course length and reference time on the secretary form when they are known", async () => {
    mockLists([
      { ...published, classInfo: { ...classInfo, courseLength: 150, referenceTime: 40, referenceTimeConfirmed: true } },
    ]);

    renderPage();

    await screen.findByRole("heading", { name: /sekretariatslista ·/i });
    expect(tableOf(/sekretariatslista ·/i)).toHaveTextContent("Banlängd (meter): 150");
    expect(tableOf(/sekretariatslista ·/i)).toHaveTextContent("Referenstid (sekunder): 40,00");
    expect(tableOf(/sekretariatslista ·/i)).not.toHaveTextContent(/ej bekräftad/i);
    expect(tableOf(/startlista ·/i)).not.toHaveTextContent(/banlängd|referenstid/i);
  });

  it("marks a reference time that is not confirmed yet, since it can still change", async () => {
    mockLists([{ ...published, classInfo: { ...classInfo, courseLength: 150, referenceTime: 40 } }]);

    renderPage();

    await screen.findByRole("heading", { name: /sekretariatslista ·/i });
    expect(tableOf(/sekretariatslista ·/i)).toHaveTextContent("Referenstid (sekunder): 40,00 (ej bekräftad)");
  });

  it("fills in only what is known on the secretary form", async () => {
    mockLists([{ ...published, classInfo: { ...classInfo, courseLength: 150 } }]);

    renderPage();

    await screen.findByRole("heading", { name: /sekretariatslista ·/i });
    expect(tableOf(/sekretariatslista ·/i)).toHaveTextContent("Banlängd (meter): 150");
    expect(tableOf(/sekretariatslista ·/i)).not.toHaveTextContent(/Referenstid \(sekunder\): \d/);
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

  it("includes classes that have started, but leaves out finished ones until they are chosen", async () => {
    mockLists([
      { ...published, classId: "class-4", classInfo: { ...classInfo, sizeCategory: 0, status: 2 } },
      { ...published, classId: "class-5", classInfo: { ...classInfo, sizeCategory: 1, status: 3 } },
    ]);

    renderPage();

    await screen.findByRole("heading", { name: "Startlista · Blåbär A XS" });
    expect(sheetHeadings()).toEqual(["Startlista · Blåbär A XS", "Sekretariatslista · Blåbär A XS"]);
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

  describe("choice of classes", () => {
    const startedClass = { ...published, classId: "class-7", classInfo: { ...classInfo, sizeCategory: 1, status: 2 } };
    const finishedClass = { ...published, classId: "class-8", classInfo: { ...classInfo, sizeCategory: 0, status: 3 } };
    const classChoice = () => screen.getByRole("group", { name: "Vilka klasser ska skrivas ut?" });
    const classBox = (name: string) => within(classChoice()).getByRole("checkbox", { name });
    const firstListShown = () => screen.findAllByRole("heading", { name: /startlista ·/i });

    it("has the classes that are not finished chosen at first, and the finished ones not", async () => {
      mockLists([published, startedClass, finishedClass]);

      renderPage();

      await screen.findAllByRole("heading", { name: /startlista ·/i });
      const choice = within(classChoice());
      expect(choice.getByRole("checkbox", { name: "Blåbär A M" })).toBeChecked();
      expect(choice.getByRole("checkbox", { name: "Blåbär A S" })).toBeChecked();
      expect(choice.getByRole("checkbox", { name: "Blåbär A XS" })).not.toBeChecked();
      expect(choice.getByText("Avslutad")).toBeInTheDocument();
      expect(sheetHeadings()).toEqual([
        "Startlista · Blåbär A M",
        "Startlista · Blåbär A S",
        "Sekretariatslista · Blåbär A M",
        "Sekretariatslista · Blåbär A S",
      ]);
    });

    it("prints a finished class once it is chosen", async () => {
      mockLists([published, finishedClass]);
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      await user.click(classBox("Blåbär A XS"));

      expect(sheetHeadings()).toEqual([
        "Startlista · Blåbär A M",
        "Startlista · Blåbär A XS",
        "Sekretariatslista · Blåbär A M",
        "Sekretariatslista · Blåbär A XS",
      ]);
    });

    it("leaves a class out of both kinds of list when it is unchecked", async () => {
      mockLists([published, startedClass]);
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      await user.click(classBox("Blåbär A S"));

      expect(sheetHeadings()).toEqual(["Startlista · Blåbär A M", "Sekretariatslista · Blåbär A M"]);
    });

    it("disables printing when no class is chosen", async () => {
      mockLists();
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      await user.click(classBox("Blåbär A M"));

      expect(sheetHeadings()).toEqual([]);
      expect(screen.getByRole("button", { name: "Skriv ut" })).toBeDisabled();
    });

    it("says why printing is disabled when no class is chosen, and stops saying it once one is", async () => {
      mockLists();
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      expect(screen.queryByText(/välj minst en klass/i)).not.toBeInTheDocument();
      await user.click(classBox("Blåbär A M"));

      expect(screen.getByRole("button", { name: "Skriv ut" })).toHaveAccessibleDescription("Välj minst en klass att skriva ut.");
      await user.click(classBox("Blåbär A M"));
      expect(screen.queryByText(/välj minst en klass/i)).not.toBeInTheDocument();
    });

    it("asks for a kind of list when none is ticked", async () => {
      mockLists();
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      await user.click(screen.getByRole("checkbox", { name: "Startlistor" }));
      await user.click(screen.getByRole("checkbox", { name: "Sekretariatslistor" }));

      expect(screen.getByText("Välj vilka listor som ska skrivas ut.")).toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Vilka klasser ska skrivas ut?" })).not.toBeInTheDocument();
    });

    it("can choose all the classes at once, the finished ones too, and none of them", async () => {
      mockLists([published, startedClass, finishedClass]);
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      await user.click(screen.getByRole("button", { name: "Markera alla" }));
      expect(classBox("Blåbär A XS")).toBeChecked();
      expect(sheetHeadings().filter((h) => h?.startsWith("Startlista"))).toHaveLength(3);

      await user.click(screen.getByRole("button", { name: "Avmarkera alla" }));
      expect(sheetHeadings()).toEqual([]);
      expect(screen.getByRole("button", { name: "Skriv ut" })).toBeDisabled();
    });

    it("gives a class that turns up in a later fetch its default, and leaves the choices made alone", async () => {
      const newClass = { ...published, classId: "class-9", classInfo: { ...classInfo, sizeCategory: 3, status: 1 } };
      const newFinished = { ...finishedClass, classId: "class-10", classInfo: { ...classInfo, sizeCategory: 4, status: 3 } };
      mockLists([published, startedClass]);
      const user = userEvent.setup();
      renderPage();

      await firstListShown();
      await user.click(classBox("Blåbär A S"));
      mockLists([published, startedClass, newClass, newFinished]);
      fireEvent.focus(window);

      await waitFor(() => expect(classBox("Blåbär A L")).toBeChecked());
      expect(classBox("Blåbär A S")).not.toBeChecked();
      expect(classBox("Blåbär A M")).toBeChecked();
      expect(classBox("Blåbär A XL")).not.toBeChecked();
    });

    it("is not shown when only result lists are printed", async () => {
      mockFinished();
      const user = userEvent.setup();
      renderPage();

      await screen.findByRole("group", { name: "Vilka klasser ska skrivas ut?" });
      await user.click(screen.getByRole("checkbox", { name: "Resultatlistor" }));

      expect(screen.queryByRole("group", { name: "Vilka klasser ska skrivas ut?" })).not.toBeInTheDocument();
    });

    it("doesn't limit the result lists", async () => {
      mockFinished();
      const user = userEvent.setup();
      renderPage();
      await pickFinishedClass(user);

      expect(await screen.findByRole("heading", { name: /resultatlista ·/i })).toBeInTheDocument();
      expect(printButton()).toBeEnabled();
    });
  });

  const prizeFor2 = { rule: 4, count: 2, clearOnly: false };
  const rosetteForTop3Clear = { rule: 2, count: null, clearOnly: true };

  const finished = {
    ...published,
    classId: "class-6",
    classInfo: { ...classInfo, sizeCategory: 0, status: 3, prize: prizeFor2, rosette: rosetteForTop3Clear },
  };

  const resultRow = (entryId: string, dogName: string, placement: number | null, awards = { prize: false, rosette: false }) => {
    const ranked = placement !== null;
    return {
      entryId,
      dogName,
      placement,
      startNumber: 1,
      dogBreed: "",
      handlerName: "Anna Andersson",
      state: ranked ? 0 : 1,
      timeSeconds: ranked ? 31.5 : null,
      courseFaultPoints: ranked ? 0 : null,
      timeFaults: ranked ? 0 : null,
      totalFaults: ranked ? 0 : null,
      hasPrize: awards.prize,
      hasRosette: awards.rosette,
    };
  };

  const finishedResults = {
    classInfo: { ...finished.classInfo, courseLength: 150, referenceTime: 40, timeTaken: true, resultsMayChange: false },
    // Two dogs share second place, and the last one is disqualified. The server says who gets what.
    entries: [
      resultRow("r1", "Rex", 1, { prize: true, rosette: true }),
      resultRow("r2", "Buster", 2, { prize: true, rosette: false }),
      resultRow("r3", "Alfa", 2, { prize: true, rosette: false }),
      resultRow("r4", "Bamse", null),
    ],
    upNext: [],
    latestEntryId: null,
  };

  function mockFinished(results: () => Promise<unknown> = async () => finishedResults) {
    vi.mocked(apiFetch).mockImplementation((async (path: string) =>
      path.startsWith("/api/public/") ? results() : [published, finished]) as typeof apiFetch);
  }

  async function pickFinishedClass(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("checkbox", { name: "Resultatlistor" }));
    await user.click(screen.getByRole("checkbox", { name: "Blåbär A XS" }));
  }

  const printButton = () => screen.getByRole("button", { name: "Skriv ut" });

  it("offers only finished classes for result lists, none of them picked", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("checkbox", { name: "Resultatlistor" }));

    expect(screen.getByRole("checkbox", { name: "Blåbär A XS" })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Blåbär A M" })).not.toBeInTheDocument();
  });

  it("can't print result lists before a class is finished", async () => {
    mockLists();
    renderPage();

    expect(await screen.findByRole("checkbox", { name: "Resultatlistor" })).toBeDisabled();
    expect(screen.getByText(/när en klass är avslutad/i)).toBeInTheDocument();
  });

  it("shows what is set for each class, and asks for no numbers", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("checkbox", { name: "Resultatlistor" }));

    expect(screen.getByText("Rosett: Topp 3, bara felfria · Pris: Antal: 2")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });

  it("prints a picked class at once", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();
    await pickFinishedClass(user);

    await screen.findByRole("heading", { name: /resultatlista ·/i });
    expect(printButton()).toBeEnabled();
  });

  it("marks the runs that the result says get a prize or a rosette, including a shared place", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();
    await pickFinishedClass(user);

    await screen.findByRole("heading", { name: /resultatlista ·/i });
    const table = tableOf(/resultatlista ·/i);
    expect(table).toHaveTextContent("Banlängd: 150 m · Referenstid: 40,00 s");
    const rows = entryRows(table);
    expect(rows.map((row) => within(row).getAllByRole("cell")[1].textContent)).toEqual([
      "PrisRosett",
      "Pris",
      "Pris",
      "",
    ]);
    expect(rows[3]).toHaveTextContent("Diskvalificerad");
  });

  it("says on the list what the prizes and rosettes are", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();
    await pickFinishedClass(user);

    await screen.findByRole("heading", { name: /resultatlista ·/i });
    const table = tableOf(/resultatlista ·/i);
    expect(table).toHaveTextContent("Pris: Antal: 2");
    expect(table).toHaveTextContent("Rosett: Topp 3, bara felfria");
  });

  it("leaves out the start lists and forms when result lists are picked", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();
    const results = await screen.findByRole("checkbox", { name: "Resultatlistor" });
    const startLists = screen.getByRole("checkbox", { name: "Startlistor" });
    const forms = screen.getByRole("checkbox", { name: "Sekretariatslistor" });

    await user.click(results);
    expect(startLists).not.toBeChecked();
    expect(forms).not.toBeChecked();
    expect(sheetHeadings()).toEqual([]);

    await user.click(results);
    expect(startLists).toBeChecked();
    expect(forms).toBeChecked();
  });

  it("keeps a choice of start lists made by hand", async () => {
    mockFinished();
    const user = userEvent.setup();
    renderPage();
    const startLists = await screen.findByRole("checkbox", { name: "Startlistor" });
    // Off and on again, so it is checked because the admin said so.
    await user.click(startLists);
    await user.click(startLists);

    await user.click(screen.getByRole("checkbox", { name: "Resultatlistor" }));

    expect(startLists).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Sekretariatslistor" })).not.toBeChecked();
  });

  it("only explains the icons of what is set", async () => {
    const results = {
      ...finishedResults,
      classInfo: { ...finishedResults.classInfo, rosette: { rule: null, count: null, clearOnly: false } },
    };
    mockFinished(async () => results);
    const user = userEvent.setup();
    renderPage();
    await pickFinishedClass(user);

    await screen.findByRole("heading", { name: /resultatlista ·/i });
    const table = within(tableOf(/resultatlista ·/i));
    expect(table.queryAllByText(/^Pris/)).not.toHaveLength(0);
    expect(table.queryByText(/Rosett:/)).not.toBeInTheDocument();
  });

  it("prints a class without settings, with no marks, and points to where they are set", async () => {
    const unset = { rule: null, count: null, clearOnly: false };
    vi.mocked(apiFetch).mockImplementation((async (path: string) =>
      path.startsWith("/api/public/")
        ? {
            ...finishedResults,
            classInfo: { ...finishedResults.classInfo, prize: unset, rosette: unset },
            entries: finishedResults.entries.map((entry) => ({ ...entry, hasPrize: false, hasRosette: false })),
          }
        : [{ ...finished, classInfo: { ...finished.classInfo, prize: unset, rosette: unset } }]) as typeof apiFetch);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("checkbox", { name: "Resultatlistor" }));
    expect(screen.getByText("Rosett: Ej angivet · Pris: Ej angivet")).toBeInTheDocument();
    expect(screen.getByText(/ange dem under klassen/i)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Blåbär A XS" }));
    await screen.findByRole("heading", { name: /resultatlista ·/i });
    const table = within(tableOf(/resultatlista ·/i));
    expect(table.queryByText("Pris")).not.toBeInTheDocument();
    expect(table.queryByText("Rosett")).not.toBeInTheDocument();
    expect(printButton()).toBeEnabled();
  });

  it("leaves out time and reference time in a class without time", async () => {
    mockFinished(async () => ({
      ...finishedResults,
      classInfo: { ...finishedResults.classInfo, timeTaken: false },
      entries: finishedResults.entries.map((entry) => ({ ...entry, timeSeconds: null })),
    }));
    const user = userEvent.setup();
    renderPage();
    await pickFinishedClass(user);

    await screen.findByRole("heading", { name: /resultatlista ·/i });
    const table = tableOf(/resultatlista ·/i);
    expect(table).toHaveTextContent("Banlängd: 150 m");
    expect(table).not.toHaveTextContent("Referenstid");
    expect(within(table).queryByRole("columnheader", { name: "Tid" })).not.toBeInTheDocument();
    // The disqualified label only has the fault column to cover.
    expect(within(table).getByRole("cell", { name: "Diskvalificerad" })).toHaveAttribute("colspan", "1");
  });

  it("can't print while the results can't be loaded", async () => {
    mockFinished(() => Promise.reject(new Error("boom")));
    const user = userEvent.setup();
    renderPage();
    await pickFinishedClass(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte ladda resultaten/i);
    expect(printButton()).toBeDisabled();
  });
});
