import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import EditCompetitionPage from "./page";
import { apiFetch } from "@/lib/api";

// Each test gets its own SWR cache so a never-resolving fetch from one test
// can't be deduped into (and hang) a later test that reuses the same key.
function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <EditCompetitionPage />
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
    onSubmit,
    onCancel,
  }: {
    onSubmit: (values: unknown) => Promise<void>;
    onCancel: () => void;
  }) => (
    <div>
      <button onClick={() => onSubmit({ ruleSetId: "rs-1", judgeName: "Uppdaterad", customLevelName: null })}>
        stub-save-class
      </button>
      <button onClick={onCancel}>stub-cancel</button>
    </div>
  ),
}));

vi.mock("@/components/StartList", () => ({
  __esModule: true,
  default: ({ classId }: { classId: string }) => <div>stub-start-list {classId}</div>,
}));

const competition = {
  id: "comp-1",
  name: "Club Championship",
  location: "Malmö",
  date: "2027-05-01",
  contactEmail: "admin@example.com",
};

const classes = [
  { id: "c1", type: 0, level: 0, customLevelName: "", sizeCategory: 0, ruleSetId: "rs-1", judgeName: "Kim" },
];

const ruleSets = [{ id: "rs-1", name: "Standard 2024" }];

function mockApi() {
  // The server keeps what was saved, so the refetch after a save returns it.
  let saved = competition;
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    if (path === "/api/competitions/comp-1" && method === "GET") return saved;
    if (path === "/api/competitions/comp-1/classes" && method === "GET") return classes;
    if (path === "/api/rulesets" && method === "GET") return ruleSets;
    if (path === "/api/competitions/comp-1" && method === "PUT") {
      saved = { ...saved, ...JSON.parse(options.body as string) };
      return undefined;
    }
    if (path === "/api/competitions/comp-1/classes" && method === "POST") return undefined;
    if (path === "/api/competitions/comp-1/classes/group" && method === "PUT") return undefined;
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
}

describe("EditCompetitionPage", () => {
  afterEach(() => {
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

  it("shows the competition and the grouped class list, with the form folded away", async () => {
    mockApi();

    renderPage();

    expect(await screen.findByRole("heading", { name: "Club Championship" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Namn")).not.toBeInTheDocument();
    expect(screen.getByText(/a · blåbär/i)).toBeInTheDocument();
    expect(screen.getByText(/kim/i)).toBeInTheDocument();
    expect(screen.getByText(/standard 2024/i)).toBeInTheDocument();
    expect(screen.getByText(/xs/i)).toBeInTheDocument();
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

    await user.click(await screen.findByRole("button", { name: "Redigera klass" }));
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

  it("closes the edit form when cancelled", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Redigera klass" }));
    await user.click(screen.getByText("stub-cancel"));

    expect(screen.queryByText("stub-save-class")).not.toBeInTheDocument();
  });

  it("toggles the start list for a size", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    const toggle = await screen.findByRole("button", { name: /xs · startlista/i });
    await user.click(toggle);

    expect(screen.getByText(/stub-start-list c1/)).toBeInTheDocument();

    await user.click(toggle);

    expect(screen.queryByText(/stub-start-list/)).not.toBeInTheDocument();
  });
});
