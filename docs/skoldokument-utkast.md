# Draft text — school planning document

Draft for the sections: Purpose, Target audience, Personas (user stories), Accessibility, Test plan.
Written in English per the template's requirement. Copy/paste into the Google Doc and adjust tone/details as needed — these are drafts based on our planning conversation, not final copy.

## Purpose

I am part of a club that regularly arranges unofficial agility competitions, and I compete in them myself. Today, the entire process — registration, start lists, and results — is handled on paper. This means there is no way for competitors, organizers, or spectators to access entry lists before a competition, or to look back at results afterward, unless someone manually compiles and shares them. Mistakes in manual scoring and lost paper slips are common, and comparing results between judges or competitions is effectively impossible.

This project addresses a problem I experience firsthand, both as an organizer and as a competitor: unofficial agility competitions in Sweden have no shared digital tool for competition administration, judging, and results, despite this being a fairly well-defined, repeatable set of tasks — create a competition, register entries, record faults/time per run, calculate placements, and publish results.

The value this project brings is straightforward: it replaces paper-based, one-off record keeping with a digital system that lets organizers set up a competition and its classes in advance, lets judges or secretaries record results quickly and consistently during the event, and lets competitors and spectators see entry lists and results — both live during the day and afterward — without depending on someone manually writing up and distributing a paper list.

## Target audience

The target audience is the Swedish unofficial agility scene (Sw. *inofficiella agilitytävlingar*): local clubs and informal organizing groups that run competitions outside the official Swedish Kennel Club (SKK) system, together with the competitors (handler + dog) and judges/secretaries who take part.

Three groups within this audience have a direct stake in the system:

- **Organizers**, who need to plan a competition (classes, schedule, entries) without relying entirely on paper lists.
- **Judges/secretaries**, who need a fast, reliable way to record each run's result during the competition.
- **Competitors and spectators**, who want to see entry lists in advance and results during/after the competition, instead of waiting for someone to write them up by hand.

These groups are interested because the current paper-based process creates friction for everyone involved: organizers redo administrative work for every event, judges have no backup if a paper sheet is lost or misread, and competitors and spectators have no way to check information themselves. Since unofficial competitions are run frequently — multiple times per season per club — by volunteers with limited time, a tool that removes repetitive manual work has a direct, concrete benefit for this audience specifically.

## User stories / Personas

### Persona 1: Organizer

Anna, 42, arranges unofficial agility competitions for her local club a few times a year. Alongside her regular job, she spends several evenings before each competition writing out start lists by hand and copying them onto paper sheets for the judges. On competition day she wants a quick way to set up the competition's classes and starting order, and to hand the judges something they can use directly instead of a hand-written sheet. After the competition, she wants to be able to show clear, written-up results without manually tallying anything from paper.

### Persona 2: Judge/Secretary

Johan, 35, judges and secretaries at unofficial competitions on weekends. During a competition he needs to record faults, time, and status (pass / disqualified / did not start) for each run quickly enough to keep up with the pace of the competition — often outdoors, and sometimes without reliable connectivity. He wants an interface that is fast to use with minimal taps/clicks per entry, because a slow or fiddly tool is worse than paper if it holds up the competition.

### Persona 3: Competitor/Spectator

Maria, 29, competes with her dog in unofficial competitions roughly once a month, and also comes to watch friends compete when she isn't entered herself. Before a competition she wants to see the entry list and her starting time in advance instead of finding out on-site. During and after the competition she wants to check her own and others' results without having to track down the organizer afterward to ask how it went.

*(Adjust names/ages/details freely — these are illustrative, built from our planning discussion, not real people.)*

## Accessibility

Since the public results pages are intended to be used by competitors and spectators with a wide range of devices, ages, and abilities — including live, on-site use via mobile phones, sometimes outdoors in bright sunlight — accessibility is considered from the start rather than retrofitted at the end.

Concretely, in line with the EU Accessibility Act (2025):

- Color is never the only way information is conveyed. Result statuses (e.g. OK / Disqualified / Did not start) are shown with both text labels and color, not color alone.
- All interactive elements (result entry forms, competition/class setup, filters on the public results page) are fully operable by keyboard, with visible focus states, since judges or organizers may be using the admin interface under time pressure and should not be forced to rely on a mouse or touch screen.
- Color contrast across text and UI elements follows WCAG AA minimums, checked explicitly for the public results pages, which are the part of the system used by the widest range of people.
- Semantic HTML and ARIA attributes are used for dynamic content, in particular the live-updating results list, so screen reader users are informed when results change rather than only sighted users noticing a visual update.
- Forms used for result entry — the highest-stakes input in the system — use clear labels and inline error messages tied to their field, and do not rely on placeholder text as the only label.

References:
- https://www.a11yproject.com/checklist/
- https://en.wikipedia.org/wiki/European_Accessibility_Act

## Test plan

Testing happens continuously through the project rather than only at the end, split across the three sprints:

**After sprint 1** (data model, auth, Excel import): I will run the Excel import feature against a real, previously used start-list spreadsheet from one of our club's own competitions, and manually verify that every entry (dog, handler, class, start number) is created correctly. This is a concrete regression check I can repeat whenever the import logic changes.

**After sprint 2** (result entry and scoring logic): I will ask one of the judges/secretaries I already work with at our club's competitions to try entering results live during an ordinary training session or informal run-through, using realistic data (faults, time, disqualifications). I will compare the system's calculated placements against a manual calculation for the same runs, since correct placement calculation is the single most rule-sensitive part of the project. I will also write automated unit tests for the placement/scoring logic specifically, since this logic is likely to be adjusted as edge cases are discovered, and automated tests let me verify nothing breaks when it is.

**After sprint 3** (live results, accessibility, deployment): I will do a full keyboard-only pass through both the admin interface and the public results pages, and check the public results pages with a screen reader, since those are used by the widest and least predictable audience. I will also run a second round of testing with real users — ideally during an actual club competition — covering: (1) can an organizer set up a competition and classes without help, (2) can a judge/secretary keep up with entering results during a run of competitors, (3) can a competitor find their own result on the public page without assistance.

Feedback from the first test round will be used to prioritize sprint 3's scope: this project has real users with a recurring need (the club's competitions continue regardless of the project), so letting that feedback shape the final two weeks matters more than following the original sprint plan exactly.
