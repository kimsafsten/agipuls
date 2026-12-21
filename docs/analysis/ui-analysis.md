# UI analysis

Issue: #123. Analysed version: `5df69f2`. Date: 2026-12-21.

How easy the system is to use for each kind of user is covered by the [UX analysis](ux-analysis.md) (#124).
Contrast, keyboard use and touch targets were covered by #20.

## Method

1. A review of the frontend code.
2. An external review made with Lovable, an AI tool, with suggested patches.
3. A walkthrough of the running application (backend, database and `next dev`) with test data, at 768 x 1024,
   375 x 812 and desktop width.
4. The start, secretary and result lists printed to A4 PDF with headless Edge.

The reviews and the walkthrough were carried out with Claude Code, an AI assistant.

## Limits

- Screen sizes were emulated in a Chromium browser. No real phone or tablet was used.
- The printed lists were checked as PDF, not on paper.
- Not every page was opened at every width. Registering an organizer account, editing and deleting, moving and
  copying entries, prizes and rosettes, and correcting a finished class were read in the code but not walked
  through.

## What works well

- Colours and typefaces match the brand in `docs/project-description.md`.
- The admin's competition and entry pages have no horizontal scrolling on a phone.
- On paper, each list starts on its own page and has a clear heading. Long dog names wrap without breaking the table.
- Forms answer in Swedish, next to the field that is wrong.
- The import says how many entries were added, and why each skipped row was skipped.

## Findings

### Must fix

None in this analysis. The UX analysis has two.

### Should be changed

| Finding | Where | Issue |
|---|---|---|
| Delete icons are small and next to the control that opens a start list, and several filled buttons compete | Admin, competition | #147 |
| Only the name of a competition is a link, not the row | Admin, competitions | #143 |
| The same class is written as "A · Blåbär" and "Blåbär A S" | Admin, secretary | #153 |
| The rule sets have English names in a Swedish interface | Admin | #154 |
| The menu says "Välj klass" and the page heading "Välj tävling", and class status is plain text | Secretary | #152 |
| Every size row says "Startlista", whatever it contains | Admin, competition | #149 |
| Why the start list cannot be published is only in a tooltip | Admin, competition | #145 |
| Why an entry cannot be struck or moved is only in a tooltip | Admin, entries | #176 |
| Button, field, card and notice styles are copied between files, and many controls lack a visible focus style | All | #158 |
| The time field is small, the buttons that end a run sit right under "Spara tid", and names wrap badly | Secretary, tablet | #151 |
| "1 anmälda", and the button "Startlistor" opens a page called "Anmälda per klass" | Public | #178 |

### Nice to have

| Finding | Where | Issue |
|---|---|---|
| Dates are shown as `2026-12-21`, without weekday | All | #142 |
| Headings use the full width while lists stop halfway | Desktop | #146 |
| Loading and errors are plain text, with no way to try again | All | #159 |
| The browser's `confirm()` dialogs differ from the app's own confirmations | Admin | #157 |
| "Ny klass" and "Lägg till anmälan" have no cancel button | Admin | #161 |
| Prize and rosette choices come before the dogs in a draft start list | Admin, competition | #162 |
| A competition without classes shows only a line, with no text | Admin, competition | #174 |
| The printed lists have no date, classes cannot be chosen, and known course values are left blank | Print | #179 |
| After a class is finished, the disabled controls and the old "Sparat" line remain | Secretary | #172 |
