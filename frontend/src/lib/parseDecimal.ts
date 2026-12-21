// The longest time and reference time that can be saved, as in the backend.
export const MAX_SECONDS = 999.99;

export function formatSeconds(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

// Accepts "32", "32.5", "32,45" (Swedish decimal comma). Returns null for anything that
// isn't a positive number with at most two decimals, matching the backend's validation.
export function parseDecimal(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(",", "."));
  return value > 0 ? value : null;
}
