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

With `npm run dev` running, in another terminal:

```
cd frontend
npx cypress install   # once: npm install does not download the Cypress binary
npm run e2e           # or `npm run e2e:open` for the interactive runner
```

The backend is not needed: the specs in `frontend/cypress/e2e/` answer every API request themselves.
They are not part of CI yet.
