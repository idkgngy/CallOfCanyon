namespace CallOfCanyon.Models;

public sealed class MatchState
{
    public const int TargetCount = 6;
    public const int MagazineSize = 16;
    private static readonly TimeSpan ShotCooldown = TimeSpan.FromMilliseconds(190);
    private readonly HashSet<int> _taggedTargets = [];
    private DateTimeOffset _lastShotAt;

    public int TargetsHit => _taggedTargets.Count;
    public int Ammo { get; private set; } = MagazineSize;
    public bool IsReloading { get; private set; }
    public bool IsComplete => TargetsHit >= TargetCount;

    public void Start()
    {
        _taggedTargets.Clear();
        Ammo = MagazineSize;
        IsReloading = false;
        _lastShotAt = DateTimeOffset.MinValue;
    }

    public bool TryFire()
    {
        var now = DateTimeOffset.UtcNow;
        if (IsComplete || IsReloading || Ammo == 0 || now - _lastShotAt < ShotCooldown)
        {
            return false;
        }

        Ammo--;
        _lastShotAt = now;
        return true;
    }

    public bool RegisterHit(int targetNumber)
    {
        return targetNumber >= 1 && targetNumber <= TargetCount && _taggedTargets.Add(targetNumber);
    }

    public bool BeginReload()
    {
        if (IsComplete || IsReloading || Ammo == MagazineSize)
        {
            return false;
        }

        IsReloading = true;
        return true;
    }

    public int CompleteReload()
    {
        if (IsReloading)
        {
            Ammo = MagazineSize;
            IsReloading = false;
        }

        return Ammo;
    }
}
