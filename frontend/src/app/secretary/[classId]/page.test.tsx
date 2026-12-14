import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import SecretaryClassPage from "./page";
import { apiFetch } from "@/lib/api";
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
    const link = await screen.findByRole("link", { name: /välj klass/i });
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

  it("shows the competition, class and judge with a link back to the class picker", async () => {
    vi.mocked(apiFetch).mockResolvedValue(resultsWithStatus(0));

    renderPage();

    expect(await screen.findByRole("heading", { name: /club championship/i })).toBeInTheDocument();
    expect(screen.getByText(/blåbär a m/i)).toHaveTextContent(/domare: kim säfsten/i);
    expect(screen.getByRole("link", { name: /välj klass/i })).toHaveAttribute("href", "/secretary");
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
    expect(screen.getByRole("button", { name: "Öka 5-fel" })).toBeDisabled();
  });
});
