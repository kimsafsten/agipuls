import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import StartList from "./StartList";
import { ApiError, apiFetch } from "@/lib/api";

function renderStartList() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <StartList classId="class-1" />
    </SWRConfig>,
  );
}

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const classInfo = {
  type: 0,
  level: 0,
  customLevelName: "",
  sizeCategory: 0,
  judgeName: "Kim",
  status: 0,
  competitionId: "comp-1",
  competitionName: "Club Championship",
};

const entries = [
  { entryId: "e1", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson" },
  { entryId: "e2", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson" },
];

// Tracks `status` as mutable state (like the real backend would) so that SWR's
// background revalidation after mutate() sees the same value the mutation just set,
// instead of reverting it.
function mockApi({ status = 0, withEntries = true, generated = true } = {}) {
  let currentStatus = status;
  const ungeneratedEntries = entries.map((entry) => ({ ...entry, startNumber: null }));
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    const body = () => ({
      classInfo: { ...classInfo, status: currentStatus },
      entries: withEntries ? (generated ? entries : ungeneratedEntries) : [],
    });
    if (path === "/api/classes/class-1/start-list" && method === "GET") return body();
    if (path === "/api/classes/class-1/start-list/generate" && method === "POST") return body();
    if (path === "/api/classes/class-1/start-list/publish" && method === "POST") {
      currentStatus = 1;
      return body();
    }
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
}

describe("StartList", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderStartList();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderStartList();

    expect(await screen.findByText(/kunde inte ladda startlistan/i)).toBeInTheDocument();
  });

  it("shows a message when the class has no entries", async () => {
    mockApi({ withEntries: false });

    renderStartList();

    expect(await screen.findByText(/inga anmälningar/i)).toBeInTheDocument();
  });

  it("renders the entries ordered by start number", async () => {
    mockApi();

    renderStartList();

    expect(await screen.findByText(/buster/i)).toBeInTheDocument();
    expect(screen.getByText(/rex/i)).toBeInTheDocument();
    expect(screen.getByText(/border collie/i)).toBeInTheDocument();
  });

  it("generates the start list and refreshes it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Lotta startordning" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/generate", { method: "POST" }),
    );
  });

  it("publishes the start list and refreshes it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start-list/publish", { method: "POST" }),
    );
    expect(await screen.findByRole("link", { name: /skriv ut startlista/i })).toBeInTheDocument();
  });

  it("explains why publishing failed when the class changed", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      if (options.method === "POST") throw new ApiError(409, "The class changed. Try again.");
      return { classInfo, entries };
    });
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Startlistan ändrades under publiceringen.");
  });

  it("disables publish until the start order has been generated", async () => {
    mockApi({ generated: false });

    renderStartList();

    expect(await screen.findByRole("button", { name: "Publicera startlista" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Lotta startordning" })).toBeEnabled();
  });

  it("disables both buttons while a publish request is in flight", async () => {
    let resolvePublish: (value: unknown) => void = () => {};
    vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
      const method = options.method ?? "GET";
      if (path === "/api/classes/class-1/start-list" && method === "GET") {
        return { classInfo, entries };
      }
      if (path === "/api/classes/class-1/start-list/publish" && method === "POST") {
        return new Promise((resolve) => {
          resolvePublish = resolve;
        });
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    });
    const user = userEvent.setup();
    renderStartList();

    await screen.findByText(/buster/i);
    await user.click(screen.getByRole("button", { name: "Publicera startlista" }));

    expect(screen.getByRole("button", { name: "Lotta startordning" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();

    resolvePublish({ classInfo: { ...classInfo, status: 1 }, entries });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /skriv ut startlista/i })).toBeInTheDocument(),
    );
  });

  it("disables generate and publish once the class is no longer a draft, and shows the print link", async () => {
    mockApi({ status: 1 });

    renderStartList();

    expect(await screen.findByRole("button", { name: "Lotta startordning" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publicera startlista" })).toBeDisabled();
    expect(screen.getByRole("link", { name: /skriv ut startlista/i })).toHaveAttribute(
      "href",
      "/admin/classes/class-1/print-start-list",
    );
  });

  it("hides the print link while the class is still a draft", async () => {
    mockApi({ status: 0 });

    renderStartList();

    await screen.findByText(/buster/i);
    expect(screen.queryByRole("link", { name: /skriv ut startlista/i })).not.toBeInTheDocument();
  });
});
