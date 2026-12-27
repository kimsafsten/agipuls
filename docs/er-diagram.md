# ER diagram

The database schema of AgiPuls, as it is in `backend/AgiPuls.Api/Models` and `AgiPulsDbContext.cs`. It is kept as text so that it can be changed in the same pull request as the model. GitHub draws it from the Mermaid block below.

Every primary key is a UUID that the application creates, never an auto-incrementing integer. A column marked "nullable" can be empty; every other column is required. Enums are stored as their numbers. The type names in the diagram (`uuid`, `enum`, `bytes`) are informal: `enum` is an integer in the database and `bytes` is a `byte[]`.

```mermaid
erDiagram
    Organizer ||--o{ Secretary : "has"
    Organizer ||--o{ PasswordResetToken : "has"
    Organizer ||--o{ Competition : "owns"
    Competition ||--o{ "Class" : "has"
    RuleSet ||--o{ "Class" : "scores"
    "Class" ||--o{ Entry : "has"
    "Class" ||--o| ClassLock : "is locked by"
    Secretary ||--o{ ClassLock : "holds"
    Handler ||--o{ Dog : "owns"
    Dog ||--o{ Entry : "is entered as"
    Entry ||--o| Result : "gets"

    Organizer {
        uuid Id PK
        string Name
        string Email UK
        string PasswordHash
        uuid SecurityStamp "copied into every token"
    }

    Secretary {
        uuid Id PK
        uuid OrganizerId FK
        string Username UK
        string PasswordHash
        uuid SecurityStamp "copied into every token"
    }

    PasswordResetToken {
        uuid Id PK
        uuid OrganizerId FK
        string TokenHash UK "SHA-256, never the token itself"
        datetime CreatedAt
        datetime ExpiresAt
        datetime UsedAt "nullable, a link works once"
    }

    Competition {
        uuid Id PK
        uuid OrganizerId FK
        string Name
        string Location
        date Date
        string ContactEmail
    }

    RuleSet {
        uuid Id PK
        string Name
        bool IsSystem
        bool TimeFaultsEnabled
        bool AllowNoTimeResults
        bool RefusalCounts
        int MaxRefusalsBeforeDQ "nullable"
        int RefusalPenaltyValue
        int CourseFaultPenaltyValue
    }

    "Class" {
        uuid Id PK
        uuid CompetitionId FK
        uuid RuleSetId FK
        enum Type "A, B, C"
        enum Level "Blabar, Hoppklass, Agilityklass, Hallon, Annat"
        string CustomLevelName "used when Level is Annat"
        enum SizeCategory "XS, S, M, L, XL"
        string JudgeName
        int CourseLength "nullable"
        decimal ReferenceTime "nullable"
        bool ReferenceTimeConfirmed
        enum Status "Draft, StartListPublished, Started, Finished"
        enum PrizeRule "nullable"
        int PrizeCount "nullable"
        bool PrizeClearOnly
        enum RosetteRule "nullable"
        int RosetteCount "nullable"
        bool RosetteClearOnly
        uuid EntriesVersion "concurrency token"
    }

    ClassLock {
        uuid ClassId PK, FK
        uuid SecretaryId FK
        uuid DeviceId "concurrency token"
        datetime ExpiresAt
    }

    Handler {
        uuid Id PK
        string Name
        string Email "empty once anonymized"
        datetime AnonymizedAt "nullable"
    }

    Dog {
        uuid Id PK
        string Name
        string Breed
        date DateOfBirth
        uuid HandlerId FK
    }

    Entry {
        uuid Id PK
        uuid DogId FK
        uuid ClassId FK
        int StartNumber "nullable until the start list is drawn"
        int RunningOrder "nullable, set exactly when StartNumber is"
        bool IsStruck "stays in the database, takes no part in the class"
    }

    Result {
        uuid Id PK
        uuid EntryId FK
        int Refusals
        int CourseFaults
        decimal TimeSeconds "nullable until set"
        bool IsDisqualified
        bool IsCompleted "the run may be ranked"
        enum AttendanceStatus "Present, NotArrived"
        bytes RowVersion "concurrency token"
    }
```

## Notes

**Deletion.** These foreign keys cascade: Organizer to Secretary, PasswordResetToken and Competition; Competition to Class; Class to Entry and ClassLock; Entry to Result; Secretary to ClassLock. These do not: Class to RuleSet, Dog to Handler and Entry to Dog, so the database never deletes a dog or handler because an entry goes. A competition or class can be deleted once every entry in it is struck; an active entry blocks it. The API then removes the struck entries with their results, and the dogs and handlers that no other entry needs (`RemoveStruckEntriesAsync`).

**Unique indexes.**

- Class is unique on (CompetitionId, Type, Level, CustomLevelName, SizeCategory).
- Entry is unique on (ClassId, StartNumber).
- Organizer is unique on Email, Secretary on Username, and PasswordResetToken on TokenHash.

**ClassLock.** ClassId is the primary key, so a class has at most one lock. A lock past ExpiresAt is free to take.

**Handler and Dog are not shared between competitions.** The schema has no competition column on either of them. Instead, an import or a manual entry only reuses a Handler or Dog row that is already entered in the same competition (see `HandlerDogRegistry`). The same person and dog entered in two competitions therefore get two rows each.

**Award settings.** The prize and the rosette are one value each in the code (`AwardSetting`), but three columns each in the table.

**Not part of this schema.** Fields planned for later (a registration deadline, payment, a competitor account layered on Handler) are described in `architecture-decisions.en.md` and `project-description.md`.
