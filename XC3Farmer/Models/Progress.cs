using System.Text.Json;

namespace XC3Farmer.Models;

public sealed class Progress
{
    public int Version { get; set; } = 2;
    public Dictionary<int, int> OwnedRanks { get; set; } = [];
    public Dictionary<int, int> TargetRanks { get; set; } = [];
    public Dictionary<int, int> Inventory { get; set; } = [];
    public HashSet<int> IgnoredSources { get; set; } = [];
    public FarmingPreferences FarmingPreferences { get; set; } = new();

    public int OwnedRank(int family) => OwnedRanks.GetValueOrDefault(family);
    public int TargetRank(int family) => TargetRanks.GetValueOrDefault(family, 10);
    public bool NeedsUpgrade(int family) => TargetRank(family) > OwnedRank(family);

    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static Progress Read(string json, Catalog catalog)
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("version", out var versionValue) || versionValue.ValueKind != JsonValueKind.Number || !versionValue.TryGetInt32(out var version) ||
            !root.TryGetProperty("inventory", out var inventory) || inventory.ValueKind != JsonValueKind.Object)
            throw new JsonException("This is not an XC3 Farmer backup.");

        if (version != 2) throw new JsonException("This backup version is not supported.");
        if (!root.TryGetProperty("ownedRanks", out var owned) || owned.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("targetRanks", out var targets) || targets.ValueKind != JsonValueKind.Object)
            throw new JsonException("The backup has missing rank data.");
        var progress = JsonSerializer.Deserialize<Progress>(json, JsonOptions) ?? throw new JsonException("The backup is empty.");

        if (progress.OwnedRanks is null || progress.TargetRanks is null || progress.Inventory is null || progress.IgnoredSources is null)
            throw new JsonException("The backup has missing progress data.");
        if (progress.FarmingPreferences is null || !progress.FarmingPreferences.IsValid)
            throw new JsonException("The backup has invalid farming priorities.");
        var families = catalog.Gems.Select(g => g.Family).ToHashSet();
        var items = catalog.Items.Select(i => i.Id).ToHashSet();
        var sources = catalog.Sources.Select(s => s.Id).ToHashSet();
        if (progress.OwnedRanks.Concat(progress.TargetRanks).Any(r => !families.Contains(r.Key) || r.Value is < 0 or > 10) ||
            progress.Inventory.Any(i => !items.Contains(i.Key) || i.Value is < 0 or > 999999) ||
            progress.IgnoredSources.Any(id => !sources.Contains(id)))
            throw new JsonException("The backup contains an unknown gem, material, or invalid quantity.");
        return progress;
    }

    public string Write() => JsonSerializer.Serialize(this, JsonOptions);
}
