# Call of Canyon

A small, browser-playable first-person paintball practice game built with C# and Blazor WebAssembly. C# owns the player, loadout, and match state; a small JavaScript module uses Three.js for WebGL rendering, GLB loading, and mouse/keyboard input.

## Run it

Install the .NET 10 SDK, then run:

```sh
dotnet run
```

Open the local URL printed by the development server. The game expects a desktop browser with WebGL support.

## Play

- Choose **Choose Loadout** to preview and equip any of the 14 models from the supplied GLB bundle.
- Choose **Deploy to Field** or **Quick Play** to enter the canyon practice map.
- Click the field to capture the mouse, use **W/A/S/D** to move, move the mouse to aim, and click to fire paintballs.
- Press **R** to reload. Tag all six colored targets to clear the field.
- Press **Escape** to release the mouse; use **Exit Match** to return to the menu.

The supplied weapon bundle contains firearm models rather than paintball-specific markers. The game presents those original GLB models as selectable paintball markers in a fictional, non-realistic practice field; no real-world functionality is implemented. First-person hands use the rifle-specific rigged pose from `Fps Rig AKM.glb` in the supplied FPS pack. The M21 is aligned to the rig's grip and handguard contact points; other selected models are fitted to the reference rifle's length. Three.js is vendored under `wwwroot/lib/three/` with its license.