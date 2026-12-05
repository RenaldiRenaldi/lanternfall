# Level data, version 1

The 24 packed levels are authored in this directory. `vesper.json` (the
original `vesper-01` ID) and `ember01.json` are verified test fixtures and
remain byte-identical. IDs for the new files are `vesper02`–`vesper08`,
`ember02`–`ember08`, and `solenne01`–`solenne08`.

Coordinates are world units in a side-view XY plane; Y is up. Player positions
and platform Y values refer to feet/top.

- `spawn`: starting feet `{x,y}`.
- `fuel`: capacity, drain per active second, refill per firefly. The baseline
  remains capacity 100 before upgrades. VESPER/EMBER retain 3.2/s and +24;
  SOLENNE uses the measured Session 4a tuning documented in BUILD-LOG.
- `platforms`: center X, top Y, width, visual depth. All stone uses light
  collision. Optional `color`: `"any"` (default/white), `"gold"`, `"teal"`,
  or `"rose"`. ANY accepts every lantern colour. `"crumble": true` is
  reserved for SOLENNE: after the keeper first lands, the stone holds for
  1.5 active seconds, visibly cracks/fades for 0.5 seconds, then stays ghosted
  for the attempt.
- `fireflies`: collectible centers `{x,y}`; each is collected once per
  attempt. Optional `color` locks it to the same lantern colour as a stone.
  Fireflies refill the lantern by 24 and add one to the run-wide upgrade bank
  on first collection in that run. Retrying refills fuel but never banks the
  same firefly twice.
- `signs`: optional one-line tutorial labels `{x,y,text}` in world space.
  Signs introduce a mechanic the first time it appears; EMBER 01's signs are
  not repeated.
- `hazards`: every level has `{type:"sea",y}`. The additional types are:
  - `{type:"wisp",x,y,rangeX,rangeY,speed,phase}`: a slow, looping drift
    around its authored center. Contact removes exactly 15 LIGHT and knocks
    the keeper away; contact immunity lasts about one second.
  - `{type:"wind",x1,x2,y1,y2,direction,strength}`: a visible horizontal
    band that steadily accelerates an airborne keeper. Grounded keepers are
    unaffected. Direction is -1 or +1.
  - `{type:"bird",x1,x2,y,bob,speed,phase}`: constant-speed horizontal patrol,
    reflecting at x1/x2, with `sin(elapsed*.8+phase)*bob` vertical motion.
    Phase is a travel offset in units. Slow wing flaps, warm rim/pale belly;
    contact costs 10 LIGHT, shared one-second immunity, upward lift 1.2 and
    at most 0.6 units/s sideways on safe support (zero near ledges/in air).
    Exactly one in EMBER 07–08 and SOLENNE 04–08, high above normal jumps.
    EMBER 07 alone introduces it with a sign; no hit is needed to pass.
- `goal`: lighthouse base and completion position; land within one unit of X.
- `charts`: time target, firefly target, and three result descriptions.
- `par`: whole seconds, approximately a measured clean crossing × 1.15.
  Protected VESPER and EMBER 01 sources stay byte-identical: their pars live
  in `tools/protected-pars.json` and are applied when packing.
- `fork`, `chain`, `gauntlet`, and platform `route` are authoring/QA metadata.
  The engine uses normal geometry and colour fields only. Forks list platform
  indices for entry, upper/lower alternatives, and shared rejoin; chain lists
  consecutive platform indices; gauntlet identifies matching stone/fireflies.

## World content

VESPER is all ANY stone. It has 59 platforms total (the original ten plus
seven in each new level): 0/59 colour-locked. Wind first appears in VESPER 04.

EMBER has 57 platforms, including 19 colour platforms (33.3%). EMBER 06
forks into one narrow gold upper stone or two broad teal lower stones,
rejoining the ANY route. Gloom wisps first appear in EMBER 02.

SOLENNE has 70 platforms, including 30 coloured platforms (42.9%). SOLENNE
03, 05 and 07 use the same fork vocabulary. SOLENNE 05 chains gold → teal →
rose; SOLENNE 03 ends with three teal fireflies over matching teal stone.
Crumbling stone appears only in SOLENNE. Hazards, level names and goals
retain their original positions. SOLENNE 07/08 each lose one late firefly.

Per-level medals use the actual crossing time: gold ≤ par, silver ≤ 1.25×
par, bronze ≤ 1.6× par, otherwise no medal. The result screen shows par and
medal; crossing select shows the best medal. Per-level best time and medal
live in `bestLevels` inside the existing profile storage, separate from
world aggregate bests and run totals. New runs preserve best medals.

## Upgrades and scoring

Fireflies collected across crossings form a run-wide bank. It resets
when starting a new game. The shop appears at each world's end and offers three
upgrade lines, three tiers per line, including the starting tier. Purchases cost 6 then 12
fireflies to reach tiers 2 and 3. Capacity is 100/125/150 LIGHT; lit radius is
3.8/4.2/4.6 units. Magnet pickup radii are 0.85/1.36/1.87 units
(base, +60%, +120%). A full world with five pickups per level yields
about 40 banked fireflies, enough to fully upgrade two lines (36 fireflies).
The shop shows current tier, next effect, and price before purchase.

Leaderboard score is additive per completed level: 1000 completion points,
up to 500 time points from the chart target (500 at or under target, otherwise
proportional down to zero at twice target), and 100 per firefly. World and
total records are local bests only.

After editing JSON, run `python3 tools/pack-levels.py` and commit the JSON and
`bundle.js`. This bakes every level into a classic script, so `file://` and
static hosting need no runtime JSON fetch. Packing keeps VESPER first, then
sorts the remaining source files by name. The engine defaults to the original
VESPER ID; `?level=<id>` loads any packed level, and unknown IDs fall back to
VESPER. `?level=vesper01` aliases the preserved original `vesper-01` ID.
