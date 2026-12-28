import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RegisterPage from "./page";
import { apiFetch, ApiError } from "@/lib/api";
import { getRole, getToken } from "@/lib/auth";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

async function fillIn(
  user: ReturnType<typeof userEvent.setup>,
  overrides: Partial<Record<"password" | "repeat", string>> = {},
) {
  await user.type(screen.getByLabelText(/föreningens namn/i), "Ny Klubb");
  await user.type(screen.getByLabelText(/e-post/i), "ny@klubb.se");
  await user.type(screen.getByLabelText(/^lösenord/i), overrides.password ?? "NewPass123!");
  await user.type(screen.getByLabelText(/upprepa lösenord/i), overrides.repeat ?? "NewPass123!");
  await user.type(screen.getByLabelText(/inbjudningskod/i), "club-invite-2026");
}

describe("RegisterPage", () => {
  afterEach(() => {
    localStorage.clear();
    vi.mocked(apiFetch).mockReset();
    push.mockReset();
  });

  it("shows the logo above the form", () => {
    render(<RegisterPage />);

    expect(screen.getByRole("img", { name: "AgiPuls" })).toBeInTheDocument();
  });

  it("sends the details, stores the token/role and redirects to /admin on success", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ token: "abc123", role: "Admin" });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await fillIn(user);
    await user.click(screen.getByRole("button", { name: /skapa konto/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin"));
    expect(apiFetch).toHaveBeenCalledWith("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Ny Klubb",
        email: "ny@klubb.se",
        password: "NewPass123!",
        inviteCode: "club-invite-2026",
      }),
    });
    expect(getToken()).toBe("abc123");
    expect(getRole()).toBe("Admin");
  });

  it("does not call the API when the passwords differ", async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await fillIn(user, { repeat: "Different123!" });
    await user.click(screen.getByRole("button", { name: /skapa konto/i }));

    expect(await screen.findByText(/lösenorden är inte likadana/i)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it.each(["short", " 1234567"])("does not call the API when the password is too short (%j)", async (password) => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await fillIn(user, { password, repeat: password });
    await user.click(screen.getByRole("button", { name: /skapa konto/i }));

    expect(await screen.findByText(/minst 8 tecken\.$/i)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    [403, /fel inbjudningskod/i],
    [429, /för många försök/i],
    [409, /e-postadressen används redan/i],
    [400, /kontrollera att alla fält/i],
    [500, /det gick inte att skapa kontot/i],
  ])("shows an error for a %i response and does not sign in", async (status, message) => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(status, "error"));
    const user = userEvent.setup();
    render(<RegisterPage />);

    await fillIn(user);
    await user.click(screen.getByRole("button", { name: /skapa konto/i }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(getToken()).toBeNull();
  });

  it("says when the password is too common", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(
      new ApiError(400, "The password is too common or the same as the account name. Choose another one."),
    );
    const user = userEvent.setup();
    render(<RegisterPage />);

    await fillIn(user);
    await user.click(screen.getByRole("button", { name: /skapa konto/i }));

    expect(await screen.findByText(/lösenordet är för vanligt/i)).toBeInTheDocument();
  });

  it("links back to the login page", () => {
    render(<RegisterPage />);

    expect(screen.getByRole("link", { name: /logga in/i })).toHaveAttribute("href", "/login");
  });
});
