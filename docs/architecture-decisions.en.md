# Architecture decisions and future improvements

This document preserves design decisions and features we discussed and actually specified during planning, but which were cut from the 6-week MVP (see `project-description.md`) to make the scope fit. None of this is forgotten — it has deliberately been moved here so it can be picked up again after the thesis project, or if time allows during the project.

Update: since AI-assisted development was approved for the course and freed up time, six points from here have actually been brought back into the MVP (see the totals section in `project-description.md`): the **RuleSet table**, **two separate test rounds**, **live-updated results**, **manually add entry**, **admin changes the secretariat's password**, and a **lightweight CI workflow** (tests-on-push via GitHub Actions, plus Render/Vercel's own git-based auto-deploy — not a custom pipeline). They have been removed from the lists below since they are no longer deferred — the rest of the document still reflects what is actually scoped out.

## EntryEvent — undoable event log

**EntryEvent**(Id, EntryId, Type \[AddRefusal/RemoveRefusal/AddKnockdown/RemoveKnockdown/SetDisqualified/...\], CreatedAt, IsUndone)

Every button press in the secretariat's results view would create a row here instead of just updating a counter directly. Undo sets `IsUndone \= true` instead of deleting the row, which gives a complete, inspectable history — useful if a protest comes in afterwards and someone needs to see exactly what happened and when. The MVP gets by with just `RowVersion` to detect concurrent edits, without the full history.

## Start list spread rule

When generating the start list: if the same handler has more than one dog in the same class, spread their runs at least 10 slots apart (or as far as possible if the class is smaller), so no one has to run with two dogs back to back.

**Implemented in sprint 2.2 (issue #70).** Handlers are told apart by email (by name if there is none), so a family sharing an email counts as one handler. Late entries are still placed last, and manual moves are not checked against the rule. Small classes leave little to chance: with 8 runs, a handler with two dogs always gets the first and the last.

## Drag-and-drop of running order (RunningOrder)

**Implemented in sprint 2.2 (issue #64).** A separate `RunningOrder` field on `Entry`, distinct from `StartNumber`. Until the start list is published `RunningOrder` holds the start order: moving an entry changes that order and the start numbers follow (issue #182). Publishing locks the numbers. From then on `RunningOrder` is the order the dogs run in, and moving an entry changes only that, never the start number. An entry added after the draw is placed last, and a move doesn't affect results or placements. The lists on screen follow the running order. The printed lists are sorted by start number instead (issue #73).

The work is split by who knows what and when:

* **Admin (competition leader), from the draw until the class starts.** Changes the competition leader hears about in advance.
* **Secretary, while the class is started.** Only what happens on the day. A dog that has completed its run cannot be moved, and nothing can be placed before one, so the list never shows a dog as still to run when it already has a result. A dog that was skipped can still be moved past the ones that have run. A disqualified dog cannot be moved either, but it sets no limit for the others, since it can be disqualified before the dogs ahead of it have run; if the disqualification is removed it can be moved again.
* **Classes that haven't been drawn, and finished classes,** cannot be reordered.

Both screens use one sortable list (dnd-kit). It is dragged by a handle, so scrolling with a finger doesn't move anything, and it works with a mouse, with touch and with the keyboard; each row also has move up and move down buttons. Not every club has a tablet, so the desktop mouse case matters as much as touch.

The move endpoints renumber `RunningOrder` 1..n for the class, and change `Class.EntriesVersion` so that a move that races with a publish, a start, a finish, a late entry or another move fails with 409 instead of leaving duplicate positions. Before publishing the start numbers are rewritten too, in two saves inside a transaction, since a swap can't be saved in one step under the unique index on `(ClassId, StartNumber)`. There is no unique index on `RunningOrder`, since renumbering changes several rows at once.

One known gap: the rule that nothing can be placed before a completed dog is checked when the move is loaded, not guarded by a concurrency token. Completing a result deliberately doesn't change the class (it would make two results saved at the same moment conflict), so a dog completed in the milliseconds between a move's load and its save can end up behind a dog that is still to run. Only the order is affected, never results or placements.

## Secretariat's printed form

**Implemented in sprint 2.2 (issue #73).** A paper backup for the competition day in case the technology breaks down: each class listed with empty cells for refusals, course faults, time and status, and with room for the course length and reference time. It was first cut because the whole point of AgiPuls is to avoid the paper process.

Papers for a competition are usually printed in one go, so printing is done from the competition, not from each class: all start lists, all secretary forms or both, one class per page. This replaces the earlier print page for a single class. Only published classes are included, and the page names the unpublished ones that are left out.

Both kinds of list are sorted by start number, which makes a dog quick to find on paper. The paper therefore doesn't show that a dog has been moved in the running order.

## Printed result lists

**Implemented in sprint 2.2 (issue #74).** Result lists are printed from the same page as the other lists, not from the public results page, so that the admin can pick the finished classes and say how many get a prize and a rosette. Only finished classes are offered. Picking result lists unticks the start lists and secretary forms, unless the admin has ticked those by hand. A shared last place gets the award too.

**Extended in issue #96.** Who gets a prize and who gets a rosette is no longer typed at print time. It is chosen per class when the start list is published, or declined there and set later, and saved on the class. A setting is one of five rules: everyone who finished, everyone with a clear run, the top 3, the best 15 % (of the dogs that ran, rounded up), or a number (0 to 1000). The three rules that go by placement can also be limited to clear runs ("Bara felfria").

The backend works out who gets what (`AwardCalculator`) and only gives awards once the class is finished; the result list marks them from that. Changing a setting of a finished class needs an explicit acknowledgement, since it changes who gets what on the printed result list.

When the admin saves a rule that can be copied (anything but declining or a count, which belongs to one class), they are asked whether it should also apply to the other classes of the same level in the competition, whatever their type and size (e.g. every Blåbär class but no Hallon class). Copying replaces whatever rule those classes had. Finished classes are never changed, and a rule the class already had is not copied again.

## Import with matching (find-or-create) against Handler/Dog

**Partly implemented in sprint 2.2 (issue #72): within one competition.** The MVP created a new `Handler` and `Dog` row for every imported row. Import and manual add now reuse the rows already entered in the same competition. Two registrations are the same dog when the handler's email and name and the dog's name match, ignoring casing and extra spaces; the handler's name is part of it because a family often shares one email. A row is never changed, since it is what start lists and results show: it is reused only when it says the same as the new registration, and otherwise a new row is created. A blank breed, a year-only date of birth in the right year and a name or breed written all in lowercase count as saying the same, but only in the new registration: a stored row with a blank breed or a lowercase name is not reused by a fuller one.

**Known limitation:** a dog is only recognised as already in a class when the email, handler name and dog name all match. If the same person registers again with another email address or another spelling of their name, the dog is entered twice and nothing is reported as skipped, so the organizer needs to check the entry list for this.

**Deferred: matching across competitions.** Nothing is read or reused from other competitions, so the same pair gets new rows in each one. Reuse across competitions becomes worthwhile when participants can save their own details in the system, and is still a prerequisite for a participant account to show "all my entries" without duplicates.

## Full CI/CD pipeline

The MVP has a lightweight version: tests-on-push via GitHub Actions, and a deploy job that sends a version-tagged commit on main to the VPS once the backend tests, the frontend tests and build and the end-to-end tests have passed. The full version would also have a staging environment to deploy to before production — not needed for a one-club tool with a single developer.

## Self-hosted VPS deployment (agipuls.se) — no longer deferred

This was first deferred past the 6-week MVP, because a VPS would need a reverse proxy, TLS certificates, process supervision and deploy automation that Render and Vercel provide for free. It was brought into the MVP once the same server already ran another of the student's projects with a shared Caddy (HTTPS) and a working Docker Compose and GitHub Actions setup that AgiPuls can reuse. The database stays on Neon. Render and Vercel were used during development and have been removed. See `deploy/README.md`.

## Email through the server's own relay — no longer deferred (#101)

The system sent no email, and an organizer who forgot the password was locked out. The HostUp VPS has an outgoing relay, `relay.hostup.se`, included with 15,000 emails a month for the account. It takes plain SMTP on port 587 with TLS and needs no user name or password, but only sends for a domain with the `_hostup` TXT record and `include:spf.hostup.se` in its SPF record. There is no HTTP API for it. A separate email provider was not needed for one email type. The only email is the password reset link, sent to an organizer. Notifications to competitors stay deferred. See `deploy/README.md` for the setup.

## Second round of cuts (117 SP → 92 SP → 75 SP)

These were cut in a second round, after the first round (above) still left the plan too big for 6 weeks:

* **`IsWithdrawn`/`OutsideCompetition` flags on Entry.** The MVP handles a handler withdrawing, or a dog running outside the competition, by having the admin edit or delete the entry directly, instead of dedicated status flags.
* **Full ASP.NET Identity.** The MVP uses a simpler, custom JWT issuer for the same two roles (Admin/Secretary) instead of the whole ASP.NET Identity framework. The two separate accounts are unchanged — only the implementation under the hood is simpler.
* **Error handling on import.** The MVP assumes clean data from the Excel file and doesn't handle broken/incomplete rows specially. **Since implemented:** a row that can't be imported is skipped and listed with its reason, and the rest of the file is imported.
* **Dedicated accessibility week.** Accessibility (semantic HTML, labels, contrast, keyboard) is instead woven in continuously during development, with a smaller targeted check of screen readers/contrast in sprint 3 rather than its own big effort.
* **Separate regression testing.** Merged with the production deploy into a single effort.

## Features discovered via screenshot comparison, not planned for the MVP

* **"Now on course" / "Next"** on the public results page — shows who is running right now and who is next in line. Intended for AgiPuls further down the line, not in the 6 weeks.
* **Keyboard shortcuts** for results entry (V/R/T/D/arrow keys) exist in AgilityComp, but are lower priority for AgiPuls since competitions are mostly run on tablet/touch, not keyboard.

## Third round of cuts (51 SP → 50 SP)

* **Rerun.** The MVP does not support marking a run for a rerun. `Result` thus drops `IsRerun`, and `OriginalRefusals`/`OriginalKnockdowns` (which only existed to preserve the values before a rerun) are not needed either. If a situation arises that in reality would have required a rerun, the secretariat handles it manually outside the system during the MVP period.

## Remove a single size variant from a class

When editing a class group (sprint 1, "create a class + edit"), the admin can currently only change the RuleSet, judge, and custom level name shared by all five `SizeCategory` rows created together — not remove one of the five if, say, no XS entries are expected for a given level. Deferred because deleting a `Class` row cascades (`Entry` → `Class` is `OnDelete(DeleteBehavior.Cascade)`) and would silently drop any entries already registered in that size; a safe version needs its own precondition check (block the delete, or ask for confirmation, when entries exist) rather than being folded into the edit form as a quick addition.

## Offline queue for the result screen

If the connection drops while scoring, the result screen shows that it is gone (and when it is back), and a save that gets no answer is reported as unconfirmed. Nothing is queued or retried automatically, and nothing is stored on the device. Refusal and course-fault counters are sent as relative `+1`/`-1` changes, so a request whose answer was lost cannot safely be sent again (it could count twice); a queue would need idempotent requests, storage that survives a reload, and a way to settle changes against a class whose lock has moved to another device. The printed secretary forms are the fallback during an outage. A typed time stays in its field and the screen asks before it is left.

## Other items moved to this document earlier (see also project-description.md's own "Planned for later" sections)

These are already documented directly in `project-description.md` under their respective sections, but are mentioned here for context:

* The competition's entry deadline, contact person/email, uploading invitation/program, `DefaultRuleSetId` on Competition.
* Self-registration, with open/closed logic tied to the entry deadline.
* Participant account (login on top of `Handler`), with management of own dogs, past/upcoming entries, changing password.
* The privacy rule: account \= consent to being shown permanently. The other half is built: every handler is reduced to initials, and their email deleted, 10 days after the competition (decided 2026-12-21 instead of one week, see [personal-data.md](personal-data.md)).
* Payment: `PricePerEntry` on Competition, a `Payment` table per entry, entry is not confirmed until payment is complete.
