# Architecture analysis

Issue: #119. Analysed version: `25d3718`. Date: 2026-12-21.

The structure of the whole app: the division of responsibilities in the backend, the data model and migrations, the
API contract, how the frontend fetches data, keeps state and divides components, and error handling and concurrency.
Security, logic and performance have their own analyses (#118, #120, #122).

## Method

1. A review of the backend and frontend source code and the deployment files.
2. `dotnet ef migrations has-pending-model-changes`, to compare the model with the migrations.
3. A temporary Vitest test, for the finding about a failed refetch.
4. A comparison of the ER diagram with the model.

The analysis was carried out with Claude Code, an AI assistant.

## Limits

- The tests and the migrations were not reviewed in detail.
- The app was not clicked through in a browser.
- Of the diagrams in `docs/media/`, only the ER diagram was compared with the code.

## What holds

- Scoring, awards and the drawing of the start order are in classes of their own without database access.
- The API answers with its own records, never with database entities, and the public endpoints have their own.
- What an organizer owns is mostly checked through one base class.
- Concurrency tokens guard the class status, its entries, the reference time, each result and the class lock.
- All requests from the frontend go through one function, `apiFetch`, which handles time-outs, a lost connection and
  an ended session.
- The data model and the migrations match.

## Findings

### Must fix

None found. The second draw of a start order, which the logic analysis reported (#182), is still open.

### Should be changed

| Finding | Where | Issue |
|---|---|---|
| A1. Most refusals from the API are English sentences, which the frontend translates by matching the text. A changed sentence breaks the translation unnoticed | `addErrorMessage`, `translateSkipReason` | #206 |
| A2. The API types are written by hand and spread over `lib/`, components and pages. Public and secretary pages import `classLabel` from the admin's entry form | `frontend/src` | #207 |
| A3. Business rules and spreadsheet parsing lie in the controllers. `EntriesController` is about 860 lines in three files | `backend/AgiPuls.Api/Controllers` | #208 |
| A4. `ResultEntry.tsx` (486 lines) builds requests, saves, chooses the next dog, scrolls, guards unsaved input and lays out the page | `ResultEntry.tsx` | #209 |
| A5. A failed background refetch replaces the loaded page with a load error, and typed input is lost. Confirmed with a test | Admin, competition and entries | #210 |
| A6. The tests use only the in-memory database, which does not enforce unique indexes or foreign keys. That is how #182 passed them | `AgiPuls.Api.Tests` | #211 |
| A7. There are no error or not-found pages, so Next.js shows its own in English | `frontend/src/app` | #212 |
| A8. The ER diagram lacks a table and several columns and says that dogs are reused across competitions. A link to an image is broken | `docs/media`, `project-description.md` | #213 |

### Nice to have

No issues have been created for these.

| Finding | Where |
|---|---|
| Concurrency protection depends on each new write remembering to change `EntriesVersion` or check `Status`, and the handling of a concurrency error is repeated 11 times | Controllers, `RunningOrder.cs` |
| A class with all its sizes is not in the data model. It is up to five rows with the same judge, rule set and name, grouped by a text key. `PUT /api/classes/{id}`, which the frontend does not use, can make the sizes differ | `Class.cs`, `ClassesController` |
| Deleting a class cascades to its entries and results in the database, although entries are never to be deleted. Only the check in the API stops it | `AgiPulsDbContext` |
| Two requests that create the same class at once can answer 500, since a unique violation is not handled there | `ClassesController.CreateGroup` |
| Migrations run when the app starts. The deploy takes no backup first and has no way back if a migration fails | `Program.cs`, `remote-deploy.sh` |

## Already tracked

- Logging, monitoring and a health check (#127).
- Loading and error states with a way to try again (#159).
- One class name everywhere (#153) and shared UI components (#158).
- End-to-end tests (#128), added after this analysis.

## Changes made in this analysis

This report only. No code was changed.
