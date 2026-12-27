import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StartClassForm from "./StartClassForm";
import { ApiError, apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: vi.fn() };
});

async function fillAndReview(user: ReturnType<typeof userEvent.setup>, length: string, time: string) {
  await user.type(screen.getByLabelText(/banlängd/i), length);
  await user.type(screen.getByLabelText(/referenstid/i), time);
  await user.click(screen.getByRole("button", { name: "Starta klassen" }));
}

describe("StartClassForm", () => {
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("shows field errors and neither confirms nor calls the API for invalid input", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Starta klassen" }));

    expect(screen.getByText(/ange banlängd i hela meter/i)).toBeInTheDocument();
    expect(screen.getByText(/ange referenstid i sekunder/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/banlängd/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(/starta klassen\?/i)).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("rejects a reference time over the maximum", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "1000");

    expect(screen.getByText(/högst 999,99/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Starta klassen?" })).not.toBeInTheDocument();
  });

  it("keeps each field's accessible name free of its error text and links the error with aria-describedby", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Starta klassen" }));

    const field = screen.getByLabelText("Banlängd (meter)");
    expect(field).toHaveAccessibleDescription(/ange banlängd i hela meter/i);
    expect(screen.getByLabelText("Referenstid (sekunder)")).toHaveAccessibleDescription(
      /ange referenstid i sekunder/i,
    );
  });

  it("moves focus into the confirmation, and back to the button when it is closed", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");
    expect(screen.getByRole("heading", { name: "Starta klassen?" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Ändra" }));
    expect(screen.getByRole("button", { name: "Starta klassen" })).toHaveFocus();
  });

  it("rejects a non-integer course length", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120,5", "35,5");

    expect(screen.getByText(/ange banlängd i hela meter/i)).toBeInTheDocument();
    expect(screen.queryByText(/ange referenstid/i)).not.toBeInTheDocument();
  });

  it("asks for confirmation first and does not call the API until it is given", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");

    expect(screen.getByText(/starta klassen\?/i)).toBeInTheDocument();
    expect(screen.getByText(/banlängd 120 m, referenstid 35,50 s/i)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("goes back to the form with the values kept when the secretary chooses Ändra", async () => {
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");
    await user.click(screen.getByRole("button", { name: "Ändra" }));

    expect(screen.getByLabelText(/banlängd/i)).toHaveValue("120");
    expect(screen.getByLabelText(/referenstid/i)).toHaveValue("35,5");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("starts the class with the parsed values and calls onStarted after confirming", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({});
    const onStarted = vi.fn();
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={onStarted} />);

    await fillAndReview(user, "120", "35,5");
    await user.click(screen.getByRole("button", { name: "Ja, starta klassen" }));

    await waitFor(() => expect(onStarted).toHaveBeenCalled());
    expect(apiFetch).toHaveBeenCalledWith("/api/classes/class-1/start", {
      method: "POST",
      body: JSON.stringify({ courseLength: 120, referenceTime: 35.5 }),
    });
  });

  it("disables the confirm button while the request is in flight", async () => {
    vi.mocked(apiFetch).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");
    await user.click(screen.getByRole("button", { name: "Ja, starta klassen" }));

    expect(await screen.findByRole("button", { name: /startar/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ändra" })).toBeDisabled();
  });

  it("says that the session has ended on a 401 and returns to the form", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(401, ""));
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");
    await user.click(screen.getByRole("button", { name: "Ja, starta klassen" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Du har loggats ut. Skriv upp ändringen och ladda om sidan.");
    expect(alert).not.toHaveTextContent(/kunde inte starta/i);
    expect(screen.getByLabelText(/banlängd/i)).toBeInTheDocument();
  });

  it("explains a 409 and returns to the form", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiError(409, "Conflict"));
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");
    await user.click(screen.getByRole("button", { name: "Ja, starta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kan inte startas just nu/i);
    expect(screen.getByLabelText(/banlängd/i)).toBeInTheDocument();
  });

  it("shows a generic error for other failures", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    render(<StartClassForm classId="class-1" onStarted={vi.fn()} />);

    await fillAndReview(user, "120", "35,5");
    await user.click(screen.getByRole("button", { name: "Ja, starta klassen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/kunde inte starta klassen/i);
  });
});
