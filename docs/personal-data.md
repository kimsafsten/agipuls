# Personal data

Decided on 2026-12-21 (issues #129 and #197). This is not legal advice.

## Roles

- The organizing club is the controller for competitors.
- Kim Säfsten runs AgiPuls as a private person and is the club's processor.
- Kim Säfsten is the controller for organizer and secretary accounts.
- Contact: agility4evigt@gmail.com.

## What is stored

| Data | Why | Who sees it | Kept |
|---|---|---|---|
| Handler's name | Entry, start lists, results | Everyone | Initials from 10 days after the competition |
| Handler's email | Entry, contact, refunds, matching imported rows | Organizer | Deleted 10 days after the competition |
| Dog's name and breed | Start lists, results | Everyone | With the results |
| Dog's date of birth | Entry | Organizer | With the results |
| Entries and results | Running the competition, results | Everyone | With the competition |
| Judge's name | Start lists, results | Everyone | With the competition |
| Competition's contact email | Questions about the competition | Everyone | With the competition |
| Organizer's name, email, password hash | Signing in, and emailing a link to reset a forgotten password | The organizer | While the account is used |
| Password reset link: a hash of its token, when it was made, when it expires and when it was used | Resetting a forgotten password | Nobody | Replaced when the organizer asks for a new link. Used and expired links are deleted the next time anyone asks for one. Deleted with the account |
| Secretary's username, password hash | Signing in | The organizer | While the account is used |

The imported spreadsheet itself is not saved.

The only email AgiPuls sends is the password reset link, and only to an organizer's own address. A competitor's email
is never used for sending.

Legal basis: the agreement with the organizer for handling an entry and for accounts, and the organizer's legitimate
interest for publishing names in start lists and results. Participants and spectators need the names to follow the
competition, only the name is published, and after 10 days only the initials.

Initials together with the dog's name can still identify a person, so what is left is still personal data.

## Automatic anonymization

`HandlerAnonymizer` runs when the API starts and every six hours. A handler with no entry in a competition that is
upcoming or less than 10 days old gets their name replaced by initials and their email deleted. There is no way back.

- New competition dates in the past are refused, so that a mistyped year does not anonymize the entries.
- If something is anonymized by mistake, restoring a backup is not enough, because the API anonymizes again when it
  starts. Correct the competition date in the restored database before starting the API.
- After 10 days, importing the same spreadsheet again does not recognize the anonymized entries and would add them
  a second time.
- The club's own registration forms, spreadsheets and printouts are not touched.

## Where it is stored

- The database is at Neon, in Frankfurt. Neon's history reaches 6 hours back.
- The reset email goes through the mail relay of the server's host, HostUp, so the organizer's address and the link
  pass through it. The logs hold neither the address nor the link.
- The app runs on a rented server. Backups of the database are kept there for about 30 days, see
  [deploy/README.md](../deploy/README.md). They are encrypted, and the key to read them is not on the server. A copy
  is also kept for 30 days in a private bucket at Cloudflare R2, placed in Europe. The backups still contain what has
  since been anonymized.

## Not in place yet

- A processor agreement between each organizing club and Kim Säfsten.
- A record of processing activities.
- A written balancing test for the legitimate interest.
- A routine for reporting a personal data breach within 72 hours.
