import test from 'node:test';
import assert from 'node:assert/strict';
import { runCoreTestSuite } from '../src/core/tests';
import { formName, growth } from '../src/core/forms';
import {
  getCreatureTotalXpForLevel as xp,
  getBondCeiling,
  isPetEligibleToEvolve,
  EVOLUTION_STAT_MULTIPLIERS,
  type OwnedPet,
} from '../src/core/rules';
import { createEmptySaveData, recordCatchInSave, migrateSaveData } from '../src/core/saveStore';

const report = runCoreTestSuite();
for (const check of report.results) test(check.name, () => assert.ok(check.passed, check.details));
const expected = {
  flicker: [
    ['Flicker', 'Flare', 'Lumen', 'Helios'],
    ['Flicker', 'Flara', 'Lumina', 'Aurora'],
  ],
  mossle: [
    ['Mossle', 'Sprig', 'Bramble', 'Thorn'],
    ['Mossle', 'Sprig', 'Bramble', 'Briar'],
  ],
  rustle: [
    ['Rustle', 'Bandit', 'Outlaw', 'Kingpin'],
    ['Rustle', 'Bandit', 'Outlaw', 'Kingpin'],
  ],
};
for (const species of ['flicker', 'mossle', 'rustle'] as const) {
  for (const gender of ['male', 'female'] as const) {
    test(species + ' ' + gender + ' progression and save round trip', () => {
      const pet = {
        species,
        gender,
        element: 'Dust',
        variant: 'Normal',
        id: 'test',
        eyeColour: 'dark_brown',
        character: 'Hardy',
        catchDate: new Date().toISOString(),
      } as OwnedPet;
      let size = 0;
      for (const stage of [0, 1, 2, 3]) {
        pet.evolutionStage = stage;
        const target = [13, 34, 50, 50][stage];
        assert.equal(formName(pet), expected[species][gender === 'male' ? 0 : 1][stage]);
        assert.ok(growth(pet) > size);
        size = growth(pet);
        pet.creatureXp = xp(target) - 1;
        assert.equal(isPetEligibleToEvolve(pet, 1000), false);
        pet.creatureXp++;
        assert.equal(isPetEligibleToEvolve(pet, 999), stage < 2);
        assert.equal(isPetEligibleToEvolve(pet, 1000), stage < 3);
        pet.evolutionDeclinedStage = stage;
        const data = recordCatchInSave(createEmptySaveData(), species, 'Good', pet);
        const saved = migrateSaveData(JSON.parse(JSON.stringify(data)));
        assert.equal(saved.activeCompanionId, pet.id);
        assert.equal(saved.ownedPets[0].evolutionDeclinedStage, stage);
        assert.equal(formName(saved.ownedPets[0]), formName(pet));
      }
    });
  }
}
test('bond caps and non-compounding multipliers', () => {
  assert.deepEqual(
    [1, 33, 34, 49, 50].map((level) => getBondCeiling(level)),
    [600, 600, 850, 850, 1000],
  );
  assert.deepEqual(Object.values(EVOLUTION_STAT_MULTIPLIERS), [1.25, 1.5, 2]);
});
