namespace XC3Farmer.Models;

public sealed class Catalog
{
    public int SchemaVersion { get; set; }
    public string Source { get; set; } = "";
    public List<Gem> Gems { get; set; } = [];
    public List<Material> Items { get; set; } = [];
    public List<FarmingSource> Sources { get; set; } = [];
}

public sealed class Gem
{
    public int Id { get; set; }
    public int Family { get; set; }
    public string Name { get; set; } = "";
    public int Rank { get; set; }
    public string Role { get; set; } = "";
    public string Effect { get; set; } = "";
    public List<Ingredient> Ingredients { get; set; } = [];
    public string DisplayName => $"{Name} {Roman[Rank]}";
    public static readonly string[] Roman = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
}

public sealed class Ingredient
{
    public int ItemId { get; set; }
    public int Quantity { get; set; }
}

public sealed class Material
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public int Rarity { get; set; }
    public string Kind { get; set; } = "";
    public string RarityName => Rarity switch { 0 => "Common", 1 => "Rare", _ => "Legendary" };
}

public sealed class FarmingSource
{
    public int Id { get; set; }
    public int EnemyId { get; set; }
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "";
    public int Level { get; set; }
    public int LevelMax { get; set; }
    public bool Unique { get; set; }
    public bool Elite { get; set; }
    public bool Repeatable { get; set; }
    public int GoldCost { get; set; }
    public string Requirements { get; set; } = "";
    public List<MaterialDrop> Drops { get; set; } = [];
    public List<SpawnPosition> Positions { get; set; } = [];
    public string LevelLabel => Level == LevelMax ? $"Lv. {Level}" : $"Lv. {Level}-{LevelMax}";
    public string TypeLabel => Kind != "Enemy" ? Kind : Unique ? "Unique monster" : !Repeatable ? "Story encounter" : Elite ? "Elite monster" : "Monster";
}

public sealed class MaterialDrop
{
    public int ItemId { get; set; }
    public double RollChance { get; set; }
    public double Chance { get; set; }
    public double Expected { get; set; }
    public double TriggerChance { get; set; }
    public int RollsMin { get; set; }
    public int RollsMax { get; set; }
    public bool Conditional { get; set; }
    public bool FirstKillOnly { get; set; }
    public bool Farmable => !Conditional && !FirstKillOnly && Expected > 0;
}

public sealed class SpawnPosition
{
    public int MapId { get; set; }
    public string Region { get; set; } = "";
    public string Location { get; set; } = "";
    public string NearestLocation { get; set; } = "";
    public double X { get; set; }
    public double Y { get; set; }
    public double Z { get; set; }
    public bool Conditional { get; set; }
    public int ConditionId { get; set; }
    public string Requirements { get; set; } = "";
    public int Count { get; set; }
    public double DistanceTo(SpawnPosition other) => Math.Sqrt(Math.Pow(X - other.X, 2) + Math.Pow(Y - other.Y, 2) + Math.Pow(Z - other.Z, 2));
}

public sealed record MaterialNeed(Material Item, int Required, int Owned, IReadOnlyList<Gem> UsedBy)
{
    public int Remaining => Math.Max(0, Required - Owned);
}

public sealed record FarmTarget(FarmingSource Source, SpawnPosition Position, IReadOnlyList<MaterialDrop> Drops, double Score);
public sealed record FarmStop(FarmTarget Target, IReadOnlyList<FarmTarget> Nearby, int MaterialCount, double Score);

public sealed record SourceDrop(FarmingSource Source, MaterialDrop Drop);
