# LANTERNFALL — Build log

## 2026-12-05 ~00:00 WIB — Session 1 (build start)
- Repo created (RenaldiRenaldi/lanternfall), anchor commit.
- References gathered: lighthouse at night, low-poly night island, fireflies valley,
  lantern on a stone path (refs/ in the workdir).
- Builder: Codex (gpt-6.1-sol via XingchiAPI), task BUILD-TASK.md.

## 2026-12-04 UTC — Session 1 / foundation
- Opened and studied all three requested reference images before changes.
- Vendored Three.js r160.1 (module distribution + classic runtime + MIT license).
- Added VESPER JSON level and offline script packer; direct file opening needs no fetch.
- Added responsive title/HUD/flow shell and gold/indigo visual system.
- Next: movement, lantern collision, procedural scene, then browser verification.

## Session 1 / playable loop
- Implemented 120 Hz physics, acceleration, variable jump height, 120 ms coyote time and jump buffer.
- Lantern projects a warm circular field; stone shaders and landing collision use the same field. Personal amber glow remains visible even with empty fuel.
- Added procedural keeper, faceted islands, sea, mountain silhouettes, stars, teal fireflies, and an octagonal lighthouse with amber beam.
- Added fuel drain/refills, three lives, restart/game over, pause, completion time/firefly/star-chart results.
- WebAudio-only hum, jump/pickup/fall/win sounds; audio starts on user input.
- Syntax check passed. Browser play verification next.

## Session 1 / first full browser crossing
- Served locally and played the complete level in headless Chromium with real keyboard/mouse events and controlled animation timestamps (no player state writes).
- Crossed all nine gaps, collected all eight fireflies, observed eight fuel increases, reached the lighthouse with three lives and three charts (9.72 simulated seconds).
- No page/console errors. Viewed title, play, and finish screenshots personally.
- Lowered background mountains for path readability and framed lighthouse on the title screen. Strengthened dawn palette at the goal after reviewing the finish image.
- Added repeatable browser QA script and level-format documentation. Checking edge cases and direct-file mode next.

## Session 1 / final verification — 2026-12-04 UTC (5 Dec WIB)

### Verified in Chromium 159 (Chrome for Testing 159.0.8154.6) / headless software WebGL
- HTTP play-through, actual key and mouse events, controlled animation timestamps:
  all ten islands, eight pickups with eight fuel increases, lighthouse completion,
  9.72 simulated seconds, three lives retained, all three charts awarded.
- Independent edge cases: jump after leaving the platform during coyote time;
  buffered jump immediately on landing; pause freezes fuel/time; aiming away
  ghosts the floor and causes a fall; three deaths produce game over; retry
  restores three lives and full fuel; portrait resize fills the canvas.
- Direct `file://index.html` with browser networking disabled and real animation
  frames: scene renders, movement/jump/fuel drain work, AudioContext runs and
  creates the ambient + jump oscillators. No HTTP requests, no page errors.
- Canvas explicitly checked at 1920×1080 and 800×1000. Local asset paths,
  JSON/bundle equality, one-level scope, and JS syntax pass.
- Personally viewed title/play/finish/game-over images and 1024/512 review sheets.
  Gold islands, ghost silhouettes, teal fireflies, keeper and lighthouse remain
  distinguishable; dawn haze now brightens the goal. Corrected subpixel stars.
- Screenshots and machine-readable route results are in local ignored `artifacts/`.
- Runtime HTML/CSS/JS/level/Three payload is ~703 KB uncompressed; complete source
  including the separately retained Three module is ~2 MB, excluding git/QA images.

### Performance limit / next check
- Offline first rendered 3D frame measured 3.04–3.20 s on this software-rendered
  VM, above the <2 s target. Earlier HTTP cold run was 3.6 s. Hardware-accelerated
  startup and 60 fps at 1080p are **not verified**. Profile on a desktop GPU before
  calling the performance target met; no fabricated hardware fps claim.
- The 9.72 s crossing is controlled-clock simulation time, not a human speedrun
  or a wall-clock performance measurement.
- Next session: human jump/aim feel feedback and hardware profiling first. Expand
  content only after this loop is accepted; no additional levels were built here.

### Reproduction
- `python3 -m http.server 8000`
- With optional Playwright installed: `node tests/browser.cjs http://127.0.0.1:8000`
  and `node tests/offline.cjs`. Set `CHROMIUM_PATH` for a preinstalled Chromium.
- This session used the existing Playwright npm cache + Chromium 159 (Chrome for Testing 159.0.8154.6) executable;
  no npm dependency or build step is required to play.
- Commits pushed after foundation, core loop, visual/QA pass, and final verification.
  No account creation, deployment, publishing, or jam submission performed.
