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
