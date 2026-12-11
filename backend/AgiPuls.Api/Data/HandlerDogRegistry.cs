using AgiPuls.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Data;

// What makes two entries the same dog: the handler's email and name, and the dog's name,
// regardless of casing. The name is part of it because a family often shares one email.
public readonly record struct DogIdentity(string Email, string HandlerName, string DogName)
{
    public static DogIdentity From(string email, string handlerName, string dogName) =>
        new(Normalize(email), Normalize(handlerName), Normalize(dogName));

    public static string Normalize(string value) => value.Trim().ToUpperInvariant();
}

// Gives each entry the Handler and Dog rows it should point to, creating them only when
// there is no match. New rows are added to the context; the caller saves.
public class HandlerDogRegistry
{
    private readonly AgiPulsDbContext _db;
    private readonly Dictionary<(string Email, string Name), Handler> _handlers = [];
    private readonly Dictionary<DogIdentity, Dog> _dogs = [];

    private HandlerDogRegistry(AgiPulsDbContext db) => _db = db;

    public static async Task<HandlerDogRegistry> LoadAsync(AgiPulsDbContext db, IEnumerable<string> emails)
    {
        var registry = new HandlerDogRegistry(db);
        var wanted = emails.Select(DogIdentity.Normalize).Where(e => e.Length > 0).Distinct().ToList();

        // Rows duplicated before this lookup existed are left in place, so one person can have
        // several Handler rows. Their dogs are looked up across all of them, and ordering by
        // Id makes the same row win every time.
        var handlers = await db.Handlers
            .Where(h => wanted.Contains(h.Email.ToUpper()))
            .OrderBy(h => h.Id)
            .ToListAsync();

        var handlerIds = handlers.Select(h => h.Id).ToList();
        var dogs = await db.Dogs
            .Where(d => handlerIds.Contains(d.HandlerId))
            .OrderBy(d => d.Id)
            .ToListAsync();

        foreach (var handler in handlers)
        {
            registry._handlers.TryAdd(HandlerKey(handler.Email, handler.Name), handler);
        }

        var handlersById = handlers.ToDictionary(h => h.Id);
        foreach (var dog in dogs)
        {
            var handler = handlersById[dog.HandlerId];
            dog.Handler = handler;
            registry._dogs.TryAdd(DogIdentity.From(handler.Email, handler.Name, dog.Name), dog);
        }

        return registry;
    }

    // A match takes the latest details, so a mistake can still be corrected by deleting the
    // entry and adding it again. A blank breed does not erase a known one. Without an email
    // there is nothing safe to match on, so both rows are new.
    public Dog FindOrAdd(string handlerName, string email, string dogName, string breed, DateOnly dateOfBirth)
    {
        var identity = DogIdentity.From(email, handlerName, dogName);
        var canMatch = identity.Email.Length > 0;

        if (canMatch && _dogs.TryGetValue(identity, out var existing))
        {
            existing.Handler!.Name = handlerName;
            existing.Name = dogName;
            existing.DateOfBirth = dateOfBirth;
            if (breed.Length > 0)
            {
                existing.Breed = breed;
            }

            return existing;
        }

        var handler = FindOrAddHandler(handlerName, email, canMatch);
        var dog = new Dog
        {
            Name = dogName,
            Breed = breed,
            DateOfBirth = dateOfBirth,
            HandlerId = handler.Id,
            Handler = handler,
        };
        _db.Dogs.Add(dog);

        if (canMatch)
        {
            _dogs[identity] = dog;
        }

        return dog;
    }

    private Handler FindOrAddHandler(string name, string email, bool canMatch)
    {
        var key = HandlerKey(email, name);
        if (canMatch && _handlers.TryGetValue(key, out var existing))
        {
            existing.Name = name;
            return existing;
        }

        var handler = new Handler { Name = name, Email = email };
        _db.Handlers.Add(handler);

        if (canMatch)
        {
            _handlers[key] = handler;
        }

        return handler;
    }

    private static (string Email, string Name) HandlerKey(string email, string name) =>
        (DogIdentity.Normalize(email), DogIdentity.Normalize(name));
}
