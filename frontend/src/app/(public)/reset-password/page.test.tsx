import { Activity, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResetPasswordPage from "./page";
import { apiFetch, ApiError, NetworkError } from "@/lib/api";
import { getToken, setSession } from "@/lib/auth";
import { COMMON_PASSWORD_MESSAGE } from "@/lib/passwords";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

const NEW_PASSWORD = "a-brand-new-password-2";

async function fillIn(
  user: ReturnType<typeof userEvent.setup>,
  overrides: Partial<Record<"password" | "repeat", string>> = {},
) {
  await user.type(await screen.findByLabelText(/^nytt lösenord/i), overrides.password ?? NEW_PASSWORD);
  await user.type(screen.getByLabelText(/upprepa lösenord/i), overrides.repeat ?? NEW_PASSWORD);
}

const save = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: /spara lösenord/i }));

describe("ResetPasswordPage", () => {
  beforeEach(() => {
    window.location.hash = "#token=abc-123_XYZ";
  });

  afterEach(() => {
    window.location.hash = "";
    localStorage.clear();
    vi.mocked(apiFetch).mockReset();
  });

  it("shows the logo above the form", async () => {
    render(<ResetPasswordPage />);

    expect(await screen.findByRole("img", { name: "AgiPuls" })).toBeInTheDocument();
  });

  it("does not keep the typed passwords when the user leaves the page and comes back", async () => {
    // With cacheComponents, Next.js hides a page the user leaves and keeps its state, as Activity does.
    const user = userEvent.setup();
    const { rerender } = render(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );
    await fillIn(user);

    rerender(
      <Activity mode="hidden">
        <ResetPasswordPage />
      </Activity>,
    );
    rerender(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );

    expect(await screen.findByLabelText(/^nytt lösenord/i)).toHaveValue("");
    expect(screen.getByLabelText(/upprepa lösenord/i)).toHaveValue("");
  });

  it("keeps the token when the user comes back, so the form still works", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    const { rerender } = render(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );
    await fillIn(user);

    rerender(
      <Activity mode="hidden">
        <ResetPasswordPage />
      </Activity>,
    );
    rerender(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );
    await fillIn(user);
    await save(user);

    expect(apiFetch).toHaveBeenCalledWith("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token: "abc-123_XYZ", password: NEW_PASSWORD }),
    });
  });

  it("shows the form for a new link opened after the old one had stopped working", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(410, "The link is not valid, or it has expired."));
    const user = userEvent.setup();
    const { rerender } = render(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );
    await fillIn(user);
    await save(user);
    expect(await screen.findByRole("heading", { name: /länken fungerar inte/i })).toBeInTheDocument();

    rerender(
      <Activity mode="hidden">
        <ResetPasswordPage />
      </Activity>,
    );
    window.location.hash = "#token=a-new-token";
    rerender(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );

    expect(await screen.findByLabelText(/^nytt lösenord/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /länken fungerar inte/i })).not.toBeInTheDocument();
  });

  it("does not show the answer to a request sent before the user left the page, but still ends the session", async () => {
    setSession("old-token", "Admin");
    let answer!: () => void;
    vi.mocked(apiFetch).mockReturnValueOnce(new Promise<void>((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    const { rerender } = render(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );
    await fillIn(user);
    await save(user);

    rerender(
      <Activity mode="hidden">
        <ResetPasswordPage />
      </Activity>,
    );
    await act(async () => answer());
    rerender(
      <Activity mode="visible">
        <ResetPasswordPage />
      </Activity>,
    );

    expect(await screen.findByLabelText(/^nytt lösenord/i)).toHaveValue("");
    expect(screen.getByRole("button", { name: /spara lösenord/i })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it("sends the token from the link and the new password", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    await save(user);

    expect(apiFetch).toHaveBeenCalledWith("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token: "abc-123_XYZ", password: NEW_PASSWORD }),
    });
  });

  it("takes the token out of the address bar once it has been read, and still sends it", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    expect(window.location.hash).toBe("");
    await save(user);

    expect(apiFetch).toHaveBeenCalledWith("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token: "abc-123_XYZ", password: NEW_PASSWORD }),
    });
  });

  it("keeps the token when the page is rendered twice, as React does in development", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(
      <StrictMode>
        <ResetPasswordPage />
      </StrictMode>,
    );

    await fillIn(user);
    await save(user);

    expect(apiFetch).toHaveBeenCalledWith("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token: "abc-123_XYZ", password: NEW_PASSWORD }),
    });
  });

  it("confirms, links to the login, and ends a session left on this device", async () => {
    setSession("old-token", "Admin");
    vi.mocked(apiFetch).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    await save(user);

    expect(await screen.findByRole("status")).toHaveTextContent(/logga in med ditt nya lösenord/i);
    expect(screen.getByRole("link", { name: /logga in/i })).toHaveAttribute("href", "/login");
    expect(getToken()).toBeNull();
  });

  it("does not call the server when the passwords differ", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user, { repeat: "something-else-entirely" });
    await save(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/inte likadana/i);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("does not call the server when the password is too short", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user, { password: "short", repeat: "short" });
    await save(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/minst 8 tecken/i);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("tells a link that has expired from a weak password, and offers a new link", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(410, "The link is not valid, or it has expired."));
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    await save(user);

    expect(await screen.findByRole("heading", { name: /länken fungerar inte/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /be om en ny länk/i })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByLabelText(/^nytt lösenord/i)).not.toBeInTheDocument();
  });

  it("explains a password that is too common and keeps the form", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(
      new ApiError(400, "The password is too common or the same as the account name. Choose another one."),
    );
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    await save(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(COMMON_PASSWORD_MESSAGE);
    expect(screen.getByRole("button", { name: /spara lösenord/i })).toBeEnabled();
  });

  it("says to wait when rate limited", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(429, "Too Many Requests"));
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    await save(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/för många försök/i);
  });

  it("says the connection is missing when the server gives no answer", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new NetworkError());
    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await fillIn(user);
    await save(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/ingen anslutning till servern/i);
  });

  it("offers a new link, and no form, when the address has no token", async () => {
    window.location.hash = "";
    render(<ResetPasswordPage />);

    expect(await screen.findByRole("heading", { name: /länken fungerar inte/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^nytt lösenord/i)).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
