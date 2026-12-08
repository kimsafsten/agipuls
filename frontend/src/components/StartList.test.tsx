import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import StartList from "./StartList";
import { apiFetch } from "@/lib/api";

function renderStartList(classStatus = 0) {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <StartList classId="class-1" classStatus={classStatus} />
    </SWRConfig>,
  );
}

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const entries = [
  { entryId: "e1", startNumber: 1, dogName: "Buster", dogBreed: "", handlerName: "Erik Eriksson" },
  { entryId: "e2", startNumber: 2, dogName: "Rex", dogBreed: "Border Collie", handlerName: "Anna Andersson" },
];

function mockApi() {
  vi.mocked(apiFetch).mockImplementation(async (path: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    if (path === "/api/classes/class-1/start-list" && method === "GET") return entries;
    if (path === "/api/classes/class-1/start-list/generate" && method === "POST") return entries;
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
    vi.mocked(apiFetch).mockResolvedValue([]);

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

  it("disables the generate button once the class is no longer a draft", async () => {
    mockApi();

    renderStartList(1);

    expect(await screen.findByRole("button", { name: "Lotta startordning" })).toBeDisabled();
  });
});
