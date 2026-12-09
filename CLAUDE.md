# CLAUDE.md

Guidance for Claude Code (and future sessions) working in this repo.

## What this is
AgiPuls — a web-based competition system for unofficial dog agility competitions. Degree project; see `docs/project-description.md` for the full spec (scope, data model, scoring rules, personas) and `docs/architecture-decisions.en.md` for features deliberately deferred past the 6-week MVP.

## Tech stack
- Backend: ASP.NET Core Web API (C#), controller-based, targeting net11.0. EF Core (Npgsql provider) against PostgreSQL. JWT auth via `Microsoft.AspNetCore.Authentication.JwtBearer`, no full ASP.NET Identity. ClosedXML for spreadsheet import.
- Frontend: Next.js (TypeScript, App Router, Tailwind), SWR for data fetching. All user-facing UI text (labels, headings, buttons, error/loading messages) is written in Swedish, not English — the target audience is the Swedish unofficial agility scene (see `docs/project-description.md`). This applies to every new page or component, not just ones already translated. Code (identifiers, comments) stays in English as normal.
- Testing: xUnit (`backend/AgiPuls.Api.Tests`).

## Repo structure
- `backend/AgiPuls.slnx` — solution (`.slnx` format, .NET 10+ default)
  - `backend/AgiPuls.Api` — the Web API
  - `backend/AgiPuls.Api.Tests` — xUnit tests, references AgiPuls.Api
- `frontend/` — Next.js app
- `docs/` — project description, architecture decisions, diagrams

## Commands
- Backend build: `dotnet build` (from `backend/`)
- Backend run: `dotnet run --project AgiPuls.Api` (from `backend/`) — Swagger UI at `/swagger`
- Backend tests: `dotnet test` (from `backend/`)
- Frontend dev: `npm run dev` (from `frontend/`)

## Workflow
- Each backlog item from `docs/project-description.md`'s Activity and time plan is tracked as a GitHub issue — one branch, one PR per issue.
- Every PR must be linked to its issue (e.g. `Closes #<issue>` in the PR description) so merging the PR auto-closes the issue.
- Small steps: show code/commands before implementing, explain reasoning, wait for explicit go-ahead before making changes.
- All AI-generated code is reviewed and must be explainable by the student (course requirement) — never merged blindly.
- Everything on GitHub (issues, PR titles/descriptions, PR review comments, commit messages) is written in English.
- Code review findings are graded in three levels: **måste fixas** (blocking), **bör fixas** (should be changed), **nice-to-have** (suggestion).
- When reviewing a PR, post the findings as a single PR comment (`gh pr comment`) before fixing anything. Group findings under one heading per severity level, each heading prefixed with a colored circle matching the severity. The heading text must be the exact English wording, never the Swedish names (those are for chat only): 🔴 **Must fix** (måste fixas), 🟡 **Should be changed** (bör fixas), 🟢 **Nice to have** (nice-to-have). Omit a heading if that severity has no findings. Only after the comment is posted, proceed to fix what was agreed.
