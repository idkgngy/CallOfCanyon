namespace CallOfCanyon.Models;

public sealed record ShotOutcome(bool Fired, bool TaggedTarget, bool IsComplete, int Ammo, int TargetsHit);
