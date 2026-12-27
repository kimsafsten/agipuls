import { clearSession, getToken } from "@/lib/auth";
import { setOnline } from "@/lib/connection";
import { getDeviceId } from "@/lib/device";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5134";
const LOGIN_PATH = "/api/auth/login";

// Fired when a change is refused because another device holds the class.
export const CLASS_LOCKED_EVENT = "agipuls:class-locked";

export const REQUEST_TIMEOUT_MS = 15_000;

// The request got no answer: no connection, or too slow. Unlike an ApiError the server never said no.
export class NetworkError extends Error {
  constructor() {
    super("No connection to the server.");
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Shown where a change could not be saved because the session has ended. The page may still be open,
// e.g. when the secretary chose to stay at the "leave page?" question that the redirect to the login
// page raised, and every request after that is refused without saying why.
// The typed time is unsaved, so reloading raises the "leave page?" question again; the text says so.
export const SIGNED_OUT_MESSAGE = "Du har loggats ut. Skriv upp tiden, ladda om sidan och bekräfta att du lämnar den.";

// For a change other than a time, such as finishing a class or changing the running order.
export const SIGNED_OUT_CHANGE_MESSAGE = "Du har loggats ut. Skriv upp ändringen och ladda om sidan.";

// For a request made while signed in. The login form's own 401 means a wrong password, not this.
export function isSignedOut(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

export type ApiOptions = RequestInit & {
  // How long to wait for the whole answer, body included. The default suits a small request on a
  // connection that works; a slow one, such as a file import, or a server that is waking up, needs more.
  timeoutMs?: number;
};

// Turns a request that got no answer into a NetworkError, and notes that the server can't be reached.
// What the caller aborted on purpose, and an answer that isn't valid JSON, are not that.
async function orNetworkError<T>(work: Promise<T>, callerSignal: AbortSignal | null | undefined): Promise<T> {
  try {
    return await work;
  } catch (err) {
    // AbortSignal.timeout aborts with a TimeoutError, which is a request that got no answer.
    const abortedOnPurpose = callerSignal?.aborted && (callerSignal.reason as Error | undefined)?.name !== "TimeoutError";
    if (abortedOnPurpose || err instanceof SyntaxError) throw err;
    // The request may or may not have reached the server.
    setOnline(false);
    throw new NetworkError();
  }
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, signal: callerSignal, ...init } = options;
  const token = getToken();
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-Device-Id", getDeviceId());
  }

  // Without a limit a request on a dead connection could hang for minutes and keep the controls locked.
  // It runs until the answer has been read, since a connection can die after the headers have arrived.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abortWithCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) abortWithCaller();
  else callerSignal?.addEventListener("abort", abortWithCaller);

  try {
    const response = await orNetworkError(
      fetch(`${API_BASE_URL}${path}`, { ...init, headers, signal: controller.signal }),
      callerSignal,
    );
    // Any answer, even an error, means the server can be reached.
    setOnline(true);

    // A 401 to a request that carried a token means the session is no longer valid.
    // A wrong password on the login form is also a 401, and has to stay on the form.
    if (response.status === 401 && token && path !== LOGIN_PATH) {
      clearSession();
      // A full page load on purpose, so no data cached for the old session survives.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }

    // The lock calls themselves handle their 423.
    if (response.status === 423 && !path.endsWith("/lock")) {
      window.dispatchEvent(new Event(CLASS_LOCKED_EVENT));
    }

    if (!response.ok) {
      const body = await orNetworkError(response.text(), callerSignal);
      throw new ApiError(response.status, body || response.statusText);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return await orNetworkError(response.json() as Promise<T>, callerSignal);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortWithCaller);
  }
}
