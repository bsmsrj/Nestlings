import {gradeSync,type Pattern} from './heartbeat';
import speciesData from '../data/species.json';
import habitatsData from '../data/habitats.json';
import elementsData from '../data/elements.json';
import tuningData from '../data/tuning.json';
import { SeededRNG } from './rng';
import type { SaveDataV2 } from './saveStore';
import { getBondLevel } from '../game/companion';

export type SpeciesId = 'flicker' | 'mossle' | 'rustle';
export type HabitatId =
  | 'city'
  | 'park'
  | 'alley'
  // TEST-ONLY habitats: small per-element blocks Basim asked for to test catches.
  // Each always yields its single element; production habitat weights are unchanged.
  | 'test_dust'
  | 'test_tide'
  | 'test_moss'
  | 'test_ember'
  | 'test_spark';
export type ElementId = 'Dust' | 'Tide' | 'Moss' | 'Ember' | 'Spark';
export type EyeColourId = 'dark_brown' | 'blue' | 'green' | 'red' | 'violet';
export type PetVariant = 'Normal' | 'Royal';
export type CatchQuality = 'Perfect' | 'Good' | 'Fail';
export type RingTone = 'chime' | 'hum' | 'rattle';

export type StatId = 'Attack' | 'Defense' | 'Sp. Atk' | 'Sp. Def' | 'Speed';

export type CharacterId =
  | 'Hardy'
  | 'Lonely'
  | 'Adamant'
  | 'Naughty'
  | 'Brave'
  | 'Bold'
  | 'Docile'
  | 'Impish'
  | 'Lax'
  | 'Relaxed'
  | 'Modest'
  | 'Mild'
  | 'Bashful'
  | 'Rash'
  | 'Quiet'
  | 'Calm'
  | 'Gentle'
  | 'Careful'
  | 'Quirky'
  | 'Sassy'
  | 'Timid'
  | 'Hasty'
  | 'Jolly'
  | 'Naive'
  | 'Serious';

export interface CharacterConfig {
  id: CharacterId;
  increasedStat: StatId;
  decreasedStat: StatId;
  isNeutral: boolean;
  summary: string;
}

export const STAT_ORDER: StatId[] = ['Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'];

export type TrainingStat = StatId|'Crit Rate'|'Crit Damage';
export const TRAINING_STATS:TrainingStat[]=[...STAT_ORDER,'Crit Rate','Crit Damage'];
export const STAT_COLORS: Record<StatId, { bg: string; text: string; border: string; hex: string }> = {
  Attack: { bg: 'bg-[#F4B171]/25', text: 'text-[#F6B87E]', border: 'border-[#F4B171]/50', hex: '#F4B171' },
  Defense: { bg: 'bg-[#FBE29A]/25', text: 'text-[#FDE68A]', border: 'border-[#FBE29A]/50', hex: '#FBE29A' },
  'Sp. Atk': { bg: 'bg-[#9DC1F5]/25', text: 'text-[#93C5FD]', border: 'border-[#9DC1F5]/50', hex: '#9DC1F5' },
  'Sp. Def': { bg: 'bg-[#ABD4A3]/25', text: 'text-[#86EFAC]', border: 'border-[#ABD4A3]/50', hex: '#ABD4A3' },
  Speed: { bg: 'bg-[#EA9A99]/25', text: 'text-[#FCA5A5]', border: 'border-[#EA9A99]/50', hex: '#EA9A99' },
};

/**
 * Exact 5x5 Character Matrix (Increased Stat rows vs Decreased Stat columns)
 */
export const CHARACTER_MATRIX: CharacterId[][] = [
  ['Hardy', 'Lonely', 'Adamant', 'Naughty', 'Brave'],
  ['Bold', 'Docile', 'Impish', 'Lax', 'Relaxed'],
  ['Modest', 'Mild', 'Bashful', 'Rash', 'Quiet'],
  ['Calm', 'Gentle', 'Careful', 'Quirky', 'Sassy'],
  ['Timid', 'Hasty', 'Jolly', 'Naive', 'Serious'],
];

export const CHARACTER_LIST: CharacterConfig[] = CHARACTER_MATRIX.flatMap((row, rIdx) =>
  row.map((id, cIdx) => {
    const increasedStat = STAT_ORDER[rIdx];
    const decreasedStat = STAT_ORDER[cIdx];
    const isNeutral = rIdx === cIdx;
    return {
      id,
      increasedStat,
      decreasedStat,
      isNeutral,
      summary: isNeutral
        ? 'Neutral (Balanced Stats)'
        : `↑ ${increasedStat} · ↓ ${decreasedStat}`,
    };
  })
);

export const CHARACTERS_BY_ID: Record<CharacterId, CharacterConfig> = Object.fromEntries(
  CHARACTER_LIST.map((c) => [c.id, c])
) as Record<CharacterId, CharacterConfig>;

export type CatchDifficultyClass = 'common' | 'uncommon' | 'rare' | 'legendary';
export type StartleStage = 0 | 1 | 2 | 3;

export interface CatchDifficultyTierConfig {
  id: CatchDifficultyClass;
  level: 1 | 2 | 3 | 4;
  label: string;
  shortLabel: string;
  ringSpeedMultiplier: number;
  sweetSpotWindowMultiplier: number;
  minHits: number;
  maxHits: number;
  /** Startle stages this tier can enter before Stage 3 (full flee & despawn) */
  allowedStartleStages: StartleStage[];
  badgeHex: string;
}

export const CATCH_DIFFICULTY_TIERS: Record<CatchDifficultyClass, CatchDifficultyTierConfig> = {
  common: {
    id: 'common',
    level: 1,
    label: 'Lv1 Common',
    shortLabel: 'Lv1 Common',
    ringSpeedMultiplier: 1.0,
    sweetSpotWindowMultiplier: 1.0,
    minHits: 1,
    maxHits: 2,
    allowedStartleStages: [1, 2, 3],
    badgeHex: '#34d399',
  },
  uncommon: {
    id: 'uncommon',
    level: 2,
    label: 'Lv2 Uncommon',
    shortLabel: 'Lv2 Uncommon',
    ringSpeedMultiplier: 1.28,
    sweetSpotWindowMultiplier: 0.78,
    minHits: 2,
    maxHits: 3,
    allowedStartleStages: [2, 3], // No Level 1 startling stage for Uncommon
    badgeHex: '#60a5fa',
  },
  rare: {
    id: 'rare',
    level: 3,
    label: 'Lv3 Rare',
    shortLabel: 'Lv3 Rare',
    ringSpeedMultiplier: 1.55,
    sweetSpotWindowMultiplier: 0.60,
    minHits: 3,
    maxHits: 4,
    allowedStartleStages: [3], // Only Level 3 applicable (one shot!)
    badgeHex: '#c084fc',
  },
  legendary: {
    id: 'legendary',
    level: 4,
    label: 'Lv4 Legendary',
    shortLabel: 'Lv4 Legendary',
    ringSpeedMultiplier: 1.88,
    sweetSpotWindowMultiplier: 0.46,
    minHits: 4,
    maxHits: 5,
    allowedStartleStages: [3], // Only Level 3 applicable (one shot!)
    badgeHex: '#fbbf24',
  },
};

export interface StartleStageModifier {
  stage: StartleStage;
  label: string;
  shortBadge: string;
  sweetSpotMultiplier: number;
  ringSpeedMultiplier: number;
  despawnsPet: boolean;
}

export const STARTLE_STAGE_CONFIG: Record<StartleStage, StartleStageModifier> = {
  0: {
    stage: 0,
    label: 'Calm',
    shortBadge: '',
    sweetSpotMultiplier: 1.0,
    ringSpeedMultiplier: 1.0,
    despawnsPet: false,
  },
  1: {
    stage: 1,
    label: 'Startled Lv1 · Smaller Sweetspot',
    shortBadge: '! Lv1',
    sweetSpotMultiplier: 0.76,
    ringSpeedMultiplier: 1.12,
    despawnsPet: false,
  },
  2: {
    stage: 2,
    label: 'Startled Lv2 · Tiny Sweetspot & Fast Ring',
    shortBadge: '!! Lv2',
    sweetSpotMultiplier: 0.48,
    ringSpeedMultiplier: 1.65,
    despawnsPet: false,
  },
  3: {
    stage: 3,
    label: 'Startled Lv3 · Fleeing Away!',
    shortBadge: '!!! FLEE',
    sweetSpotMultiplier: 0,
    ringSpeedMultiplier: 2.0,
    despawnsPet: true,
  },
};

/**
 * Computes the next StartleStage when a wild pet's startle bar fills (or on a failed catch):
 * - Common (Lv1): 0 -> 1 (relocates, smaller sweetspot) -> 2 (relocates, tiny sweetspot + very fast ring) -> 3 (flees & despawns)
 * - Uncommon (Lv2): skips Stage 1! 0 -> 2 (relocates, tiny sweetspot + very fast ring) -> 3 (flees & despawns)
 * - Rare (Lv3) & Legendary (Lv4): only Stage 3 is applicable! 0 -> 3 immediately (one shot)
 * - Any failed catch attempt immediately triggers Stage 3 across all classes.
 */
export function getNextStartleStage(
  currentStage: StartleStage,
  difficultyClass: CatchDifficultyClass,
  isFailedCatch: boolean = false
): StartleStage {
  if (isFailedCatch) return 3;
  if (difficultyClass === 'rare' || difficultyClass === 'legendary') {
    return 3;
  }
  if (difficultyClass === 'uncommon') {
    // Uncommon has no Level 1 startling stage: 1st startle -> Stage 2, 2nd startle -> Stage 3
    return currentStage === 0 ? 2 : 3;
  }
  // Common (Lv1): 0 -> 1 -> 2 -> 3
  if (currentStage === 0) return 1;
  if (currentStage === 1) return 2;
  return 3;
}

export interface EncounterCatchPlan {
  difficultyClass: CatchDifficultyClass;
  requiredHits: number;
  targetRadii: number[];
}

/**
 * Deterministically generates a random sweet-spot sequence and hit count for a catch attempt.
 * Sweet-spot radii are rolled in [0.22, 0.74] and consecutive hits shift by at least 0.12 so
 * every hit in a multi-hit sequence jumps to a noticeably different ring position.
 */
export function generateEncounterCatchPlan(
  encounterSeed: number,
  difficultyClass: CatchDifficultyClass = 'common'
): EncounterCatchPlan {
  const tier = CATCH_DIFFICULTY_TIERS[difficultyClass] || CATCH_DIFFICULTY_TIERS.common;
  const rng = new SeededRNG((encounterSeed ^ 0x5f3759df) >>> 0);
  const requiredHits = rng.nextInt(tier.minHits, tier.maxHits);
  const targetRadii: number[] = [];

  for (let i = 0; i < requiredHits; i++) {
    let candidate = 0.22 + rng.nextFloat() * 0.52; // [0.22, 0.74]
    if (i > 0) {
      const prev = targetRadii[i - 1];
      if (Math.abs(candidate - prev) < 0.14) {
        candidate = prev > 0.48 ? Math.max(0.22, prev - 0.22) : Math.min(0.74, prev + 0.22);
      }
    }
    targetRadii.push(Math.round(candidate * 1000) / 1000);
  }

  return {
    difficultyClass,
    requiredHits,
    targetRadii,
  };
}

/**
 * Rolls a randomized respawn delay in seconds centered around 50 minutes (3000s ± 300s).
 */
export function rollRandomRespawnDelaySeconds(seed?: number): number {
  const baseMs = TUNING.respawnDelayMs ?? 3000000;
  const varianceMs = (TUNING as { respawnVarianceMs?: number }).respawnVarianceMs ?? 300000;
  const r = typeof seed === 'number' ? new SeededRNG(seed).nextFloat() : Math.random();
  const offsetMs = (r * 2 - 1) * varianceMs;
  return Math.max(60, Math.round((baseMs + offsetMs) / 1000));
}

export interface SpeciesConfig {
  id: SpeciesId;
  name: string;
  subtitle: string;
  difficultyClass?: CatchDifficultyClass;
  habitat: HabitatId;
  habitatLabel: string;
  feel: string;
  personality: string;
  ringTone: RingTone;
  ringToneLabel: string;
  catchCharacter: string;
  catchTips: string;
  ringDurationMs: number;
  ringSpeed: number;
  startledRingSpeed?: number;
  perfectWindow: number;
  goodWindow: number;
  sneakBonusWindow?: number;
  requiresSneak: boolean;
  fleeSpeedMultiplier: number;
  conceptArt: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
  };
}

export interface HabitatConfig {
  id: HabitatId;
  name: string;
  description: string;
  elementWeights: Record<ElementId, number>;
}

export interface ElementConfig {
  id: ElementId;
  eyeColour: EyeColourId;
  eyeColourLabel: string;
  eyeHex: string;
  eyeIrisHex: string;
  badgeHex: string;
  description: string;
}

export type PetGender = 'male' | 'female';

export interface OwnedPet {
  id: string;
  species: SpeciesId;
  eyeColour: EyeColourId;
  element: ElementId;
  variant: PetVariant;
  character: CharacterId;
  catchDate: string;
  catchQuality?: 'Perfect' | 'Good';
  seedUsed: number;
  /** Milestone 2: Gender rolled 50/50 on catch and hatch */
  gender?: PetGender;
  /** Milestone 2: Optional second eye, set ONLY on heterochromic pets */
  eyeColour2?: EyeColourId;
  element2?: ElementId;
  isHeterochromic?: boolean;
  /** Milestone 2: Optional gene record (legacy pets leave both allele slots unset/null) */
  genes?: {
    expressed: EyeColourId | null;
    carried: EyeColourId | null;
    status: 'pending_basim_rules' | 'active';
  };
  /** Milestone 2: Origin of the pet */
  origin?: 'wild' | 'bred';
  /** Milestone 2: Parent pet IDs for bred pets */
  bredFrom?: [string, string];
  /** Milestone 2: Hatch timestamp for bred pets */
  hatchedAt?: string;
  /** Creature Progression: Experience points towards creature levels (cap 50) */
  creatureXp?: number;
  /** Creature Progression: Current evolution stage (0, 1, 2, 3) */
  evolutionStage?: number;
  /** Creature Progression: Stage at which player declined one-time evolution offer */
  evolutionDeclinedStage?: number;
  /** Post-final training: permanent stat points earned after stage 3 (approved 2026-11-01: Strike=Attack, Gauntlet=Speed, cap +10 per stat) */
  trainedStats?: Partial<Record<TrainingStat, number>>;
}

export interface EncyclopediaEntry {
  species: SpeciesId;
  unlocked: boolean;
  countCaught: number;
  elementsFound: ElementId[];
  charactersFound?: CharacterId[];
  royalFound: boolean;
  firstCaughtDate: string | null;
  bestQuality: 'Perfect' | 'Good' | null;
}

export interface ServerCatchRequest {
  encounterSeed: number;
  speciesId: SpeciesId;
  habitatId: HabitatId;
  ringStartTimestampMs: number;
  tapTimestampMs: number;
  isSneaking: boolean;
  isStartled: boolean;
  startleStage?: StartleStage;
  difficultyClass?: CatchDifficultyClass;
  targetRadiusOverride?: number;
  royalOddsOverride?: number;
}

export interface CatchResolution {
  quality: CatchQuality;
  normalizedRingRadius: number;
  targetRadius: number;
  timingError: number;
  pet: OwnedPet | null;
  isFirstSpeciesUnlock: boolean;
  isNewElementUnlock: boolean;
  isNewRoyalUnlock: boolean;
  isNewCharacterUnlock?: boolean;
}

export const SPECIES_LIST: SpeciesConfig[] = speciesData.species as SpeciesConfig[];
export const SPECIES_BY_ID: Record<SpeciesId, SpeciesConfig> = {
  flicker: SPECIES_LIST.find((s) => s.id === 'flicker')!,
  mossle: SPECIES_LIST.find((s) => s.id === 'mossle')!,
  rustle: SPECIES_LIST.find((s) => s.id === 'rustle')!,
};

export const HABITATS_BY_ID: Record<HabitatId, HabitatConfig> = habitatsData.habitats as Record<HabitatId, HabitatConfig>;
export const ELEMENTS_BY_ID: Record<ElementId, ElementConfig> = elementsData.elements as Record<ElementId, ElementConfig>;
export const TUNING = tuningData;

export const EYE_TO_ELEMENT: Record<EyeColourId, ElementId> = {
  dark_brown: 'Dust',
  blue: 'Tide',
  green: 'Moss',
  red: 'Ember',
  violet: 'Spark',
};

export const ELEMENT_TO_EYE: Record<ElementId, EyeColourId> = {
  Dust: 'dark_brown',
  Tide: 'blue',
  Moss: 'green',
  Ember: 'red',
  Spark: 'violet',
};

export function ringPassMs(
  species: SpeciesConfig,
  isStartled = false,
  difficultyClass?: CatchDifficultyClass,
  startleStage: StartleStage = 0,
) {
  const effectiveClass = difficultyClass ?? species.difficultyClass ?? 'common';
  const tierCfg = CATCH_DIFFICULTY_TIERS[effectiveClass] || CATCH_DIFFICULTY_TIERS.common;
  const stageCfg = STARTLE_STAGE_CONFIG[startleStage] || STARTLE_STAGE_CONFIG[0];

  let speed = species.ringSpeed * tierCfg.ringSpeedMultiplier * stageCfg.ringSpeedMultiplier;
  if (startleStage === 0 && isStartled && species.startledRingSpeed) {
    speed = species.startledRingSpeed * tierCfg.ringSpeedMultiplier;
  }

  return species.ringDurationMs / Math.max(0.1, speed);
}

// Touch events can be delivered after multiple renders. Match the input time to the last committed frame.
export interface RingFrame {
  sampledAt: number;
  committedAt: number;
}
export function lastVisibleRing(frames: readonly RingFrame[], releasedAt: number) {
  for (let i = frames.length - 1; i >= 0; i--) {
    if (frames[i].committedAt <= releasedAt) return frames[i].sampledAt;
  }
  return 0;
}

// A player releasing on a visible hit should keep its grade through a short render delay.
// Never accept a frame from an earlier press or one more than 120 ms old.
export function ringReleaseMs(elapsedMs: number, visibleMs: number, passMs: number, target: number) {
  const actual = Math.max(70, elapsedMs);
  if (visibleMs < 70 || visibleMs > actual || actual - visibleMs > 120) return actual;
  const error = (ms: number) => Math.abs(Math.abs(1 - ((ms / passMs) % 2)) - target);
  return error(visibleMs) < error(actual) ? visibleMs : actual;
}

export function missDirection(elapsedMs: number, passMs: number, target: number) {
  const t = Math.max(0, elapsedMs) / passMs;
  const pass = Math.floor(t);
  return t - pass < (pass % 2 ? target : 1 - target) ? 'Early' : 'Late';
}

/**
 * Computes the normalized expanding-and-shrinking Resonance Ring radius in [0, 1] at a given elapsed time.
 * Incorporates species baseline speed, difficulty tier multiplier (Common..Legendary), and StartleStage speed penalty.
 */
export function computeNormalizedRingRadius(
  elapsedMs: number,
  species: SpeciesConfig,
  isStartled: boolean = false,
  difficultyClass?: CatchDifficultyClass,
  startleStage: StartleStage = 0,
): number {
  const effectiveDuration = ringPassMs(species, isStartled, difficultyClass, startleStage);
  const clampedElapsed = Math.max(0, elapsedMs);
  const totalCycles = clampedElapsed / effectiveDuration;
  const cycleIndex = Math.floor(totalCycles);
  const cycleProgress = totalCycles - cycleIndex;
  // Even cycles (0, 2, 4...): shrink 1.0 -> 0.0; Odd cycles (1, 3, 5...): expand 0.0 -> 1.0
  return cycleIndex % 2 === 0 ? 1.0 - cycleProgress : cycleProgress;
}

export interface RingTimingOptions {
  targetRadius?: number;
  difficultyClass?: CatchDifficultyClass;
  startleStage?: StartleStage;
}

/**
 * Evaluates Perfect / Good / Fail from the ring's normalized radius vs the sweet-spot target radius.
 * Incorporates difficulty tier sweetspot scaling, StartleStage penalty (Stage 1 smaller, Stage 2 very small),
 * sneak bonus, and latency tolerance window.
 */
export function evaluateRingTiming(
  normalizedRadius: number,
  species: SpeciesConfig,
  isSneaking: boolean,
  latencyToleranceNormalized: number = 0.015,
  options?: RingTimingOptions
): {
  quality: CatchQuality;
  timingError: number;
  targetRadius: number;
  effectivePerfectHalfWidth: number;
  effectiveGoodHalfWidth: number;
} {
  const target = options?.targetRadius ?? TUNING.targetRingNormalizedRadius;
  const effectiveClass = options?.difficultyClass ?? species.difficultyClass ?? 'common';
  const tierCfg = CATCH_DIFFICULTY_TIERS[effectiveClass] || CATCH_DIFFICULTY_TIERS.common;
  const stageCfg = STARTLE_STAGE_CONFIG[options?.startleStage ?? 0] || STARTLE_STAGE_CONFIG[0];

  const windowScale = tierCfg.sweetSpotWindowMultiplier * stageCfg.sweetSpotMultiplier;
  const sneakBonus = species.requiresSneak && isSneaking ? (species.sneakBonusWindow ?? 0) * windowScale : 0;

  const effectivePerfectHalfWidth =
    (species.perfectWindow * 0.5 + sneakBonus * 0.5) * windowScale + latencyToleranceNormalized * windowScale;
  const effectiveGoodHalfWidth =
    (species.goodWindow * 0.5 + sneakBonus) * windowScale + latencyToleranceNormalized * windowScale;

  const timingError = Math.abs(normalizedRadius - target);

  if (timingError <= effectivePerfectHalfWidth) {
    return {
      quality: 'Perfect',
      timingError,
      targetRadius: target,
      effectivePerfectHalfWidth,
      effectiveGoodHalfWidth,
    };
  }
  if (timingError <= effectiveGoodHalfWidth) {
    return {
      quality: 'Good',
      timingError,
      targetRadius: target,
      effectivePerfectHalfWidth,
      effectiveGoodHalfWidth,
    };
  }
  return {
    quality: 'Fail',
    timingError,
    targetRadius: target,
    effectivePerfectHalfWidth,
    effectiveGoodHalfWidth,
  };
}

/**
 * Rolls eye colour and corresponding element based on habitat weights using injected SeededRNG.
 * Eye colour strictly determines element:
 * dark_brown = Dust, blue = Tide, green = Moss, red = Ember, violet = Spark.
 */
export function rollEyeAndElement(
  habitatId: HabitatId,
  rng: SeededRNG
): { eyeColour: EyeColourId; element: ElementId } {
  const habitat = HABITATS_BY_ID[habitatId] || HABITATS_BY_ID.city;
  const weights = habitat.elementWeights;
  const roll = rng.nextFloat();

  const orderedElements: ElementId[] = ['Dust', 'Moss', 'Spark', 'Ember', 'Tide'];
  let cumulative = 0;

  for (const el of orderedElements) {
    const w = weights[el] ?? 0;
    if (w > 0) {
      cumulative += w;
      if (roll < cumulative) {
        return {
          element: el,
          eyeColour: ELEMENT_TO_EYE[el],
        };
      }
    }
  }

  // Fallback for floating point rounding at 1.0
  return {
    element: 'Dust',
    eyeColour: 'dark_brown',
  };
}

/**
 * Rolls Normal vs Royal variant (1 in 100 in M1 by default).
 */
export function rollRoyalVariant(rng: SeededRNG, royalOddsOverride?: number): PetVariant {
  const odds = royalOddsOverride !== undefined ? royalOddsOverride : TUNING.royalOdds;
  const roll = rng.nextFloat();
  return roll < odds ? 'Royal' : 'Normal';
}

/**
 * Deterministically rolls one of the 25 Characters (Natures) from the 5x5 stat matrix.
 */
export function rollCharacter(rng: SeededRNG): CharacterId {
  const idx = rng.nextInt(0, CHARACTER_LIST.length - 1);
  return CHARACTER_LIST[idx].id;
}

const SPECIES_BASE_STATS: Record<SpeciesId, Record<StatId, number>> = {
  flicker: {
    Attack: 52,
    Defense: 44,
    'Sp. Atk': 58,
    'Sp. Def': 48,
    Speed: 68,
  },
  mossle: {
    Attack: 45,
    Defense: 66,
    'Sp. Atk': 46,
    'Sp. Def': 64,
    Speed: 39,
  },
  rustle: {
    Attack: 64,
    Defense: 42,
    'Sp. Atk': 54,
    'Sp. Def': 44,
    Speed: 66,
  },
};

/**
 * Evolution stat multipliers by stage (1, 2, 3).
 * APPROVED BY BASIM 2026-11-01 (WhatsApp): per-stage TOTAL multipliers on the five stats
 * (Attack, Defense, Sp. Atk, Sp. Def, Speed) - cumulative totals applied to base, NOT compounded.
 * Stage 1 = 1.25x, Stage 2 = 1.5x, Stage 3 = 2.0x. M4 battle balancing still pending.
 */
export const EVOLUTION_STAT_MULTIPLIERS: Record<1 | 2 | 3, number> = {
  1: 1.25,
  2: 1.5,
  3: 2.0,
};

/**
 * Computes the 5 stats for a pet after applying its Character, Variant, and Evolution modifiers:
 * - Normal variant: 1.00x base across all stats; Character gives +10% (1.10x) Increased Stat and -10% (0.90x) Decreased Stat.
 * - Royal variant: +5% (1.05x) overall stat upgrade across every stat, AND the Character Decreased Stat penalty
 *   is softened (nerfed) from -10% to -5% (0.95x), while Increased Stat remains +10% (1.10x).
 * - Diagonal neutral Characters (Hardy, Docile, Bashful, Quirky, Serious) have no Character up/down modifier (1.00x).
 * - Evolution multiplier: multiplies stats by EVOLUTION_STAT_MULTIPLIERS[evolutionStage] (approved totals: stage 1 = 1.25x, stage 2 = 1.5x, stage 3 = 2.0x).
 */
export function computePetStats(
  speciesId: SpeciesId,
  characterId: CharacterId,
  variant: PetVariant = 'Normal',
  evolutionStage: number = 0,
  trainedStats?: Partial<Record<StatId, number>>
): Record<StatId, { value: number; modifier: 'up' | 'down' | 'neutral' }> {
  const base = SPECIES_BASE_STATS[speciesId] || SPECIES_BASE_STATS.flicker;
  const charCfg = CHARACTERS_BY_ID[characterId] || CHARACTERS_BY_ID.Hardy;
  const isRoyal = variant === 'Royal';
  const royalBonus = isRoyal ? 1.05 : 1.0;
  const decreasedMult = isRoyal ? 0.95 : 0.9;
  const evoMultiplier =
    evolutionStage === 1 || evolutionStage === 2 || evolutionStage === 3
      ? EVOLUTION_STAT_MULTIPLIERS[evolutionStage as 1 | 2 | 3] ?? 1.0
      : 1.0;

  const result = {} as Record<StatId, { value: number; modifier: 'up' | 'down' | 'neutral' }>;
  for (const stat of STAT_ORDER) {
    let mult = 1.0;
    let modifier: 'up' | 'down' | 'neutral' = 'neutral';
    if (!charCfg.isNeutral) {
      if (stat === charCfg.increasedStat) {
        mult = 1.1;
        modifier = 'up';
      } else if (stat === charCfg.decreasedStat) {
        mult = decreasedMult;
        modifier = 'down';
      }
    }
    result[stat] = {
      value: Math.round(base[stat] * mult * royalBonus * evoMultiplier) + Math.max(0, trainedStats?.[stat] ?? 0),
      modifier,
    };
  }
  return result;
}

// ============================================================================
// Creature Progression: Levels, XP & Evolution
// ============================================================================

export const CREATURE_LEVEL_CAP = 50;

/**
 * Cost to level up from creature level L to L+1:
 * costs 200 + 20 * L XP (Lv1->2 costs 220).
 * At level 50 (cap), cost is 0.
 */
export function getCreatureLevelCost(level: number): number {
  if (level >= CREATURE_LEVEL_CAP) return 0;
  return 200 + 20 * level;
}

/**
 * Returns cumulative creature XP required to reach a specific target level (1 to 50).
 * Sum from L = 1 to targetLevel - 1 of (200 + 20 * L) = (targetLevel - 1) * (200 + 10 * targetLevel)
 */
export function getCreatureTotalXpForLevel(targetLevel: number): number {
  const n = Math.max(1, Math.min(CREATURE_LEVEL_CAP, targetLevel));
  return (n - 1) * (200 + 10 * n);
}

export interface CreatureLevelInfo {
  level: number;
  currentXp: number;
  nextLevelCost: number;
  progressPct: number;
  isMax: boolean;
  totalXp: number;
}

/**
 * Derives creature level and current progress from cumulative creature XP.
 * Level cap 50. Level is derived by summing level costs.
 */
export function getCreatureLevelAndProgress(totalXp: number): CreatureLevelInfo {
  const safeXp = Math.max(0, Math.floor(totalXp || 0));
  let level = 1;
  let accumulated = 0;

  while (level < CREATURE_LEVEL_CAP) {
    const cost = 200 + 20 * level;
    if (safeXp < accumulated + cost) {
      break;
    }
    accumulated += cost;
    level++;
  }

  const isMax = level >= CREATURE_LEVEL_CAP;
  const nextLevelCost = isMax ? 0 : 200 + 20 * level;
  const currentXp = safeXp - accumulated;
  const progressPct = isMax ? 100 : Math.min(100, Math.max(0, (currentXp / nextLevelCost) * 100));

  return {
    level,
    currentXp,
    nextLevelCost,
    progressPct,
    isMax,
    totalXp: safeXp,
  };
}

/**
 * Bond ceilings by creature level and evolution stage:
 * - Below Lv 34: bond XP caps at 600.
 * - At Lv 34-49: bond XP caps at 850.
 * - At Lv 50: bond XP caps at 1000.
 * - After the pet's third evolution (evolutionStage 3): no bond cap (max 1000).
 */
export function getBondCeiling(creatureLevel: number, evolutionStage: number = 0): number {
  if (evolutionStage >= 3) {
    return 1000;
  }
  if (creatureLevel >= 50) {
    return 1000;
  }
  if (creatureLevel >= 34) {
    return 850;
  }
  return 600;
}

/**
 * Checks if a pet is eligible to evolve:
 * - Stage 0 -> 1 at creature Level >= 13
 * - Stage 1 -> 2 at creature Level >= 34
 * - Stage 2 -> 3 at creature Level >= 50 AND bond XP >= 1000
 */
export function isPetEligibleToEvolve(pet: OwnedPet, bondXp: number = 0): boolean {
  const stage = pet.evolutionStage ?? 0;
  const { level } = getCreatureLevelAndProgress(pet.creatureXp ?? 0);
  if (stage === 0 && level >= 13) return true;
  if (stage === 1 && level >= 34) return true;
  if (stage === 2 && level >= 50 && bondXp >= 1000) return true;
  return false;
}

/**
 * Target stage if pet evolves next (1, 2, 3 or null if at max stage 3).
 */
export function getNextEvolutionTargetStage(pet: OwnedPet): number | null {
  const stage = pet.evolutionStage ?? 0;
  if (stage < 3) return stage + 1;
  return null;
}

/**
 * Server-authoritative catch resolution.
 * Notice the client ONLY sends timestamps and encounterSeed — never the catch outcome or rolled attributes.
 * This guarantees the catch result cannot be forged from the client in Roblox or Mobile.
 */
export function resolveServerCatch(
  req: ServerCatchRequest,
  currentEncyclopedia: Record<SpeciesId, EncyclopediaEntry>,
  catchDateIso: string = new Date().toISOString()
): CatchResolution {
  const species = SPECIES_BY_ID[req.speciesId];
  const elapsedMs = req.tapTimestampMs - req.ringStartTimestampMs;
  const targetRadius = req.targetRadiusOverride ?? TUNING.targetRingNormalizedRadius;
  const difficultyClass = req.difficultyClass ?? species.difficultyClass ?? 'common';
  const startleStage = req.startleStage ?? 0;

  // Guard against forged negative or impossibly long timestamps (allow up to 30 cycles while holding throw)
  if (elapsedMs < 60 || elapsedMs > species.ringDurationMs * 30) {
    return {
      quality: 'Fail',
      normalizedRingRadius: 1.0,
      targetRadius,
      timingError: 1.0,
      pet: null,
      isFirstSpeciesUnlock: false,
      isNewElementUnlock: false,
      isNewRoyalUnlock: false,
      isNewCharacterUnlock: false,
    };
  }

  const normalizedRadius = computeNormalizedRingRadius(
    elapsedMs,
    species,
    req.isStartled,
    difficultyClass,
    startleStage
  );
  const latencyToleranceNormalized =
    (TUNING.latencyToleranceMs / species.ringDurationMs) * 0.35;

  const timing = evaluateRingTiming(
    normalizedRadius,
    species,
    req.isSneaking,
    latencyToleranceNormalized,
    {
      targetRadius,
      difficultyClass,
      startleStage,
    }
  );

  if (timing.quality === 'Fail') {
    return {
      quality: 'Fail',
      normalizedRingRadius: normalizedRadius,
      targetRadius,
      timingError: timing.timingError,
      pet: null,
      isFirstSpeciesUnlock: false,
      isNewElementUnlock: false,
      isNewRoyalUnlock: false,
      isNewCharacterUnlock: false,
    };
  }

  return finishCatch(req,currentEncyclopedia,catchDateIso, timing.quality, timing.timingError,normalizedRadius,targetRadius);
}

type Spawn = Pick<ServerCatchRequest,'speciesId'|'habitatId'|'encounterSeed'|'royalOddsOverride'>;
export function wildTraits(req:Spawn) {
  const rng = new SeededRNG(req.encounterSeed);
  const eyes = rollEyeAndElement(req.habitatId, rng);
  const variant = rollRoyalVariant(rng,req.royalOddsOverride);
  return {...eyes,variant,rng};
}

export function resolveHeartbeat(req:Spawn,book:Record<SpeciesId,EncyclopediaEntry>,
  plan:Pattern,taps:number[]):CatchResolution {
  const result=gradeSync(plan,taps);
  return finishCatch(req,book,new Date().toISOString(),result.quality,result.timingError,0,0);
}

function finishCatch(req:Spawn,currentEncyclopedia:Record<SpeciesId,EncyclopediaEntry>,catchDateIso:string,
  quality:CatchQuality,timingError:number,normalizedRadius:number,targetRadius:number):CatchResolution {
  if(quality==='Fail')return {quality,timingError,normalizedRingRadius:normalizedRadius,targetRadius,
    pet:null,isFirstSpeciesUnlock:false,isNewElementUnlock:false,isNewRoyalUnlock:false,isNewCharacterUnlock:false};
  const {rng,eyeColour,element,variant}=wildTraits(req);
  const idSuffix = rng.nextInt(100000, 999999);
  const character = rollCharacter(rng);
  const gender: PetGender = rng.nextFloat() < 0.5 ? 'male' : 'female';

  const pet: OwnedPet = {
    id: `pet_${req.speciesId}_${req.encounterSeed}_${idSuffix}`,
    species: req.speciesId,
    eyeColour,
    element,
    variant,
    character,
    gender,
    catchDate: catchDateIso,
    catchQuality: quality,
    seedUsed: req.encounterSeed,
    creatureXp: 0,
    evolutionStage: 0,
  };

  const existingEntry = currentEncyclopedia[req.speciesId];
  const isFirstSpeciesUnlock = !existingEntry || !existingEntry.unlocked;
  const isNewElementUnlock = !existingEntry || !existingEntry.elementsFound.includes(element);
  const isNewRoyalUnlock = variant === 'Royal' && (!existingEntry || !existingEntry.royalFound);
  const isNewCharacterUnlock =
    !existingEntry ||
    !Array.isArray(existingEntry.charactersFound) ||
    !existingEntry.charactersFound.includes(character);

  return {
    quality: quality,
    normalizedRingRadius: normalizedRadius,
    targetRadius,
    timingError: timingError,
    pet,
    isFirstSpeciesUnlock,
    isNewElementUnlock,
    isNewRoyalUnlock,
    isNewCharacterUnlock,
  };
}

// ============================================================================
// UAE / Dubai Bond Economy System
// ============================================================================

export const DUBAI_OFFSET_MS = 4 * 3600 * 1000; // Asia/Dubai is UTC+4 year-round (no DST)

/**
 * Returns YYYY-MM-DD of now in Asia/Dubai (using UTC getters on time shifted by +4h)
 */
export function dubaiDayKey(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + DUBAI_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Milliseconds until the next Asia/Dubai midnight (00:00:00 UAE)
 */
export function msUntilDubaiMidnight(now: Date = new Date()): number {
  const shiftedTime = now.getTime() + DUBAI_OFFSET_MS;
  const dayMs = 24 * 3600 * 1000;
  const msIntoDay = ((shiftedTime % dayMs) + dayMs) % dayMs;
  return dayMs - msIntoDay;
}

export const BOND_DAILY_ALLOWANCE: [number, number, number] = [15, 7.5, 7.5];
export const BOND_BRUSH_GAIN: [number, number, number] = [2.5, 1.25, 1.25];
export const BOND_FETCH_GAIN: [number, number, number] = [5, 2.5, 2.5];

/**
 * Pure function: applies bond gains across the party slots respecting daily Dubai limits
 * AND creature level bond ceilings. Gains above ceiling are dropped; existing bond above cap is kept.
 */
export function applyBondGains(
  save: SaveDataV2,
  gains: [number, number, number]
): {
  nextSave: SaveDataV2;
  granted: [number, number, number];
  cappedFlags: [boolean, boolean, boolean];
} {
  const currentDay = dubaiDayKey();
  const isFreshDay = !save.dailyBond || save.dailyBond.dayKey !== currentDay;
  const currentUsed: [number, number, number] = isFreshDay || !save.dailyBond
    ? [0, 0, 0]
    : [
        save.dailyBond.used[0] ?? 0,
        save.dailyBond.used[1] ?? 0,
        save.dailyBond.used[2] ?? 0,
      ];

  const partySlots: [string | null, string | null, string | null] = save.partySlots
    ? [...save.partySlots]
    : [save.activeCompanionId ?? null, null, null];

  const nextUsed: [number, number, number] = [...currentUsed];
  const granted: [number, number, number] = [0, 0, 0];
  const cappedFlags: [boolean, boolean, boolean] = [false, false, false];
  const nextCompanionBonds = { ...(save.companionBonds || {}) };

  for (let i = 0; i < 3; i++) {
    const petId = partySlots[i];
    if (petId) {
      const pet = save.ownedPets.find((p) => p.id === petId);
      const cLvl = pet ? getCreatureLevelAndProgress(pet.creatureXp ?? 0).level : 1;
      const evoStage = pet?.evolutionStage ?? 0;
      const ceiling = getBondCeiling(cLvl, evoStage);

      const existing = nextCompanionBonds[petId] || { bondXp: 0, bondLevel: 1 };
      const currentBondXp = existing.bondXp;

      // Existing bond values above a new cap are kept without gaining more.
      if (currentBondXp >= ceiling) {
        granted[i] = 0;
        cappedFlags[i] = true;
      } else {
        const remainingDaily = Math.max(0, BOND_DAILY_ALLOWANCE[i] - currentUsed[i]);
        const maxGainPossible = Math.max(0, ceiling - currentBondXp);
        const toGrant = Math.min(gains[i], remainingDaily, maxGainPossible);

        if (gains[i] > toGrant && currentBondXp + toGrant >= ceiling) {
          cappedFlags[i] = true;
        }

        granted[i] = toGrant;
        nextUsed[i] = currentUsed[i] + toGrant;

        const updatedXp = Math.min(ceiling, currentBondXp + toGrant);
        const lvlInfo = getBondLevel(updatedXp);
        nextCompanionBonds[petId] = {
          bondXp: updatedXp,
          bondLevel: lvlInfo.level,
        };
      }
    }
  }

  const nextSave: SaveDataV2 = {
    ...save,
    partySlots,
    dailyBond: {
      dayKey: currentDay,
      used: nextUsed,
    },
    companionBonds: nextCompanionBonds,
  };

  return { nextSave, granted, cappedFlags };
}

// ============================================================================
// Banked Daily Training XP Allowance
// Approved by Basim 2026-11-01 (WhatsApp): each pet has a 600 XP/day training
// allowance that banks up to 1,800. +600 is granted per elapsed Dubai day
// (multi-day catch-up). Awards pay min(raw medal XP, remaining); games stay
// playable at 0 XP. Bond XP rewards are unchanged (raw medal, level ceilings).
// ============================================================================

export const TRAINING_XP_DAILY_ALLOWANCE = 600;
export const TRAINING_XP_BANK_CAP = 1800;

function dayKeyToUtcMs(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

/**
 * Lazily initializes the pet's training allowance and applies +600 per elapsed
 * Dubai day since the last grant, capped at the 1,800 bank. Pure: returns the
 * next allowance map and the pet's remaining XP without mutating the save.
 */
export function refreshTrainingAllowance(
  save: SaveDataV2,
  petId: string
): { nextAllowance: NonNullable<SaveDataV2['trainingAllowance']>; remaining: number } {
  const currentDay = dubaiDayKey();
  const nextAllowance: NonNullable<SaveDataV2['trainingAllowance']> = { ...(save.trainingAllowance || {}) };
  const entry = nextAllowance[petId];
  if (!entry || typeof entry.remaining !== 'number' || !entry.lastGrantDayKey) {
    nextAllowance[petId] = { remaining: TRAINING_XP_DAILY_ALLOWANCE, lastGrantDayKey: currentDay };
    return { nextAllowance, remaining: TRAINING_XP_DAILY_ALLOWANCE };
  }
  if (entry.lastGrantDayKey === currentDay) {
    return { nextAllowance, remaining: Math.max(0, entry.remaining) };
  }
  const elapsedDays = Math.round(
    (dayKeyToUtcMs(currentDay) - dayKeyToUtcMs(entry.lastGrantDayKey)) / (24 * 3600 * 1000)
  );
  if (elapsedDays <= 0) {
    // Clock moved backwards: tolerate - keep remaining, no grant.
    nextAllowance[petId] = { remaining: Math.max(0, entry.remaining), lastGrantDayKey: currentDay };
    return { nextAllowance, remaining: Math.max(0, entry.remaining) };
  }
  const remaining = Math.min(
    TRAINING_XP_BANK_CAP,
    Math.max(0, entry.remaining) + elapsedDays * TRAINING_XP_DAILY_ALLOWANCE
  );
  nextAllowance[petId] = { remaining, lastGrantDayKey: currentDay };
  return { nextAllowance, remaining };
}

/**
 * Consumes training XP allowance for a training award: grants
 * min(rawXp, remaining) and deducts it. Pure.
 */
export function consumeTrainingAllowance(
  save: SaveDataV2,
  petId: string,
  rawXp: number
): { nextAllowance: NonNullable<SaveDataV2['trainingAllowance']>; granted: number; remainingAfter: number } {
  const { nextAllowance, remaining } = refreshTrainingAllowance(save, petId);
  const granted = Math.max(0, Math.min(rawXp, remaining));
  nextAllowance[petId] = {
    remaining: remaining - granted,
    lastGrantDayKey: nextAllowance[petId].lastGrantDayKey,
  };
  return { nextAllowance, granted, remainingAfter: remaining - granted };
}


// ============================================================================
// Creature Progression: Post-Final Permanent Training Stat Boosts
// ============================================================================
// Approved by Basim 2026-11-01 (WhatsApp, quoting the proposal): after the final
// evolution (stage 3), training medals grant permanent stat points INSTEAD of
// creature XP (creature levels are capped at 50). Strike Training trains Attack,
// Obstacle Gauntlet trains Speed. Bronze/Silver/Gold = +1/+2/+3 points; each point
// draws 200 from the same banked training allowance; hard cap of +10 per stat.
// Bond XP rewards are unchanged (raw medal XP, level ceilings). Rule origin:
// Basim 2026-10-31 - keep subtle training stat boosts for after final evolution,
// with a ceiling.
export const POST_FINAL_STAT_POINT_COST = 200;
export const POST_FINAL_STAT_CAP_PER_STAT = 10;
// Prototype budget across the seven drills. Older builds may already exceed it.
export const TRAINING_BUDGET = 24;
export function totalTrained(stats:OwnedPet['trainedStats']){
  return TRAINING_STATS.reduce((sum,id)=>sum+(stats?.[id]??0),0);
}
export const POST_FINAL_STAT_BY_GAME: Record<'strike' | 'gauntlet', StatId> = {
  strike: 'Attack',
  gauntlet: 'Speed',
};
export const POST_FINAL_POINTS_BY_TIER: Record<'bronze' | 'silver' | 'gold', number> = {
  bronze: 1,
  silver: 2,
  gold: 3,
};

/**
 * Grants post-final permanent stat points for a training medal. Points are
 * limited by the medal tier, the pet's remaining per-stat headroom, and the
 * banked training allowance (200 per point); only granted points are charged.
 * `capped` is true when the stat has already reached the per-stat cap.
 */
export function consumePostFinalStatPoints(
  save: SaveDataV2,
  petId: string,
  tier: 'bronze' | 'silver' | 'gold',
  trainedSoFar: number
): {
  nextAllowance: NonNullable<SaveDataV2['trainingAllowance']>;
  granted: number;
  remainingAfter: number;
  capped: boolean;
} {
  const { nextAllowance, remaining } = refreshTrainingAllowance(save, petId);
  const tierPoints = POST_FINAL_POINTS_BY_TIER[tier] ?? 0;
  const headroom = Math.max(0, POST_FINAL_STAT_CAP_PER_STAT - Math.max(0, trainedSoFar));
  const affordable = Math.floor(Math.max(0, remaining) / POST_FINAL_STAT_POINT_COST);
  const spent=totalTrained(save.ownedPets.find(p=>p.id===petId)?.trainedStats);
  const available=Math.max(0,TRAINING_BUDGET-spent);
  const granted = Math.min(tierPoints, headroom, affordable,available);
  const remainingAfter = remaining - granted * POST_FINAL_STAT_POINT_COST;
  nextAllowance[petId] = {
    remaining: remainingAfter,
    lastGrantDayKey: nextAllowance[petId].lastGrantDayKey,
  };
  return { nextAllowance, granted, remainingAfter, capped: headroom === 0 || available === 0 };
}
