namespace XC3Farmer.Models;

public sealed record FarmingTableSource(FarmTarget Target, int Index);

public sealed record FarmingTableGroup(string Key, IReadOnlyList<FarmingTableSource> Sources, IReadOnlyList<MaterialDrop> Drops)
{
    public static List<FarmingTableGroup> Create(FarmStop stop) => new[] { stop.Target }.Concat(stop.Nearby)
        .Select((target, index) => new FarmingTableSource(target, index))
        .GroupBy(source => string.Join(",", source.Target.Drops.Select(drop => drop.ItemId).Distinct().Order()))
        .Select(group => new FarmingTableGroup(group.Key, group.ToArray(), group.First().Target.Drops.DistinctBy(drop => drop.ItemId).ToArray()))
        .ToList();

    public string RateText(int itemId) => string.Join("\n", Sources.Select(source =>
        $"{source.Target.Source.Name}: {source.Target.Drops.First(drop => drop.ItemId == itemId).RollChance:P1} per roll"));
}
