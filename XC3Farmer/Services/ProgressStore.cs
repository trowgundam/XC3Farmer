using Microsoft.JSInterop;
using XC3Farmer.Models;

namespace XC3Farmer.Services;

public sealed class ProgressStore(IJSRuntime js)
{
    private const string Key = "xc3farmer.progress.v2";
    public async Task<string?> LoadAsync() => await js.InvokeAsync<string?>("xc3Storage.read", Key);
    public async Task SaveAsync(Progress progress) => await js.InvokeVoidAsync("xc3Storage.write", Key, progress.Write());
    public async Task ExportAsync(Progress progress) => await js.InvokeVoidAsync("xc3Storage.download", $"xc3-gem-progress-{DateTime.Now:yyyy-MM-dd}.json", progress.Write());
}
