import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ForgotPasswordPage from "./page";
import { apiFetch, ApiError, NetworkError } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

async function submit(user: ReturnType<typeof userEvent.setup>, email = "klubb@example.com") {
  await user.type(screen.getByLabelText(/e-post/i), email);
  await user.click(screen.getByRole("button", { name: /skicka länk/i }));
}

describe("ForgotPasswordPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("sends the address to the server", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await submit(user);

    expect(apiFetch).toHaveBeenCalledWith("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email: "klubb@example.com" }),
    });
  });

  it("says to check the email without saying whether the address has an account", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await submit(user);

    expect(await screen.findByRole("status")).toHaveTextContent(/om adressen hör till ett konto/i);
    expect(screen.getByRole("status")).toHaveTextContent(/be om en ny länk efter två minuter/i);
    expect(screen.queryByRole("button", { name: /skicka länk/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /tillbaka till inloggningen/i })).toHaveAttribute("href", "/login");
  });

  it("points a secretary to the administrator, who resets their password", () => {
    render(<ForgotPasswordPage />);

    expect(screen.getByText(/är du sekreterare/i)).toBeInTheDocument();
  });

  it("says to wait when rate limited", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(429, "Too Many Requests"));
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/för många försök/i);
    expect(screen.getByRole("button", { name: /skicka länk/i })).toBeEnabled();
  });

  it("says the connection is missing when the server gives no answer", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new NetworkError());
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning till servern/i);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says it did not work, and keeps the form, on any other error", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(500, "Server Error"));
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/det gick inte att skicka länken/i);
    expect(screen.getByLabelText(/e-post/i)).toHaveValue("klubb@example.com");
  });
});
