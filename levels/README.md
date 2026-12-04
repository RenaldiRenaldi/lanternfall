# Level data, version 1

`vesper.json` is the source of truth. Coordinates are world units in a side-view
XY plane; Y is up. Player positions and platform Y values refer to feet/top.

- `spawn`: starting feet `{x,y}`.
- `fuel`: capacity, drain per active second, refill per firefly.
- `platforms`: center X, top Y, width, visual depth. All stone uses light collision.
- `fireflies`: collectible centers `{x,y}`; each can be collected once per attempt.
- `hazards`: currently `{type:"sea",y}`; crossing this Y loses a life.
- `goal`: lighthouse base and completion position; land within one unit of X.
- `charts`: time target, firefly target, three result descriptions.

After editing JSON, run `python3 tools/pack-levels.py` and commit the JSON and
`bundle.js`. This tiny optional authoring step avoids runtime JSON fetches, so
both `file://` and static HTTP hosting work offline. Playing needs no build step.
The engine currently loads the first packed level; future level selection can
use this same format. Session 1 contains only VESPER 01.
