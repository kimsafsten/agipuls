using AgiPuls.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Data;

// What makes two entries the same dog: the handler's email and name, and the dog's name,
// regardless of casing and spacing. The name is part of it because a family often shares
// one email.
public readonly record struct DogIdentity(string Email, string HandlerName, string DogName)
{
    public static DogIdentity From(string email, string handlerName, string dogName) =>
        new(Normalize(email), Normalize(handlerName), Normalize(dogName));

    public static string Normalize(string value) => CollapseSpaces(value).ToUpperInvariant();

    // Trims, and turns each run of whitespace into one space.
    public static string CollapseSpaces(string value) =>
        string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}

// What an import row or a manual add says about a handler and their dog. OnlyBirthYear marks
// a date of birth given as a year, where day and month are filled in. Email is never empty:
// both callers refuse that, so a registration can't match an anonymized handler.
public record DogRegistration(
    string HandlerName, string Email, string DogName, string Breed, DateOnly DateOfBirth, bool OnlyBirthYear = false);

// Gives each entry the Dog row it should point to. Only rows already entered in the same
// competition are reused, so nothing is shared between competitions. Rows are what start lists
// and results show, so they are never changed: a row is reused when it says the same as the
// registration, and otherwise the registration gets a new one. New rows are added to the
// context; the caller saves.
public class HandlerDogRegistry
{
    // The breed of a new dog row when the registration gives none.
    public const string DefaultBreed = "Blandras";

    private readonly AgiPulsDbContext _db;
    private readonly Dictionary<(string Email, string Name), List<Handler>> _handlers = [];
    private readonly Dictionary<DogIdentity, List<Dog>> _dogs = [];

    private HandlerDogRegistry(AgiPulsDbContext db) => _db = db;

    public static async Task<HandlerDogRegistry> LoadAsync(AgiPulsDbContext db, Guid competitionId)
    {
        var registry = new HandlerDogRegistry(db);

        // There can be several rows for the same dog. Ordering by Id makes the same one win
        // every time.
        var dogs = await db.Dogs
            .Include(d => d.Handler)
            .Where(d => db.Entries.Any(e => e.DogId == d.Id
                && db.Classes.Any(c => c.Id == e.ClassId && c.CompetitionId == competitionId)))
            .OrderBy(d => d.Id)
            .ToListAsync();

        foreach (var dog in dogs)
        {
            registry.Remember(dog);
        }

        return registry;
    }

    public Dog FindOrAdd(DogRegistration registration)
    {
        var cleaned = registration with
        {
            HandlerName = DogIdentity.CollapseSpaces(registration.HandlerName),
            Email = registration.Email.Trim(),
            DogName = DogIdentity.CollapseSpaces(registration.DogName),
            Breed = DogIdentity.CollapseSpaces(registration.Breed),
        };

        return FindDog(cleaned) ?? AddDog(cleaned);
    }

    // A blank breed matches any, and a row with a known breed is then preferred.
    private Dog? FindDog(DogRegistration registration) =>
        _dogs.GetValueOrDefault(DogIdentity.From(registration.Email, registration.HandlerName, registration.DogName))?
            .Where(d => SaysTheSame(d, registration))
            .OrderBy(d => d.Breed.Length == 0)
            .FirstOrDefault();

    private Handler? FindHandler(DogRegistration registration) =>
        _handlers.GetValueOrDefault(HandlerKey(registration.Email, registration.HandlerName))?
            .FirstOrDefault(h => IsSameSpelling(h.Name, registration.HandlerName));

    private Dog AddDog(DogRegistration registration)
    {
        var handler = FindHandler(registration) ?? AddHandler(registration);
        var dog = new Dog
        {
            Name = registration.DogName,
            // Blank only matters when matching: there it means "any breed". A row of its own
            // says what is known, which is that the breed wasn't given.
            Breed = registration.Breed.Length == 0 ? DefaultBreed : registration.Breed,
            DateOfBirth = registration.DateOfBirth,
            HandlerId = handler.Id,
            Handler = handler,
        };
        _db.Dogs.Add(dog);
        Remember(dog);

        return dog;
    }

    private Handler AddHandler(DogRegistration registration)
    {
        var handler = new Handler { Name = registration.HandlerName, Email = registration.Email };
        _db.Handlers.Add(handler);

        return handler;
    }

    private void Remember(Dog dog)
    {
        var handler = dog.Handler!;

        var identity = DogIdentity.From(handler.Email, handler.Name, dog.Name);
        if (!_dogs.TryGetValue(identity, out var dogs))
        {
            _dogs[identity] = dogs = [];
        }

        dogs.Add(dog);

        var key = HandlerKey(handler.Email, handler.Name);
        if (!_handlers.TryGetValue(key, out var handlers))
        {
            _handlers[key] = handlers = [];
        }

        if (!handlers.Contains(handler))
        {
            handlers.Add(handler);
        }
    }

    private static bool SaysTheSame(Dog dog, DogRegistration registration) =>
        IsSameSpelling(dog.Handler!.Name, registration.HandlerName)
        && IsSameSpelling(dog.Name, registration.DogName)
        && (registration.Breed.Length == 0 || IsSameSpelling(dog.Breed, registration.Breed))
        && (registration.OnlyBirthYear
            ? dog.DateOfBirth.Year == registration.DateOfBirth.Year
            : dog.DateOfBirth == registration.DateOfBirth);

    // All lowercase is read as not minding the capitals, so it matches a capitalised row.
    private static bool IsSameSpelling(string stored, string typed) =>
        stored == typed
        || (!typed.Any(char.IsUpper) && string.Equals(stored, typed, StringComparison.OrdinalIgnoreCase));

    private static (string Email, string Name) HandlerKey(string email, string name) =>
        (DogIdentity.Normalize(email), DogIdentity.Normalize(name));
}
