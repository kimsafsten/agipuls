import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NewCompetitionPage from "./page";
import { apiFetch } from "@/lib/api";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

describe("NewCompetitionPage", () => {
  afterEach(() => {
    push.mockReset();
    vi.mocked(apiFetch).mockReset();
  });

  it("links back to the competition list", () => {
    render(<NewCompetitionPage />);

    expect(screen.getByRole("link", { name: /tillbaka till tävlingarna/i })).toHaveAttribute("href", "/admin");
  });

  async function fillInAndSubmit() {
    const user = userEvent.setup();
    render(<NewCompetitionPage />);

    await user.type(screen.getByLabelText("Namn"), "Club Championship");
    await user.type(screen.getByLabelText("Plats"), "Malmö");
    await user.type(screen.getByLabelText("Datum"), "2099-05-01");
    await user.type(screen.getByLabelText("Kontakt-e-post"), "admin@example.com");
    await user.click(screen.getByRole("button", { name: "Skapa" }));
  }

  it("stays on the form and says so when the competition could not be created", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));

    await fillInAndSubmit();

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte spara tävlingen/i);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Namn")).toHaveValue("Club Championship");
  });

  it("creates the competition and opens it on submit", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ id: "comp-1" });

    await fillInAndSubmit();

    expect(apiFetch).toHaveBeenCalledWith("/api/competitions", {
      method: "POST",
      body: JSON.stringify({
        name: "Club Championship",
        location: "Malmö",
        date: "2099-05-01",
        contactEmail: "admin@example.com",
      }),
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/competitions/comp-1"));
  });
});
