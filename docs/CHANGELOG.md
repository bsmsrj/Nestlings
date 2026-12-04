# Nestlings — Milestone 1 Change Log

Owner: **Basim**  
Target: **Milestone 1 (Playable 3D Slice — Shared Core + Roblox Adapter + Mobile/Web 3D Client)**

## 2026-10-20 — Milestone 1 Initial Build

1. **Step 1 & 2 (`nestlings-core` + `/src/data` JSON Tuning + Automated Unit Tests)**:
   - Added `/src/data/species.json` (`Flicker`, `Mossle`, `Rustle`), `/src/data/habitats.json` (`city`: 85% Dust / 10% Spark / 5% Ember; `park`: 80% Moss / 15% Dust / 5% Tide; `alley`: 85% Dust / 10% Spark / 5% Ember), `/src/data/elements.json` (`dark_brown` = Dust, `blue` = Tide, `green` = Moss, `red` = Ember, `violet` = Spark), and `/src/data/tuning.json` (Royal 1 in 100, Perfect 8%, Good 18%, 120ms latency tolerance).
   - Built deterministic Mulberry32 `SeededRNG` (`/src/core/rng.ts`) with zero engine imports.
   - Built server-authoritative catch resolver (`/src/core/rules.ts`), versioned `SaveStore` (`schemaVersion: 1`), and `migrateSaveData()` (`/src/core/saveStore.ts`).
   - Built automated 7-test verification suite including 100,000-roll distribution checks (`/src/core/tests.ts`).

2. **Step 3, 4, 5 & 6 (3D City Block Map, Composite Pet Models, Resonance Ring, Audio & Encyclopedia)**:
   - Built stylised 3D City Block with accessible Rooftop Ledge (`city`), lush Park Corner (`park`), and Brick Alleyway (`alley`).
   - Built multi-part smooth Pixar/Roblox-style 3D models (`THREE.Group`) for **Flicker** (glowing crest & wing tips), **Mossle** (sleepy fox-cat with leaf motif & bushy cream-tipped tail), and **Rustle** (alley raccoon holding a shiny bottle-cap treasure), with separate eye materials dynamically recoloured by rolled eye colour + Royal golden aura.
   - Implemented Aim & Drag throw + Resonance Ring timing mini-game with procedural Web Audio ring tones (`Chime`, `Hum`, `Rattle`).
   - Implemented Encyclopedia screen with silhouette unlocking, approved Nano Banana concept art display, element discovery badges, Royal tracker, and persistent autosave.

## 2026-10-20 — Focused Prototype Revision 2 (Follow-up Fixes)

1. **Genuinely Fast 1.5s Ring Cycle & Wall-Clock Timing**:
   - Set `"ringDurationMs": 1500` directly in `src/data/species.json` so the 1.5s cycle reaches actual live gameplay.
   - Guaranteed frame-rate independent calculation using wall-clock elapsed milliseconds from `performance.now()` (`(1.0 - 0.32) * 1500 = 1020ms` to the 32% sweet spot).
   - Updated all user-facing texts: Title screen description ("master the fast 1.5s Resonance Ring"), encounter HUD banner ("Fast Ring: 1.5s cycle · Target Sweet Spot: 32% (~1020ms) · Window: 5% Perfect / 12% Good"), and Pause > "Flicker Timing & Save Tools" verifier (computes against 1500ms, correctly validating a 1020ms tap as Perfect).
2. **Stair Wedge & Ramp Lip Fix**:
   - Added a smooth wooden entry wedge plank at the sidewalk base (`Z = -4.8, Y = 0.08`) to eliminate any stair lip.
   - Extended smooth ramp height interpolation in `getGroundHeightAt` to start seamlessly from the sidewalk at `Z = -4.6`.
   - Fixed Building A wall collision check in `App.tsx` so the wooden ramp (`X >= 0.75`) is never blocked by building walls.
   - Calibrated Rooftop Approach teleport to land cleanly on the flat sidewalk at `(2.1, 0.10, -3.6)` facing North (`Math.PI`) directly up the ramp (7.0m from Flicker, outside startle radius).
3. **Ghost Pet Model Fix**:
   - Restricted `flickerSpawns` in `App.tsx` strictly to `spawn_flicker_rooftop`, eliminating the second street-level Flicker spawn.
   - Removed the obsolete "Street Approach" button from the dock; the single canonical Flicker perches on the rooftop ledge.
   - Isolated `Pet3DPreview` DOM rendering and removed PMREMGenerator from modal previews to ensure pet turntable views never leak into the world scene.
4. **Runtime Error & Tab Crash Fix**:
   - Hardened `recordCatchInSave` with full defensive fallbacks for `encyclopedia` and `attemptHistoryBySpecies` to prevent any `TypeError: Cannot read properties of undefined` during catch recording.
   - Added defensive array checks in `CatchRevealModal.tsx` and `EncyclopediaModal.tsx`.
   - Reduced directional light shadow map from 2048x2048 to 1024x1024 and clamped pixel ratio to 1.5 to eliminate WebGL memory exhaustion and browser tab crashes.
   - Added a top-level React `ErrorBoundary` in `src/main.tsx` to gracefully catch and recover from any unexpected rendering exceptions.
