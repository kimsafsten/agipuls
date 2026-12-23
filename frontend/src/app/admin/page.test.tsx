import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import AdminHome from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

// Each test gets its own SWR cache so a never-resolving fetch from one test
// can't be deduped into (and hang) a later test that reuses the same key.
function renderAdminHome() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <AdminHome />
    </SWRConfig>,
  );
}

describe("AdminHome", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows a loading message while fetching", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderAdminHome();

    expect(screen.getByText(/laddar/i)).toBeInTheDocument();
  });

  it("shows an error message when the fetch fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderAdminHome();

    expect(await screen.findByText(/kunde inte ladda tävlingar/i)).toBeInTheDocument();
  });

  it("loads the list again when Försök igen is clicked", async () => {
    vi.mocked(apiFetch)
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue([
        { id: "1", name: "Club Championship", location: "Malmö", date: "2027-05-01", contactEmail: "a@b.com" },
      ]);

    renderAdminHome();
    await userEvent.click(await screen.findByRole("button", { name: "Försök igen" }));

    expect(await screen.findByRole("link", { name: /club championship/i })).toBeInTheDocument();
    expect(screen.queryByText(/kunde inte ladda/i)).not.toBeInTheDocument();
  });

  it("shows no skeleton under the error while Försök igen waits", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("boom")).mockReturnValue(new Promise(() => {}));

    renderAdminHome();
    await userEvent.click(await screen.findByRole("button", { name: "Försök igen" }));

    expect(screen.getByRole("button", { name: "Försöker igen…" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no competitions", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);

    renderAdminHome();

    expect(await screen.findByText(/inga tävlingar än/i)).toBeInTheDocument();
  });

  it("lists competitions with a link to each one", async () => {
    vi.mocked(apiFetch).mockResolvedValue([
      { id: "1", name: "Club Championship", location: "Malmö", date: "2027-05-01", contactEmail: "a@b.com" },
    ]);

    renderAdminHome();

    const link = await screen.findByRole("link", { name: /club championship/i });
    expect(link).toHaveAttribute("href", "/admin/competitions/1");
    expect(screen.getByText(/malmö/i)).toBeInTheDocument();
  });

  it("makes the whole row one link, at least 44 px high", async () => {
    vi.mocked(apiFetch).mockResolvedValue([
      { id: "1", name: "Club Championship", location: "Malmö", date: "2027-05-01", contactEmail: "a@b.com" },
    ]);

    renderAdminHome();

    const link = await screen.findByRole("link", { name: /club championship/i });
    expect(link).toHaveClass("min-h-11");
    expect(link).toHaveTextContent(/malmö/i);
    expect(link).toHaveTextContent(/2027/);
  });

  it("makes the new-competition button at least 44 px high", () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));

    renderAdminHome();

    expect(screen.getByRole("link", { name: /ny tävling/i })).toHaveClass("min-h-11");
  });
});
