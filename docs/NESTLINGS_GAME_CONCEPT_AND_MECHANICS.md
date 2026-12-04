# Nestlings — Complete Game Concept & Mechanics Document

**Document Version:** 1.0 (Generated from live codebase state — 2026-11-15)  
**Title:** *Nestlings* (`Nestlings: Milestone 1` + Milestone 2 Genetics/Breeding, Companion Bonding, Evolution & NestGym Expansion)  
**Genre:** 3D Creature-Catching, Stealth-Timing, Companion-Bonding, Genetics & Training Adventure  
**Platforms:** Web (React + TypeScript + Three.js + Vite SPA) & Server-Authoritative Roblox Target (`Luau` / `Rojo` / `DataStoreService`)

---

## 1. High-Level Concept & Design Pillars

**Nestlings** is a stylized 3D creature-collection and companion-raising game set inside a sunlit/dusk fantasy-infused city block, mossy park meadow, and lantern-lit brick alleyways. Players physically stalk wild creatures in 3D space using stealth movement and elemental berry lures, capture them via a skill-based **Resonance Ring** timing mini-game, unlock rare eye-linked **Elements** and **Royal** variants, breed lineages in physical **Nests**, bond with a 3-pet **Party**, train at the **NestGym**, and guide pets through **3 Evolution Stages**.

### Core Design Pillars
1. **Spatial Stealth & Skill-Based Capture (No RNG-Only Pokéballs):** Catching combines 3D positioning, stealth pacing (`Shift`/`C`), scent-based berry luring, and reflex timing on the contracting **Resonance Ring**.
2. **Visible Genetics & Determinism:** A pet's **Eye Colour** strictly reflects its **Element** (`Dust`, `Tide`, `Moss`, `Ember`, `Spark`). Ultra-rare `0.1%` **Heterochromia** produces dual-colored eyes representing **Dual-Element** lineage.
3. **Server-Authoritative Core Architecture:** All RNG rolls (`SeededRNG` Mulberry32), timing evaluation, genetics inheritance, XP progression, and economy rules live inside pure TypeScript modules (`/src/core`) designed for 1:1 parity with Roblox `Luau` server scripts.
4. **High-Contrast Fantasy RPG Presentation:** Stylized 5-step toon shading with procedural bump relief, inverted-hull ink outlines, volumetric sunbeams, occlusion-aware chase camera, and synthesized procedural WebAudio.

---

## 2. World Design, Zones & Camera System

The playable world spans a **60m × 60m (`[-30, +30]`)** continuous 3D environment surrounded by multi-layered forest canopies, distant mountain silhouettes, and atmospheric depth fog.

### 2.1 The Three Playable Habitat Zones
| Habitat ID | Zone Name | Visual Landmarks & Architecture | Ground Elevation | Element Spawn Weights |
| :--- | :--- | :--- | :--- | :--- |
| **`city`** | **City Block & Starter Rooftops** | Plaza paving, crosswalk road, glowing streetlamps, half-timbered stone-quoin buildings, wooden climbable ramp, Starter Rooftop deck (`X: [-6.2..1.2], Z: [-15.2..-5.8]`) with stone balustrade pillars & amber orbs, **NestGym** entrance, Nests | Street `Y = 0.10m`, Ramp `0.10m → 2.74m`, Rooftop `Y = 2.74m` | Dust `85%`, Spark `10%`, Ember `5%` |
| **`park`** | **Park Corner & Stream Meadow** | Rolling meadow grass, layered ink-outlined oak trees, wildflowers, pebbles, winding rutted dirt path, tranquil pond, white-water stream, walkable 3D stone-and-timber arched footbridge (`16.8, 1.5`), crystal-moss rock outcrops | `Y = 0.17m` | Moss `80%`, Dust `15%`, Tide `5%` |
| **`alley`** | **Brick Alleyways** | Twin narrow brick passages (`X ≈ -9.0` & `X ≈ -21.8`), overhead brick-and-timber gothic archways with hanging wrought-iron amber lanterns, string lights, wooden crates, hooped barrels, shiny bottle-cap props | `Y = 0.10m` | Dust `85%`, Spark `10%`, Ember `5%` |

*(Dev/test builds also include 5 single-element test habitats: `test_dust`, `test_tide`, `test_moss`, `test_ember`, `test_spark`.)*

### 2.2 Time-of-Day Lighting Presets
Players can toggle across 4 dynamic lighting moods from the HUD:
- **Day (Default):** Radiant golden-white key sunlight (`3.35`), crisp azure sky dome, deep forest-slate bounce shadows, soft sky-blue horizon haze.
- **Sunset:** Low-angle golden-hour sunlight (`-22, 16, 20`) casting volumetric golden light shafts across the rooftop and stream.
- **Dawn:** Warm peach twilight sky with violet-tinted rim lighting.
- **Night:** Deep navy dusk sky (`#0F172A` fog) with activated warm amber streetlamp `PointLight` illumination.

### 2.3 Camera & Occlusion Handling
- **Low Third-Person Adventure Camera:** Positioned behind and slightly above the explorer, looking ahead down the path with smooth exponential damping (`damp = 9.5`).
- **Orbit & Zoom:** Mouse drag / right-click / UI pan controls adjust yaw and pitch; scroll wheel adjusts follow distance.
- **Subject Focus Toggle:** Switchable between **`Player`** and **`Nearest Wild Pet`** focus.
- **Dual Anti-Occlusion System:**
  1. **Solid Raycast Pull-In:** Casts a ray from the followed subject to the desired camera position against solid buildings/terrain (ignoring sprites, outlines, and foliage) to pull the camera forward cleanly whenever a wall obstructs view.
  2. **Volumetric Canopy Fade:** Registered tree canopies and bushes whose bounding radius intersects the camera-to-subject line smoothly fade to **18% opacity** (and hide their ink outlines) so trees never obscure the player.

---

## 3. Controls & Interaction Scheme

### Desktop Controls
| Input | Action |
| :--- | :--- |
| **`W A S D` / Arrow Keys** | Move explorer in 3D space (`6.0 m/s` normal walk) |
| **`Shift` (Hold) / `C`** | Stealth Sneak (`3.0 m/s` — minimizes wild pet startle buildup) |
| **`Space` / `E` (Hold & Release)** | Charge & release the **Resonance Ring** when in range (`≤ 3.8m`) of a wild pet |
| **`E` (Tap near Interactive)** | Harvest Berry Bush / Open **NestGym** / Inspect **Nest Slot** |
| **`1` / `2` / `3`** | Quick-toss equipped Berry from Quick Berry Hotbar |
| **`F`** | Toggle Lead Companion mode (**Follow** vs **Stay / Sit**) |
| **`Tab`** | Open / Close **Nestclopedia** |
| **`Escape`** | Open / Close **Game Menu** or active modal |
| **Mouse Drag / Wheel** | Orbit camera / Zoom camera distance |

### Mobile / Touch Controls
- Automatically renders a dedicated virtual thumbstick (left) and contextual action buttons (right: Sneak, Catch Hold/Release, Quick Berries, Interact) on touch devices.

---

## 4. Species Roster & Base Attributes

Three launch species populate 9 fixed initial spawn points across the world (3 spawns per species), each built as an articulated 3D rig with custom animations (idle, walk/hop, startled flee, sleeping/wary moods):

| Species | Title & Habitat | Personality & Visual Design | Ring Tone | Sneak Required? | Flee Mult | Ring Speed / Duration | Base Stats (Atk / Def / SpA / SpD / Spd) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Flicker** | *The Rooftop City Bird* (`city`) | Sculpted goldcrest songbird with sunset-amber plumage, golden-cream breast shield, 5-plume crown crest, articulated primary/secondary wing feathers, fanned tail, and taloned feet | Harmonic Chime (`chime`) | Yes (`true`) | `1.60×` | `1.00×` / `1500ms` | `52 / 44 / 58 / 48 / 68` *(Total: 270)* |
| **Mossle** | *The Sleepy Park Pet* (`park`) | Drowsy verdant fox-cat with sculpted leaf saddle/mantle, crown dew-bud blossom, floppy ears, bushy tail, and 3D paw toe beans | Soft Forest Hum (`hum`) | Yes (`true`, `+0.02` sneak bonus window) | `1.45×` | `1.00×` / `1550ms` | `45 / 66 / 46 / 64 / 39` *(Total: 260)* |
| **Rustle** | *The Alley Raccoon* (`alley`) | Mischievous brindled raccoon with 3-blade cheek ruffs, notched ears, 7-segment ringed tail, and a gleaming metallic bottle-cap treasure | Bottle-Cap Rattle (`rattle`) | No (`false`) | `1.55×` | `1.05×` / `1450ms` | `64 / 42 / 54 / 44 / 66` *(Total: 270)* |

---

## 5. Stealth, Startle Progression, Bait & Catching Mechanics

### 5.1 Stealth & Startle Detection (`7.5m` Radius)
- **Normal Walking (`6.0 m/s`):** Entering within `7.5m` fills the pet's startle bar rapidly (`~1.0–1.2s` to trigger).
- **Sneak Walking (`3.0 m/s`):** Slowly raises wariness (`~4.5s` of continuous movement if the player never pauses).
- **Standing Still / Backing Out:** Decays startle/wariness back toward calm (`~5.0s` full decay).
- **Soothing Aura Perk:** An active Lead Companion at **Bond Lv 4+** reduces nearby wild pet startle accumulation speed by **25%**.
- **Consumable Bait Pause:** If a wild pet is eating a tossed elemental berry, its startle meter freezes.

### 5.2 Catch Difficulty Classification (4 Tiers)
All species currently default to **Lv1 Common**, with higher tiers selectable via the Tier Test Toggle in the Game Menu for testing/future species expansion:

| Difficulty Tier | Ring Speed Mult | Sweetspot Width Mult | Required Hits (Randomized) | Allowed Startle Stages |
| :--- | :--- | :--- | :--- | :--- |
| **Lv1 Common** | `1.00×` | `1.00×` | `1 – 2` hits | Stage 1 → Stage 2 → Stage 3 |
| **Lv2 Uncommon** | `1.28×` | `0.78×` | `2 – 3` hits | Stage 2 → Stage 3 *(Skips Stage 1)* |
| **Lv3 Rare** | `1.55×` | `0.60×` | `3 – 4` hits | Stage 3 only *(One shot!)* |
| **Lv4 Legendary** | `1.88×` | `0.46×` | `4 – 5` hits | Stage 3 only *(One shot!)* |

### 5.3 Three-Stage Startle & Relocation System
Instead of vanishing on a single mistake (for Common/Uncommon), startled pets react dynamically:
- **Stage 0 (Calm):** Wanders naturally around its home habitat spot (`1.0×` sweetspot, `1.0×` ring speed).
- **Stage 1 (Startled Lv1 — `!`):** Runs away to a new habitat spot away from the player without despawning. Next catch attempt has a **smaller sweetspot (`0.76×`)** and slightly faster ring (`1.12×`).
- **Stage 2 (Startled Lv2 — `!!`):** Relocates again away from the player. Next catch attempt has a **very small sweetspot (`0.48×`)** and **very fast ring (`1.65×`)**.
- **Stage 3 (Flee & Despawn — `!!!`):** Triggered on the final startle threshold **or immediately on any Failed catch throw** across all tiers. The pet sprints far away, shrinks out, and despawns.

### 5.4 Delayed Random Respawning
- When a wild pet is **caught** or **despawns via Stage 3**, it enters an inactive cooldown centered at **50 minutes (`3000s ± 300s`, i.e., 45–55 minutes)**.
- Upon respawn, it appears at a randomized valid spot within its habitat away from the player (`>= 10m` clearance). *(A Respawn All Pets button is available in the Game Menu for playtesting.)*

### 5.5 Resonance Ring Timing Mini-Game (`≤ 3.8m` Range)
1. Hold `Space` / `E` / Touch Catch to lock onto the nearest wild pet and project a 3D world-space contracting/expanding **Resonance Ring** around it (`1.0 → 0.0` on even cycles, `0.0 → 1.0` on odd cycles).
2. On each hit in the required multi-hit sequence, a randomized green target radius is generated in **`[0.22, 0.74]`** (adjacent hits shift by at least `0.14`).
3. Release inside the green sweetspot to register a hit:
   - **Perfect:** `|ringRadius - targetRadius| <= ((perfectWindow * 0.5 + sneakBonus * 0.5) + latencyTolerance) * windowScale`
   - **Good:** `|ringRadius - targetRadius| <= ((goodWindow * 0.5 + sneakBonus) + latencyTolerance) * windowScale`
   - **Fail:** Outside the Good window — immediately triggers Stage 3 flee & despawn.
4. **Modifiers:**
   - Default `perfectWindow = 0.05` (`0.055` Mossle), `goodWindow = 0.12` (`0.13` Mossle), `latencyToleranceMs = 45ms`.
   - Mossle sneak bonus: `+0.02` window width when sneaking.
   - Companion Bond Lv 2 Perk: `+5%` sweetspot expansion.

### 5.6 Foraging Bushes & Elemental Bait Lures
Five interactive **Foraging Bushes** exist across the Pondside Shrub, Park Grove, Sunlit Lawn, Alley Moss Cache, and Plaza Stone Planter:
- **Ember Berry** (`7.5m` scent radius) — Warm Ember heat; lures pets & freezes startle.
- **Tide Plum** (`7.5m` scent radius) — Oceanic mist; lures pets & lowers wariness.
- **Moss Nut** (`7.0m` scent radius) — Earthy seed; keeps wild pets calmly snacking.
- **Spark Currant** (`8.0m` scent radius) — Static zest; entices curious Flickers from afar.
- **Dust Acorn** (`7.2m` scent radius) — Universal reliable treat.
- **Bouncy Star Ball** — Toy tossed in 3D for companion Fetch play (`+Bond XP`).

---

## 6. Attributes, Elements, Variants & Character Matrix

Every caught or hatched pet deterministically receives the following traits from its `SeededRNG` encounter seed:

### 6.1 Eye Colour & Element Coupling
Eye color directly and exclusively signifies a pet's Element:

| Element | Eye Colour | Iris Hex | Lore Resonance |
| :--- | :--- | :--- | :--- |
| **Dust** | Dark Brown | `#523222` | Common dusk-born earth resonance |
| **Tide** | Sapphire Blue | `#38BDF8` | Rare water resonance near park ponds |
| **Moss** | Emerald Green | `#4ADE80` | Verdant canopy resonance in park corners |
| **Ember** | Crimson Red | `#F87171` | Hearth-fire resonance on sunset rooftops |
| **Spark** | Electric Violet | `#C084FC` | High-voltage twilight resonance near streetlamps |

### 6.2 Variants (`Normal` vs `Royal`)
- **Wild Odds:** `1%` (`0.01`) chance to roll **Royal** variant (shimmering golden plumage/coat + royal crown/particle aura).
- **Stat Benefit of Royal:**
  1. Grants a **`1.05×` (+5%) multiplier across all 5 stats**.
  2. Halves the Character penalty on the pet's hindered stat from **`0.90×` (-10%)** to **`0.95×` (-5%)**.

### 6.3 The 25 Characters (5×5 Stat Nature Matrix)
Each pet rolls one of 25 Characters across a `5 × 5` matrix (`Increased Stat` vs `Decreased Stat`). Non-diagonal Characters apply `+10%` (`1.10×`) to one stat and `-10%` (`0.90×`, or `0.95×` if Royal) to another; the 5 diagonal Characters (`Hardy`, `Docile`, `Bashful`, `Quirky`, `Serious`) are **Neutral (`1.00×` all)**:

| ↑ Boosted \ ↓ Lowered | Attack | Defense | Sp. Atk | Sp. Def | Speed |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Attack** | **Hardy** *(Neutral)* | Lonely | Adamant | Naughty | Brave |
| **Defense** | Bold | **Docile** *(Neutral)* | Impish | Lax | Relaxed |
| **Sp. Atk** | Modest | Mild | **Bashful** *(Neutral)* | Rash | Quiet |
| **Sp. Def** | Calm | Gentle | Careful | **Quirky** *(Neutral)* | Sassy |
| **Speed** | Timid | Hasty | Jolly | Naive | **Serious** *(Neutral)* |

### 6.4 Final Stat Calculation Formula
$$\text{Stat}_{\text{final}} = \text{round}\left(\text{BaseStat} \times \text{CharacterMult} \times \text{RoyalMult} \times \text{EvoMult}\right) + \text{TrainedStatPoints}$$

---

## 7. Breeding & Nest Mechanics (Milestone 2 Genetics Engine)

Players can breed pets at physical **Nest** locations in the world or via the **Breeding / Nests** interface.

### 7.1 Nest Slots & Unlocks
- **4 Total Nest Slots:**
  - **Slots 1 & 2:** Unlocked at Player Level 1.
  - **Slot 3:** Unlocks at **Player Level 5** (`1,160` cumulative XP).
  - **Slot 4:** Unlocks at **Player Level 10** (`21,370` cumulative XP).

### 7.2 Pairing Rules & Real-Time Egg Lifecycle
- **Eligibility:** Currently scoped to same-species **Flickers** in M2; requires **1 Male (`♂`) + 1 Female (`♀`)**; neither parent may currently sit on another nest.
- **Egg Lifecycle Timing (`21,600s` / 6 hours total):**
  1. **Breeding Stage (`0 – 4 hours` / `14,400s`):** Parents produce the egg (no egg visible in nest yet).
  2. **Incubating Stage (`4 – 6 hours` / `7,200s`):** Visually identical egg rests in the nest with zero hint of eye color, element, or Royal status until hatched.
  3. **Hatch-Ready (`6+ hours`):** Player hatches the egg to claim the baby and earn **+25 Player XP**.

### 7.3 Offspring Inheritance Formulas
1. **Eyes & Element (`rollOffspringEyes`):**
   - **99.9% Standard Inheritance:** Selects one parent `50/50` (`pairWeights = [0.5, 0.5]`) and copies a complete matching eye pair from that parent. (If a parent is heterochromic, picks one of its two colors `50/50`.)
   - **0.1% Heterochromia (`HETEROCHROMIA_RATE = 0.001`):** Draws **Eye 1** from Parent 1 and **Eye 2** from Parent 2, creating a **Heterochromic Dual-Element** offspring (impossible if both parents share the same single eye color).
2. **Royal Inheritance (`rollOffspringRoyal`):**
   - **Neither parent Royal:** `1%` (`0.01`) chance.
   - **One parent Royal:** `5%` (`0.05`) chance.
   - **Both parents Royal:** `10%` (`0.10`) chance.
3. **Gender & Character:** Fresh `50/50` gender roll and uniform `1/25` Character roll.

---

## 8. Companion Party, Bonding, Player Level & Evolution

### 8.1 3-Slot Party & Physical Follower
- Players configure up to **3 Party Slots**:
  - **Slot 1 (Lead Slot):** Spawns physically in the 3D world as an animated follower behind the player. Pressing **`F`** toggles **Follow** vs **Stay** mode.
  - **Slots 2 & 3:** Travel in the party reserve and receive half-rate shared bond gains from care activities.

### 8.2 Player Level Progression
- **XP Sources:** `+10 XP` per wild catch, `+25 XP` per hatched egg.
- **Level Curve:** Level 1 → 2 costs `100 XP`; each subsequent level multiplies cost by `1.75` rounded up to the nearest `10` (`100, 180, 320, 560, 980, 1720, 3010, 5270, 9230...`).

### 8.3 Companion Bond Levels & Daily UAE Allowance
Bond XP scales from **`0` to `1,000`** across 5 titles and unlocks passive gameplay perks when assigned as Lead:

| Bond Level | Title | Bond XP Range | Gameplay Perk |
| :--- | :--- | :--- | :--- |
| **Lv 1** | Acquaintance | `0 – 49` | Follows curiously behind you in the 3D world |
| **Lv 2** | Companion | `50 – 149` | **Calm Synergy:** Expands Resonance Ring sweet spot by **`+5%`** |
| **Lv 3** | Trusted Friend | `150 – 299` | **Keen Scent:** Chirps & hops alertly near harvestable berry bushes |
| **Lv 4** | Soulbound Partner | `300 – 499` | **Soothing Aura:** Slows nearby wild pet startle buildup rate by **`25%`** |
| **Lv 5** | Legendary Bond | `500 – 1000` | **Master Harmony:** Maximum bond mastery (required for Apex Stage 3 evolution) |

- **Care Actions & Daily Limits (Reset at `00:00 Asia/Dubai`, UTC+4):**
  - **Pet & Brush:** `+2.5` Bond XP (Lead) / `+1.25` (Slots 2 & 3).
  - **Play Fetch (Bouncy Star Ball):** `+5.0` Bond XP (Lead) / `+2.5` (Slots 2 & 3).
  - **Daily Allowance Cap per Slot:** `[15, 7.5, 7.5]` Bond XP per Dubai day.
- **Bond Ceilings by Creature Level:**
  - Creature `< Lv 34`: Bond capped at **`600`**
  - Creature `Lv 34 – 49`: Bond capped at **`850`**
  - Creature `Lv 50` or `Evolution Stage 3`: Bond capped at **`1000`**

### 8.4 Creature Leveling & 3-Stage Evolution
- **Creature Level Cap:** `Level 50`. Leveling from `L → L+1` costs **`200 + 20 * L` XP** (`Lv 1 → 2 = 220 XP`, `Lv 49 → 50 = 1180 XP`).
- **Evolution Eligibility & Cumulative Stat Multipliers:**
  - **Stage 0 → Stage 1:** Unlocks at **Creature Level ≥ 13** → **`1.25×`** total stats.
  - **Stage 1 → Stage 2:** Unlocks at **Creature Level ≥ 34** → **`1.50×`** total stats.
  - **Stage 2 → Stage 3 (Apex):** Unlocks at **Creature Level ≥ 50 AND Bond XP ≥ 1000** → **`2.00×`** total stats.
- Evolution triggers an interactive **Evolution Modal** with WebAudio fanfare; players can accept immediately or defer and evolve anytime later from the **Party** panel.

---

## 9. NestGym Training Mini-Games & Banked XP Economy

Located in the City Quarter (`NestGym`), players select any owned pet to play two skill-based mini-games:

### 9.1 Mini-Game 1: Strike Training (Attack Focus)
- **Gameplay:** Pods launch across 3 height lanes (`High`, `Mid`, `Low`) toward your trainee pet. Time lane strikes inside the strike zone (`center 28% ± 9%`) to smash pods while collecting floating bonus Stars (`+5 pts`, every `14s`).
- **Escalation & End Condition:** Difficulty ramps over `90s` (`1.2s → 0.55s` spawn interval; `2.3s → 1.35s` flight time). Taking **3 hits** ends the run.
- **Medal Thresholds:**
  - **Bronze (`15+ pts`):** `+15` raw Creature & Bond XP
  - **Silver (`35+ pts`):** `+25` raw Creature & Bond XP
  - **Gold (`60+ pts`):** `+40` raw Creature & Bond XP

### 9.2 Mini-Game 2: Obstacle Gauntlet (Speed Focus)
- **Gameplay:** A `45-second` side-scrolling obstacle course (`Space` / `ArrowUp` / Tap & Hold). Tap for low jumps over single **Hurdles (`34px`)**; hold for floaty high jumps over stacked **Double Hurdles (`110px`)** and **Floor Gaps (`64px`)**. Colliding causes a `550ms` stumble wobble.
- **Medal Thresholds:**
  - **Bronze (`8+ cleared`):** `+15` raw Creature & Bond XP
  - **Silver (`14+ cleared`):** `+25` raw Creature & Bond XP
  - **Gold (`18+ cleared`):** `+40` raw Creature & Bond XP

### 9.3 Banked Daily Training Allowance & Post-Final Stat Boosts
- **Daily Bank Economy:** Every owned pet receives **`+600 XP` per elapsed Dubai day**, banking up to **`1,800 XP` max** (`3 days` worth). Creature XP payouts deduct `min(rawMedalXP, remainingAllowance)`. Mini-games remain freely playable even at `0` remaining allowance.
- **Post-Final Permanent Stat Training (Evolution Stage 3 Pets):** Once a pet reaches Stage 3 (and Lv 50 cap), training medals grant **permanent Stat Points** instead of Creature XP:
  - **Strike Training** → trains **`Attack`**
  - **Obstacle Gauntlet** → trains **`Speed`**
  - **Payout & Cost:** Bronze = `+1 pt`, Silver = `+2 pts`, Gold = `+3 pts`. Each point costs **`200`** from the banked training allowance, up to a hard cap of **`+10` points per stat**.

---

## 10. Collection, Audio, Persistence & Roblox Architecture

### 10.1 Nestclopedia (Field Encyclopedia)
- Tracks species unlock status, total caught count, **5/5 Elements**, **Royal** discovery, best catch quality (`Perfect`/`Good`), and full **25/25 Character Matrix** completion per species.
- Features an interactive **3D & Concept Turntable** letting players inspect any caught individual or simulate any Element, Dual-Element heterochromia, Royal shimmer, Character modifier, Evolution Stage (`0–3`), and hear each species' unique Resonance Ring tone.

### 10.2 Procedural WebAudio Engine (`/src/audio/soundEngine.ts`)
Zero external audio files; everything is synthesized cleanly in real time via WebAudio oscillators and filters (flicker chimes, mossle low-pass hums, rustle bottle-cap rattles, bush rustles, heart chimes, throw whooshes, evolution arpeggios) with HUD Mute toggle.

### 10.3 Persistence, Dev Tools & Target Portability
- **Save System (`/src/core/saveStore.ts`):** `SaveDataV2` persisted in `localStorage` with lossless `V1 → V2` migration, full JSON **Export / Import**, and an isolated **Dev Mode** storage slot (`nestlings_save_v2_dev`) with teleport shortcuts, XP/Bond presets, tier/royal/instant-hatch/50%-heterochromia test toggles, and a built-in **20-Test Verification Suite** (`src/core/tests.ts`).
- **Roblox Studio Handoff (`/src/roblox/robloxAdapterReference.ts`):** Includes ready-to-use `default.project.json` Rojo mapping and `CatchService.server.luau` with matching 32-bit `Mulberry32` `SeededRNG` and server-side encounter timestamp validation for Roblox `DataStoreService`.

### 10.4 Parked / Future Milestone Scope (Noted in Codebase)
- **Milestone 4 Battle Balancing:** Full turn-based/arena combat formulas utilizing the 5 computed stats (`Attack`, `Defense`, `Sp. Atk`, `Sp. Def`, `Speed`) and Element matchups.
- **Cross-Species Breeding Policy:** Currently restricted to same-species Flickers in Milestone 2; cross-species rules remain intentionally gated for future design confirmation.
