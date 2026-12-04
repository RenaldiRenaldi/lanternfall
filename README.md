# LANTERNFALL

**LIGHT IS THE PATH.** A side-view, low-poly platformer about carrying a small
light across a drowned archipelago. Stone exists only inside your lantern’s
light. Fireflies refill it. Reach the lighthouse.

Built from scratch for OpenGame Game Jam #1. Session 1 includes one complete
level: **VESPER 01 — The drowned shore**.

## Play locally

Open `index.html` directly in a desktop browser, or run:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. WebGL is required. All runtime assets are local;
there are no runtime fetches, fonts, CDNs, audio files, or build dependencies.

- **A / D**, **Left / Right**: move.
- **Space**, **W**, **Up**: jump. Release early for a shorter jump.
- **Mouse**: aim the lantern. Keep the next landing inside the gold pool.
- **Esc / P**: pause. Losing window focus also pauses.

Three lives per run. Falling restarts the level after confirmation. Fireflies
restore 24 light; the lantern burns 3.2 light per second. Earn three star charts
by reaching the beacon, gathering all eight fireflies, and finishing in 35 seconds.
Audio starts after pressing Start and uses only WebAudio synthesis.

## Development

Plain HTML, CSS, and JavaScript; Three.js r160.1 is vendored in `vendor/` with its
MIT license. The classic build supports direct file opening; the original module
build is also retained as requested. All meshes, effects, and sounds are procedural.

Level authoring: [levels/README.md](levels/README.md). Run
`python3 tools/pack-levels.py` only after changing JSON content. Physics runs at
120 Hz with 120 ms coyote time and input buffering. Browser QA uses read-only
`Lanternfall.snapshot()` / `project()` inspection; no gameplay cheat interface.

See [BUILD-LOG.md](BUILD-LOG.md) for verification and remaining work.

## License

Original game code: MIT, see LICENSE. Three.js: MIT, see vendor/THREE-LICENSE.txt.

Optional browser checks (Playwright is only a development dependency):

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.cjs http://127.0.0.1:8000
node tests/offline.cjs
```

Set `CHROMIUM_PATH` to use an existing Chromium binary. QA screenshots are written
to ignored `artifacts/`. The first test drives real keyboard/mouse inputs with a
controlled animation clock; the offline smoke test uses real animation frames
with browser networking disabled.
