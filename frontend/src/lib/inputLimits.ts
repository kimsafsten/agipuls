// How long the text in the forms may be. The backend enforces the same numbers
// (backend/AgiPuls.Api/Validation/InputLimits.cs), so change both together.
export const INPUT_LIMITS = {
  competitionName: 100,
  location: 100,
  email: 254,
  judgeName: 100,
  customLevelName: 50,
  handlerName: 100,
  dogName: 50,
  breed: 50,
} as const;

// The earliest birth date the backend accepts.
export const EARLIEST_BIRTH_DATE = "1900-01-01";

// The same rule as InputLimits.IsEmailAddress in the backend, for the contact email.
export const EMAIL_PATTERN = /^[\p{L}\p{N}._+-]+@([\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+$/u;
