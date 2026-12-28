import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import SecretaryClassPage from "./page";
import { ApiError, apiFetch, CLASS_LOCKED_EVENT, NetworkError } from "@/lib/api";
import { setUnsavedChanges } from "@/lib/unsavedChanges";

vi.mock("next/navigation", () => ({
  useParams: () => ({ classId: "class-1" }),
}));

vi.mock("next/link", () => import("@/test/nextLink"));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

// Each test gets its own SWR cache so a never-resolving fetch from one test
// can't be deduped into (and hang) a later test that reuses the same key.
function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SecretaryClassPage />
    </SWRConfig>,
  );
}

function resultsWithStatus(status: number) {
  return {
    classInfo: {
      type: 0,
      level: 0,
      customLevelName: "",
      sizeCategory: 2,
      judgeName: "Kim Säfsten",
      status,
      courseLength: 120,
      referenceTime: 35.5,
      competitionId: "comp-1",
      competitionName: "Club Championship",
      refusalCounts: true,
      maxRefusalsBeforeDQ: 3,
      allowNoTimeResults: false,
      usesReferenceTime: true,
      referenceTimeConfirmed: false,
      referenceTimeDue: false,
    },
    entries: [
      { entryId: "e1", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson", result: resultFor(status) },
      { entryId: "e2", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson", result: resultFor(status) },
    ],
  };
}

// Results exist only once the class has been started.
function resultFor(status: number) {
  return status >= 2
    ? { refusals: 0, courseFaults: 0, timeSeconds: null, isDisqualified: false, attendanceStatus: 0, rowVersion: "v1" }
    : null;
}

describe("SecretaryClassPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    setUnsavedChanges(false);
    vi.restoreAllMocks();
  });

  it("asks before the back link leaves with an unsaved time", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(1));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage();
    const link = await screen.findByRole("link", { name: /välj tävling/i });
    setUnsavedChanges(true);

    await userEvent.setup().click(link);

    expect(confirm).toHaveBeenCalledOnce();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText(/kunde inte ladda klassen/i)).toBeInTheDocument();
  });

  it("keeps the error and its button up while Försök igen loads the class again", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("boom")).mockReturnValue(new Promise(() => {}));

    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Försök igen" }));

    expect(screen.getByRole("button", { name: "Försöker igen…" })).toBeInTheDocument();
    expect(screen.getByText(/kunde inte ladda klassen/i)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says the connection is missing, not that the class is broken, when a reload gets no answer", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new NetworkError());

    renderPage();

    expect(await screen.findByText(/ingen anslutning\. klassen laddas om/i)).toBeInTheDocument();
    expect(screen.queryByText(/kunde inte ladda klassen/i)).not.toBeInTheDocument();
  });

  it("keeps the class and a typed time on screen when a refetch gets no answer", async () => {
    let failing = false;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (!path.endsWith("/results")) return undefined; // the class lock
      if (failing) throw new NetworkError();
      return resultsWithStatus(2);
    });
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SecretaryClassPage />
      </SWRConfig>,
    );
    await userEvent.setup().type(await screen.findByLabelText("Tid (sekunder)"), "32,5");
    const resultCalls = () => vi.mocked(apiFetch).mock.calls.filter(([path]) => path.endsWith("/results")).length;
    const before = resultCalls();

    failing = true;
    act(() => {
      window.dispatchEvent(new Event("online")); // SWR refetches when the connection is back
    });
    await waitFor(() => expect(resultCalls()).toBeGreaterThan(before));
    await act(async () => {});

    expect(screen.getByLabelText("Tid (sekunder)")).toHaveValue("32,5");
    expect(screen.queryByText(/klassen laddas om/i)).not.toBeInTheDocument();
  });

  it("shows the competition, class and judge with a link back to the competition picker", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(0));

    renderPage();

    expect(await screen.findByRole("heading", { name: /club championship/i })).toBeInTheDocument();
    expect(screen.getByText(/blåbär a m/i)).toHaveTextContent(/domare: kim säfsten/i);
    expect(screen.getByRole("link", { name: /välj tävling/i })).toHaveAttribute("href", "/secretary");
    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/results");
  });

  it("tells the secretary the start list isn't published yet for a Draft class", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(0));

    renderPage();

    expect(await screen.findByText(/startlistan är inte publicerad än/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/banlängd/i)).not.toBeInTheDocument();
  });

  it("shows the start form once the start list is published", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(1));

    renderPage();

    expect(await screen.findByLabelText(/banlängd/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/referenstid/i)).toBeInTheDocument();
  });

  it("shows the course details and the scoring screen for a started class", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(2));

    renderPage();

    expect(await screen.findByText(/bana 120 m · referenstid 35,50 s/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 · Buster" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeEnabled();
    expect(screen.queryByLabelText(/banlängd/i)).not.toBeInTheDocument();
  });

  it("shows the scoring screen locked for a Finished class", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(3));

    renderPage();

    expect(await screen.findByText(/klassen är avslutad\. resultaten är låsta/i)).toBeInTheDocument();
    // Controls that can't be used are left out, not shown disabled.
    expect(screen.queryByRole("button", { name: "Öka 5-fel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Diskvalificera" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /buster ·/i })).toBeInTheDocument();
  });

  describe("before the class is started", () => {
    it("says how many entries the class has", async () => {
      vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(1));

      renderPage();

      expect(await screen.findByText("2 anmälningar i klassen.")).toBeInTheDocument();
      expect(screen.getByLabelText(/banlängd/i)).toBeInTheDocument();
    });

    it("uses the singular for one entry, and does not count a struck one", async () => {
      const data = resultsWithStatus(1);
      vi.mocked(apiFetch).mockResolvedValue({
        ...data,
        entries: [data.entries[0], { ...data.entries[1], isStruck: true }],
      });

      renderPage();

      expect(await screen.findByText("1 anmälan i klassen.")).toBeInTheDocument();
    });

    it("says so when the class has no entries, and can still be started", async () => {
      vi.mocked(apiFetch).mockResolvedValue({ ...resultsWithStatus(1), entries: [] });

      renderPage();

      expect(await screen.findByText("Inga anmälningar i klassen än.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Starta klassen" })).toBeEnabled();
    });

    it("does not show the number once the class has started", async () => {
      vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(2));

      renderPage();

      await screen.findByRole("heading", { name: "1 · Buster" });
      expect(screen.queryByText(/anmälningar i klassen/i)).not.toBeInTheDocument();
    });
  });

  // A class nobody entered in must still be possible to start and to close out (#278).
  it("takes a class with no entries from the start form, through starting, to finished", async () => {
    let status = 1;
    vi.mocked(apiFetch).mockImplementation(async (path: string, options?: RequestInit) => {
      if (path.endsWith("/results")) return { ...resultsWithStatus(status), entries: [] };
      if (options?.method === "POST" && path.endsWith("/start")) status = 2;
      if (options?.method === "POST" && path.endsWith("/finish")) status = 3;
      return undefined; // the class lock, and the confirmation of the reference time
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText(/banlängd/i), "120");
    await user.type(screen.getByLabelText(/referenstid/i), "35,5");
    await user.click(screen.getByRole("button", { name: "Starta klassen" }));
    await user.click(await screen.findByRole("button", { name: "Ja, starta klassen" }));

    expect(await screen.findByText(/inga anmälningar i den här klassen/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Avsluta klassen" }));
    expect(screen.getByText(/referenstiden 35,50 s fastställs samtidigt/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ja, avsluta klassen" }));

    expect(await screen.findByText(/klassen är avslutad\. resultaten är låsta/i)).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start", {
      method: "POST",
      body: JSON.stringify({ courseLength: 120, referenceTime: 35.5 }),
    });
    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/finish", { method: "POST" });
  });

  describe("class lock", () => {
    const LOCK_PATH = "/api/classes/class-1/lock";
    const takenByBo = () => new ApiError(423, JSON.stringify({ holderName: "bo" }));

    // Answers the class with `status`, and lets `lock` decide each claim of the lock.
    function mockClass(status: number, lock: (takeOver: boolean) => Promise<void> = async () => {}) {
      vi.mocked(apiFetch).mockImplementation(async (path, options) => {
        if (path !== LOCK_PATH) return resultsWithStatus(status);
        if (options?.method === "PUT") await lock(JSON.parse(options.body as string).takeOver);
        return undefined;
      });
    }

    const lockCalls = () => vi.mocked(apiFetch).mock.calls.filter(([path]) => path === LOCK_PATH);
    const resultFetches = () => vi.mocked(apiFetch).mock.calls.filter(([path]) => path.endsWith("/results"));

    it.each([
      ["a published start list", 1],
      ["a started class", 2],
    ])("keeps %s from a second device", async (_, status) => {
      mockClass(status, async () => {
        throw takenByBo();
      });

      renderPage();

      expect(await screen.findByRole("alert")).toHaveTextContent("bo har klassen öppen på en annan enhet.");
      expect(screen.queryByLabelText(/banlängd/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Öka 5-fel" })).not.toBeInTheDocument();
    });

    it("opens the class, freshly fetched, once it is taken over", async () => {
      mockClass(2, async (takeOver) => {
        if (!takeOver) throw takenByBo();
      });
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole("button", { name: "Ta över" }));
      const fetchedBefore = resultFetches().length;
      await user.click(screen.getByRole("button", { name: "Ja, ta över" }));

      expect(await screen.findByRole("button", { name: "Öka 5-fel" })).toBeEnabled();
      expect(resultFetches().length).toBeGreaterThan(fetchedBefore);
    });

    it("still has a typed time after the class is lost and taken back", async () => {
      let takenOver = false;
      mockClass(2, async (takeOver) => {
        if (takenOver && !takeOver) throw takenByBo();
      });
      const user = userEvent.setup();
      renderPage();
      await user.type(await screen.findByRole("textbox"), "32,45");

      takenOver = true;
      act(() => void window.dispatchEvent(new Event(CLASS_LOCKED_EVENT)));
      await screen.findByRole("alert");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Ta över" }));
      await user.click(screen.getByRole("button", { name: "Ja, ta över" }));

      expect(await screen.findByRole("textbox")).toHaveValue("32,45");
    });

    it("closes the class when another device takes it over", async () => {
      let takenOver = false;
      mockClass(2, async () => {
        if (takenOver) throw takenByBo();
      });
      renderPage();
      await screen.findByRole("button", { name: "Öka 5-fel" });

      takenOver = true;
      await act(async () => {
        window.dispatchEvent(new Event(CLASS_LOCKED_EVENT));
      });

      expect(await screen.findByRole("alert")).toHaveTextContent("bo har tagit över klassen");
      expect(screen.queryByRole("button", { name: "Öka 5-fel" })).not.toBeInTheDocument();
    });

    it.each([
      ["Draft", 0, /startlistan är inte publicerad än/i],
      ["Finished", 3, /klassen är avslutad/i],
    ])("takes no lock for a %s class", async (_, status, text) => {
      mockClass(status);

      renderPage();

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(lockCalls()).toHaveLength(0);
    });
  });
});
