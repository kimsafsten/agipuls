# **AgiPuls**

Kim Säfsten

Degree Project Systemutveckling .NET
Medieinstitutet

Table of Contents

[**Project idea summary**](#project-idea-summary)	**[3](#project-idea-summary)**

[**Application flow**](#application-flow)	**[3](#application-flow)**

[**Purpose**](#purpose)	**[3](#purpose)**

[**Target audience**](#target-audience)	**[3](#target-audience)**

[**Goal**](#goal)	**[3](#goal)**

[**Activity and time plan**](#activity-and-time-plan)	**[3](#activity-and-time-plan)**

[**Site map/function analysis/technical breakdown**](#site-map/function-analysis/technical-breakdown)	**[4](#site-map/function-analysis/technical-breakdown)**

[**Database structure**](#database-structure)	**[4](#database-structure)**

[**User stories x 3**](#user-stories-x-3)	**[4](#user-stories-x-3)**

[Persona 1: Admin](#persona-1:-experienced-user-\(just-an-example\))	[5](#persona-1:-experienced-user-\(just-an-example\))

[Persona 2: Secretary](#persona-2:-some-other-user-type)	[5](#persona-2:-some-other-user-type)

[Persona 3: Competitor](#persona-3)	[5](#persona-3)

[**Accessibility**](#accessibility)	**[5](#accessibility)**

[**Test plan**](#test-plan)	**[5](#test-plan)**

[**Tech stack**](#tech-stack)	**[5](#tech-stack)**

[**References**](#references)	**[6](#references)**

# Project idea summary {#project-idea-summary}

AgiPuls is a web-based competition system for unofficial dog agility competitions in Sweden, replacing the current paper-based workflow for admins, secretaries, and competitors alike. Admins set up competitions and import entries from a spreadsheet; secretaries record each run's result directly during the event, with placements calculated automatically; and competitors follow entry lists and live results from their phone. It's scoped to run reliably for a single club's competition day, not to replace official, sanctioned competition software.

# Application flow {#application-flow}

AgiPuls has three separate flows depending on role: the admin prepares a competition in advance, the secretary scores it live on-site, and the competitor just follows along, browsing and watching results without an account. All three start from the same entry point and branch by who's logged in.

The diagram below shows the full flow for each of the three roles. It calls them Organizer (the admin), Secretariat (the secretary) and Public visitor (the competitor). Three admin details aren't pictured: classes can be edited after they're created, the published start list is printed for competition day via the browser's own print dialog, and the results of a finished class can be corrected.

![Application flow: the steps of the public visitor, the organizer and the secretariat through AgiPuls](media/flowchart.png)

# Purpose {#purpose}

I am part of a club that regularly arranges unofficial agility competitions, and I compete in them myself. Today, the entire process — registration, start lists, and results — is handled on paper. This means there is no way for competitors or admins to access entry lists before a competition, or to look back at results afterward, unless someone manually compiles and shares them. Mistakes in manual scoring and lost paper slips are common, and comparing results between secretaries or competitions is effectively impossible.

This project addresses a problem I experience firsthand, both as an admin and as a competitor: unofficial agility competitions in Sweden have no shared digital tool for competition administration, scoring, and results, despite this being a fairly well-defined, repeatable set of tasks — create a competition, register entries, record faults/time per run, calculate placements, and publish results.

I have in fact already built a first version of this, AgilityComp, as my own side project outside of school, and it has been used at real competitions at our club. The reason for this project is not that the idea is untested — it's that I'm not satisfied with how that codebase is built, and want to rebuild it properly, with a cleaner architecture, as my degree project.

The value this project brings is straightforward: it replaces paper-based, one-off record keeping with a digital system that lets admins set up a competition and its classes in advance, lets secretaries record results quickly and consistently during the event, and lets competitors see entry lists and results — both live during the day and afterward — without depending on someone manually writing up and distributing a paper list. The architecture is deliberately kept clean and the responsibilities between roles clearly separated from day one, so that later improvements don't come at the cost of reliability.

# Target audience {#target-audience}

The target audience is the Swedish unofficial agility scene (Sw. *inofficiella agilitytävlingar*): local clubs and informal organizing groups that run competitions outside the official Swedish Kennel Club (SKK) system, together with the competitors (handler + dog) and secretaries who take part.

Three groups within this audience have a direct stake in the system:

* **Admins**, who need to plan a competition (classes, schedule, entries) without relying entirely on paper lists.
* **Secretaries**, who need a fast, reliable way to record each run's result during the competition.
* **Competitors**, who want to see entry lists in advance and results during/after the competition, instead of waiting for someone to write them up by hand.

These groups are interested because the current paper-based process creates friction for everyone involved: admins redo administrative work for every event, secretaries have no backup if a paper sheet is lost or misread, and competitors have no way to check information themselves. Since unofficial competitions are run frequently — multiple times per season per club — by volunteers with limited time, a tool that removes repetitive manual work has a direct, concrete benefit for this audience specifically.

# Goal {#goal}

In six weeks, the goal is a working web application where:

* An admin can create a competition, add one or more classes, and import an entry list from a spreadsheet instead of writing it by hand.
* An admin and a secretary have separate accounts and roles, instead of one shared login.
* A secretary can record faults, time, and status for every entry in a class, with the system automatically calculating and displaying placement.
* Anyone with the competition's link can view the entry list before the competition and the results — live while scoring is happening, and afterward — without asking the admin directly.

The product is expected to be used at our own club's unofficial competitions going forward: the admin sets up the competition a few days in advance, secretaries use it on-site during the event instead of paper sheets, and competitors use it on their phones before and during the competition. Features explicitly out of scope for the 6-week goal — self-registration by competitors, payment handling, multiple simultaneous secretaries per course, registration deadlines and a named contact person on a competition (a contact email is in scope, see Database structure), and uploading an invitation/PM document — are left for after the degree project, and are not required for it to be considered successful.

# Activity and time plan {#activity-and-time-plan}

Story points follow the scale: 1 SP ≈ 0.5 day, 3 SP ≈ 1 day, 5 SP ≈ ½ week, 8 SP ≈ 1 week, \>13 SP must be broken down further.

![AgiPuls backlog in GitHub Projects, grouped by sprint](media/sprint-board.png)

| Week/sprints | Objective |
| :---- | :---- |
| 1-2, sprint 1 | Project setup, data model, authentication, and spreadsheet import working end-to-end |
| 3-4, sprint 2 | Secretaries can record results and the system calculates correct placements; public results page working |
| 5-6, sprint 3 | Live-updating results, accessibility pass, final real-world testing round, and deployment |

Story points below are re-estimated against AI-assisted development (allowed for this degree project, with the student reviewing all generated code rather than trusting it blindly). This speeds up code-writing tasks — scaffolding, CRUD, migrations, boilerplate — substantially, since this document is already a detailed enough spec to work from. It does not speed up tasks bounded by other people's time or by physical reality: testing with real admins/secretaries, deployment, and the bug-fix buffer keep realistic estimates regardless of who or what wrote the code.

**Sprint 1 (week 1–2) — Foundation, data model, admin setup**

* Repo setup; a GitHub Actions workflow runs the backend's xUnit tests and the frontend build on every push, and a deploy to the VPS runs on main once they pass. A staging environment is still deferred, see `architecture-decisions.en.md` (3 SP)
* DB schema \+ EF Core migrations: Organizer/Secretary/Competition/RuleSet/Class/Handler/Dog/Entry/Result, plus seeding the 4 system RuleSet rows — the schema is already fully specified above, so this is mostly translating it into EF Core models (2 SP)
* Auth: a lightweight JWT issuer (not the full ASP.NET Identity scaffolding) issuing an Admin token for the Organizer itself and a Secretary token for its Secretary accounts (2 SP)
* Next.js scaffold: admin layout \+ public layout (1 SP)
* CRUD API \+ UI: create/edit a Competition (1 SP)
* CRUD API \+ UI: create a class (bulk-creates all 5 sizes for a Type/Level, picks a RuleSet) \+ edit (2 SP)
* Spreadsheet import: create a Handler and Dog per entry, create Entry; assumes clean data, no row-level error handling in the MVP (2 SP)

Sprint 1 subtotal: **13 SP**

**Sprint 2 (week 3–4) — Scoring core**

* Entry management UI: list, delete, and add a single entry manually without going through the spreadsheet (3 SP)
* Start list generation: random order (1 SP)
* Publish (locks the list) \+ print view showing handler/dog/breed (1 SP)
* Secretary "start class" action: enter CourseLength/ReferenceTime, bulk-create Results as Present (1 SP)
* Secretary result entry UI: refusal/knockdown \+/− buttons, disqualify, set time (3 SP)
* Auto-disqualify, reading the class's RuleSet.MaxRefusalsBeforeDQ rather than a hardcoded 3 (1 SP)
* "Finish class" action, locks all Results in that class (1 SP)
* Placement calculation reading the class's RuleSet (TimeFaultsEnabled, RefusalCounts, penalty values) instead of a hardcoded formula (4 SP)
* Public results page per class, read-only (2 SP)
* Admin screen to create, edit, and reset the password of Secretary accounts (1 SP)
* First round of testing: a real secretary tries the result entry UI live during an ordinary training session, compared against a manual calculation (3 SP)

Sprint 2 subtotal: **21 SP**

**Sprint 3 (week 5–6) — Live updates, accessibility, testing, polish**

* Live-updating public results (polling) (2 SP)
* Accessibility: the cheap wins (semantic HTML, labels, color \+ text, keyboard focus) done inline during normal development; a smaller dedicated pass to check contrast, keyboard-only use on admin/public pages, and touch-target size on an actual tablet for the secretary screen (1 SP)
* Second, final round of testing with real admins/secretaries and a competitor, covering the full flow end to end, plus fixes and documentation (5 SP)
* Production deployment on an already-familiar hosting setup, including verifying the deployed frontend can reach the deployed backend across origins (1 SP)
* Bug-fix buffer (3 SP)

Sprint 3 subtotal: **12 SP**

**Total: 46 SP**, two under the scale's literal 48 SP (8 SP ≈ 1 week × 6 weeks) — the margin reflects tasks like the DB schema, which is fast to implement once the design is already fully specified, as it is above. This follows re-estimating for AI-assisted development (down to roughly 35 SP for the same scope as before) and then deliberately restoring six things that were originally cut only for time: the configurable RuleSet table, a split two-round test plan instead of one combined round, live-updating public results, manually adding a single entry, letting the admin manage the secretary's password, and a lightweight CI workflow (tests-on-push, native auto-deploy) instead of a fully manual deploy. The reasoning for each restoration, and what's still intentionally left out, is in `architecture-decisions.en.md`.

**Calendar risk:** coding starts the first week of December, which puts the Christmas and New Year holidays squarely inside Sprint 2 (the heaviest sprint, 21 SP) and the start of Sprint 3 — not a quiet week at the edge of the plan, but the sprint with the most rule-sensitive work in it. The mitigation is to front-load Sprint 2's hardest, most rule-sensitive tasks (placement calculation, the result entry UI, reading the RuleSet) into the first half of the sprint, before the holiday, and treat the lighter, more interruptible tasks (the public results page, the admin password screen, the first testing round) as the ones that can slip a few days into a lower-capacity week without real risk. If the holiday costs more time than that absorbs, the bug-fix buffer in Sprint 3 is the first thing to give, not the scope itself.

# Site map/function analysis/technical breakdown {#site-map/function-analysis/technical-breakdown}

Technically, AgiPuls is split into three layers:

**Backend (ASP.NET Core Web API, C\#)**

* Auth: two roles, Admin and Secretary, via a lightweight custom JWT issuer rather than the full ASP.NET Identity scaffolding. The Organizer row is itself the admin login (it holds its own Email/PasswordHash rather than there being a separate admin "User" row), and it owns one or more Secretary rows (Username/PasswordHash only) that can manage any of that organizer's competitions, rather than one account per competition. The roles are genuinely separate, not just hidden in the UI: a Secretary token is only accepted by the class-scoring endpoints (select class, start class, enter results, finish class) and the public read endpoints; competition/class management, the import endpoint, and secretary-account management require the Admin role, checked on the backend. The result endpoints and the reference time endpoint accept both roles, for different class statuses: the Secretary scores a class while it is Started, and the Admin corrects mistakes once it is Finished. The Admin can create, edit, reset the password of, and delete its Secretary accounts. A password reset or a deletion signs out everyone using the account at once. An Organizer who has forgotten the password asks for an emailed link (`/forgot-password`); the link is valid for an hour and works once, opens `/reset-password`, and signs out everyone using the account. There is no sign-up for secretaries. The first Organizer and Secretary are seeded from configuration, and another club registers its own Organizer at `/register` with an invite code
* Competition/Class management: CRUD endpoints for creating competitions and classes (a letter type, A/B/C, a level — Blåbär/Hoppklass/Agilityklass/Hallon, or a custom name via "Annat" — and a RuleSet, defaulting to Official rules); creating a class is a single endpoint call that bulk-creates all 5 size variants (XS/S/M/L/XL) for the given type and level in one go, rather than 5 separate requests
* Import endpoint: accepts a spreadsheet (.xlsx); creates the Entry pointing at a Dog. A Handler and Dog row already entered in the same competition is reused when it says the same as the imported row (same handler email and name and same dog name), otherwise a new one is created; nothing is shared between competitions. Only the values saved in the cells of the first sheet are read (with the Open XML SDK) and handed to ClosedXML, which never opens the uploaded file; formulas are therefore not calculated. The file may be at most 1 MB, unpack to at most 5 MB and hold at most 100,000 cells and 2,000 rows, with no value past row 10,000 or column 200; a row with more than 500 characters in a cell is skipped. A row without a dog name, handler name, email or class is also skipped, and every skipped row is listed for the admin with the reason. A separate endpoint lets the admin add one entry manually (creating or reusing a Handler/Dog the same way) for a latecomer who isn't in the spreadsheet
* Class lifecycle endpoints: **start class** (secretary enters CourseLength and ReferenceTime, bulk-creates a Result for every Entry with AttendanceStatus \= Present) → **finish class** (locks all Results from further edits by the Secretary, NotArrived ones included — nothing is deleted). Class.Status moves Draft → StartListPublished → Started → Finished in that order only: the start-class endpoint rejects a class that hasn't had its start list published yet, and every result-editing endpoint rejects a Secretary on a Finished class — the state is checked on the backend, not just disabled in the UI. The Admin, and only the Admin, can correct the results of a Finished class, including the reference time where the rule set uses one (it stays confirmed). The class stays Finished while it is corrected, so it does not show up as running on the public pages again. There is no way to reopen a class
* Entry/result actions: a small set of specific endpoints rather than one generic "edit" form, since secretaries need to correct mistakes quickly mid-competition: mark an entry not-arrived, add/remove a knockdown, add/remove a refusal, set/unset disqualified, set time, mark as completed for rule sets that take no time (all editable by the Secretary until the class is finished, and by the Admin after that). Each action saves to the server the moment it happens, per entry — there is no "save the whole class" step that batches everything up, so losing connection or closing the tab only risks whatever single action was mid-flight, never the rest of an already-scored class. The one exception is the time field, which is typed rather than a single tap: the frontend warns before leaving the page (`beforeunload`) if a typed time hasn't been confirmed yet, since that's the one input that can sit unsaved for a moment by its nature. A typed time more than twice the reference time, or less than half of it, is most likely a typo ("453" for "45,3"), so the app asks before saving it, showing the time that would be saved. It never changes the number itself, and the API accepts any valid time. A time or a reference time can be at most 999,99 s, so "4532" is refused outright
* Start list lifecycle: generate (random starting order, with one handler's dogs at least 10 places apart, or as far apart as the class allows) → publish (fixes the start numbers) → print. A class is drawn only once. Until it is published, a late entry is added last and the Admin can move entries, with the start numbers following the order. After publishing, the running order can still be changed by moving an entry (the Admin until the class starts, the Secretary while it runs), a late entry is added last, and an entry can be struck. Each row on the printed/public start list shows handler name, dog name, and dog breed (joined from Handler/Dog, not duplicated strings). "Print" is a print-styled page using the browser's own print dialog, not a generated PDF — no PDF library needed for the MVP.
* Result endpoints: create/update a Result per Entry; a read endpoint returning entries with calculated placement for a class, reading the class's RuleSet to decide how faults and disqualification are computed (see Database structure). Placement is computed at read time by sorting scored entries first by total ascending, then disqualified entries — rather than stored on the Entry/Result row, so it's never stale relative to the latest edits. Not-arrived entries are filtered out of this read entirely rather than ranked — they stay in the database either way, finishing the class doesn't delete anything. The one exception is the Admin, who also sees them in a finished class, so that one marked by mistake can be corrected
* Public read endpoints: no auth required, used by the public results pages; the results endpoint is polled by the frontend every 15 seconds (tunable once it's running) while a class is Started, so results update live without the viewer reloading the page
* CORS: in production the frontend and the API share one origin (`agipuls.se`, with the API under `/api`), so CORS only matters for local development

**Database (PostgreSQL via Entity Framework Core)**

* Organizer → Competition → Class → Entry → Result, with Class pointing at a RuleSet, Entry pointing at a Dog which belongs to a Handler; Secretary belongs to an Organizer, not to a single competition, since it — like the Organizer/admin login itself — can manage any of that organizer's competitions

**Frontend (Next.js, TypeScript)**

* `/login` — one shared screen; logging in as the Organizer itself returns an Admin JWT, logging in as one of its Secretary accounts returns a Secretary JWT
* `/forgot-password` and `/reset-password` — an Organizer asks for an emailed link and chooses a new password. The link carries a random token after a `#`, and only a hash of the token is stored
* `/register` — a new club creates its own Organizer account and is signed in as Admin; requires an invite code set in the backend configuration (`Registration:InviteCode`), and registration is closed while none is set
* Admin routes (require the Admin role, map 1:1 to the Admin steps in Application flow): `/admin` (competition list) → `/admin/competitions/new` / `/admin/competitions/[id]` (create/edit a competition; class list, where create bulk-creates the 5 sizes and picks a RuleSet; generate and publish each start list; prizes and rosettes) → `/admin/competitions/[id]/entries` (import from spreadsheet, with a folded-away explanation of the columns and a template to download from `frontend/public`, add one manually, list, strike, move, copy) → `/admin/competitions/[id]/print` (start lists, secretary forms, result lists) → `/admin/competitions/[id]/results/[classId]` (correct the results of a finished class) → `/admin/settings` (create, edit, delete, and reset the password of Secretary accounts)
* Secretary routes (require the Secretary role, map 1:1 to the Secretary steps in Application flow): `/secretary` (pick competition and class) → `/secretary/[classId]` (start the class by entering CourseLength/ReferenceTime, then the scoring screen itself: pick an entry, mark not-arrived, add/remove knockdown or refusal, disqualify, set time (or mark as completed in a Clear round), finish the class when done)
* Public routes (no login, map 1:1 to the Competitor steps in Application flow, plus `/guide`, the user guide for secretaries and admins, linked from the foot of the public pages and from the menu of a signed-in Admin or Secretary, where it opens in a new tab so that an open class is not left): `/` (today's competitions) → `/competitions` and `/competitions/[id]` (entries per class) → `/competitions/[id]/classes/[classId]` (entry list or start list) → `/results` and `/competitions/[id]/results` → `/competitions/[id]/results/[classId]` (results, polled every 15 seconds while the class is Started, so it updates live without a manual refresh)

![AgiPuls site map: routes grouped by role, with the two points where data crosses the login boundary](media/diagram-sitemap.png)

![Scoring flowchart, part 1 of 2: admin creates a competition, adds classes, imports entries, and generates and publishes the start list](media/diagram-code-flowchart-1-setup.png)

![Scoring flowchart, part 2 of 2: starting the class, the secretary's per-entry loop (including the automatic disqualification check), finishing the class, and the public results page](media/diagram-code-flowchart-2-scoring.png)

# Database structure {#database-structure}

All primary keys are UUIDs, generated by the application rather than auto-incrementing integers, so an Id is never guessable or tied to insertion order.

* **Organizer**(Id, Name, Email, PasswordHash, SecurityStamp) — the Organizer row is itself the admin login, not a separate "User" row with a role column. The security stamp is copied into its tokens, so a password reset ends the sessions that were signed in before it
* **Secretary**(Id, OrganizerId, Username, PasswordHash, SecurityStamp) — a subordinate account the Organizer creates, edits, deletes, and resets the password of; just a username, no Name/Email needed. Modeled as its own table rather than a role on Organizer so the schema already supports more than one Secretary per Organizer, which is useful later for seeing who entered which result. PasswordHash, never a plain-text password, produced by ASP.NET Core's `PasswordHasher<T>` (see Tech stack)
* **PasswordResetToken**(Id, OrganizerId, TokenHash, CreatedAt, ExpiresAt, UsedAt) — one emailed link for resetting an Organizer's password. The link holds the token itself, and only its SHA-256 hash is stored. It is replaced when a new link is asked for
* **Competition**(Id, OrganizerId, Name, Location, Date, ContactEmail) — ContactEmail is just a display field the admin fills in, shown on the public page so competitors have someone to ask; not tied to login or notifications in the 6-week MVP
* **RuleSet**(Id, Name, IsSystem, TimeFaultsEnabled, AllowNoTimeResults, RefusalCounts, MaxRefusalsBeforeDQ, RefusalPenaltyValue, CourseFaultPenaltyValue) — a configurable scoring rule rather than a hardcoded one: faults are computed from these values, and the placement endpoint reads whichever RuleSet a class uses instead of branching on a hardcoded mode. Seeded with four system rows: Clear round (RefusalCounts on, MaxRefusalsBeforeDQ \= 3, TimeFaultsEnabled off, AllowNoTimeResults on), No refusals (RefusalCounts off, time taken), 5 refusals (MaxRefusalsBeforeDQ \= 5), and Official rules (RefusalCounts on, MaxRefusalsBeforeDQ \= 3, both penalty values \= 5, time taken). The interface shows them in Swedish: "Clear round" (the term is the same in Swedish), "Vägringar räknas inte" (No refusals), "5 vägringar" (5 refusals) and "Officiella regler" (Official rules). Restored into the 6-week scope once AI-assisted development freed up enough time to build the real version instead of the hardcoded shortcut — see `architecture-decisions.en.md` for how it was simplified before that
* **Class**(Id, CompetitionId, RuleSetId, Type \[A/B/C\], Level \[Blåbär/Hoppklass/Agilityklass/Hallon/Annat\], CustomLevelName, SizeCategory \[XS/S/M/L/XL\], JudgeName, CourseLength, ReferenceTime, ReferenceTimeConfirmed, Status \[Draft/StartListPublished/Started/Finished\], PrizeRule/PrizeCount/PrizeClearOnly, RosetteRule/RosetteCount/RosetteClearOnly, EntriesVersion) — Type is a letter grade, Level is picked from presets (Annat lets the admin type a custom one, stored in CustomLevelName, empty for the other levels); RuleSet is picked when the class is created, defaulting to Official rules. JudgeName is a plain text field the admin fills in and the start list/public page display — no login, no roster to validate against, just a name, since different classes at the same competition can have different judges. CourseLength and ReferenceTime are entered by the secretary when the class starts, not by the admin when the class is created; ReferenceTime can still be adjusted after that, until the secretary confirms it (`ReferenceTimeConfirmed`). Once 5 runs are completed (not disqualified, not NotArrived) the secretary is warned that it is time to confirm it, and a class with time faults can't be finished before it is confirmed. A "class" the way an admin thinks about it (e.g. "Blåbär A") always spans all 5 sizes, so creating one is a single admin action that bulk-creates 5 Class rows at once — Blåbär A XS, Blåbär A S, Blåbär A M, Blåbär A L, Blåbär A XL — sharing the same Type/Level/RuleSet but each with its own entries, start list, CourseLength/ReferenceTime, and results, since different sizes run different course setups. One competition has many classes this way. Unique on (CompetitionId, Type, Level, CustomLevelName, SizeCategory), so the bulk-create can't silently produce a duplicate if it's accidentally run twice EntriesVersion is a concurrency token that changes whenever entries are added, struck, drawn or moved, so that saving a class loaded before that fails
* **Handler**(Id, Name, Email)
* **Dog**(Id, Name, Breed, DateOfBirth, HandlerId) — Handler and Dog are real tables from the start, not strings on Entry. Import and manual entry reuse the rows already entered in the same competition when they say the same, and never change them, since start lists and results show them. Nothing is matched across competitions
* **Entry**(Id, DogId, ClassId, StartNumber, RunningOrder, IsStruck). StartNumber is the entry's place in the start order, assigned when the start list is generated (or when a late entry is added after that). RunningOrder holds the order itself. Until the start list is published it is the start order, so the two are equal: moving an entry changes the order and the start numbers follow. Publishing locks the numbers. From then on RunningOrder is the order the dogs actually run in, which a move can still change. Unique on (ClassId, StartNumber). An entry is never deleted on its own, since the handler's email and the class are needed to refund the fee: it is struck instead, until the class is finished, and takes no part in the draw, placement or results. The one exception is a move to another class or size while the class is still a draft, which replaces the entry. A wrong size or class is corrected by moving or copying the entry
* **Result**(Id, EntryId, Refusals, CourseFaults, TimeSeconds *(nullable until the secretary sets it)*, IsDisqualified, IsCompleted, AttendanceStatus \[Present/NotArrived\], RowVersion) — a Result row is bulk-created for every Entry in a class (AttendanceStatus \= Present by default) the moment the secretary starts the class. TimeSeconds stays null until "set time" is pressed, rather than defaulting to 0, so an unscored run is never mistaken for a 0-second one. Refusals and CourseFaults (knockdowns) are separate counters because the official rules treat them differently when checking the disqualification threshold. An entry marked NotArrived is excluded from placement and never shown on the results list, but is never deleted, even once the class is finished — the record stays in the database (e.g. in case the handler later asks for a refund), it's just filtered out of what's displayed. RowVersion is a concurrency token so a secretary accidentally editing the same entry open in two tabs/devices gets a conflict instead of silently overwriting data. There is no rerun support in the 6-week MVP
* **ClassLock**(ClassId, SecretaryId, DeviceId, ExpiresAt) — keeps a class to one secretary device at a time. ClassId is the primary key, so there is at most one lock per class. The lock belongs to a device rather than an account (the same account on two devices counts as two), is renewed by a heartbeat, expires 90 seconds after the last one, and any Secretary account of the Organizer can take it over. The Admin is not held to it, since the Admin only corrects finished classes

An Organizer is itself the Admin account, and it can create one or more Secretary accounts under it — any of them can manage any competition that belongs to that Organizer, since an account is not tied to a single competition. Our own club's Organizer row and an initial Secretary row are seeded from configuration. Another club registers its own Organizer at `/register` with an invite code. The Admin creates, edits, deletes, and resets the password of Secretary accounts through the app itself.

Relationships: one Organizer has many Competitions and many Secretary accounts (the Organizer row is itself the Admin side, so there's no separate Admin table to relate); one RuleSet can be used by many Classes; one Competition has many Classes; one Handler has many Dogs; one Dog can have many Entries (in the same competition, since a Handler and Dog row is never shared between competitions); one Class has many Entries; one Entry has at most one Result; one Class has at most one ClassLock, which is deleted with it. A Competition or Class can be deleted once every entry in it is struck; an active entry blocks it. Deleting it removes the struck entries with their results, and the Handler and Dog rows that no other entry needs. The database never cascade-deletes a Handler or Dog from an Entry (those foreign keys are Restrict), so the API removes them explicitly.

Scoring reads whichever RuleSet the class uses: course faults (knockdowns) and refusals cost RuleSet.CourseFaultPenaltyValue/RefusalPenaltyValue each (course faults, 5 points by default), time faults are added on top whenever TimeFaultsEnabled and the run is slower than the class's ReferenceTime — time fault \= max(0, TimeSeconds − ReferenceTime), down to the hundredth of a second, so being 4.12 seconds over costs 4.12 points — and the entry's total is course faults \+ time faults, unless AllowNoTimeResults is set (Clear round), in which case only course faults count. A run is only ranked once it is completed (`Result.IsCompleted`): saving a time completes it, and clearing the time reopens it, while a rule set that takes no time (Clear round) uses an explicit "mark as completed" action instead. Ties on total are broken by the faster time (not under Clear round, where time is not taken), and runs that are still exactly equal share a placement. Disqualification is automatic: the moment a secretary's refusal button brings an entry's Refusals to RuleSet.MaxRefusalsBeforeDQ (3 for Official rules, 5 for 5 refusals, never for No refusals since RefusalCounts is off), Result.IsDisqualified is set, rather than relying on the secretary to notice and press the separate disqualify button themselves. While the count is at that limit the disqualification can't be removed: a refusal tapped by mistake is removed instead, which also clears the disqualification. All four system RuleSets are genuinely selectable when creating a class, not just Official rules — once the generic engine exists, exposing the other three costs nothing extra.

Each class also has a prize setting and a rosette setting: everyone who finished, everyone with a clear run, the top 3, the best 15 %, or a number, where the three that go by placement can be limited to clear runs. They are chosen when the start list is published or later, can be copied to the other classes of the same level, and are only awarded once the class is finished.

Several of the remaining simplifications above (no matching across competitions, no rerun support) have a fuller design already worked out; it's kept in a separate file, `architecture-decisions.en.md`, rather than in this plan, since it isn't part of the committed 6-week scope.

Planned for later, not part of the 6-week MVP, but worth keeping in mind for the schema:

* On Competition: a registration deadline (`RegistrationCloseDate`) and an `IsRegistrationOpen` flag, a `ContactName` and `ContactPhone` alongside the contact email already in the MVP, a `DefaultRuleSetId` so classes can inherit the competition's usual rules instead of picking one every time, and the ability to upload an invitation ("inbjudan") and a program ("PM") as attachments. Also noted but lower priority: a competition director's name (`DirectorName`), a per-class course designer's name (`CourseDesignerName`, alongside `JudgeName`), and a venue type (indoor/outdoor).
* Self-registration: a competition accepts entries only while it is open for registration (derived from the registration deadline) and its start list is not yet published — publishing a class's start list will need a precondition check that the competition is no longer open for registration.
* A future "competitor account" is a login layer on top of the `Handler` table that already exists — not a third staff role. `Organizer` (Admin) and `Secretary` are an Organizer's own staff accounts, scoped to that one Organizer; a competitor account belongs to a person who competes at many different organizers' competitions, matched to their existing `Handler` row by email. Self-registration itself should stay possible without an account (minimal data, in the spirit of GDPR); registering an account is an optional convenience layer that lets a competitor see their own dogs, entries, and results collected in one place, since the data (Handler, Dog, Entry) is already there regardless of whether they ever create a login.
* Privacy has three levels, not just account-or-not: registering an account is the consent to be shown with a full name indefinitely. A plain no-account entry is the default and has no such consent, so one week after the competition a scheduled background job scrubs that Handler's name down to initials and deletes its email, while leaving the Entry/Result in place so the results list stays complete for other competitors — this needs an actual background job later (e.g. a scheduled hosted service), not just a read-time display rule, since it is a real deletion. On top of that, self-registration should offer an explicit "anonymous" checkbox: checking it shows only the dog's name and the handler's first initial publicly from the moment of registration, rather than waiting a week for the scrub — for someone who wants that from the start, not as a fallback. None of this applies to the 6-week MVP's own entries, which all come from the admin's spreadsheet import, not self-registration.
* Payment is more than a flat per-entry price: our club's pricing is a quantity discount per handler per competition — 1 start 70 kr, 2 starts 130 kr, 3 starts 180 kr — not Price × number of entries, so whatever's built needs to compute a handler's total based on how many Entries they have across the whole competition, not price each Entry independently. Price can also vary per Class (confirmed from a real competition listing), so the base price lives on Class, not Competition, with the quantity discount applied on top per handler. A self-registered entry should not be confirmed (shown on the start list, counted as a real entry) until payment is confirmed — so an Entry needs a Pending/Confirmed-style status separate from its scoring state, and a `Payment` record (amount, provider reference, paid-at) likely per handler-per-competition rather than per entry, given the discount is calculated across all of a handler's entries together.

The ER diagram of the database schema is kept as text, so that it can be updated together with the model: see [er-diagram.md](er-diagram.md).

# User stories x 3 {#user-stories-x-3}

Describe three different users and their journey through the project. Below, the personas map directly to the three roles the system supports.

## Persona 1: Admin {#persona-1:-experienced-user-(just-an-example)}

Anna, 42, arranges unofficial agility competitions for her local club a few times a year. Alongside her regular job, she spends several evenings before each competition building the entry list and start list in Excel, then printing them out for the secretaries on the day. On competition day she wants a quick way to set up the competition's classes and starting order and import the entry list, so the secretaries can just log in with their own account and see everything themselves instead of her having to hand anyone a printout. After the competition, she wants to be able to show clear, written-up results without manually tallying anything from paper.

## Persona 2: Secretary {#persona-2:-some-other-user-type}

Johan, 35, works as a secretary at unofficial competitions on weekends, logging in with his own account separate from the organizer's. He starts each class by entering its course length and reference time, then works through the entries one by one — a quick tap for a refusal or a knockdown, setting the time, marking a no-show, disqualifying when needed — fast enough to keep up with the pace of the competition. He's doing this on a tablet, not a laptop, so he wants large, touch-friendly buttons rather than small click targets, because a slow or fiddly tool is worse than paper if it holds up the competition.

## Persona 3: Competitor {#persona-3}

Maria, 29, competes with her dog in unofficial competitions roughly once a month, and also comes to watch friends compete when she isn't entered herself. Before a competition she wants to see the entry list and her starting time in advance instead of finding out on-site. During and after the competition she wants to check her own and others' results without having to track down the admin afterward to ask how it went.

*(Names/ages are illustrative, built from our planning discussion, not real people.)*

# Accessibility {#accessibility}

Since the public results pages are intended to be used by competitors with a wide range of devices, ages, and abilities — including on-site use via mobile phones, sometimes outdoors in bright sunlight — accessibility is considered continuously during normal development rather than as one dedicated block at the end: most of the points below are cheap to do correctly the first time a form or page is built, and expensive to retrofit.

It's worth being precise about how much weight this carries for AgiPuls specifically. The EU's Web Accessibility Directive (2016/2102) targets public-sector bodies, and the Accessibility Act (2019/882) exempts micro-enterprises providing services — a free club tool for unofficial competitions almost certainly isn't legally in scope the way a municipal or government website is. The ambition level here is set accordingly: the structural practices below (semantic HTML, labels, keyboard operability, color contrast) are followed because they cost nothing extra when built in from the start, not because the law requires it of this product. A dedicated screen-reader testing session is not committed to as a result (see Test plan) — it's a "do it if time allows" rather than a planned deliverable, which is a proportionality call rather than an oversight.

Concretely, in line with the EU Accessibility Act (2025):

* Color is never the only way information is conveyed. A disqualified entry is shown with both a text label and color, not color alone — not-arrived entries don't need this, since they're removed once the class is finished rather than shown in the results at all.
* All interactive elements (result entry forms, competition/class setup, filters on the public results page) are fully operable by keyboard, with visible focus states, for admins working at a desktop — this is separate from the secretary's result-entry screen, which is designed touch-first for tablet use rather than for a keyboard.
* Since the secretary's buttons are touch targets on a tablet, not mouse clicks, they follow the WCAG target-size guidance (at least 44×44px, with spacing between adjacent buttons) rather than being sized like a desktop button — this matters for accuracy under time pressure as much as for accessibility.
* The UI is in Swedish throughout, matching the actual audience, and the page declares `lang="sv"` so screen readers pronounce it correctly instead of defaulting to English pronunciation.
* Color contrast across text and UI elements follows WCAG AA minimums, checked explicitly for the public results pages, which are the part of the system used by the widest range of people.
* Semantic HTML and correct heading/landmark structure are used throughout, especially on the public results pages, so screen reader users can navigate the results list as easily as a sighted user scanning it visually.
* Forms used for result entry — the highest-stakes input in the system — use clear labels and inline error messages tied to their field, and do not rely on placeholder text as the only label.

* [https://www.a11yproject.com/checklist/](https://www.a11yproject.com/checklist/)
* [https://www.vaimo.com/blog/the-european-accessibility-act-2025-what-businesses-need-to-do/](https://www.vaimo.com/blog/the-european-accessibility-act-2025-what-businesses-need-to-do/)
* [https://en.wikipedia.org/wiki/European_Accessibility_Act](https://en.wikipedia.org/wiki/European_Accessibility_Act)

# Test plan {#test-plan}

Testing happens continuously through the project rather than only at the end, split across the three sprints:

**After sprint 1** (data model, auth, spreadsheet import): I will run the import feature against a real, previously used start-list spreadsheet from one of our club's own competitions, and manually verify that every entry (dog, handler, class, start number) is created correctly. This is a concrete regression check I can repeat whenever the import logic changes.

**After sprint 2** (result entry and scoring logic): before any real person touches it, I will write automated unit tests for the placement/scoring logic specifically and check its output against a manual calculation for a handful of realistic runs (faults, time, disqualifications), since correct placement calculation is the single most rule-sensitive part of the project and this logic is likely to be adjusted as edge cases are discovered. The specific edge cases worth a named test, not just general coverage: an entry's third refusal disqualifies it automatically under Official rules (fifth under 5 refusals, never under No refusals); a run exactly at the reference time gets no time fault while one a tenth of a second over does; an entry still marked NotArrived stays in the database and is still excluded from the results list after the class is finished, rather than reappearing once results are locked; and two requests editing the same entry at once produce a RowVersion conflict on the second one instead of silently overwriting the first. Once those pass, a real secretary tries the result entry UI live during an ordinary training session, on the actual tablet it's meant to be used on, with realistic data — the result compared against what actually happened, since this is the first time the touch-first design gets checked under real conditions rather than in theory.

**After sprint 3** (live updates, accessibility, deployment): a second, final round of testing with real people, covering the full flow end to end — (1) can an admin set up a competition and classes without help, (2) can a secretary keep up with entering results during a run of competitors, now with the live-updating public results page open alongside so any lag or glitch in the polling is obvious, (3) can a competitor find their own result on the public page without assistance. Alongside that, I will do a keyboard-only pass through the admin interface and the public results pages (not the secretary screen, which is touch-first by design) and check color contrast, since those are cheap to verify and catch real problems. A screen-reader check is not planned as a committed step — this product isn't in the EU Accessibility Act's mandatory scope the way a public-sector site would be (see Accessibility section) — but I'll do a quick pass with one if time allows after everything else above is done. I will also confirm that the deployed frontend can actually reach the deployed backend on `agipuls.se`, not just on localhost, since the routing between them only gets exercised for real there.

Having two real-world test rounds instead of one, after sprint 2 and after sprint 3, was restored once AI-assisted development freed up enough time to act on what the first round finds before the degree project ends, rather than only ever finding out once, too late to fix it.

# Tech stack {#tech-stack}

We chose ASP.NET Core (C\#) for the backend because the education's specialization is .NET, and it lets the project demonstrate that specialization directly rather than only through frontend work. Next.js/TypeScript on the frontend keeps the JavaScript/React skills from the program in play on the other side of the same project, and PostgreSQL was chosen as a solid, free relational database well supported by both.

* **Programming languages/frameworks:** ASP.NET Core Web API (C\#) backend; Next.js (TypeScript, React) frontend; ClosedXML for reading the import spreadsheet (MIT-licensed, no commercial-use licensing question to worry about, unlike EPPlus); SWR on the frontend for data fetching, including the public results page's periodic refetch while a class is Started — simpler than hand-rolling `fetch` \+ `setInterval` and cheap to add now that AI-assisted scaffolding makes wiring up a library fast. `refreshInterval` starts at 15 seconds, a starting point to tune once the page is actually running rather than a fixed decision now
* **AI-assisted development:** Claude Code, used throughout for scaffolding, CRUD, migrations, and boilerplate (the categories of task re-estimated in Activity and time plan). Per explicit clarification from the course instructor, AI use is not capped at all — "if you want to do everything with AI, I see no obstacle to that" — as long as the curriculum's own learning goals are still met. In practice that means all generated code is still read, understood, and able to be explained, not merged blindly: the goal isn't minimizing AI use for its own sake, it's making sure the degree project still demonstrates the competencies it's meant to prove
* **Database:** PostgreSQL, accessed via Entity Framework Core (Npgsql provider)
* **Authentication:** since the lightweight JWT issuer skips full ASP.NET Identity, passwords still need to be hashed, not stored in plain text or compared directly — ASP.NET Core's built-in `PasswordHasher<T>` covers this without pulling in the rest of Identity. Both `Organizer` and `Secretary` store a PasswordHash, not a Password
* **Testing:** xUnit for backend unit tests (placement/scoring logic in particular); two rounds of manual testing with real admins/secretaries, after sprint 2 and after sprint 3
* **Code quality:** SonarQube, run via the free Community Edition (self-hosted) or SonarCloud's free tier rather than the paid edition used during my internship — whichever features that gets me is the bar, not a promise to match the full commercial toolset. Goal: pass the default Quality Gate (no new bugs, no new vulnerabilities, Code Smells rating A) with at least 80% test coverage. The scanner is run manually/locally before commits, not wired into a CI pipeline, consistent with CI/CD being deferred for the 6-week MVP
* **Deployment tools and pipelines:** a VPS running Docker Compose behind a shared Caddy (HTTPS) at `agipuls.se`, with Neon for managed PostgreSQL. A GitHub Actions workflow runs the backend tests and the frontend tests and build on every push, and deploys over SSH when a version tag on main is pushed and they pass (see `deploy/README.md`). Render and Vercel were used during development and have been removed. A staging environment is deferred, see `architecture-decisions.en.md`
* **Configuration setups for development:** standard .NET \+ Next.js project setup, no non-standard build tooling; default linting only — ESLint via `create-next-app` on the frontend, the built-in Roslyn analyzers on the backend, no custom rule sets
* **Graphics:** logo and color palette generated with ChatGPT (image model) and refined manually; icon library pending *(e.g. Lucide or Heroicons)*. Brand tokens:
  * Dark navy `#0B1934` — header, navigation, headings
  * Purple `#641A78` — accent: buttons, links, active state (used sparingly, e.g. "Anmäl dig", results)
  * White `#FFFFFF` — cards, forms, content surfaces
  * Light lavender-grey `#F5F3F8` — page background
  * Headings: Nunito (ExtraBold 800, rounded terminals to match the logo's dog/jump illustration); body/tables/forms: Inter (Regular–Medium)
  * Contrast verified (WCAG): navy/white 17.5:1, navy/lavender 15.8:1, purple/white 10.7:1, purple/lavender 9.7:1, white-on-purple (buttons) 10.7:1 — all combinations used pass AAA (≥7:1), well above the AA minimum (4.5:1). Navy text directly on the purple background (1.6:1) fails and is avoided by design.
* **Accessibility checks:** manual keyboard-only pass on the admin and public pages, a touch-target check on an actual tablet for the secretary screen, and a WCAG AA contrast check (see Test plan above); a screen-reader pass is best-effort only, not a committed deliverable
* **Documentation:** a README per repo (backend and frontend) covering setup, environment variables, and how to run it locally; code comments only where non-obvious; this planning document kept up to date as the single source of truth; a short Swedish user guide for secretaries and admins, a printable page in the app at `/guide` (issue #130), instead of a separate manual; it uses the names of the buttons on screen, so it is updated together with them

# References {#references}

This is a rework of an existing system: AgilityComp, a competition system I built myself as a side project outside of school, already used at real unofficial competitions at our club. The screenshots below show that existing system for context, not a feature checklist AgiPuls is expected to match — the 6-week scope is a deliberately smaller, cleaner subset (see Purpose and Goal), not a complete replacement of everything AgilityComp does. *AgilityComp will be decommissioned once AgiPuls replaces it, and its repository isn't public, so screenshots of its interface need to be captured now, before that happens — not left as a "to add later" placeholder — if there's going to be anything to compare against once this document is finalized. Save them under `docs/design/agilitycomp-screenshots/` and reference the actual filenames here once they're in the repo, rather than leaving this as a reminder note.* Tools and sources used while planning:

* [https://www.a11yproject.com/checklist/](https://www.a11yproject.com/checklist/) — accessibility checklist
* [https://en.wikipedia.org/wiki/European_Accessibility_Act](https://en.wikipedia.org/wiki/European_Accessibility_Act)
* Entity Framework Core documentation — data access
* ClosedXML documentation — spreadsheet import
* Logo and brand color/font palette for AgiPuls were generated with the help of ChatGPT (OpenAI) as an AI image/design tool, then reviewed and adopted manually; see `docs/media/agipuls-logo.webp`
* Claude Code (Anthropic) was used throughout planning — breaking down the project, working through the data model and scoring rules, and re-estimating story points for AI-assisted development — and is the AI tool used during development itself (see Tech stack); every generated or AI-assisted decision in this document and in the code is one I've reviewed and can explain, not one taken on faith
