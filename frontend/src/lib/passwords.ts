import { ApiError } from "@/lib/api";

export const MIN_PASSWORD_LENGTH = 8;

export const COMMON_PASSWORD_MESSAGE = "Lösenordet är för vanligt eller samma som kontonamnet. Välj ett annat.";

// The backend's 400 for a password on its list, see PasswordPolicy.TooCommonMessage.
export function isCommonPasswordError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 400 && error.message.includes("too common");
}
