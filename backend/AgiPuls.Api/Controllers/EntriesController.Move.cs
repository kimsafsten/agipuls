using System.Text.Json.Serialization;
using AgiPuls.Api.Data;
using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // Moving entries between classes. A move creates a new entry in the target class, the same way a
    // late entry is added: new start number, last in the running order, and a Result if the class is
    // started. The original is removed from a draft class, but struck once the start list is
    // published, so the class still shows who was entered. Nothing is moved out of a started or
    // finished class, so an entry that is moved never has a Result. If its class starts while the
    // move is under way, the save fails (Status is a concurrency token).
    public partial class EntriesController
    {
        private const string StruckEntryCantMoveMessage = "A struck entry can't be moved. Undo the strike first.";
        private const string ClassChangedWhileMovingMessage = "A class changed while the entry was being moved. Try again.";

        public record MoveToClassRequest([property: JsonRequired] Guid TargetClassId);

        public record ChangeSizeRequest([property: JsonRequired] SizeCategory SizeCategory);

        [JsonConverter(typeof(JsonStringEnumConverter<MoveBlockReason>))]
        public enum MoveBlockReason { ClassFinished, ClassStarted, AlreadyEntered, NoMatchingClass }

        // ClassId is the class that stopped the move, so that the client can name it.
        public record MoveBlockedDto(MoveBlockReason Reason, Guid ClassId);

        private sealed record PlannedMove(Entry Entry, Class Source, Class Target);

        // Moves one entry to another class of the same size. Another size is a property of the dog,
        // so that goes through ChangeSize, which takes all of the dog's classes along.
        [HttpPost("entries/{id}/move")]
        public async Task<ActionResult<IEnumerable<EntryDto>>> Move(Guid id, MoveToClassRequest request)
        {
            if (await LoadOwnedEntryAsync(id) is not var (entry, classes))
            {
                return NotFound();
            }

            if (entry.IsStruck)
            {
                return BadRequest(StruckEntryCantMoveMessage);
            }

            var source = classes[entry.ClassId];
            if (!classes.TryGetValue(request.TargetClassId, out var target))
            {
                return BadRequest("Unknown TargetClassId for this competition.");
            }

            if (target.Id == source.Id)
            {
                return BadRequest("The entry is already in that class.");
            }

            if (target.SizeCategory != source.SizeCategory)
            {
                return BadRequest("The target class is for another size. Change the dog's size instead.");
            }

            return await MoveAllAsync([new PlannedMove(entry, source, target)]);
        }

        // Moves all of the dog's entries to the classes of the new size, keeping type and level, or
        // none of them. "The dog's entries" are those that share its Dog row.
        [HttpPost("entries/{id}/size")]
        public async Task<ActionResult<IEnumerable<EntryDto>>> ChangeSize(Guid id, ChangeSizeRequest request)
        {
            if (!Enum.IsDefined(request.SizeCategory))
            {
                return BadRequest("Unknown SizeCategory.");
            }

            if (await LoadOwnedEntryAsync(id) is not var (entry, classes))
            {
                return NotFound();
            }

            if (entry.IsStruck)
            {
                return BadRequest(StruckEntryCantMoveMessage);
            }

            var classIds = classes.Keys.ToList();
            var dogEntries = await EntriesWithDog()
                .Where(e => e.DogId == entry.DogId && !e.IsStruck && classIds.Contains(e.ClassId))
                .ToListAsync();

            var moves = new List<PlannedMove>();
            foreach (var dogEntry in dogEntries)
            {
                var source = classes[dogEntry.ClassId];
                if (source.SizeCategory == request.SizeCategory)
                {
                    continue;
                }

                var target = FindSameClassInSize(classes.Values, source, request.SizeCategory);
                if (target is null)
                {
                    return Conflict(new MoveBlockedDto(MoveBlockReason.NoMatchingClass, source.Id));
                }

                moves.Add(new PlannedMove(dogEntry, source, target));
            }

            if (moves.Count == 0)
            {
                return BadRequest("The dog is already entered with that size.");
            }

            return await MoveAllAsync(moves);
        }

        // Enters the same dog in one more class. The entry it is copied from stays as it is, so unlike
        // a move this is allowed once that class has started or finished. The size has to be the same,
        // except from such a class: a dog entered in the wrong size can't be moved from there.
        [HttpPost("entries/{id}/duplicate")]
        public async Task<ActionResult<IEnumerable<EntryDto>>> Duplicate(Guid id, MoveToClassRequest request)
        {
            if (await LoadOwnedEntryAsync(id) is not var (entry, classes))
            {
                return NotFound();
            }

            if (!classes.TryGetValue(request.TargetClassId, out var target))
            {
                return BadRequest("Unknown TargetClassId for this competition.");
            }

            var source = classes[entry.ClassId];
            if (target.SizeCategory != source.SizeCategory
                && source.Status is not (ClassStatus.Started or ClassStatus.Finished))
            {
                return BadRequest("The target class is for another size.");
            }

            if (target.Status == ClassStatus.Finished)
            {
                return Conflict(new MoveBlockedDto(MoveBlockReason.ClassFinished, target.Id));
            }

            // Also covers the entry's own class.
            var dog = entry.Dog!;
            var entered = await GetEnteredDogsAsync([target.Id]);
            if (entered.Contains((target.Id, IdentityOf(dog))))
            {
                return Conflict(new MoveBlockedDto(MoveBlockReason.AlreadyEntered, target.Id));
            }

            var copy = CreateEntry(dog.Id, target, await GetLastNumbersAsync([target.Id]));
            Db.Entries.Add(copy);
            if (!await TrySaveEntriesAsync())
            {
                return Conflict("A class changed while the entry was being added. Try again.");
            }

            return new List<EntryDto> { ToDto(copy, target, dog) };
        }

        private static DogIdentity IdentityOf(Dog dog) =>
            DogIdentity.From(dog.Handler!.Email, dog.Handler.Name, dog.Name);

        // Every move is checked before anything is changed, so that it's all of them or none.
        private async Task<ActionResult<IEnumerable<EntryDto>>> MoveAllAsync(List<PlannedMove> moves)
        {
            var targetIds = moves.Select(m => m.Target.Id).ToList();
            var entered = await GetEnteredDogsAsync(targetIds);
            foreach (var move in moves)
            {
                if (FindBlock(move, entered) is { } blocked)
                {
                    return Conflict(blocked);
                }
            }

            var lastNumbers = await GetLastNumbersAsync(targetIds);
            var moved = new List<EntryDto>();
            foreach (var (oldEntry, source, target) in moves)
            {
                var dog = oldEntry.Dog!;
                if (source.Status == ClassStatus.Draft)
                {
                    Db.Entries.Remove(oldEntry);
                    await CloseGapAsync(source.Id, oldEntry.Id);
                }
                else
                {
                    oldEntry.IsStruck = true;
                }

                // As for an added entry: a start or finish that didn't see this change has to fail.
                source.EntriesVersion = Guid.NewGuid();

                var newEntry = CreateEntry(dog.Id, target, lastNumbers);
                Db.Entries.Add(newEntry);
                moved.Add(ToDto(newEntry, target, dog));
            }

            if (!await TrySaveEntriesAsync())
            {
                return Conflict(ClassChangedWhileMovingMessage);
            }

            return moved;
        }

        // Closes the gap an entry leaves behind in a draft class. Numbers only move down, so one
        // save is enough under the unique index.
        private async Task CloseGapAsync(Guid classId, Guid removedEntryId)
        {
            var remaining = await Db.Entries
                .Where(e => e.ClassId == classId && e.Id != removedEntryId && e.StartNumber != null)
                .OrderBy(e => e.StartNumber)
                .ToListAsync();

            for (var i = 0; i < remaining.Count; i++)
            {
                remaining[i].StartNumber = i + 1;
                remaining[i].RunningOrder = i + 1;
            }
        }

        // Adds the move's dog to `entered`, so that two moves can't put it in the same class twice.
        private static MoveBlockedDto? FindBlock(PlannedMove move, HashSet<(Guid ClassId, DogIdentity Dog)> entered)
        {
            var (entry, source, target) = move;

            if (source.Status == ClassStatus.Finished)
            {
                return new MoveBlockedDto(MoveBlockReason.ClassFinished, source.Id);
            }

            if (source.Status == ClassStatus.Started)
            {
                return new MoveBlockedDto(MoveBlockReason.ClassStarted, source.Id);
            }

            if (target.Status == ClassStatus.Finished)
            {
                return new MoveBlockedDto(MoveBlockReason.ClassFinished, target.Id);
            }

            return entered.Add((target.Id, IdentityOf(entry.Dog!)))
                ? null
                : new MoveBlockedDto(MoveBlockReason.AlreadyEntered, target.Id);
        }

        private static Class? FindSameClassInSize(IEnumerable<Class> classes, Class source, SizeCategory size) =>
            classes.FirstOrDefault(c =>
                c.Type == source.Type &&
                c.Level == source.Level &&
                c.SizeCategory == size &&
                c.CustomLevelName.Equals(source.CustomLevelName, StringComparison.OrdinalIgnoreCase));

        // The entry and its competition's classes by id, or null if the entry isn't one of this
        // organizer's.
        private async Task<(Entry Entry, Dictionary<Guid, Class> Classes)?> LoadOwnedEntryAsync(Guid entryId)
        {
            var entry = await EntriesWithDog().SingleOrDefaultAsync(e => e.Id == entryId);
            if (entry is null)
            {
                return null;
            }

            var classEntity = await Db.Classes.SingleOrDefaultAsync(c => c.Id == entry.ClassId);
            if (classEntity is null || !await OwnsCompetition(classEntity.CompetitionId))
            {
                return null;
            }

            var classes = await Db.Classes
                .Where(c => c.CompetitionId == classEntity.CompetitionId)
                .ToDictionaryAsync(c => c.Id);

            return (entry, classes);
        }

        private IQueryable<Entry> EntriesWithDog() =>
            Db.Entries.Include(e => e.Dog).ThenInclude(d => d!.Handler);
    }
}
