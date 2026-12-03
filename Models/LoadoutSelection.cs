namespace CallOfCanyon.Models;

public sealed class LoadoutSelection(WeaponAsset weapon)
{
    public WeaponAsset Weapon { get; private set; } = weapon;

    public void Select(WeaponAsset weapon)
    {
        ArgumentNullException.ThrowIfNull(weapon);

        Weapon = WeaponCatalog.All.Single(asset => asset.FileName == weapon.FileName);
    }
}
