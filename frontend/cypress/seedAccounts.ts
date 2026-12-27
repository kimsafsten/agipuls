// The accounts that the backend seeds in Development, for the specs that run against the real API.
// Seed:OrganizerEmail and Seed:SecretaryUsername in appsettings.Development.json. The passwords are
// not here: they are read from the environment variables CYPRESS_organizerPassword and
// CYPRESS_secretaryPassword.
export const ORGANIZER_EMAIL = "admin@example.com";
export const SECRETARY_USERNAME = "sekreterare";
