namespace AgiPuls.Api.Auth
{
    public class JwtOptions
    {
        public const string SectionName = "Jwt";

        public required string Issuer { get; set; }
        public required string Audience { get; set; }

        // Base64-encoded, must decode to at least 32 bytes (256 bits) for HS256.
        public required string Key { get; set; }
        public int ExpiryMinutes { get; set; } = 600;
    }
}
