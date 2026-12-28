import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "./page";
import { apiFetch, ApiError, NetworkError, REQUEST_TIMEOUT_MS } from "@/lib/api";
import { getRole, getToken } from "@/lib/auth";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

describe("LoginPage", () => {
  afterEach(() => {
    localStorage.clear();
    vi.mocked(apiFetch).mockReset();
    push.mockReset();
  });

  it("shows the logo above the form", () => {
    render(<LoginPage />);

    expect(screen.getByRole("img", { name: "AgiPuls" })).toBeInTheDocument();
  });

  it("stores the token/role and redirects to /admin on success", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ token: "abc123", role: "Admin" });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/e-post eller användarnamn/i), "admin@example.com");
    await user.type(screen.getByLabelText(/lösenord/i), "AdminPass123!");
    await user.click(screen.getByRole("button", { name: /logga in/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin"));
    expect(getToken()).toBe("abc123");
  });

  it("stores the token/role and redirects to /secretary for a Secretary", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ token: "def456", role: "Secretary" });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/e-post eller användarnamn/i), "secretary");
    await user.type(screen.getByLabelText(/lösenord/i), "SecretaryPass123!");
    await user.click(screen.getByRole("button", { name: /logga in/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/secretary"));
    expect(getToken()).toBe("def456");
    expect(getRole()).toBe("Secretary");
  });

  it("shows an error message and does not redirect on failure", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(401, "Unauthorized"));
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/e-post eller användarnamn/i), "admin@example.com");
    await user.type(screen.getByLabelText(/lösenord/i), "WrongPassword");
    await user.click(screen.getByRole("button", { name: /logga in/i }));

    expect(await screen.findByText(/fel e-post\/användarnamn eller lösenord/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(getToken()).toBeNull();
  });

  it("says to wait, not that the password is wrong, when rate limited", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(429, "Too Many Requests"));
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/e-post eller användarnamn/i), "admin@example.com");
    await user.type(screen.getByLabelText(/lösenord/i), "AdminPass123!");
    await user.click(screen.getByRole("button", { name: /logga in/i }));

    expect(await screen.findByText(/för många försök/i)).toBeInTheDocument();
    expect(screen.queryByText(/fel e-post/i)).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("says the connection is missing, not that the password is wrong, when the server gives no answer", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new NetworkError());
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/e-post eller användarnamn/i), "admin@example.com");
    await user.type(screen.getByLabelText(/lösenord/i), "Secret123");
    await user.click(screen.getByRole("button", { name: /logga in/i }));

    expect(await screen.findByText(/ingen anslutning till servern/i)).toBeInTheDocument();
    expect(screen.queryByText(/fel e-post/i)).not.toBeInTheDocument();
  });

  it("allows a server that is waking up more time than other requests", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ token: "abc123", role: "Admin" });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText(/e-post eller användarnamn/i), "admin@example.com");
    await user.type(screen.getByLabelText(/lösenord/i), "Secret123");
    await user.click(screen.getByRole("button", { name: /logga in/i }));

    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    const [, options] = vi.mocked(apiFetch).mock.calls[0];
    expect(options?.timeoutMs).toBeGreaterThan(REQUEST_TIMEOUT_MS);
  });

  it("links to the page for a forgotten password", () => {
    render(<LoginPage />);

    expect(screen.getByRole("link", { name: /glömt lösenord/i })).toHaveAttribute("href", "/forgot-password");
  });

  it("links to the registration page", () => {
    render(<LoginPage />);

    expect(screen.getByRole("link", { name: /skapa konto/i })).toHaveAttribute("href", "/register");
  });
});
