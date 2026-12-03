namespace CallOfCanyon.Models;

public sealed record WeaponAsset(string Name, string FileName)
{
    public string AssetPath => $"models/{Uri.EscapeDataString(FileName)}";
}

public static class WeaponCatalog
{
    public static IReadOnlyList<WeaponAsset> All { get; } =
    [
        new("M21 EBR", "M21 EBR.glb"),
        new("MDR", "MDR.glb"),
        new("MK14", "MK14.glb"),
        new("MPX", "MPX.glb"),
        new("Mpa", "Mpa.glb"),
        new("Mpsd", "Mpsd.glb"),
        new("P226", "P226.glb"),
        new("P320", "P320.glb"),
        new("Precision Rifle Chassis", "Precision Rifle Chassis.glb"),
        new("RPG Launcher", "RPG Launcher.glb"),
        new("Revolver-AnsEmKwuu7", "Revolver-AnsEmKwuu7.glb"),
        new("Revolver", "Revolver.glb"),
        new("SR1MP", "SR1MP.glb"),
        new("SRSA1", "SRSA1.glb")
    ];
}
