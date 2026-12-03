namespace CallOfCanyon.Models;

public sealed class PlayerModel
{
    public string Name { get; set; } = "Canyon Rookie";
    public string Team { get; } = "Canyon Runners";
    public int Health { get; private set; } = 100;
    public int TargetsTagged { get; private set; }

    public void ResetMatch()
    {
        Health = 100;
        TargetsTagged = 0;
    }

    public void RegisterTag() => TargetsTagged++;
}
