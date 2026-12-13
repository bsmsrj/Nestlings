# Nestlings evolutions

This folder is the source of truth for the Nestlings evolution system, approved by the game owner (Basim Sirajudeen). It is structured so another AI can load it and answer questions or build from it without extra context.

## Read in this order

1. `evolutions.json` - the whole system as structured data: species, stages, names, unlock requirements, multipliers, sizes, design files, status.
2. `evolution-rules.md` - the same rules in prose, with the reasoning and approval trail.
3. One folder per base pet (`flicker/`, `mossle/`, `rustle/`) with a README, the approved design image for every stage, and an evolution chart image for the species.

## The system in one paragraph

Each of the three base pets (Flicker, Mossle, Rustle) has 4 forms: the base form plus 3 evolutions. Evolutions unlock at creature level 13, 34 and 50; the final evolution also requires 100% bond. Evolution is always optional: the game offers it once, a declined pet keeps levelling with no repeat pop-ups and can be evolved later from its options menu, losing nothing by waiting. Each evolved form applies a total stat multiplier of 1.25x, 1.5x and 2.0x respectively (totals per form, not compounded). Where male and female designs differ, the pair shares one name idea with a masculine and a feminine take, and stats are identical across sexes.

## Names (approved 2026-12-04; replaces the 2026-11-02 set)

| Species | Stage 1 (base) | Stage 2 | Stage 3 | Stage 4 |
| --- | --- | --- | --- | --- |
| Flicker | Flicker | Flare (m) / Flara (f) | Lumen (m) / Lumina (f) | Helios (m) / Aurora (f) |
| Mossle | Mossle | Sprig | Bramble | Thorn (m) / Briar (f) |
| Rustle | Rustle | Bandit | Outlaw | Kingpin |

Retired names that must not be used: Spark/Sparkle, Gleam/Glimmer, Daybreak/Dawn (Flicker); Sapling, Thicket, Sylvano/Sylvana (Mossle); Pilfer, Brigand, Ringleader (Rustle). Earlier crest/plume concepts (Crestling, Plumeling, Highcrest, Crownplume, Soarcrest, Grandplume) were deliberately left out.

## Status (2026-12-13)

- Names and per-stage designs: approved by the owner.
- Stat multipliers, level thresholds and the optional-evolution flow: built and tested in the milestone 3 dev build.
- In-game 3D models: not yet updated to these designs and names (graphics pass in progress).
