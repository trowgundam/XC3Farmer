using System.Diagnostics;
using System.Text.Json;
using XC3Farmer.Models;
using XC3Farmer.Services;

var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../"));
var catalog = JsonSerializer.Deserialize<Catalog>(File.ReadAllText(Path.Combine(root, "XC3Farmer/wwwroot/data/catalog.json")), Progress.JsonOptions)!;
var passed = 0;
void Check(bool condition, string label) { if (!condition) throw new Exception(label); Console.WriteLine($"PASS {label}"); passed++; }
void Reject(string json, string label)
{
    try { Progress.Read(json, catalog); throw new Exception($"Accepted invalid backup: {label}"); }
    catch (JsonException) { Check(true, label); }
}
Check(catalog.Gems.Count == 200 && catalog.Gems.GroupBy(g => g.Family).All(g => g.Select(x => x.Rank).Order().SequenceEqual(Enumerable.Range(1, 10))), "200 gem ranks, I-X in all 20 families");
Check(catalog.Items.Count == 653 && catalog.Gems.SelectMany(g => g.Ingredients).All(i => catalog.Items.Any(m => m.Id == i.ItemId)), "All recipe materials resolve");
Check(!catalog.Gems.SelectMany(g => g.Ingredients).Any(i => i.ItemId >= 16000), "No Nopon Coins in recipes");
var repeatableItems = catalog.Sources.SelectMany(s => s.Drops).Select(d => d.ItemId).ToHashSet();
Check(catalog.Items.Where(i => !repeatableItems.Contains(i.Id)).Select(i => i.Id).Order().SequenceEqual(new[] { 2597, 3245, 3246, 3247 }), "Only the tutorial eyeball and first-defeat gemstones lack a resolved repeatable source");
Check(catalog.Sources.All(s => s.Repeatable && s.Drops.All(d => d.Farmable)), "Source details and recommendations contain only repeatable, unconditional drops");
Check(catalog.Items.Count(i => i.Kind == "Collectible") == 99 && catalog.Items.Count(i => i.Kind == "Monster") == 550, "Collectible filters distinguish gathering items from monster materials");
Check(catalog.Sources.SelectMany(s => s.Positions).All(p => p.MapId < 56 && p.Region.Length > 0 && p.Location.Length > 0), "No FR or challenge locations");
Check(catalog.Sources.SelectMany(s => s.Drops).All(d => d.RollChance is > 0 and <= 1 && d.Expected > 0 && d.Chance is > 0 and <= 1), "Valid drop probabilities and yields");
var fabricators = catalog.Sources.Where(s => s.Kind == "Fabricator").ToList();
Check(fabricators.Count == 9 && fabricators.All(s => s.GoldCost is >= 300 and <= 2000 && s.Positions.Count == 1 && s.Requirements.Length > 0), "Nine fabricators have G costs, unlock requirements, and exact locations");
Check(fabricators.SelectMany(s => s.Drops).Select(d => d.ItemId).Distinct().Order().SequenceEqual(catalog.Items.Where(i => i.Kind == "Collectible" && i.Id is not (2173 or 2204)).Select(i => i.Id).Order()), "Fabricators cover 97 collectible ingredients and exclude two progress-dependent outputs");
var hillside = fabricators.Single(s => s.Name == "Hillside Ferronis Hulk fabricator");
var milkySoy = catalog.Items.Single(i => i.Name == "Milky Soy");
var soyOutput = hillside.Drops.Single(d => d.ItemId == milkySoy.Id);
Check(hillside.GoldCost == 300 && soyOutput.RollsMin == 15 && soyOutput.RollsMax == 20 && Math.Abs(soyOutput.RollChance - .038) < .000001 && Math.Abs(soyOutput.Expected - .665) < .000001,
    "Fabricator output uses all eligible weights in the completed-game table");
var fabricatorStop = CraftingPlanner.Recommend(new Catalog { Sources = [hillside] }, [new MaterialNeed(milkySoy, 10, 0, [])], maxLevel: 1).Single();
Check(fabricatorStop.Target.Source.GoldCost == 300 && fabricatorStop.Target.Drops.Single().ItemId == milkySoy.Id && fabricatorStop.Score > 0, "Repeatable fabricators participate in farming recommendations and retain their G cost");
Check(CraftingPlanner.Recommend(new Catalog { Sources = [hillside] }, [new MaterialNeed(milkySoy, 10, 0, [])], ignoredSources: new HashSet<int> { hillside.Id }).Count == 0,
    "Ignoring a source removes it from recommendations");
var progress = new Progress();
var initial = CraftingPlanner.Calculate(catalog, progress);
var ironI = catalog.Gems.Single(g => g.Id == 12001);
var ironVI = catalog.Gems.Single(g => g.Id == 12006);
var ironX = catalog.Gems.Single(g => g.Id == 12010);
Check(CraftingPlanner.Targets(catalog, progress).Count() == 20 && CraftingPlanner.Targets(catalog, progress).All(g => g.Rank == 10), "Default goals are rank X for all 20 gem types");
Check(initial.Sum(n => n.Required) == catalog.Gems.Where(g => g.Rank == 10).Sum(g => g.Ingredients.Sum(i => i.Quantity)), "Only target recipes contribute to totals");
progress.OwnedRanks[1] = 6;
Check(CraftingPlanner.Targets(catalog, progress).Single(g => g.Family == 1).Id == ironX.Id &&
    CraftingPlanner.Calculate(catalog, progress).Sum(n => n.Required) == initial.Sum(n => n.Required), "Owned VI to target X includes X only, with no intermediate ranks");
progress.TargetRanks[1] = 6;
Check(!CraftingPlanner.Targets(catalog, progress).Any(g => g.Family == 1), "An equal owned and target rank needs no recipe");
progress.TargetRanks[1] = 3;
Check(!CraftingPlanner.Targets(catalog, progress).Any(g => g.Family == 1), "A target below the owned rank needs no recipe");
progress.OwnedRanks[1] = 0;
progress.TargetRanks[1] = 6;
Check(CraftingPlanner.Targets(catalog, progress).Single(g => g.Family == 1).Id == ironVI.Id, "Changing a target selects that rank's recipe");
progress.TargetRanks[1] = 0;
Check(!CraftingPlanner.Targets(catalog, progress).Any(g => g.Family == 1), "No target excludes the gem type");
progress.TargetRanks[1] = 10;
progress.OwnedRanks[1] = 10;
Check(!CraftingPlanner.Targets(catalog, progress).Any(g => g.Family == 1), "Owning X completes every possible target for that gem type");
progress.OwnedRanks[1] = 0;
Check(CraftingPlanner.Targets(catalog, progress).Single(g => g.Family == 1).Rank == 10, "Correcting an owned rank restores its outstanding target");
var item = initial.First().Item;
progress.Inventory[item.Id] = 999999;
var inventory = CraftingPlanner.Calculate(catalog, progress);
Check(inventory.Single(n => n.Item.Id == item.Id).Remaining == 0 && inventory.Where(n => n.Item.Id != item.Id).All(n => n.Remaining == n.Required), "Inventory subtracts only the exact item and clamps remaining quantities to zero");
progress.Inventory.Clear();
Check(!CraftingPlanner.Craft(ironX, progress) && progress.OwnedRank(1) == 0, "Insufficient inventory cannot craft a gem");
foreach (var ingredient in ironX.Ingredients) progress.Inventory[ingredient.ItemId] = ingredient.Quantity + 2;
Check(CraftingPlanner.Craft(ironX, progress) && ironX.Ingredients.All(i => progress.Inventory[i.ItemId] == 2) && progress.OwnedRank(1) == 10 && !CraftingPlanner.Craft(ironX, progress), "Crafting raises the owned rank and consumes its recipe exactly once");
foreach (var ingredient in ironI.Ingredients) progress.Inventory[ingredient.ItemId] = 999;
Check(!CraftingPlanner.CanCraft(ironI, progress) && !CraftingPlanner.Craft(ironI, progress), "A higher owned rank prevents crafting any lower rank");
progress.TargetRanks[2] = 7;
progress.TargetRanks[3] = 0;
progress.IgnoredSources.Add(hillside.Id);
var restored = Progress.Read(progress.Write(), catalog);
Check(restored.OwnedRanks.OrderBy(i => i.Key).SequenceEqual(progress.OwnedRanks.OrderBy(i => i.Key)) &&
    restored.TargetRanks.OrderBy(i => i.Key).SequenceEqual(progress.TargetRanks.OrderBy(i => i.Key)) &&
    restored.Inventory.OrderBy(i => i.Key).SequenceEqual(progress.Inventory.OrderBy(i => i.Key)), "Backup round trip preserves owned ranks, targets, and inventory");
Check(restored.IgnoredSources.SetEquals(progress.IgnoredSources), "Backups preserve ignored sources");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"ignoredSources\":[-1]}", "Reject unknown ignored sources");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"ignoredSources\":null}", "Reject null ignored sources");
Check(restored.TargetRank(3) == 0 && restored.TargetRank(4) == 10, "Backups distinguish disabled targets from default rank X targets");
Reject("{\"version\":1,\"ownedGems\":[],\"inventory\":{}}", "Old checklist backups are not migrated");
Reject("{\"version\":99,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{}}", "Reject unsupported backup versions");
Reject("{\"version\":2,\"ownedRanks\":{\"999\":1},\"targetRanks\":{},\"inventory\":{}}", "Reject unknown gem types");
Reject("{\"version\":2,\"ownedRanks\":{\"1\":11},\"targetRanks\":{},\"inventory\":{}}", "Reject owned ranks above X");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{\"1\":-1},\"inventory\":{}}", "Reject negative target ranks");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{\"999\":1},\"inventory\":{}}", "Reject target ranks for unknown gem types");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{\"3245\":-1}}", "Reject negative inventory");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":null}", "Reject missing inventory");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{\"3245\":1000000}}", "Reject oversized inventory");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":null,\"inventory\":{}}", "Reject missing target ranks");
Reject("{\"version\":\"2\",\"inventory\":{}}", "Reject non-numeric versions");
Reject("{}", "Reject objects without a backup schema");
var allOwned = new Progress { OwnedRanks = catalog.Gems.GroupBy(g => g.Family).ToDictionary(g => g.Key, _ => 10) };
Check(CraftingPlanner.Calculate(catalog, allOwned).Count == 0 && CraftingPlanner.Recommend(catalog, []).Count == 0, "Reached goals produce an empty plan");
var noTargets = new Progress { TargetRanks = catalog.Gems.GroupBy(g => g.Family).ToDictionary(g => g.Key, _ => 0) };
Check(CraftingPlanner.Calculate(catalog, noTargets).Count == 0, "Disabling every target produces an empty plan");
var rarityCatalog = new Catalog
{
    Items = [new() { Id = 1, Name = "Material", Rarity = 0 }, new() { Id = 2, Name = "Material", Rarity = 1 }],
    Gems = [new() { Id = 1, Family = 1, Rank = 10, Ingredients = [new() { ItemId = 1, Quantity = 8 }, new() { ItemId = 2, Quantity = 5 }] }]
};
var rarityNeeds = CraftingPlanner.Calculate(rarityCatalog, new Progress { Inventory = new() { [1] = 99 } });
Check(rarityNeeds.Single(n => n.Item.Id == 1).Remaining == 0 && rarityNeeds.Single(n => n.Item.Id == 2).Remaining == 5, "Common inventory cannot satisfy a rarer material with the same name");
var watch = Stopwatch.StartNew();
var stops = CraftingPlanner.Recommend(catalog, initial);
watch.Stop();
Check(stops.Count is > 0 and <= 12 && stops.All(s => s.Target.Source.Repeatable && s.Target.Drops.All(d => d.Farmable)), "Recommendations exclude one-time and conditional drops");
Check(stops.All(s => s.Nearby.All(n => n.Position.MapId == s.Target.Position.MapId && n.Position.DistanceTo(s.Target.Position) <= 150)), "Nearby targets share a map and respect the 3D radius");
var filtered = CraftingPlanner.Recommend(catalog, initial, 25, "Aetia Region");
Check(filtered.All(s => s.Target.Source.LevelMax <= 25 && s.Target.Position.Region == "Aetia Region" && s.Nearby.All(n => n.Source.LevelMax <= 25)), "Level and region filters apply to primary and nearby sources");
// Two deterministic fixtures verify the ranking preference, independent of game data.
var sampleItems = new List<Material> { new() { Id = 1 }, new() { Id = 2 } };
var sample = new Catalog { Items = sampleItems, Sources = [
    new() { Id = 1, Name = "Single", Repeatable = true, Drops = [new() { ItemId = 1, Expected = .2 }], Positions = [new() { MapId = 1, X = 0 }] },
    new() { Id = 2, Name = "Shared", Repeatable = true, Drops = [new() { ItemId = 1, Expected = .2 }, new() { ItemId = 2, Expected = .2 }], Positions = [new() { MapId = 1, X = 500 }] }
] };
var sampleNeeds = sampleItems.Select(i => new MaterialNeed(i, 10, 0, [])).ToList();
Check(CraftingPlanner.Recommend(sample, sampleNeeds)[0].Target.Source.Name == "Shared", "A shared drop source ranks ahead of an equivalent single drop source");
sample.Sources[0].Positions[0].X = 1000;
sample.Sources[1].Drops.RemoveAt(1);
sample.Sources.Add(new() { Id = 3, Repeatable = true, Drops = [new() { ItemId = 2, Expected = .2 }], Positions = [new() { MapId = 1, X = 550 }] });
Check(CraftingPlanner.Recommend(sample, sampleNeeds)[0].Nearby.Count == 1, "Nearby complementary sources rank ahead of an isolated equivalent");
var withIgnoredNeighbor = CraftingPlanner.Recommend(sample, sampleNeeds, ignoredSources: new HashSet<int> { 3 });
Check(withIgnoredNeighbor.All(s => s.Target.Source.Id != 3 && s.Nearby.All(n => n.Source.Id != 3)), "Ignored sources cannot contribute through nearby recommendations");

var defaults = new FarmingPreferences();
Check(defaults.IsValid && defaults.Criteria.SequenceEqual(new[] { FarmingCriterion.SourceType, FarmingCriterion.EnemyLevel, FarmingCriterion.MaterialYield }) &&
    defaults.SourceTypes.SequenceEqual(new[] { FarmingSourceType.Fabricator, FarmingSourceType.UniqueMonster, FarmingSourceType.Gathering, FarmingSourceType.OtherMonster }),
    "Default priorities use strict source type, lower level, then yield; Gathering precedes other monsters");
FarmingSource RankedSource(int id, string kind, int level, double yield, bool unique = false, double? x = null) => new()
{
    Id = id, Name = $"Source {id}", Kind = kind, Level = level, LevelMax = level, Unique = unique, Repeatable = true,
    Drops = [new() { ItemId = 1, Expected = yield }], Positions = [new() { MapId = 1, X = x ?? id * 1000 }]
};
var rankingNeeds = new List<MaterialNeed> { new(new Material { Id = 1 }, 10, 0, []) };
var rankingCatalog = new Catalog { Sources = [
    RankedSource(101, "Fabricator", 0, .001), RankedSource(102, "Enemy", 80, .8, unique: true),
    RankedSource(103, "Collection", 0, .6), RankedSource(104, "Enemy", 1, 1)
] };
Check(CraftingPlanner.Recommend(rankingCatalog, rankingNeeds).Select(s => s.Target.Source.Id).SequenceEqual(new[] { 101, 102, 103, 104 }),
    "Source preference wins over enemy level and much greater yield");
var reversedTypes = new FarmingPreferences { SourceTypes = [FarmingSourceType.OtherMonster, FarmingSourceType.Gathering, FarmingSourceType.UniqueMonster, FarmingSourceType.Fabricator] };
Check(CraftingPlanner.Recommend(rankingCatalog, rankingNeeds, preferences: reversedTypes).Select(s => s.Target.Source.Id).SequenceEqual(new[] { 104, 103, 102, 101 }),
    "Reordering source types changes recommendations in that exact order");
var yieldFirst = new FarmingPreferences { Criteria = [FarmingCriterion.MaterialYield, FarmingCriterion.SourceType, FarmingCriterion.EnemyLevel] };
Check(CraftingPlanner.Recommend(rankingCatalog, rankingNeeds, preferences: yieldFirst)[0].Target.Source.Id == 104,
    "Moving material yield first can outrank preferred source types");
var levelFirst = new FarmingPreferences { Criteria = [FarmingCriterion.EnemyLevel, FarmingCriterion.SourceType, FarmingCriterion.MaterialYield] };
Check(CraftingPlanner.Recommend(rankingCatalog, rankingNeeds, preferences: levelFirst).Select(s => s.Target.Source.Id).SequenceEqual(new[] { 101, 103, 104, 102 }),
    "Moving lower level first compares combat levels and treats noncombat sources as level zero");
var levelCatalog = new Catalog { Sources = [RankedSource(201, "Enemy", 1, .001), RankedSource(202, "Enemy", 80, 1)] };
Check(CraftingPlanner.Recommend(levelCatalog, rankingNeeds)[0].Target.Source.Id == 201 &&
    CraftingPlanner.Recommend(levelCatalog, rankingNeeds, preferences: yieldFirst)[0].Target.Source.Id == 202,
    "Lower-level enemies win with level first even at lower yield; moving yield above level reverses that choice");
levelCatalog.Sources[0].LevelMax = 90;
Check(CraftingPlanner.Recommend(levelCatalog, rankingNeeds)[0].Target.Source.Id == 202, "Level ranking uses the maximum of a spawn's level range");
rankingCatalog.Sources[3].Elite = true;
Check(FarmingPreferences.SourceType(rankingCatalog.Sources[3]) == FarmingSourceType.OtherMonster, "Elites share the other-monsters preference");
Check(CraftingPlanner.Recommend(rankingCatalog, rankingNeeds, maxLevel: 10, ignoredSources: new HashSet<int> { 101 }).All(s => s.Target.Source.Id is not (101 or 102)),
    "Priorities preserve ignored-source and maximum-level filtering");
var priorityNeighbors = new Catalog { Sources = [RankedSource(301, "Fabricator", 0, .001, x: 0), RankedSource(302, "Enemy", 80, .001, unique: true, x: 20)] };
priorityNeighbors.Sources.AddRange(Enumerable.Range(303, 6).Select(id => RankedSource(id, "Enemy", 1, 1, x: id - 280)));
var priorityStop = CraftingPlanner.Recommend(priorityNeighbors, rankingNeeds)[0];
Check(priorityStop.Target.Source.Id == 301 && priorityStop.Nearby.Count == 5 && priorityStop.Nearby[0].Source.Id == 302,
    "Priorities apply before area suppression and before selecting the five nearby sources");
var noMonsters = new FarmingPreferences { DisabledSourceTypes = [FarmingSourceType.UniqueMonster, FarmingSourceType.OtherMonster] };
var withoutMonsters = CraftingPlanner.Recommend(priorityNeighbors, rankingNeeds, preferences: noMonsters);
Check(withoutMonsters.Count == 1 && withoutMonsters[0].Target.Source.Kind == "Fabricator" && withoutMonsters[0].Nearby.Count == 0,
    "Unchecked source categories are excluded from both primary and nearby sources");
var allDisabled = new FarmingPreferences { DisabledSourceTypes = Enum.GetValues<FarmingSourceType>().ToHashSet() };
Check(allDisabled.IsValid && CraftingPlanner.Recommend(rankingCatalog, rankingNeeds, preferences: allDisabled).Count == 0,
    "Every category can be unchecked without falling back to disabled sources");
Check(CraftingPlanner.Recommend(rankingCatalog, [new MaterialNeed(new Material { Id = 999 }, 10, 0, [])]).Count == 0,
    "Materials without eligible sources do not produce planner entries");
progress.FarmingPreferences = reversedTypes;
progress.FarmingPreferences.Criteria = [FarmingCriterion.MaterialYield, FarmingCriterion.EnemyLevel, FarmingCriterion.SourceType];
progress.FarmingPreferences.DisabledSourceTypes = [FarmingSourceType.OtherMonster];
var preferenceBackup = Progress.Read(progress.Write(), catalog);
Check(preferenceBackup.FarmingPreferences.Criteria.SequenceEqual(progress.FarmingPreferences.Criteria) &&
    preferenceBackup.FarmingPreferences.SourceTypes.SequenceEqual(progress.FarmingPreferences.SourceTypes) &&
    preferenceBackup.FarmingPreferences.DisabledSourceTypes.SetEquals(progress.FarmingPreferences.DisabledSourceTypes), "Backups preserve both priority orders and unchecked categories");
Check(Progress.Read("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{}}", catalog).FarmingPreferences.Criteria.SequenceEqual(defaults.Criteria),
    "Progress without preferences receives the default order without changing inventory or ranks");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"farmingPreferences\":null}", "Reject null farming priorities");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"farmingPreferences\":{\"criteria\":[\"SourceType\",\"SourceType\",\"MaterialYield\"]}}", "Reject repeated ranking criteria");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"farmingPreferences\":{\"sourceTypes\":[\"Fabricator\"]}}", "Reject incomplete source priority orders");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"farmingPreferences\":{\"criteria\":[\"Unknown\",\"EnemyLevel\",\"MaterialYield\"]}}", "Reject unknown ranking criteria");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"farmingPreferences\":{\"disabledSourceTypes\":[\"Unknown\"]}}", "Reject unknown disabled source categories");
Reject("{\"version\":2,\"ownedRanks\":{},\"targetRanks\":{},\"inventory\":{},\"farmingPreferences\":{\"disabledSourceTypes\":null}}", "Reject null category selections");
FarmTarget TableTarget(int id, int[] items, double rate = .1) => new(new FarmingSource { Id = id, Name = $"Mob {id}" },
    new SpawnPosition { X = id }, items.Select(itemId => new MaterialDrop { ItemId = itemId, RollChance = rate }).ToList(), 0);
var tablePrimary = TableTarget(1, [10, 11]);
var tableNearby = new[] { TableTarget(2, [11, 10], .2), TableTarget(3, [10, 11], .3), TableTarget(4, [12]), TableTarget(5, [13]), TableTarget(6, [13]) };
var tableStop = new FarmStop(tablePrimary, tableNearby, 4, 0);
var tableGroups = FarmingTableGroup.Create(tableStop);
Check(tableGroups.Count == 3 && tableGroups.Sum(g => g.Drops.Count) == 4 && tableGroups[0].Sources.Count == 3,
    "Matching displayed drop tables share material rows and controls, regardless of item order or differing rates");
Check(tableGroups.SelectMany(g => g.Sources).Select(s => s.Index).Order().SequenceEqual(Enumerable.Range(0, 6)) &&
    tableGroups[0].Sources.Select(s => s.Index).SequenceEqual(new[] { 0, 1, 2 }), "Grouping preserves every source and its original spawn marker");
Check(tableGroups[0].RateText(10).Contains($"Mob 1: {0.1:P1}") && tableGroups[0].RateText(10).Contains($"Mob 2: {0.2:P1}") &&
    tableGroups[0].RateText(10).Contains($"Mob 3: {0.3:P1}"), "Grouped material tooltips retain each source's individual drop rate");
Check(FarmingTableGroup.Create(new FarmStop(TableTarget(10, [10]), [TableTarget(11, [11]), TableTarget(12, [10, 11])], 2, 0)).Count == 3,
    "Different rarity IDs and partially overlapping drop tables remain separate");
Check(tableStop.Nearby.Count == 5 && tableStop.Target.Drops.Count == 2 && tableNearby[0].Drops[0].ItemId == 11,
    "Display grouping leaves planning data, source drop order, and the spawn layout unchanged");
Console.WriteLine($"{passed} checks passed. Full-catalog recommendations: {watch.ElapsedMilliseconds} ms.");
