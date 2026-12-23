# UX analysis

Issue: #124. Analysed version: `5df69f2`. Date: 2026-12-21.

Consistency, layout, wording and print are covered by the [UI analysis](ui-analysis.md) (#123).

## Method

The main tasks of the three kinds of users were walked through in the running application (backend, database and
`next dev`) with test data: a competition with two classes and 27 imported entries. Findings from the code review
and from an external review made with Lovable, an AI tool, are included.

The walkthrough was carried out with Claude Code, an AI assistant.

## Limits

**No real users were observed.** The issue asks for that preferably, and it can be done in the second round of
testing (#21). The findings below are therefore about what the system allows and shows, not about where real
users hesitate.

Screen sizes were emulated in a Chromium browser. No real phone or tablet was used, and nothing was tried outdoors.

## Walkthrough

| User | Task | Width | Outcome |
|---|---|---|---|
| Admin | Log in, create a competition and two classes | 768 px | Completed. The default rule set was wrong (#169). |
| Admin | Import entries from a spreadsheet, including four bad rows | 768 px | Completed. 27 entries added, each skipped row explained. |
| Admin | Draw and publish start lists | 768 px | Completed. An empty class could be published (#173). |
| Secretary | Start a class and score runs: time, faults, refusals, disqualification, not arrived, correction | 768 px | Completed. A mistyped time was accepted (#170), and a timed run could be marked not arrived (#171). |
| Secretary | Finish the class with four dogs without a result | 768 px | Completed. The four are not in the result list (#177). |
| Competitor | Find a start position and a result, logged out | 375 px | Completed. No search for one's own dog (#155). |

## What works well

- Time with a decimal comma, saved with Enter, moves on to the next dog and offers a way back.
- Starting and finishing a class ask for confirmation and say what cannot be undone.
- A disqualification can be removed, and a saved time can be corrected.
- The chosen competition is kept when the secretary goes back to the class list.
- The import explains why each skipped row was skipped.

## Findings

### Must fix

| Finding | User | Issue |
|---|---|---|
| A new class preselects "5 refusals" instead of Official rules, so a dog is disqualified after five refusals | Admin | #169 |
| A time typed without the decimal comma is saved and published without any question ("4532" became 4532,00 s) | Secretary | #170 |

### Should be changed

| Finding | User | Issue |
|---|---|---|
| A run with a saved time can be marked "Ej ankommen" with one tap, and loses its placement | Secretary | #171 |
| A third refusal disqualifies the dog, but the confirmation only says "Sparat" | Secretary | #172 |
| Dogs without a result disappear from the finished class's result list | Competitor | #177 |
| Empty classes can be published and fill the class lists | Admin, secretary, competitor | #173 |
| The status of each size is only seen by opening its start list | Admin | #144 |
| The number of entries per size is not shown | Admin | #148 |
| The only way to find an entry is to scroll | Admin | #150 |
| The result table starts below the first screen, and there is no way to find your own dog | Competitor | #155 |
| The spreadsheet import does not say which columns are needed, and has no template | Admin | #160 |

### Nice to have

| Finding | User | Issue |
|---|---|---|
| A corrected run gives no confirmation, the finish confirmation opens partly off screen, a disqualified dog can still be dragged, and the start form does not show who is in the class | Secretary | #172 |
| "Avsluta klassen" does not say how many runs are left | Secretary | #167 |
| "Publik vy" leaves an open class without asking | Secretary | #168 |
| After creating a competition the admin lands in the list | Admin | #174 |
| Each size is drawn and published by itself | Admin | #175 |
| Striking an entry asks first, although it can be undone | Admin | #156 |
| Picking a dog's date of birth in the date picker is slow | Admin | #165 |
| The public class list repeats the class name for every size | Competitor | #166 |
| Disqualified runs are rows of red text among the results | Competitor | #164 |
| The start page says only "Inga tävlingar idag." on most days | Competitor | #163 |

## Already tracked

An organizer who has forgotten their password could not get back in (#101). Fixed: "Glömt lösenord?" on the login page
emails a link for choosing a new one. A secretary still asks the admin, who resets it under settings.

## Not planned

| Suggestion | Why not |
|---|---|
| Split the competition list into upcoming and past | Decided not to |
| "Visa lösenord" on the login page | Decided not to |
| A "done" key on the tablet keyboard in the time field | Decided not to. Enter already saves. |
| Rename "Spara tid" to "Spara och nästa" | The app only moves on when the save finishes a run, and the same button corrects results |
| Merge "Tävlingar" and "Resultat" | Larger change to the navigation than the findings justify |
| Add an icon library | Not needed for any finding |
