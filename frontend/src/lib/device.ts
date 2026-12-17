const DEVICE_KEY = "agipuls.deviceId";

// Identifies this browser to the class lock. Not randomUUID(), which is missing over plain http,
// e.g. when a phone tests against a development server on the local network.
export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}
