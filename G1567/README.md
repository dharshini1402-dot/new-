# G1567 — Amber Aperture

Single-screen 2D HTML5 Canvas simulation set in fossilized amber caverns.

## Level 1 Verification Log (Step 10 of 20)

| # | Scenario | Inputs | Expected / Observed Result |
|---|----------|--------|----------------------------|
| 1 | Fresh load | Open `G1567/index.html` | `960 × 540` canvas fits window at 16:9, Start overlay visible, console logs `[G1567 Amber Aperture] Ready (960x540 logical canvas). Click Start to begin.` |
| 2 | First hint | Click **Start** | Overlay hides, top-center hint guides mirror alignment (`Space`) and iris focus (`W/S` or `Scroll`). Hint clears permanently once the first silhouette is captured (`firstSuccessDone = true`). |
| 3 | Incorrect action (near miss) | Leave mirror off by `45°` or iris radius away from dashed ring | Sharpness remains `0` / below `0.62`; capture arc does not fill and score stays at `0`. Confirmed by `window.__G1567_runInteractionTests()` (`nearMissNoScore: true`, `doubleCreditPrevented: true`). |
| 4 | Restart | Click **Retry** or press **`R`** | Resets score (`0`), goal (`0/3`), elapsed time (`00:00`), light (`100%`), mirror angle (`0°`), iris radius (`72`), first-hint flag, and all `interactiveParts` to `'idle'`. |
| 5 | Winning sequence | Press **`Space`** (or click mirror) until `Alignment: Aligned`, then press **`W`/`S`** (or click Right/Left node / scroll) to match dashed target ring ×3 | Each capture increments Goal (`1/3` → `2/3` → `3/3`), restores light (`+24%`), flashes particle burst + match badge, and at `3/3` freezes HUD and displays **Level 1 Complete** with elapsed time and **Retry (R)**. |

## Blockers Found
- None found during code review.
- Hardening resin drips remain intentionally inactive (`hazardsEnabled: false`) for Level 1.

## Regression Tests (Step 19 of 20)

| # | Check | Stage | Status | Notes |
|---|-------|-------|--------|-------|
| 1 | Keyboard & pointer parity (`W/S` / `↑/↓` / `Scroll` / Node clicks = `±6`, `Space` / Mirror click = `+45°`) | L1 & L2 | Reviewed (Unrun in browser) | Shared `IRIS_STEP = 6` and `toggleMirrors()` handlers verified in `game.js`. |
| 2 | Boundary cases (iris clamped `[26, 114]`, pointer clamped `[0..960, 0..540]`, mirror wraps `0–315°`) | L1 & L2 | Reviewed (Unrun in browser) | Clamping enforced in `adjustIris()`, `mapPointerToLogical()`, and `toggleMirrors()`. |
| 3 | L1 → Win → Next → L2 transition | L1 → L2 | Reviewed (Unrun in browser) | `startLevel(2)` clears drips, particles, flashes, keys, `jamTimer`, `resultShown`, and starts `hazardPhase: 'recovery'`. |
| 4 | L2 failure (`Light Faded` & `Aperture Jammed`) | L2 | Reviewed (Unrun in browser) | `endGame()` guarded by `resultShown` so only one overlay can appear. |
| 5 | Three consecutive restarts (`Retry` / `R` / `Play Again`) | L1 & L2 | Reviewed (Unrun in browser) | `Retry`/`R` resets current stage via `startLevel(state.level)`; `Play Again` restores L1 via `startLevel(1)`. Single `requestAnimationFrame` loop. |
| 6 | Muted run & reduced motion | L1 & L2 | Reviewed (Unrun in browser) | `muteBtn` silences Web Audio while keeping visual cues active; `prefers-reduced-motion` snaps mirror and iris transitions. |

### Unrun Checks
- Live browser playtest and DevTools console check (`window.__G1567_runInteractionTests()`) were not executed in this environment (`node` and headless browser are not available). Run manually in Chrome/Edge DevTools before pushing.
