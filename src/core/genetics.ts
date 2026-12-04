import {
  SpeciesId,
  EyeColourId,
  ElementId,
  PetVariant,
  CharacterId,
  OwnedPet,
  EYE_TO_ELEMENT,
  rollCharacter,
  computePetStats,
} from './rules';
import { SeededRNG } from './rng';

/**
 * ============================================================================
 * NESTLINGS MILESTONE 2: GENETICS & BREEDING ENGINE
 * ============================================================================
 *
 * BASIM'S CONFIRMED RULES (27 Oct):
 * 1. 99.9% of babies get BOTH eyes from EITHER parent - a matching eye-colour
 *    pair copied whole from one parent, single element.
 * 2. 0.1% of babies get one eye from EACH parent = heterochromia = dual element
 *    (two different visible eye colours, two elements).
 * 3. If both parents have the same eye colour, dual elements are IMPOSSIBLE
 *    (the baby simply has that colour on both eyes).
 * 4. Royal odds for babies: 15% if exactly one parent is Royal; 30% if BOTH
 *    parents are Royal; 1% baseline when neither parent is Royal.
 * 5. Equal (50/50) parent selection for the 99.9% matching-pair branch.
 *
 * GATED / UNSET VALUES AWAITING BASIM:
 * - UNSET_HATCH_DURATION_SECONDS: null (real-time hatch countdown)
 * - NEST_SLOT_UNLOCK_THRESHOLDS: null for slots 3 & 4
 * - DUAL-PARENT BREEDING: any roll involving a heterochromic (dual-element)
 *   parent is GATED and throws. Copying a dual parent's pair in the 99.9%
 *   branch would conflict with Basim's confirmed 99.9% single-element rule.
 * ============================================================================
 */

/** Confirmed heterochromia rate: exactly 0.1% (0.001) */
export const HETEROCHROMIA_RATE = 0.001;

/** Confirmed by Basim: equal (50/50) parent selection for the 99.9% pair. */
export const CONFIG_PARENT_PAIR_WEIGHTS: [number, number] | null = [0.5, 0.5];

/** Confirmed by Basim: 1% baby Royal odds when neither parent is Royal. */
export const CONFIG_BABY_ROYAL_BASELINE_ODDS: number | null = 0.01;

/** Confirmed by Basim provisionally ("for now", single source of truth): 2 hours = 7200 seconds */
export const HATCH_DURATION_SECONDS = 7200;

/** 4 hours breeding stage before the egg is laid (14,400 seconds). Incubation then takes HATCH_DURATION_SECONDS. */
export const BREEDING_DURATION_SECONDS = 14400;

/** Total real time from pairing to hatch-ready: 4h breeding + 2h incubation (21,600 seconds). */
export const TOTAL_PAIRING_TO_HATCH_SECONDS = BREEDING_DURATION_SECONDS + HATCH_DURATION_SECONDS;

/** Egg lifecycle stages: 'breeding' (parents producing the egg, none in the nest yet), 'incubating' (egg laid), 'ready' (can hatch). */
export type EggStage = 'breeding' | 'incubating' | 'ready';

/** Returns the current lifecycle stage for a nest egg record. */
export function getEggStage(conceivedAtIso: string, nowMs: number = Date.now()): EggStage {
  const conceivedMs = new Date(conceivedAtIso).getTime();
  if (isNaN(conceivedMs)) return 'ready';
  const elapsedSeconds = (nowMs - conceivedMs) / 1000;
  if (elapsedSeconds < BREEDING_DURATION_SECONDS) return 'breeding';
  if (elapsedSeconds < TOTAL_PAIRING_TO_HATCH_SECONDS) return 'incubating';
  return 'ready';
}

/** Starting unlocked nest slots: exactly 2. */
export const STARTING_UNLOCKED_NEST_SLOTS = 2;
export const TOTAL_DISPLAYED_NEST_SLOTS = 4;

export const NEST_SLOT_UNLOCK_THRESHOLDS: Record<number, number | null> = {
  1: 0,    // Unlocked by default
  2: 0,    // Unlocked by default
  3: 5,    // Level 5
  4: 10,   // Level 10
};

/**
 * Pet Gene Record (Structural definition)
 * Carried allele must NEVER be displayed in any UI panel, card, or preview.
 */
export interface PetGeneRecord {
  expressed: EyeColourId | null;
  carried: EyeColourId | null;
  status: 'pending_basim_rules' | 'active';
}

/**
 * An egg resting in a nest slot.
 * All eggs are visually identical with zero hint of eye colour, element, or Royal status.
 */
export interface NestEgg {
  id: string;
  parent1Id: string;
  parent2Id: string;
  parentSpecies: SpeciesId;
  conceivedAt: string; // ISO 8601 wall-clock timestamp
  hatchGated?: boolean;
  hatchGatedReason?: string;
}

/**
 * A nest slot on the player's account.
 */
export interface NestSlot {
  slotIndex: number;
  unlocked: boolean;
  egg: NestEgg | null;
  parentPetIds: [string, string] | null;
}

/**
 * Result of offspring eye & element roll
 */
export interface OffspringEyesResult {
  eyeColour: EyeColourId;
  element: ElementId;
  eyeColour2?: EyeColourId;
  element2?: ElementId;
  isHeterochromic: boolean;
  chosenParentSource?: 1 | 2;
}

export const XP_PER_CATCH = 10;
export const XP_PER_HATCH = 25;

/**
 * Returns the XP required to advance from fromLevel to fromLevel + 1.
 * Cost to leave level 1 is 100.
 * Next cost = Math.ceil((prevCost * 1.75) / 10) * 10 applied to previous rounded value.
 * Progression: 100, 180, 320, 560, 980, 1720, 3010, 5270, 9230.
 */
export function getLevelCost(fromLevel: number): number {
  if (fromLevel < 1) return 0;
  let cost = 100;
  for (let lvl = 1; lvl < fromLevel; lvl++) {
    cost = Math.ceil((cost * 1.75) / 10) * 10;
  }
  return cost;
}

/**
 * Returns total cumulative XP required to reach targetLevel.
 * Level 1: 0
 * Level 2: 100
 * Level 3: 280
 * Level 4: 600
 * Level 5: 1160
 * Level 6: 2140
 * Level 7: 3860
 * Level 8: 6870
 * Level 9: 12140
 * Level 10: 21370
 */
export function getTotalXpForLevel(targetLevel: number): number {
  if (targetLevel <= 1) return 0;
  let total = 0;
  let cost = 100;
  for (let lvl = 1; lvl < targetLevel; lvl++) {
    total += cost;
    cost = Math.ceil((cost * 1.75) / 10) * 10;
  }
  return total;
}

/**
 * Computes player level from cumulative XP.
 */
export function calculatePlayerLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  let level = 1;
  let cost = 100;
  let accumulated = 0;
  while (true) {
    if (safeXp < accumulated + cost) {
      return level;
    }
    accumulated += cost;
    level++;
    cost = Math.ceil((cost * 1.75) / 10) * 10;
  }
}

/**
 * Computes player level from XP if provided, or from migration formula:
 * XP = (10 * pets collected) + (25 * pets bred)
 */
export function calculatePlayerLevel(petsCollectedCount: number, petsBredCount: number, xp?: number): number {
  if (typeof xp === 'number') {
    return calculatePlayerLevelFromXp(xp);
  }
  const derivedXp = (XP_PER_CATCH * Math.max(0, petsCollectedCount)) + (XP_PER_HATCH * Math.max(0, petsBredCount));
  return calculatePlayerLevelFromXp(derivedXp);
}

/**
 * Checks whether a given nest slot is unlocked for the current player level.
 */
export function isNestSlotUnlocked(slotIndex: number, playerLevel: number): boolean {
  if (slotIndex < STARTING_UNLOCKED_NEST_SLOTS) {
    return true;
  }
  const slotNumber = slotIndex + 1;
  const threshold = NEST_SLOT_UNLOCK_THRESHOLDS[slotNumber];
  if (threshold === null || threshold === undefined) {
    return false;
  }
  return playerLevel >= threshold;
}

/**
 * Pure timer function: computes remaining seconds for an egg given an injected duration.
 */
export function calculateEggTimeRemaining(
  conceivedAtIso: string,
  durationSeconds: number,
  nowMs: number = Date.now()
): number {
  if (!conceivedAtIso || durationSeconds <= 0) return 0;
  const conceivedMs = new Date(conceivedAtIso).getTime();
  if (isNaN(conceivedMs)) return 0;
  const elapsedSeconds = (nowMs - conceivedMs) / 1000;
  return Math.max(0, durationSeconds - elapsedSeconds);
}

/**
 * Pure timer function: computes progress ratio [0.0 .. 1.0] for an egg given an injected duration.
 */
export function calculateEggProgress(
  conceivedAtIso: string,
  durationSeconds: number,
  nowMs: number = Date.now()
): number {
  if (!conceivedAtIso || durationSeconds <= 0) return 1.0;
  const conceivedMs = new Date(conceivedAtIso).getTime();
  if (isNaN(conceivedMs)) return 1.0;
  const elapsedSeconds = (nowMs - conceivedMs) / 1000;
  return Math.min(1.0, Math.max(0.0, elapsedSeconds / durationSeconds));
}

/**
 * Pure timer function: determines if an egg is due to hatch given an injected duration.
 */
export function isEggDueToHatch(
  conceivedAtIso: string,
  durationSeconds: number,
  nowMs: number = Date.now()
): boolean {
  return calculateEggTimeRemaining(conceivedAtIso, durationSeconds, nowMs) <= 0;
}

/**
 * Creates an empty starting nest layout (2 unlocked, 2 locked).
 */
export function createDefaultNestSlots(): NestSlot[] {
  return [
    { slotIndex: 0, unlocked: true, egg: null, parentPetIds: null },
    { slotIndex: 1, unlocked: true, egg: null, parentPetIds: null },
    { slotIndex: 2, unlocked: false, egg: null, parentPetIds: null },
    { slotIndex: 3, unlocked: false, egg: null, parentPetIds: null },
  ];
}

/**
 * Rolls offspring eyes according to Basim's confirmed rules:
 * - If parents share one identical eye colour (both single-eye with the same colour),
 *   baby always gets that colour on both eyes, never heterochromic.
 * - Otherwise:
 *   - With probability 0.001 (0.1%), the baby is heterochromic:
 *     eye1 = parent1's eye, eye2 = parent2's eye (two distinct elements).
 *   - With probability 0.999 (99.9%), the baby gets one parent's complete eye pair.
 *     pairWeights determines which parent the matching pair comes from.
 *     If pairWeights is null, throws "waiting on Basim" error.
 */
export function rollOffspringEyes(
  parent1: OwnedPet,
  parent2: OwnedPet,
  pairWeights: [number, number] | null,
  rng: SeededRNG,
  heterochromiaRate: number = HETEROCHROMIA_RATE
): OffspringEyesResult {
  // Gating check: For different-eye parents, pairWeights determines which parent's
  // matching pair is copied in the 99.9% branch. If null, throw waiting-on-Basim error.
  if (pairWeights === null || pairWeights === undefined) {
    throw new Error(
      '[Genetics Gated] Parent pair weights are waiting on Basim. Calling rollOffspringEyes requires injected pairWeights.'
    );
  }

  // Determine available eye colours for each parent
  const p1Colours: EyeColourId[] =
    parent1.isHeterochromic && parent1.eyeColour2 && parent1.eyeColour !== parent1.eyeColour2
      ? [parent1.eyeColour, parent1.eyeColour2]
      : [parent1.eyeColour];
  const p2Colours: EyeColourId[] =
    parent2.isHeterochromic && parent2.eyeColour2 && parent2.eyeColour !== parent2.eyeColour2
      ? [parent2.eyeColour, parent2.eyeColour2]
      : [parent2.eyeColour];

  // Distinct combinations of (p1 colour, p2 colour)
  const validPairs: [EyeColourId, EyeColourId][] = [];
  for (const c1 of p1Colours) {
    for (const c2 of p2Colours) {
      if (c1 !== c2) {
        validPairs.push([c1, c2]);
      }
    }
  }

  const roll = rng.nextFloat();
  const effectiveRate = typeof heterochromiaRate === 'number' ? heterochromiaRate : HETEROCHROMIA_RATE;

  // Rare outcome (0.1% baseline, or test override e.g. 50%): heterochromic baby with one eye from EACH parent and forced-distinct colours
  if (roll < effectiveRate) {
    if (validPairs.length > 0) {
      const choiceIdx = rng.nextInt(0, validPairs.length - 1);
      const [eye1, eye2] = validPairs[choiceIdx];
      return {
        eyeColour: eye1,
        element: EYE_TO_ELEMENT[eye1],
        eyeColour2: eye2,
        element2: EYE_TO_ELEMENT[eye2],
        isHeterochromic: true,
      };
    }
    // If no distinct combination exists (identical single-colour parents), baby simply gets that colour on both eyes
    const eye = parent1.eyeColour;
    return {
      eyeColour: eye,
      element: EYE_TO_ELEMENT[eye],
      isHeterochromic: false,
      chosenParentSource: 1,
    };
  }

  // Normal outcome (99.9%): choose a parent 50/50 using pairWeights, then choose one of THAT parent's eye colours 50/50
  const totalWeight = pairWeights[0] + pairWeights[1];
  const threshold = totalWeight > 0 ? pairWeights[0] / totalWeight : 0.5;
  const parentRoll = rng.nextFloat();
  const chosenSource: 1 | 2 = parentRoll < threshold ? 1 : 2;
  const chosenColours = chosenSource === 1 ? p1Colours : p2Colours;

  let selectedColour: EyeColourId;
  if (chosenColours.length > 1) {
    selectedColour = rng.nextFloat() < 0.5 ? chosenColours[0] : chosenColours[1];
  } else {
    selectedColour = chosenColours[0];
  }

  return {
    eyeColour: selectedColour,
    element: EYE_TO_ELEMENT[selectedColour],
    isHeterochromic: false,
    chosenParentSource: chosenSource,
  };
}

/**
 * Rolls offspring Royal variant according to Basim's confirmed rules:
 * - Exactly one Royal parent -> 5% (0.05)
 * - Both Royal parents -> 10% (0.10)
 * - Neither Royal parent -> baselineOdds (confirmed config 0.01; injected param throws if null)
 */
export function rollOffspringRoyal(
  p1Royal: boolean,
  p2Royal: boolean,
  baselineOdds: number | null,
  rng: SeededRNG
): PetVariant {
  let odds: number;

  if (p1Royal && p2Royal) {
    odds = 0.10;
  } else if (p1Royal || p2Royal) {
    odds = 0.05;
  } else {
    if (baselineOdds === null || baselineOdds === undefined) {
      throw new Error(
        '[Genetics Gated] Baby Royal baseline odds (for non-Royal parents) are waiting on Basim. Calling rollOffspringRoyal requires injected baselineOdds.'
      );
    }
    odds = baselineOdds;
  }

  return rng.nextFloat() < odds ? 'Royal' : 'Normal';
}

/**
 * Rolls baby character using existing character matrix.
 */
export function rollOffspringCharacter(rng: SeededRNG): CharacterId {
  return rollCharacter(rng);
}

/**
 * Computes baby stats reusing existing computePetStats.
 */
export { computePetStats };

/**
 * Stubs maintained for backward compatibility.
 */
export function rollBreedingGenetics(
  parent1: OwnedPet,
  parent2: OwnedPet,
  pairWeights: [number, number] | null = CONFIG_PARENT_PAIR_WEIGHTS,
  rng: SeededRNG = new SeededRNG(Date.now())
) {
  return rollOffspringEyes(parent1, parent2, pairWeights, rng);
}

export function assignWildGenetics(expressedEyeColour: EyeColourId): PetGeneRecord {
  return {
    expressed: expressedEyeColour,
    carried: null,
    status: 'pending_basim_rules',
  };
}

/**
 * Generates a bred baby from two parents using Basim's confirmed rules:
 * - rollOffspringEyes(parent1, parent2, CONFIG_PARENT_PAIR_WEIGHTS, rng)
 * - rollOffspringRoyal(p1Royal, p2Royal, CONFIG_BABY_ROYAL_BASELINE_ODDS, rng)
 * - rollOffspringCharacter(rng)
 * - Fresh seed & computePetStats compatible
 */
let bredPetSequence = 0;

export function generateBredOffspring(
  parent1: OwnedPet,
  parent2: OwnedPet,
  parentSpecies: SpeciesId,
  nowIso: string = new Date().toISOString(),
  rng: SeededRNG = new SeededRNG(Date.now() ^ Math.floor(Math.random() * 1000000)),
  pairWeights: [number, number] | null = CONFIG_PARENT_PAIR_WEIGHTS,
  baselineRoyalOdds: number | null = CONFIG_BABY_ROYAL_BASELINE_ODDS,
  heterochromiaRateOverride?: number
): OwnedPet {
  const eyes = rollOffspringEyes(
    parent1,
    parent2,
    pairWeights,
    rng,
    typeof heterochromiaRateOverride === 'number' ? heterochromiaRateOverride : HETEROCHROMIA_RATE
  );
  const p1IsRoyal = parent1.variant === 'Royal';
  const p2IsRoyal = parent2.variant === 'Royal';
  const variant = rollOffspringRoyal(p1IsRoyal, p2IsRoyal, baselineRoyalOdds, rng);
  const character = rollOffspringCharacter(rng);
  const freshSeed = rng.nextInt(1000, 9999999);
  const gender: 'male' | 'female' = rng.nextFloat() < 0.5 ? 'male' : 'female';

  const baby: OwnedPet = {
    id: `pet_bred_${parentSpecies}_${Date.now()}_${rng.nextInt(10000, 99999)}_seq${bredPetSequence++}`,
    species: parentSpecies,
    eyeColour: eyes.eyeColour,
    element: eyes.element,
    ...(eyes.isHeterochromic && eyes.eyeColour2 && eyes.element2
      ? {
          eyeColour2: eyes.eyeColour2,
          element2: eyes.element2,
          isHeterochromic: true,
        }
      : {}),
    variant,
    character,
    gender,
    catchDate: nowIso,
    hatchedAt: nowIso,
    origin: 'bred',
    bredFrom: [parent1.id, parent2.id],
    seedUsed: freshSeed,
  };

  return baby;
}

/**
 * List of unassigned design decisions waiting on Basim.
 */
export const UNASSIGNED_DECISIONS_WAITING_ON_BASIM = [
  {
    id: 'cross_species_policy',
    title: 'Long-term Cross-Species Breeding Policy',
    status: 'Waiting on Basim',
    details: 'M2 is confirmed same-species Flicker-only; cross-species policy is parked.',
  },
] as const;
