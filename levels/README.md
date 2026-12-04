# Level data, version 1

`vesper.json` and `ember01.json` are the sources of truth. Coordinates are world units in a side-view
XY plane; Y is up. Player positions and platform Y values refer to feet/top.

- `spawn`: starting feet `{x,y}`.
- `fuel`: capacity, drain per active second, refill per firefly.
- `platforms`: center X, top Y, width, visual depth. All stone uses light collision. Optional `color`: `"any"` (default),
  `"gold"`, `"teal"`, or `"rose"`. ANY is white stone, solid under any lantern
  colour when lit; other stone is solid only when lit by matching light.
- `fireflies`: collectible centers `{x,y}`; each can be collected once per attempt.
  Optional `color` uses the same values; a locked firefly requires that lantern
  colour, remains visible while locked, and does not require aiming at it.
- `signs`: optional one-line tutorial labels `{x,y,text}` in world space.
- `hazards`: currently `{type:"sea",y}`; crossing this Y loses a life.
- `goal`: lighthouse base and completion position; land within one unit of X.
- `charts`: time target, firefly target, three result descriptions.

After editing JSON, run `python3 tools/pack-levels.py` and commit the JSON and
`bundle.js`. This tiny optional authoring step avoids runtime JSON fetches, so
both `file://` and static HTTP hosting work offline. Playing needs no build step.
Packing always puts VESPER first, EMBER second. The engine defaults to VESPER;
`?level=ember01` selects EMBER 01 (unknown IDs fall back to VESPER). Pause and
VESPER completion offer an EMBER entry. Completing VESPER and selecting Next
carries remaining lives into EMBER; fuel/pickups start fresh for the new level.
Q cycles gold → teal → rose → gold; 1/2/3 select directly. Switches have a
0.5 active-second cooldown, ignore repeated/early input, and cost no fuel.
Gold has a solid edge, teal dots, and rose dashes; runes also differ in shape.
