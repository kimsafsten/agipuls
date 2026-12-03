using AgiPuls.Api.Data;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

builder.Services.AddDbContext<AgiPulsDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("AgiPulsDb")));

builder.Services.AddControllers();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AgiPulsDbContext>();
    db.Database.Migrate();
    DbSeeder.EnsureSeeded(db, app.Configuration);
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    // Swashbuckle is used only for its SwaggerUI page here, pointed at the document
    // MapOpenApi() above already produces — there's no separate app.UseSwagger() call.
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "AgiPuls API v1");
    });
}

app.UseHttpsRedirection();

app.UseAuthorization();

app.MapControllers();

app.Run();
