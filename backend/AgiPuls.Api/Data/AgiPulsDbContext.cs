using Microsoft.EntityFrameworkCore;
using AgiPuls.Api.Models;

namespace AgiPuls.Api.Data;

public class AgiPulsDbContext(DbContextOptions<AgiPulsDbContext> options) : DbContext(options)
{
    public DbSet<Organizer> Organizers => Set<Organizer>();
    public DbSet<Secretary> Secretaries => Set<Secretary>();
    public DbSet<Competition> Competitions => Set<Competition>();
    public DbSet<RuleSet> RuleSets => Set<RuleSet>();
    public DbSet<Class> Classes => Set<Class>();
    public DbSet<Handler> Handlers => Set<Handler>();
    public DbSet<Dog> Dogs => Set<Dog>();
    public DbSet<Entry> Entries => Set<Entry>();
    public DbSet<Result> Results => Set<Result>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Secretary>()
            .HasOne<Organizer>()
            .WithMany()
            .HasForeignKey(s => s.OrganizerId);

        modelBuilder.Entity<Competition>()
            .HasOne<Organizer>()
            .WithMany()
            .HasForeignKey(c => c.OrganizerId);

        modelBuilder.Entity<Class>()
            .HasOne<Competition>()
            .WithMany()
            .HasForeignKey(c => c.CompetitionId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Class>()
            .HasOne(c => c.RuleSet)
            .WithMany()
            .HasForeignKey(c => c.RuleSetId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Dog>()
            .HasOne(d => d.Handler)
            .WithMany()
            .HasForeignKey(d => d.HandlerId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Entry>()
            .HasOne(e => e.Dog)
            .WithMany()
            .HasForeignKey(e => e.DogId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Entry>()
            .HasOne<Class>()
            .WithMany()
            .HasForeignKey(e => e.ClassId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Entry>()
            .HasOne(e => e.Result)
            .WithOne()
            .HasForeignKey<Result>(r => r.EntryId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Class>()
            .HasIndex(c => new { c.CompetitionId, c.Type, c.Level, c.CustomLevelName, c.SizeCategory })
            .IsUnique();

        modelBuilder.Entity<Entry>()
            .HasIndex(e => new { e.ClassId, e.StartNumber })
            .IsUnique();

        modelBuilder.Entity<Result>()
            .Property(r => r.RowVersion)
            .IsRowVersion();

        modelBuilder.Entity<Class>().Property(c => c.ReferenceTime).HasPrecision(6, 2);
        modelBuilder.Entity<Result>().Property(r => r.TimeSeconds).HasPrecision(6, 2);

        modelBuilder.Entity<RuleSet>().HasData(
            new RuleSet
            {
                Id = Guid.Parse("1270a699-6c5f-4865-b5a8-863ac957ebc8"),
                Name = "Clear round",
                IsSystem = true,
                TimeFaultsEnabled = false,
                AllowNoTimeResults = true,
                RefusalCounts = false,
                MaxRefusalsBeforeDQ = null,
                RefusalPenaltyValue = 5,
                CourseFaultPenaltyValue = 5
            },
            new RuleSet
            {
                Id = Guid.Parse("d9039ceb-d71d-4e78-a6fc-9a51ede93f01"),
                Name = "No refusals",
                IsSystem = true,
                TimeFaultsEnabled = true,
                AllowNoTimeResults = false,
                RefusalCounts = false,
                MaxRefusalsBeforeDQ = null,
                RefusalPenaltyValue = 5,
                CourseFaultPenaltyValue = 5
            },
            new RuleSet
            {
                Id = Guid.Parse("00eed32f-d014-44a8-9aa6-7b3bd9fbf62f"),
                Name = "5 refusals",
                IsSystem = true,
                TimeFaultsEnabled = true,
                AllowNoTimeResults = false,
                RefusalCounts = true,
                MaxRefusalsBeforeDQ = 5,
                RefusalPenaltyValue = 5,
                CourseFaultPenaltyValue = 5
            },
            new RuleSet
            {
                Id = Guid.Parse("2885d65b-af59-4d90-aadc-af1c0bc2ede6"),
                Name = "Official rules",
                IsSystem = true,
                TimeFaultsEnabled = true,
                AllowNoTimeResults = false,
                RefusalCounts = true,
                MaxRefusalsBeforeDQ = 3,
                RefusalPenaltyValue = 5,
                CourseFaultPenaltyValue = 5
            }
        );
    }
}
