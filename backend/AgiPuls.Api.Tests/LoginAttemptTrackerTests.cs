using AgiPuls.Api.Auth;

namespace AgiPuls.Api.Tests;

public class LoginAttemptTrackerTests
{
    private sealed class ManualClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2027, 1, 1, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static void UseUp(LoginAttemptTracker tracker, string identifier)
    {
        for (var i = 0; i < LoginAttemptTracker.MaxAttempts; i++)
        {
            Assert.True(tracker.TryRegister(identifier, out _));
        }
    }

    [Fact]
    public void TryRegister_FlagsOnlyTheLastAllowedAttempt()
    {
        var tracker = new LoginAttemptTracker(new ManualClock());
        var flags = new List<bool>();

        for (var i = 0; i < LoginAttemptTracker.MaxAttempts; i++)
        {
            tracker.TryRegister("anna", out var isLast);
            flags.Add(isLast);
        }

        Assert.Equal(LoginAttemptTracker.MaxAttempts - 1, flags.IndexOf(true));
        Assert.False(tracker.TryRegister("anna", out var isLastWhenBlocked));
        Assert.False(isLastWhenBlocked);
    }

    [Fact]
    public void TryRegister_BlocksOnlyTheNameThatWasTried()
    {
        var tracker = new LoginAttemptTracker(new ManualClock());

        UseUp(tracker, "anna");

        Assert.True(tracker.TryRegister("bo", out _));
    }

    [Fact]
    public void TryRegister_WhenTheWindowHasPassed_AllowsAgain()
    {
        var clock = new ManualClock();
        var tracker = new LoginAttemptTracker(clock);
        UseUp(tracker, "anna");

        clock.Now += LoginAttemptTracker.Window - TimeSpan.FromSeconds(1);
        Assert.False(tracker.TryRegister("anna", out _));

        clock.Now += TimeSpan.FromSeconds(1);
        UseUp(tracker, "anna");
    }

    [Fact]
    public void TryRegister_BlocksForAFullWindowFromTheLastAllowedAttempt()
    {
        var clock = new ManualClock();
        var tracker = new LoginAttemptTracker(clock);
        tracker.TryRegister("anna", out _);
        clock.Now += LoginAttemptTracker.Window - TimeSpan.FromSeconds(1);
        for (var i = 1; i < LoginAttemptTracker.MaxAttempts; i++)
        {
            tracker.TryRegister("anna", out _);
        }

        clock.Now += LoginAttemptTracker.Window - TimeSpan.FromSeconds(1);
        Assert.False(tracker.TryRegister("anna", out _));

        clock.Now += TimeSpan.FromSeconds(1);
        Assert.True(tracker.TryRegister("anna", out _));
    }

    [Fact]
    public void Clear_LiftsTheBlock()
    {
        var tracker = new LoginAttemptTracker(new ManualClock());
        UseUp(tracker, "anna");

        tracker.Clear("anna");

        Assert.True(tracker.TryRegister("anna", out _));
    }
}
