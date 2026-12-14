using Microsoft.AspNetCore.Components.Web;
using XC3Farmer.Services;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;

namespace XC3Farmer;

public class Program
{
    public static async Task Main(string[] args)
    {
        var builder = WebAssemblyHostBuilder.CreateDefault(args);
        builder.RootComponents.Add<App>("#app");
        builder.RootComponents.Add<HeadOutlet>("head::after");

        builder.Services.AddScoped(sp => new HttpClient { BaseAddress = new Uri(builder.HostEnvironment.BaseAddress) });

        builder.Services.AddScoped<ProgressStore>();

        await builder.Build().RunAsync();
    }
}
