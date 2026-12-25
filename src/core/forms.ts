import registry from '../../evolutions/evolutions.json';
import type { OwnedPet } from './rules';

type PetForm = Pick<OwnedPet, 'species' | 'gender' | 'evolutionStage'>;
export function formName(pet: PetForm, stage = pet.evolutionStage ?? 0) {
  const line = registry.species.find((s) => s.base.toLowerCase() === pet.species);
  const names = line?.stages[stage]?.names;
  return (
    names?.shared ?? (pet.gender === 'male' ? names?.male : names?.female) ?? line?.base ?? pet.species
  );
}
export function growth(pet: PetForm) {
  // The save format counts evolutions from zero. The art registry numbers forms from one.
  const stage = pet.evolutionStage ?? 0;
  return pet.species === 'flicker'
    ? [1, 1.5, 2.15, 3.05][stage]
    : Object.values(registry.global_rules.relative_size_scale_approx)[stage];
}
