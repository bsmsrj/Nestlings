import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldTrip } from '../src/core/fieldTrip';
import { getEggStage } from '../src/core/genetics';
import {
  createEmptySaveData,
  recordBreedingInSave,
  hatchEggInSlot,
  recordCatchInSave,
  migrateSaveData,
} from '../src/core/saveStore';
import type { OwnedPet, SpeciesId, PetGender } from '../src/core/rules';
import { drills, rewardTraining } from '../src/core/gym';
import { freshFamily, outfit } from '../src/game/art/styling';

function pet(species: SpeciesId, gender: PetGender): OwnedPet {
  return {
    species,
    gender,
    id: species + gender,
    element: 'Dust',
    eyeColour: 'dark_brown',
    variant: 'Normal',
    character: 'Hardy',
    seedUsed: 173,
    creatureXp: 0,
    catchDate: new Date().toISOString(),
  };
}
test('a family shares hair and eyes and keeps twin equipment independent', () => {
  const f = freshFamily();
  f.Haru.trim = 3;
  f.Hana.charm = 2;
  f.hair = 3;
  f.eyes = 1;
  assert.equal(outfit(f, 'Hana').hair, outfit(f, 'Haru').hair);
  assert.equal(outfit(f, 'Hana').eyes, outfit(f, 'Haru').eyes);
  assert.equal(outfit(f, 'Hana').trim, 0);
  assert.equal(f.Haru.charm, 0);
});
test('all four lighting choices survive save migration', () => {
  for (const timeOfDay of ['day', 'night', 'dawn', 'sunset']) {
    const s = createEmptySaveData();
    s.timeOfDay = timeOfDay as typeof s.timeOfDay;
    assert.equal(migrateSaveData(JSON.parse(JSON.stringify(s))).timeOfDay, timeOfDay);
  }
});
test('stamps follow the real catch, medal, egg and hatch records after reload', () => {
  let save = createEmptySaveData();
  const one = pet('flicker', 'male'),
    two = pet('flicker', 'female');
  assert.equal(fieldTrip(save).filter((t) => t.earned).length, 0);
  for (const p of [one, two, pet('rustle', 'male'), pet('mossle', 'female')])
    save = recordCatchInSave(save, p.species, 'Good', p);
  assert.deepEqual(
    fieldTrip(save).map((t) => t.earned),
    [true, true, false, false, false, false],
  );
  save = rewardTraining(save, one.id, 'power', drills.power.medals[0] - 1).next;
  assert.equal(fieldTrip(save)[2].earned, false);
  save = rewardTraining(save, one.id, 'power', drills.power.medals[0]).next;
  const now = Date.now(),
    hour = 3600000,
    start = new Date(now).toISOString();
  save = recordBreedingInSave(save, 0, one, two, start);
  assert.deepEqual(
    fieldTrip(save, now).map((t) => t.earned),
    [true, true, true, true, false, false],
  );
  assert.equal(getEggStage(start, now + 4 * hour - 1), 'breeding');
  assert.equal(getEggStage(start, now + 4 * hour), 'incubating');
  assert.match(fieldTrip(save, now + 5 * hour)[4].hint, /incubating/);
  assert.match(fieldTrip(save, now + 6 * hour)[4].hint, /ready/);
  const hatched = hatchEggInSlot(save, 0, new Date(now + 6 * hour).toISOString()).nextSave;
  assert.deepEqual(
    fieldTrip(migrateSaveData(hatched)).map((t) => t.earned),
    [true, true, true, true, true, false],
  );
  hatched.ownedPets[0].evolutionStage = 1;
  assert.equal(
    fieldTrip(hatched).every((t) => t.earned),
    true,
  );
});
