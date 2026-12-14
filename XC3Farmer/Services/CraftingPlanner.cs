using XC3Farmer.Models;

namespace XC3Farmer.Services;

public static class CraftingPlanner
{
    public static IEnumerable<Gem> Targets(Catalog catalog, Progress progress) => catalog.Gems
        .Where(g => g.Rank == progress.TargetRank(g.Family) && g.Rank > progress.OwnedRank(g.Family));

    public static List<MaterialNeed> Calculate(Catalog catalog, Progress progress)
    {
        var items = catalog.Items.ToDictionary(i => i.Id);
        return Targets(catalog, progress)
            .SelectMany(g => g.Ingredients.Select(i => (Gem: g, Ingredient: i)))
            .GroupBy(x => x.Ingredient.ItemId)
            .Select(group => new MaterialNeed(items[group.Key], group.Sum(x => x.Ingredient.Quantity),
                progress.Inventory.GetValueOrDefault(group.Key), group.Select(x => x.Gem).DistinctBy(g => g.Id).ToList()))
            .OrderBy(n => n.Item.Name).ThenBy(n => n.Item.Rarity).ToList();
    }

    public static List<FarmStop> Recommend(Catalog catalog, IReadOnlyList<MaterialNeed> needs,
        int maxLevel = 200, string region = "", double radius = 150, IReadOnlySet<int>? ignoredSources = null,
        FarmingPreferences? preferences = null)
    {
        preferences ??= new();
        if (!preferences.IsValid) throw new ArgumentException("Invalid farming priorities.", nameof(preferences));
        var targetComparer = Comparer<FarmTarget>.Create((a, b) => CompareRank(preferences, a.Source, a.Score, b.Source, b.Score));
        var stopComparer = Comparer<FarmStop>.Create((a, b) => CompareRank(preferences, a.Target.Source, a.Score, b.Target.Source, b.Score));
        var remaining = needs.Where(n => n.Remaining > 0).ToDictionary(n => n.Item.Id, n => n.Remaining);
        if (remaining.Count == 0) return [];
        var candidates = new List<FarmTarget>();
        foreach (var source in catalog.Sources.Where(s => s.Repeatable && s.LevelMax <= maxLevel &&
                     !preferences.DisabledSourceTypes.Contains(FarmingPreferences.SourceType(s)) && !(ignoredSources?.Contains(s.Id) ?? false)))
        {
            var drops = source.Drops.Where(d => d.Farmable && remaining.ContainsKey(d.ItemId)).ToList();
            if (drops.Count == 0) continue;
            // Fraction of outstanding requirements expected per defeat or collection.
            var score = drops.Sum(d => Math.Min(d.Expected, remaining[d.ItemId]) / remaining[d.ItemId]);
            foreach (var pos in source.Positions.Where(p => region.Length == 0 || p.Region == region))
                candidates.Add(new(source, pos, drops, score));
        }
        // A spatial grid keeps nearby searches local with all gem targets selected.
        var grid = candidates.GroupBy(c => (c.Position.MapId, X: (int)Math.Floor(c.Position.X / radius), Z: (int)Math.Floor(c.Position.Z / radius)))
            .ToDictionary(g => g.Key, g => g.ToList());
        var stops = new List<FarmStop>();
        foreach (var target in candidates)
        {
            var pos = target.Position;
            var x = (int)Math.Floor(pos.X / radius);
            var z = (int)Math.Floor(pos.Z / radius);
            var neighbors = new List<FarmTarget>();
            for (var dx = -1; dx <= 1; dx++)
                for (var dz = -1; dz <= 1; dz++)
                    if (grid.TryGetValue((pos.MapId, x + dx, z + dz), out var bucket))
                        neighbors.AddRange(bucket.Where(c => c.Source.Id != target.Source.Id && pos.DistanceTo(c.Position) <= radius));
            // Each enemy/table contributes once, regardless of duplicate spawn records.
            var nearby = neighbors.GroupBy(n => n.Source.Id)
                .Select(g => g.MinBy(n => pos.DistanceTo(n.Position))!)
                .OrderBy(n => n, targetComparer).ThenBy(n => pos.DistanceTo(n.Position)).ThenBy(n => n.Source.Id).Take(5).ToList();
            var count = target.Drops.Concat(nearby.SelectMany(n => n.Drops)).Select(d => d.ItemId).Distinct().Count();
            var combined = target.Score + nearby.Sum(n => n.Score * .35 * (1 - pos.DistanceTo(n.Position) / (2 * radius)));
            stops.Add(new(target, nearby, count, combined));
        }
        // Separate recommendations by area instead of listing the same pack repeatedly.
        var selected = new List<FarmStop>();
        foreach (var stop in stops.OrderBy(s => s, stopComparer).ThenBy(s => s.Target.Source.Name, StringComparer.OrdinalIgnoreCase)
                     .ThenBy(s => s.Target.Source.Id).ThenBy(s => s.Target.Position.X).ThenBy(s => s.Target.Position.Y).ThenBy(s => s.Target.Position.Z))
        {
            if (selected.Any(s => s.Target.Position.MapId == stop.Target.Position.MapId && s.Target.Position.DistanceTo(stop.Target.Position) < radius)) continue;
            selected.Add(stop);
            if (selected.Count == 12) break;
        }
        return selected;
    }

    private static int CompareRank(FarmingPreferences preferences, FarmingSource left, double leftYield, FarmingSource right, double rightYield)
    {
        foreach (var criterion in preferences.Criteria)
        {
            var comparison = criterion switch
            {
                FarmingCriterion.SourceType => preferences.SourceTypes.IndexOf(FarmingPreferences.SourceType(left))
                    .CompareTo(preferences.SourceTypes.IndexOf(FarmingPreferences.SourceType(right))),
                FarmingCriterion.EnemyLevel => (left.Kind == "Enemy" ? left.LevelMax : 0).CompareTo(right.Kind == "Enemy" ? right.LevelMax : 0),
                _ => rightYield.CompareTo(leftYield)
            };
            if (comparison != 0) return comparison;
        }
        return 0;
    }

    public static bool CanCraft(Gem gem, Progress progress) => gem.Rank > progress.OwnedRank(gem.Family) &&
        gem.Ingredients.All(i => progress.Inventory.GetValueOrDefault(i.ItemId) >= i.Quantity);

    public static bool Craft(Gem gem, Progress progress)
    {
        if (!CanCraft(gem, progress)) return false;
        foreach (var ingredient in gem.Ingredients) progress.Inventory[ingredient.ItemId] -= ingredient.Quantity;
        progress.OwnedRanks[gem.Family] = gem.Rank;
        return true;
    }
}
