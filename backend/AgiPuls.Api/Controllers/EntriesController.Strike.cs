using AgiPuls.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AgiPuls.Api.Controllers
{
    // An entry is never deleted: the handler's email and the class are what the organizer needs to
    // refund the fee. Taking an entry out of a class strikes it instead, and a strike can be undone.
    public partial class EntriesController
    {
        private const string FinishedClassStrikeMessage = "Entries can no longer be struck or restored once the class is finished.";

        [HttpPost("entries/{id}/strike")]
        public Task<ActionResult<EntryDto>> Strike(Guid id) => SetStruckAsync(id, true);

        [HttpPost("entries/{id}/unstrike")]
        public Task<ActionResult<EntryDto>> Unstrike(Guid id) => SetStruckAsync(id, false);

        private async Task<ActionResult<EntryDto>> SetStruckAsync(Guid id, bool struck)
        {
            if (await LoadOwnedEntryAsync(id) is not var (entry, classes))
            {
                return NotFound();
            }

            var classEntity = classes[entry.ClassId];
            if (classEntity.Status == ClassStatus.Finished)
            {
                return Conflict(FinishedClassStrikeMessage);
            }

            if (entry.IsStruck != struck)
            {
                entry.IsStruck = struck;

                // An entry struck in a draft has no numbers. A restored one gets them like a late
                // entry, once the start list is out.
                if (!struck && entry.StartNumber is null && classEntity.Status != ClassStatus.Draft)
                {
                    var lastNumbers = await GetLastNumbersAsync([classEntity.Id]);
                    var (lastStartNumber, lastRunningOrder) = lastNumbers.GetValueOrDefault(classEntity.Id);
                    entry.StartNumber = lastStartNumber + 1;
                    entry.RunningOrder = lastRunningOrder + 1;
                }

                // A publish, start or finish that didn't see this change has to fail. Status is
                // checked too, so a strike can't slip in after the class has been finished between
                // the check above and the save.
                classEntity.EntriesVersion = Guid.NewGuid();
                Db.Entry(classEntity).Property(c => c.Status).IsModified = true;

                if (!await TrySaveEntriesAsync())
                {
                    return Conflict(ClassChangedMessage);
                }
            }

            return ToDto(entry, classEntity, entry.Dog!);
        }
    }
}
