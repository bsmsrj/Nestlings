import type { SaveDataV2 } from './saveStore';
import { getEggStage } from './genetics';
import { drills } from './gym';
import { SPECIES_LIST } from './rules';

export type Stop = { x: number; z: number; name: string };
export type Stamp = { label: string; hint: string; earned: boolean; stop?: Stop };

export function fieldTrip(save: SaveDataV2, nowMs = Date.now()): Stamp[] {
  const species = SPECIES_LIST.filter((s) => save.encyclopedia[s.id]?.unlocked);
  const missing = SPECIES_LIST.find((s) => !save.encyclopedia[s.id]?.unlocked);
  const gym = Object.values(drills).some(({ stat, medals }) => (save.gymRecords?.[stat] ?? 0) >= medals[0]);
  const hatch = save.petsBredCount > 0 || save.ownedPets.some((p) => p.origin === 'bred');
  const eggs = save.nestSlots.flatMap((s) => (s.egg ? [getEggStage(s.egg.conceivedAt, nowMs)] : []));
  const habitat = {
    flicker: { name: 'Lamp walk', x: -3.8, z: 6.4 },
    mossle: { name: 'Pond', x: 11.3, z: -9 },
    rustle: { name: 'Brick Lane', x: -9, z: -1 },
  };
  const family = { name: 'Nests', x: 10.2, z: -0.1 };
  return [
    {
      label: 'First heartbeat',
      earned: species.length > 0,
      hint: 'Sneak up to a gold dot. Watch the rhythm, then tap it back.',
      stop: habitat.flicker,
    },
    {
      label: 'Three neighbours',
      earned: !missing,
      hint: missing
        ? 'Find ' + missing.name + ' near ' + habitat[missing.id].name + '.'
        : 'Flicker, Mossle and Rustle are in your journal.',
      stop: missing ? habitat[missing.id] : undefined,
    },
    {
      label: 'On the podium',
      earned: gym,
      hint: 'Take a companion to NestGym. Win a medal in any event.',
      stop: { name: 'NestGym', x: 6, z: -4.9 },
    },
    {
      label: 'Feather the nest',
      earned: hatch || eggs.length > 0,
      hint: 'Pair a male and female Flicker in the park.',
      stop: family,
    },
    {
      label: 'A new generation',
      earned: hatch,
      hint: eggs.includes('ready')
        ? 'Your egg is ready. Open Nests to hatch it.'
        : eggs.includes('incubating')
          ? 'Your egg is incubating. Check Nests for the remaining time.'
          : 'Hatch a Flicker after four hours of pairing and two hours of incubation.',
      stop: family,
    },
    {
      label: 'Growing together',
      earned: save.ownedPets.some((p) => (p.evolutionStage ?? 0) > 0),
      hint: 'Train a partner to level 13, build your bond and evolve from Party.',
      stop: { name: 'NestGym', x: 6, z: -4.9 },
    },
  ];
}
