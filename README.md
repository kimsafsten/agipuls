# AgiPuls

Web-based competition system for unofficial dog agility competitions in Sweden. Degree project (Systemutveckling .NET, Medieinstitutet).

Full project description: [docs/project-description.md](docs/project-description.md)
Architecture decisions and deferred features: [docs/architecture-decisions.en.md](docs/architecture-decisions.en.md)

## Structure

- `backend/` — ASP.NET Core Web API (C#)
- `frontend/` — Next.js (TypeScript, App Router)

## Running locally

### Backend

```
cd backend/AgiPuls.Api
dotnet run
```

Swagger UI at the printed `http://localhost:<port>/swagger`.

### Backend tests

```
cd backend
dotnet test
```

Most tests use an in-memory database. The tests in `PostgresConstraintTests` need a real PostgreSQL, because only PostgreSQL enforces the unique indexes and foreign keys and throws the errors the controllers handle. They get one in one of two ways:

- **Docker running** (nothing to set up): the first of these tests starts a throwaway `postgres:17-alpine` container, and it is removed when the test run ends. The first run pulls the image.
- **Your own PostgreSQL**: set `AGIPULS_TEST_POSTGRES` to a connection string for a server where you may create databases, for example `Host=localhost;Username=postgres;Password=postgres`. CI does this with a service container.

Each test creates its own database on that server and drops it afterwards. Without Docker and without `AGIPULS_TEST_POSTGRES`, these tests are skipped, with the reason in the test output, and the rest still run. On CI they fail instead of being skipped.

### Frontend

```
cd frontend
npm install
npm run dev
```

http://localhost:3000

### Frontend tests

```
cd frontend
npm test
```

### Frontend end-to-end tests (Cypress)

The specs are in `frontend/cypress/e2e/`:

- `competition-day.cy.ts` follows one competition from setting it up to the public results, against the real backend and database.
- `session-ended.cy.ts` checks through the API that a secretary's token stops working after a password reset or a deletion, and not after a rename. It needs the backend and its database, but opens no page.
- `back-button.cy.ts` tests the back button on the result screen and answers every API request itself.
- `result-screen-width.cy.ts` checks that the result screen fits a phone, also with the API stubbed.

With the backend and `npm run dev` running, in another terminal (PowerShell):

```
cd frontend
npx cypress install   # once: npm install does not download the Cypress binary
$env:CYPRESS_organizerPassword = "<your Seed:OrganizerPassword>"
$env:CYPRESS_secretaryPassword = "<your Seed:SecretaryPassword>"
npm run e2e           # or `npm run e2e:open` for the interactive runner
```

The passwords are the ones the database was seeded with. Every run adds a competition to the database the backend uses. To keep it out of your development data, set `ConnectionStrings__AgiPulsDb` to another database before starting the backend.

CI runs all the specs against a throwaway database (the `e2e` job in `.github/workflows/ci.yml`), and the deploy waits for it.
