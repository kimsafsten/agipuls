using AgiPuls.Api;
using AgiPuls.Api.Auth;
using AgiPuls.Api.Controllers;
using AgiPuls.Api.Data;
using AgiPuls.Api.Email;
using AgiPuls.Api.PasswordReset;
using AgiPuls.Api.Privacy;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Net.Http.Headers;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

builder.Services.AddDbContext<AgiPulsDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("AgiPulsDb")));

builder.Services.AddControllers();
// Backs [ResponseCache] on PublicController: many spectators polling the same results page
// share one answer instead of each causing a database query.
builder.Services.AddResponseCaching();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

const string FrontendCorsPolicy = "Frontend";
// In production the frontend and the API share one origin, so no origin is allowed there.
// Only local development falls back to the Next.js dev server.
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? (builder.Environment.IsDevelopment() ? ["http://localhost:3000"] : []);

builder.Services.AddCors(options =>
{
    options.AddPolicy(FrontendCorsPolicy, policy =>
        policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod());
});

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<TimeProvider, StockholmTimeProvider>();
builder.Services.AddHostedService<HandlerAnonymizationService>();

var jwtOptions = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>()
    ?? throw new InvalidOperationException("JWT configuration section is missing.");

var jwtSigningKeyBytes = Convert.FromBase64String(jwtOptions.Key);
if (jwtSigningKeyBytes.Length < 32)
{
    throw new InvalidOperationException("Jwt:Key must be at least 32 bytes (256 bits) for HS256.");
}

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(jwtSigningKeyBytes),
        };
        options.Events = new JwtBearerEvents
        {
            // A valid signature is not enough: the account behind the token may have changed since.
            OnTokenValidated = async context =>
            {
                var db = context.HttpContext.RequestServices.GetRequiredService<AgiPulsDbContext>();
                if (!await AccountSession.IsStillValidAsync(context.Principal!, db))
                {
                    context.Fail("The session has ended.");
                }
            },
        };
    });

builder.Services.AddSignInByDefault();
builder.Services.AddRateLimiting();
builder.Services.AddSingleton<LoginAttemptTracker>();
builder.Services.AddSingleton(typeof(IPasswordHasher<>), typeof(PasswordHasher<>));
builder.Services.AddEmail(builder.Configuration);
builder.Services.AddPasswordReset(builder.Configuration);

// The API runs behind a reverse proxy (the shared Caddy), so without this every request would appear
// to come from the proxy's address and share one rate-limit bucket. Only X-Forwarded-For is read.
// The proxy appends the real client address, which is the entry the default ForwardLimit of 1 picks.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

var app = builder.Build();

EmailSetup.WarnIfNoMailServer(app.Configuration, app.Environment, app.Logger);

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AgiPulsDbContext>();
    // The migrations are written for PostgreSQL. The HTTP tests run on another provider and create
    // their own database, so they skip this.
    if (db.Database.IsNpgsql())
    {
        db.Database.Migrate();
    }

    DbSeeder.EnsureSeeded(db, app.Configuration);
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    // Open like the Swagger page that reads it: nothing is signed in when the page loads.
    app.MapOpenApi().AllowAnonymous();
    // Swashbuckle is used only for its SwaggerUI page here, pointed at the document
    // MapOpenApi() above already produces — there's no separate app.UseSwagger() call.
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "AgiPuls API v1");
    });
}

// First, so everything after it sees the client's address.
app.UseForwardedHeaders();

// The browser must not guess another content type than the one an answer names. The pages get their
// security headers from the frontend, in next.config.ts.
app.Use((context, next) =>
{
    context.Response.Headers.XContentTypeOptions = "nosniff";
    return next(context);
});

app.UseHttpsRedirection();

app.UseCors(FrontendCorsPolicy);

// A client can ask the response cache to step aside (Cache-Control: no-cache or max-age=0, or the
// older Pragma: no-cache), and the cache obeys, so one client could send every request on to the
// database. The public answers are read-only and may be a few seconds old, so for them the
// request headers are ignored.
app.Use((context, next) =>
{
    if (context.Request.Path.StartsWithSegments($"/{PublicController.RoutePrefix}"))
    {
        context.Request.Headers.Remove(HeaderNames.CacheControl);
        context.Request.Headers.Remove(HeaderNames.Pragma);
    }

    return next(context);
});

// After UseCors, so the cached copy carries the CORS headers (and Vary: Origin).
app.UseResponseCaching();

app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

// Lets the HTTP tests start the API (WebApplicationFactory needs a public type to find it by).
public partial class Program;
