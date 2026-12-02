using AgiPuls.Api.Controllers;

namespace AgiPuls.Api.Tests;

public class WeatherForecastControllerTests
{
    [Fact]
    public void Get_ReturnsFiveForecasts()
    {
        var controller = new WeatherForecastController();

        var result = controller.Get();

        Assert.Equal(5, result.Count());
    }
}
