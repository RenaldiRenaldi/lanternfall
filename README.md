# LANTERNFALL

**LIGHT IS THE PATH.** A side-view, low-poly platformer about carrying a small
light across a drowned archipelago. Stone exists only inside your lantern’s
light. Fireflies refill it. Reach the lighthouse.

Built from scratch for OpenGame Game Jam #1. Includes **VESPER 01 — The drowned
shore** and the short **EMBER 01** prismatic-light test crossing. Enter EMBER via
Next after VESPER, the pause menu, or `?level=ember01`. The title screen stays the
same; the HUD identifies the selected world after entering the night.

## Play locally

Open `index.html` directly in a desktop browser, or run:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. WebGL is required. All runtime assets are local;
there are no runtime fetches, fonts, CDNs, audio files, or build dependencies.

- **A / D**, **Left / Right**: move.
- **Space**, **W**, **Up**: jump. Release early for a shorter jump.
- **Mouse**: aim the lantern. Keep the next landing inside the light pool.
- **Q**: cycle GOLD → TEAL → ROSE; **1 / 2 / 3**: select directly. Switching
  has a 0.5-second active-play cooldown and costs no fuel. Early inputs are ignored.
- **Esc / P**: pause. Losing window focus also pauses.

VESPER stone accepts every light. In EMBER, coloured stone requires matching
light: gold has a solid edge and diamond runes, teal dots and rings, rose dashes
and crossed runes. Wrong-colour stone stays ghostly and cannot support you.
Fireflies with a lock ring stay visible but need matching light to collect.

Three lives per run. Falling restarts the level after confirmation. Fireflies
restore 24 light; the lantern burns 3.2 light per second. Earn three star charts
by reaching the beacon, gathering every firefly (eight in VESPER, four in EMBER), and finishing in 35 seconds.
Audio starts after pressing Start and uses only WebAudio synthesis.

## Development

Plain HTML, CSS, and JavaScript; Three.js r160.1 is vendored in `vendor/` with its
MIT license. The classic build supports direct file opening; the original module
build is also retained as requested. All meshes, effects, and sounds are procedural.

Level authoring: [levels/README.md](levels/README.md). Run
`python3 tools/pack-levels.py` only after changing JSON content. Physics runs at
120 Hz with 140 ms coyote time and input buffering. Browser QA uses read-only
`Lanternfall.snapshot()` / `project()` inspection; no gameplay cheat interface.

See [BUILD-LOG.md](BUILD-LOG.md) for verification and remaining work.

## License

Original game code: MIT, see LICENSE. Three.js: MIT, see vendor/THREE-LICENSE.txt.

Optional browser checks (Playwright is only a development dependency):

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.cjs http://127.0.0.1:8000
node tests/prismatic.cjs http://127.0.0.1:8000
node tests/offline.cjs
```

Set `CHROMIUM_PATH` to use an existing Chromium binary. QA screenshots are written
to `artifacts/` (ignored by default; prismatic review evidence is committed). The first test drives real keyboard/mouse inputs with a
controlled animation clock; the offline smoke test uses real animation frames
with browser networking disabled.
