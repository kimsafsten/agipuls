# Logic analysis

Issue: #120. Analysed version: `471b4f8`. Date: 2026-12-21.

All logic in the app, backend and frontend. Security, architecture and performance have their own issues (#118,
#119, #122). Usability is covered by the [UI analysis](ui-analysis.md) (#123) and the [UX analysis](ux-analysis.md)
(#124).

## Method

1. A review of the backend and frontend code.
2. Scripted HTTP calls against the API with a temporary PostgreSQL database, for the findings that needed proof.
3. A comparison with `docs/project-description.md`.

The analysis was carried out with Claude Code, an AI assistant.

## Limits

- The frontend findings were read in the code. The app was not clicked through in a browser.
- Simultaneous changes were tried on a small scale only: parallel counter taps on one and on several dogs.
- The diagrams in `docs/media/` were not compared with the code.

## What holds

- The four rule sets score as specified: faults, time faults to the hundredth, disqualification thresholds, ties,
  shared places and awards.
- The class status only moves forward, and each change is checked against it on the backend. The rule set is locked
  once a class has started.
- Parallel counter taps are all counted, also for different dogs in the same class on PostgreSQL.
- An unpublished start order cannot be read on the public endpoints.
- Struck and not arrived dogs are left out of placements and awards.
- A class or competition with active entries cannot be deleted. Struck entries do not block it: they are deleted with it,
  together with their dogs and handlers, and the page asks the organizer to confirm that the fees are refunded (#186).
- The start order keeps one handler's dogs apart.

## Findings

### Must fix

| Finding | Where | Issue |
|---|---|---|
| A second draw of a start order answers 500, and the button shows nothing. A class with a late entry after the draw can then in practice not be published | `StartListController.Generate`, `StartList.tsx` | #182 |

Every backend test uses the in-memory database, which does not enforce unique indexes. That is why the passing test
suite did not show this.

### Should be changed

| Finding | Where | Issue |
|---|---|---|
| The import silently drops a row without a class, and accepts a row without handler name or email | `EntriesController.Import` | #183 |
| A missing column in the import is reported as an invalid file | Admin, entries | #184 |
| A late entry is silently left out of a picked class that does not have the dog's size | `AddEntryForm.tsx` | #185 |
| "Ta först bort anmälningarna" asks for something that cannot be done. Resolved in #186: struck entries no longer block a delete | Admin, competition | #186 |
| An automatic disqualification can be removed while the three refusals remain, and the run is then ranked | `ResultsController.SetDisqualified` | #187 |
| An empty class can be published. That cannot be undone, and dogs added afterwards are numbered without a draw | `StartListController.Publish` | #173 |

### Nice to have

No issues have been created for these.

| Finding | Where |
|---|---|
| A dog moved to another size or class in a published class cannot be moved back: the answer says it is already entered, although that entry is struck. Undoing the strike alone leaves the dog entered twice | `EntriesController.Move.cs` |
| "Byt storlek" moves the entries that share a `Dog` row. A dog with two rows (another spelling of the breed or date of birth) is only moved in some classes | `EntriesController.ChangeSize` |
| Striking a dog that already has a result removes it from the published results without saying so | Admin, entries |
| A date of birth in the future is accepted by the API and the import. #165 covers the form only | `EntriesController` |
| Login says wrong password for any error, also a server error | `login/page.tsx` |
| When a class cannot be started because it has changed, the page asks for a reload instead of refetching | `StartClassForm.tsx` |
| The secretary and admin class lists do not sort by the custom level name, so two "Annat" classes are interleaved | `SecretaryCatalogController`, `ClassesController.List` |
| A size added back does not get the prize and rosette of the other sizes | `ClassesController.AddSize` |
| The import counts skip reasons as rows, and two reasons on one row share a React key | Admin, entries |
| "Avbryt" on the question about the other classes still publishes or saves. Related to #157 | `StartList.tsx`, `ClassAwards.tsx` |
| A login lasts 10 hours and is not renewed, so a tablet signed in the evening before is signed out during the day | `JwtOptions` |
| The API accepts values the pages never send: a class type outside A-C, a group update across two classes, a copy of a struck entry, an untrimmed competition name and an unchecked contact email | Various |

### Already reported by the UI and UX analyses

Confirmed in this analysis, not repeated: the new class form preselects "5 refusals" instead of Official rules (#169,
this one changes results), an implausible time is saved without a question (#170), a run with a result can be marked
not arrived (#171), a disqualified dog without a time can still be moved (#172, fixed in #316), and dogs without a result are left
out of a finished class (#177).

## Changes made in this analysis

- `docs/project-description.md` updated where the code is right: entries are struck and never deleted, `RunningOrder`
  exists beside `StartNumber`, rows for the same dog are reused within a competition, the start order spreads a
  handler's dogs, prizes and rosettes, organizer registration and the routes.
- Tests added for cases that had none: the seeded rule sets against the specification, a time fault of one hundredth,
  and deleting a class that only has struck entries.
