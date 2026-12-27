# Requests from a person

How a request about personal data is handled (issue #197). What is stored, and for how long, is in
[personal-data.md](personal-data.md). The Swedish privacy notice is the page `/integritet`, and it must say the same.

The club is the controller. Kim Säfsten runs AgiPuls and answers at agility4evigt@gmail.com.

Answer within one month. There is no function for this in the app, so it is done by hand in Neon's SQL Editor, after
checking that the request comes from the person, for example that it is sent from the registered address.

Find the rows. A person has one row per competition, sometimes more:

```sql
SELECT h."Id", h."Name", h."Email", c."Name" AS "Competition", c."Date", d."Name" AS "Dog", d."Breed", d."DateOfBirth"
FROM "Handlers" h
JOIN "Dogs" d ON d."HandlerId" = h."Id"
JOIN "Entries" e ON e."DogId" = d."Id"
JOIN "Classes" cl ON cl."Id" = e."ClassId"
JOIN "Competitions" c ON c."Id" = cl."CompetitionId"
WHERE lower(h."Email") = lower('person@example.com') OR lower(h."Name") = lower('Anna Andersson')
ORDER BY c."Date";
```

That is also the answer to a request for access or for a copy. After 10 days only the initials are left to search for.

Erase, using the ids from above:

```sql
UPDATE "Handlers" SET "Name" = 'A.A.', "Email" = '', "AnonymizedAt" = now()
WHERE "Id" IN ('00000000-0000-0000-0000-000000000000');
```

If the dog's name or breed must go too:

```sql
UPDATE "Dogs" SET "Name" = '–', "Breed" = ''
WHERE "HandlerId" IN ('00000000-0000-0000-0000-000000000000');
```

To correct a name, update `"Name"` only.

Note the date and the row ids somewhere outside this repository. After restoring a backup, run the updates again. The
automatic anonymization catches up by itself. Backups made before the request disappear after about 30 days, both on
the server and in the bucket.
