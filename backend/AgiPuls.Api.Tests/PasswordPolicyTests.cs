using AgiPuls.Api.Auth;

namespace AgiPuls.Api.Tests;

public class PasswordPolicyTests
{
    [Theory]
    [InlineData("password")]
    [InlineData("Password1")]
    [InlineData("12345678")]
    [InlineData(" iloveyou ")]
    [InlineData("LÖSENORD123")]
    [InlineData("sekreterare")]
    public void Validate_RefusesACommonPassword(string password)
    {
        Assert.Equal(PasswordPolicy.TooCommonMessage, PasswordPolicy.Validate(password, "anna"));
    }

    [Fact]
    public void Validate_RefusesTheAccountNameAsPassword()
    {
        Assert.Equal(
            PasswordPolicy.TooCommonMessage,
            PasswordPolicy.Validate("Kim@Klubben.se", "kim@klubben.se"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("        ")]
    [InlineData("kort123")]
    [InlineData(" 1234567")]
    [InlineData("    abcd")]
    public void Validate_RefusesATooShortPassword(string? password)
    {
        Assert.Contains("at least 8", PasswordPolicy.Validate(password, "anna"));
    }

    [Theory]
    [InlineData("SecPass123!")]
    [InlineData("blå hund hoppar högt")]
    public void Validate_AcceptsAnUncommonPassword(string password)
    {
        Assert.Null(PasswordPolicy.Validate(password, "anna"));
    }
}
