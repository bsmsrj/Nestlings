# Nestlings | Art and implementation agenda

25 December 2026 · Working direction for the current playable neighborhood

## Picture the first minute

Hana steps onto a tile crest. The short sweep of her scarf settles. A warm lamp, a rustle of pink leaves and a tiny airborne glint lead the eye to Flicker. The café gives the player a landmark to return to. The path to the right leads between nests and a stream. Rustle's lane to the left feels closer, darker and quieter. When a pet is approached, the surroundings recede and the rhythm becomes the clearest movement on screen.

Keep the boundary, three species and exploration controls. Combat, new zones, paid asset generation and story cinematics stay outside this pass. An approach may lead straight to Heartbeat Sync until combat is ready.

## Production order

| Pass | Work and assets | Review at gameplay distance |
| --- | --- | --- |
| 1 · Ground and silhouettes | Break up the plaza grid with tile variation, district paving, leaf shadows and a compass emblem. Replace flat grass cards. Grow branching crowns, flowers, shrubs and wind-blown petals. | At the start, the character's feet meet the paving. Moving through the park keeps the trainer and wild pet readable. |
| 2 · Places | Give Café Luma a curved awning, lit windows and a hand-lettered board. Finish the Gym entrance, alley arches, crates, baskets, bridge, nests, water surface and pond planting. | Follow either fork without the map. Inspect all sides of the café from the street, stairs and roof. Avoid changes to collision or spawn locations without traversal checks. |
| 3 · Light | Coordinate sky, street light, foliage, water, visible halos and moving highlights for dawn, day, sunset and night. Keep distant silhouettes cooler than the route. | Compare one fixed view at four hours and reload each save. Check with and without post-processing. |
| 4 · Motion | Keep Motion 02 Walk. Drive stops, direction changes, crouch and transitions from actual travel. Use individual signatures. Trigger the hand-led throw after the last beat. | Walk, run, stop at a wall, reverse, crouch, catch and return to idle with both twins. Inspect feet, hands, straps and floor contact. |
| 5 · Wildlife | Distinguish elemental accents from gold Royal lineage. Make the close-up anticipation, heartbeat, launch and reveal read as one action. Show an occupied nest without disclosing egg traits. | Verify normal and Royal across species, cues at low volume and muted, failed attempt and retry, and identical stored traits on reload. |
| 6 · Interface | Align the field HUD, map, guide, collection, care, breeding and Gym with the same cream, midnight teal, coral and amber palette. Give the pet priority over labels. | Inspect desktop, touch portrait and short landscape. Check keyboard order, clear tap areas, contrast, reduced motion and guidance for a new player. |
| 7 · Equipment and motion authoring | In a new versioned workspace, separate the fused twin meshes into fitted slots. Fit one alternate hair silhouette and garment before scaling up. Add attachment pivots, cloth clearance, hair chains and shared family tint masks. | Review both twins in neutral light and in the game. Swap, crouch, dash, turn and reload without holes, color leaks or a changed walk. Follow the separate Character Motion Plan. |
| 8 · Forms and delivery | Give evolved silhouettes and each Royal stage species-specific geometry. Review with the collection and hatch screens. Profile a crowded save, texture memory and input latency on real devices. | Compare all camera routes at a common viewport. Confirm action readability with bloom off. Restore a copy of an older save, exercise a full catch-to-training route and run the build, type check and tests. |

## Asset choices

Use local real-time geometry for responsive movement, cloth, animals, camera shots, water, wind, timing cues and lighting. Keep original art masters intact. Before commissioning art, show the exact gap in a capture. Optional Firefly work is reserved for non-interactive material such as a short illustrated chapter transition after story direction is set. No external generation is needed for the current playable pass.

## Review package

Use matching fresh browser sessions for the launch plaza, park, alley, pond, café, night, phone and catch. Keep comparison images and the pre-pass source archive in Nestlings-Studio/output/ArtPass-01. The captures are visual checks, not hardware performance measurements. Record delivered work separately from this agenda.

## Playable delivery · 25 December 2026

The scope is one enclosed neighbourhood, three base species and the existing non-combat systems. The working title for the short arrival scene is *First flight*. It uses the selected twin's Signature in the live town. A new player can skip it by moving. Returning players can open **Dress up** from the title or the pause menu without resetting progress.

| Playable now | How to review |
| --- | --- |
| Arrival, equipment and lighting | On the title screen, pick a twin and open Dress up. Rotate the explorer, zoom to the face, try a new hair or eye colour and switch twins. Wear the Compass. Check that jacket, trim and charm stay with their owner. |
| Travel | Use WASD to walk and drag to look. Hold X to run or Shift to sneak. Turn through the plaza and stop against a wall. Look at the boots, bag and ground shadow. Walk retains the original keys. Hold Shift after releasing movement to inspect Crouch. |
| Catch | Follow a gold dot, hold Shift on approach and press Space in range. Watch the beats and tap them back. Look for gold details and a crown on a Royal before approaching. The live element colours follow the eyes. |
| Collection and training | Open Journal and Party. Take a catch to NestGym. A medal unlocks the Wing charm. Collect all three species to unlock the Blossom. |
| Navigation | Press G or click the map for a destination and six field stamps. The line gives a bearing. Use streets and stairs to navigate around buildings. M still toggles sound. |
| Nests | The current pairing rule remains one male and one female Flicker. Two physical nests show a neutral egg after four hours of pairing. Incubation takes two more hours. The hatch screen reveals the traits. |
| World | Inspect the café stairway, archways, park flowers, stream, lilies and bridge. Click the sun or moon under the map to cycle the light. |

The retuned travel rates, pigment masks, accessory rewards, map stamps and camera staging are playable proposals. Save version 2 stays in place. The family palette and charm choices are browser-local preferences. Avatar choices travel between sessions in the same browser profile. They are separate from the pet save export.

### Evidence and remaining work

- Checked the production build with Brave on the Mac. Both twins reached Flicker, completed Heartbeat Sync and saved one catch in isolated browser profiles. Hana entered Pinpoint and Haru entered Crystal Break. Verified a colour change across twins, per-twin equipment and a reload.
- A separate development test forced Royal spawns only within that test page. A second isolated save used a past pairing timestamp. The egg appeared in the park, a baby hatched and the field stamps survived reload. These checks preserve normal odds and timers on the live build.
- The automated suite passes 64 tests. The build and TypeScript checks pass. The main bundle still triggers Vite's size warning. The desktop and emulated touch captures are visual checks. Device thermal behaviour, Safari performance, long sessions and competitive input latency need separate measurements.
- **Next asset pass** — separate hair, jacket and bottom meshes in a new Blender workspace. Test one fitted swap on each rig with crouch and reversal. The current dye masks operate on fused painted meshes. Fine hair, trim and skin borders can share a few pixels. Motion 03 combines fitted fabric, hair guides, authored ribbon motion, shape keys and a sprung charm. Full cloth and hair simulation remain open.
- **Next art review** — compare the angular props, distant treeline, procedural pet forms and evolved silhouettes with the title illustration. Keep the three-species limit while improving those assets. Combat design, public distribution and external art commissions remain deferred.

### Motion 03 review · 25 December 2026

Start in Dress up. Select Greeting and Zoom. Follow each twin's gaze through the turn, then compare the reaction in Celebrate. Rotate to see the clothing and hair from behind during Run. Stop by selecting Idle. Try Crouch, Sneak and Catch from the side. Each preview uses the live rig. The ring appears in a real encounter.

The game uses the Motion 03 GLBs under public/twins. The bind coordinates and painted texture also support the earlier colour choices. The Blender actions and nine shape keys are in the GLBs. The real-time eyes, mouth, fine hair, clasp, fabric tails and inertia are in src/game/art. A generic model viewer shows only the underlying rig and texture. The new performance and styling are awaiting review.

Both characters passed a Blender reimport and the 195-channel Walk check. On a 60 Hz sample grid, the lowest shoe vertex stayed within 3 mm of the floor in both crouches. Production tests in isolated Brave sessions caught a Flicker with each twin and entered the Gym. The review movie in the master folder uses the local game canvas. No audio is included in the movie.
