# Level data, version 1

The 24 packed levels are authored in this directory. `vesper.json` (the
original `vesper-01` ID) and `ember01.json` are verified test fixtures and
remain byte-identical. IDs for the new files are `vesper02`–`vesper08`,
`ember02`–`ember08`, and `solenne01`–`solenne08`.

Coordinates are world units in a side-view XY plane; Y is up. Player positions
and platform Y values refer to feet/top.

- `spawn`: starting feet `{x,y}`.
- `fuel`: capacity, drain per active second, refill per firefly. The baseline
  remains capacity 100, drain 3.2, pickup 24. No content level changes it.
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

## World content

VESPER is all ANY stone. It has 59 platforms total (the original ten plus
seven in each new level): 0/59 colour-locked. Wind first appears in VESPER 04.

EMBER has 55 platforms total and 17 colour platforms (30.9%). EMBER 01 has
2/6 (33.3%), unchanged. Every later EMBER level has colour-locked fireflies;
gloom wisps first appear in EMBER 02.

SOLENNE has 64 platforms total and 24 coloured platforms (37.5%), with all
three colours and ANY stone in every level. Its later levels sequence colours
across a jump.
Crumbling stone appears only in SOLENNE. The lighthouse and goal frame every
crossing.

All levels keep the same 100 / 3.2 / 24 fuel settings. Each new crossing has
five pickups on its main route, placed over successive landings; fuel therefore
stays close to full on a clean route, while missed light and hazard contacts
still cost the run. Time targets ramp from 42 seconds in VESPER to 48 in EMBER
and 55 in SOLENNE.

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
