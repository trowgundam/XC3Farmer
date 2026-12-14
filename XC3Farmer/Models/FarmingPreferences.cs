using System.Text.Json.Serialization;

namespace XC3Farmer.Models;

[JsonConverter(typeof(JsonStringEnumConverter<FarmingCriterion>))]
public enum FarmingCriterion { SourceType, EnemyLevel, MaterialYield }

[JsonConverter(typeof(JsonStringEnumConverter<FarmingSourceType>))]
public enum FarmingSourceType { Fabricator, UniqueMonster, Gathering, OtherMonster }

public sealed class FarmingPreferences
{
    public List<FarmingCriterion> Criteria { get; set; } = [FarmingCriterion.SourceType, FarmingCriterion.EnemyLevel, FarmingCriterion.MaterialYield];
    public List<FarmingSourceType> SourceTypes { get; set; } = [FarmingSourceType.Fabricator, FarmingSourceType.UniqueMonster, FarmingSourceType.Gathering, FarmingSourceType.OtherMonster];
    public HashSet<FarmingSourceType> DisabledSourceTypes { get; set; } = [];

    [JsonIgnore]
    public bool IsValid => ValidOrder(Criteria) && ValidOrder(SourceTypes) &&
        DisabledSourceTypes is not null && DisabledSourceTypes.IsSubsetOf(Enum.GetValues<FarmingSourceType>());

    private static bool ValidOrder<T>(List<T>? order) where T : struct, Enum =>
        order is not null && order.Count == Enum.GetValues<T>().Length && order.ToHashSet().SetEquals(Enum.GetValues<T>());

    public static FarmingSourceType SourceType(FarmingSource source) => source.Kind switch
    {
        "Fabricator" => FarmingSourceType.Fabricator,
        "Enemy" => source.Unique ? FarmingSourceType.UniqueMonster : FarmingSourceType.OtherMonster,
        _ => FarmingSourceType.Gathering
    };

    public static string Label(FarmingCriterion criterion) => criterion switch
    {
        FarmingCriterion.SourceType => "Source type",
        FarmingCriterion.EnemyLevel => "Lower enemy level",
        _ => "Material yield"
    };

    public static string Label(FarmingSourceType type) => type switch
    {
        FarmingSourceType.Fabricator => "Fabricators",
        FarmingSourceType.UniqueMonster => "Unique monsters",
        FarmingSourceType.Gathering => "Gathering",
        _ => "Other monsters"
    };
}
