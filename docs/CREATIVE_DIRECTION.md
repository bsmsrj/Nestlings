# Nestlings creative direction

Decision record opened 2026-12-24. Basim owns creative decisions. This file tracks intent separately from the playable build. Update affected sections as decisions change.

## Player promise

Notice an unusual creature, earn its trust through skill, then raise a companion worth keeping. Catch, breed, collect, train and battle feed one another. A player who loves Flicker should have several reasons to keep raising it and several viable ways to fight with it.

Start with a polished enclosed neighborhood and Flicker, Mossle and Rustle. The long-term ambition is broad creature variety through species, elements, inheritance, evolution and Royals. Keep the first playable area small until repeated encounters are fun.

## Approved direction

- Hana wears the A2 Lantern Scout design. Haru wears Skyline Courier. The teenage twins share family eye and hair colors while retaining separate default hair and costumes. Preserve customization as hair, clothing and accessories move. Walk is the accepted motion reference. Other motions need review for stiffness.
- Heartbeat Sync replaces the earlier ring mechanic as the intended catch. Approach carefully, weaken the wild pet in real-time combat, then use the Nest Lantern. Watch the rhythm and repeat it. Coordinate creature anticipation, visible pulses and sound. Players must be able to time it muted.
- Wild Royals are recognizable before approach. This supersedes the previous surprise-only wild reveal so players can deliberately slow down. Preserve the surprise for eggs. Gold markings express Royal lineage, elemental colors express affinity and Ascendance builds with combat energy. Royal encounters are more demanding. No paid guaranteed catches.
- 2026-12-24 | Hybrid arena approved. Preserve the identity of the encounter location during the transition. Restrict combat to a bounded local arena. The wider neighborhood is backdrop only, so the full overworld stays outside the fight.
- 2026-12-24 | Temporary battle aftermath. Keep visible traces of the fight at the encounter site when control returns to the trainer. Returning from the arena continues the same area visit, even if the engine rebuilds the scene. Restore the original environment on the next area reload. Keep these effects cosmetic and out of permanent saves.
- The trainer stays outside the arena. Directly control one pet from a party of up to three. Switch during combat and preserve each pet's energy. Basic hits build energy, charging trades mobility for energy, dodging spends energy and a full gauge enables the ultimate.
- Species defines the underlying moves and animations. Elements change their effects. Evolution adds mechanics and motion options. Flexible roles come from skill choices and training. Preserve species identity through movement and attack patterns.
- Ember, Tide, Moss, Spark and Dust form the initial set. Apply one mark and trigger a reaction with another element. A dual pet can combine its own elements. Every reaction needs solo value. Magnetism returns part of incoming damage to the attacker and can pull groups together.
- Keep 25 Natures across Attack, Defense, Elemental Attack, Elemental Resistance and Speed. Nature leaves Crit Rate and Crit Damage untouched. Speed affects movement, attack speed and dodge recovery with separate caps.
- Limited training allocation was chosen for build diversity. Earn points through stat-specific Nest Gym games. Use a shared per-pet budget, individual caps and retraining without sacrificing the pet or bond. The physical action in each nostalgic arcade game should explain the stat it trains.

## Playable build · 2026-12-25

- Battle design is deferred. Sneak into range, press Space or tap Catch and repeat the displayed rhythm. A successful catch uses the existing reveal, save, journal and companion systems. The wild spawn fixes its eyes and Royal status before the approach. Eggs retain their own inheritance rules.
- The current Motion 03 trial keeps the approved Motion 02 Walk. Dress up previews eight actions and lets players zoom in, turn and change colours without leaving the game. Hana waves and winks. Haru searches the skyline and nods. The twins react to a successful catch differently. The expressions and new costume layers are ready for review. Full garment swaps remain open.
- The last successful tap starts a 1.38-second shot of the ring throw. The release follows the hand 0.80 seconds into the shot. Beat windows, tap timestamps and grading remain unchanged. The new shot timing is a playtest choice.
- Seven NestGym games include Pinpoint for Crit Rate and Crystal Break for Crit Damage. Nature still affects five stats. The prototype uses 24 points after final evolution, 10 per stat, free redistribution, and preserves larger existing totals. These values are for playtesting. Crit points are stored without a combat conversion yet.

## Evidence and gaps

- The historical snapshot in docs/NESTLINGS_GAME_CONCEPT_AND_MECHANICS.md describes five stats, earlier catch rules and a post-final training model. Check src/core/rules.ts, src/core/genetics.ts, src/core/saveStore.ts and src/components/TrainingModal.tsx before changing those rules. The existing +10 per-stat limit and daily training allowance serve different purposes.
- Existing Nature effects are +10% and −10% or neutral. Royals get ×1.05 across the original five with a reduced −5% penalty. The treatment of new critical stats by Royal bonuses is open.
- Eyes identify elements independently of species. Preserve breeding-only dual elements and the existing inheritance baseline unless revised. Check the updated handoff in the parent folder for probabilities, bond and evolution gates.
- The standalone prototype at ../Ember Catch/Heartbeat Sync.html demonstrates Regular and Royal rhythm timing. The live game now uses its own implementation. Human difficulty still needs a playtest. See ../Twins 3D/Character Motion Plan.md for animation work.

## Open design work

The proposed 100 total and 40 per stat are examples. Decide the budget, conversion of points into combat effects, training unlock timing, retraining rules and treatment of old saves together. The ten proposed reaction names in pair order are Steam, Wildfire, Overload and Eruption for Ember with Tide, Moss, Spark and Dust. Tide adds Bloom, Electrocution and Quicksand with Moss, Spark and Dust. Moss adds Neurotoxin and Entangle with Spark and Dust. Spark with Dust gives Magnetism. Exact effects and values, same-element resonance, type multipliers, crit limits and Speed caps remain tuning proposals.
