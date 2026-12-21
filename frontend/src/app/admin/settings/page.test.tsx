import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import SettingsPage from "./page";
import { apiFetch, ApiError, NetworkError } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SettingsPage />
    </SWRConfig>,
  );
}

// GET returns the list; every other request resolves, or rejects with writeError.
function mockApi(writeError?: Error) {
  vi.mocked(apiFetch).mockImplementation(async (_path: string, options: RequestInit = {}) => {
    if (!options.method) return [{ id: "s1", username: "anna" }];
    if (writeError) throw writeError;
    return undefined;
  });
}

function writeCalls() {
  return vi.mocked(apiFetch).mock.calls.filter(([, options]) => options?.method);
}

describe("SettingsPage", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.restoreAllMocks();
  });

  it("shows an error message when the list cannot be loaded", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByText(/kunde inte ladda sekreterarkontona/i)).toBeInTheDocument();
  });

  it("shows an empty state when there are no accounts", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText(/inga sekreterarkonton än/i)).toBeInTheDocument();
  });

  it("creates an account and clears the form", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("Användarnamn"), " bertil ");
    await user.type(screen.getByLabelText("Lösenord"), "SecPass123!");
    await user.click(screen.getByRole("button", { name: "Skapa konto" }));

    await waitFor(() => expect(screen.getByLabelText("Användarnamn")).toHaveValue(""));
    expect(writeCalls()).toEqual([
      ["/api/secretaries", { method: "POST", body: JSON.stringify({ username: "bertil", password: "SecPass123!" }) }],
    ]);
  });

  it.each([
    ["", "SecPass123!", /användarnamn är obligatoriskt/i],
    ["bertil", "short", /minst 8 tecken/i],
    ["bertil", " 1234567", /minst 8 tecken/i],
  ])("does not send an invalid new account (%j, %j)", async (username, password, message) => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    if (username) await user.type(screen.getByLabelText("Användarnamn"), username);
    await user.type(screen.getByLabelText("Lösenord"), password);
    await user.click(screen.getByRole("button", { name: "Skapa konto" }));

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(writeCalls()).toEqual([]);
  });

  it("says when the username is taken", async () => {
    mockApi(new ApiError(409, "The username is already taken."));
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("Användarnamn"), "anna");
    await user.type(screen.getByLabelText("Lösenord"), "SecPass123!");
    await user.click(screen.getByRole("button", { name: "Skapa konto" }));

    expect(await screen.findByText(/användarnamnet är upptaget/i)).toBeInTheDocument();
  });

  it("says when the password is too common", async () => {
    mockApi(new ApiError(400, "The password is too common or the same as the account name. Choose another one."));
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("Användarnamn"), "anna");
    await user.type(screen.getByLabelText("Lösenord"), "password123");
    await user.click(screen.getByRole("button", { name: "Skapa konto" }));

    expect(await screen.findByText(/lösenordet är för vanligt/i)).toBeInTheDocument();
  });

  it.each(["Byt användarnamn", "Återställ lösenord"])(
    "puts focus back on the button when the form behind %j is cancelled",
    async (action) => {
      mockApi();
      const user = userEvent.setup();
      renderPage();

      const opener = await screen.findByRole("button", { name: `${action} för anna` });
      await user.click(opener);
      await user.click(screen.getByRole("button", { name: "Avbryt" }));

      expect(opener).toHaveFocus();
    },
  );

  it("puts focus back on the button when a new name has been saved", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    const opener = await screen.findByRole("button", { name: "Byt användarnamn för anna" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Spara" }));

    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("renames an account, starting from the current username", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Byt användarnamn för anna" }));
    const input = screen.getByLabelText("Nytt användarnamn");
    expect(input).toHaveValue("anna");

    await user.clear(input);
    await user.type(input, "annika");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    await waitFor(() => expect(screen.queryByLabelText("Nytt användarnamn")).not.toBeInTheDocument());
    expect(writeCalls()).toEqual([
      ["/api/secretaries/s1", { method: "PUT", body: JSON.stringify({ username: "annika" }) }],
    ]);
  });

  it("resets a password and confirms it", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Återställ lösenord för anna" }));
    await user.type(screen.getByLabelText("Nytt lösenord"), "NewPass456!");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText("Lösenordet har ändrats.")).toBeInTheDocument();
    expect(writeCalls()).toEqual([
      ["/api/secretaries/s1/password", { method: "PUT", body: JSON.stringify({ password: "NewPass456!" }) }],
    ]);
  });

  it("warns that a password reset signs the account out", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Återställ lösenord för anna" }));

    expect(screen.getByText("Alla som är inloggade på kontot loggas ut.")).toBeInTheDocument();
  });

  it("deletes an account once the admin has confirmed", async () => {
    mockApi();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Ta bort kontot anna" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Ta bort sekreterarkontot "anna"?'));
    expect(writeCalls()).toEqual([["/api/secretaries/s1", { method: "DELETE" }]]);
  });

  // GET returns anna until a DELETE has been made; the DELETE itself can still fail.
  function mockDeletion(deleteError?: Error) {
    let gone = false;
    vi.mocked(apiFetch).mockImplementation(async (_path: string, options: RequestInit = {}) => {
      if (!options.method) return gone ? [] : [{ id: "s1", username: "anna" }];
      gone = true;
      if (deleteError) throw deleteError;
      return undefined;
    });
  }

  it.each([
    ["succeeds", undefined],
    ["finds the account already gone", new ApiError(404, "Not Found")],
    ["gets no answer", new NetworkError()],
  ])("says the account is deleted and moves focus when the deletion %s", async (_case, deleteError) => {
    mockDeletion(deleteError);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Ta bort kontot anna" }));

    expect(await screen.findByText("Kontot har tagits bort.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ta bort kontot anna" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sekreterarkonton" })).toHaveFocus();
  });

  it("does not delete an account when the admin cancels", async () => {
    mockApi();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Ta bort kontot anna" }));

    expect(writeCalls()).toEqual([]);
  });

  it("says when an account could not be deleted", async () => {
    mockApi(new Error("boom"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Ta bort kontot anna" }));

    expect(await screen.findByText(/kunde inte ta bort kontot/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ta bort kontot anna" })).toBeEnabled();
    expect(screen.queryByText("Kontot har tagits bort.")).not.toBeInTheDocument();
  });

  it("keeps the form open when saving fails", async () => {
    mockApi(new Error("boom"));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Återställ lösenord för anna" }));
    await user.type(screen.getByLabelText("Nytt lösenord"), "NewPass456!");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(await screen.findByText(/kunde inte spara/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Nytt lösenord")).toBeInTheDocument();
    expect(screen.queryByText("Lösenordet har ändrats.")).not.toBeInTheDocument();
  });

  it("can show the password when creating an account", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    const password = screen.getByLabelText("Lösenord");
    expect(password).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("checkbox", { name: "Visa lösenord" }));

    expect(password).toHaveAttribute("type", "text");
  });

  it("hides a new password again when the reset form is reopened", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    const open = await screen.findByRole("button", { name: "Återställ lösenord för anna" });

    await user.click(open);
    const [rowCheckbox] = screen.getAllByRole("checkbox", { name: "Visa lösenord" });
    await user.click(rowCheckbox);
    expect(screen.getByLabelText("Nytt lösenord")).toHaveAttribute("type", "text");

    await user.click(screen.getByRole("button", { name: "Avbryt" }));
    await user.click(open);

    expect(screen.getByLabelText("Nytt lösenord")).toHaveAttribute("type", "password");
  });

  it("limits the length of a username", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Byt användarnamn för anna" }));

    expect(screen.getByLabelText("Användarnamn")).toHaveAttribute("maxlength", "50");
    expect(screen.getByLabelText("Nytt användarnamn")).toHaveAttribute("maxlength", "50");
  });

  it("does not send a too short new password, and can be cancelled", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Återställ lösenord för anna" }));
    await user.type(screen.getByLabelText("Nytt lösenord"), "short");
    await user.click(screen.getByRole("button", { name: "Spara" }));

    expect(screen.getByText(/minst 8 tecken/i)).toBeInTheDocument();
    expect(writeCalls()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Avbryt" }));

    expect(screen.queryByLabelText("Nytt lösenord")).not.toBeInTheDocument();
  });
});
