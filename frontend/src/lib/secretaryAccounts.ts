import { ApiError } from "@/lib/api";

export type SecretaryDto = { id: string; username: string };

// Same limits as SecretariesController on the backend.
export const MAX_USERNAME_LENGTH = 50;
export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_TOO_SHORT_MESSAGE = `Lösenordet måste vara minst ${MIN_PASSWORD_LENGTH} tecken.`;

export function isValidPassword(password: string): boolean {
  return password.trim().length > 0 && password.length >= MIN_PASSWORD_LENGTH;
}

export function saveErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) return "Användarnamnet är upptaget.";
  return "Kunde inte spara. Försök igen.";
}
