FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY AgiPuls.Api/AgiPuls.Api.csproj AgiPuls.Api/
RUN dotnet restore AgiPuls.Api/AgiPuls.Api.csproj
COPY AgiPuls.Api/ AgiPuls.Api/
RUN dotnet publish AgiPuls.Api/AgiPuls.Api.csproj -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "AgiPuls.Api.dll"]
