import { clearSession, getToken } from "@/lib/auth";
import { getDeviceId } from "@/lib/device";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5134";
const LOGIN_PATH = "/api/auth/login";

// Fired when a change is refused because another device holds the class.
export const CLASS_LOCKED_EVENT = "agipuls:class-locked";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-Device-Id", getDeviceId());
  }

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });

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
    const body = await response.text();
    throw new ApiError(response.status, body || response.statusText);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}
