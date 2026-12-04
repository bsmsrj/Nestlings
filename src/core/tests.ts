import { SeededRNG } from './rng';
import {
  rollEyeAndElement,
  EyeColourId,
  rollRoyalVariant,
  resolveServerCatch,
  EYE_TO_ELEMENT,
  SPECIES_BY_ID,
  ElementId,
  OwnedPet,
  PetGender,
  CATCH_DIFFICULTY_TIERS,
  getNextStartleStage,
  generateEncounterCatchPlan,
  rollRandomRespawnDelaySeconds,
} from './rules';
import {
  createInitialEncyclopedia,
  migrateSaveData,
  createEmptySaveData,
  recordBreedingInSave,
  hatchEggInSlot,
} from './saveStore';
import {
  calculatePlayerLevel,
  calculatePlayerLevelFromXp,
  getLevelCost,
  getTotalXpForLevel,
  XP_PER_CATCH,
  XP_PER_HATCH,
  calculateEggTimeRemaining,
  calculateEggProgress,
  isEggDueToHatch,
  createDefaultNestSlots,
  isNestSlotUnlocked,
  rollOffspringEyes,
  rollOffspringRoyal,
  HETEROCHROMIA_RATE,
  CONFIG_PARENT_PAIR_WEIGHTS,
  CONFIG_BABY_ROYAL_BASELINE_ODDS,
  HATCH_DURATION_SECONDS,
  NEST_SLOT_UNLOCK_THRESHOLDS,
  UNASSIGNED_DECISIONS_WAITING_ON_BASIM,
} from './genetics';

export interface CoreTestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

export interface CoreTestSuiteReport {
  allPassed: boolean;
  totalTests: number;
  passedCount: number;
  durationMs: number;
  results: CoreTestResult[];
  cityDistribution: Record<ElementId, number>;
  parkDistribution: Record<ElementId, number>;
  royalRate: number;
  heterochromia100kRate?: number;
  royalOneParentRate?: number;
  royalBothParentsRate?: number;
}

/**
 * Runs the Core Verification Suite covering Milestone 1 & Milestone 2:
 * 1. Fixed-seed RNG determinism check.
 * 2. 100,000-roll City habitat distribution check within 1%.
 * 3. 100,000-roll Park habitat distribution check within 1%.
 * 4. 100,000-roll Wild Royal variant rate check within 0.25%.
 * 5. Eye colour -> Element strict mapping check.
 * 6. Server-side forged timestamp rejection & seed parity check.
 * 7. Save schema v0 -> v1 -> v2 lossless migration integrity check.
 * 8. Milestone 2: Starting nest slots count (exactly 2 unlocked).
 * 9. Milestone 2: Player level counter formula (pets collected + pets bred).
 * 10. Milestone 2: Egg timer math with injected durations.
 * 11. Milestone 2: Different-eye parents 100,000-roll check (heterochromia 0.1% ± 0.05%, 99.9% matching pair, 50/50 split).
 * 12. Milestone 2: Same-eye parents 100,000-roll check (0 heterochromic, 100% match).
 * 13. Milestone 2: Heterochromic baby trait integrity (1 eye from each parent, 2 distinct elements).
 * 14. Milestone 2: Baby Royal odds check (1 parent 25% ± 0.5%, 2 parents 50% ± 0.5%, neither uses injected baseline).
 * 15. Milestone 2: Save v2 round-trip of heterochromic pet (eyeColour2/element2 persisted, legacy pets unchanged).
 * 16. Milestone 2: Gating checks (null pairWeights / baselineOdds throws waiting on Basim error).
 */
export function runCoreTestSuite(): CoreTestSuiteReport {
  const startTime = performance.now();
  const results: CoreTestResult[] = [];

  // Test 1: Fixed-seed RNG reproducibility
  const rngA = new SeededRNG(4202026);
  const rngB = new SeededRNG(4202026);
  const seqA = [rngA.nextFloat(), rngA.nextFloat(), rngA.nextInt(1, 1000)];
  const seqB = [rngB.nextFloat(), rngB.nextFloat(), rngB.nextInt(1, 1000)];
  const rngMatch =
    seqA[0] === seqB[0] &&
    seqA[1] === seqB[1] &&
    seqA[2] === seqB[2] &&
    Math.abs(seqA[0] - 0.293456) < 0.001;

  results.push({
    id: 'seeded-rng',
    name: 'Fixed-Seed RNG Determinism (Cross-Target Parity)',
    passed: rngMatch,
    details: `Seed 4202026 -> [${seqA[0].toFixed(6)}, ${seqA[1].toFixed(6)}, ${seqA[2]}] matches on both runs.`,
  });

  // Test 2: 100,000-roll City Habitat Distribution Check (85% Dust, 10% Spark, 5% Ember)
  const N = 100_000;
  const cityRng = new SeededRNG(10101);
  const cityCounts: Record<ElementId, number> = {
    Dust: 0,
    Tide: 0,
    Moss: 0,
    Ember: 0,
    Spark: 0,
  };
  for (let i = 0; i < N; i++) {
    const res = rollEyeAndElement('city', cityRng);
    cityCounts[res.element]++;
  }
  const cityDist: Record<ElementId, number> = {
    Dust: cityCounts.Dust / N,
    Tide: cityCounts.Tide / N,
    Moss: cityCounts.Moss / N,
    Ember: cityCounts.Ember / N,
    Spark: cityCounts.Spark / N,
  };
  const cityPassed =
    Math.abs(cityDist.Dust - 0.85) <= 0.01 &&
    Math.abs(cityDist.Spark - 0.10) <= 0.01 &&
    Math.abs(cityDist.Ember - 0.05) <= 0.01 &&
    cityDist.Moss === 0 &&
    cityDist.Tide === 0;

  results.push({
    id: 'city-100k',
    name: '100,000-Roll City Habitat Distribution (≤1% Tolerance)',
    passed: cityPassed,
    details: `Dust ${(cityDist.Dust * 100).toFixed(2)}% (target 85%), Spark ${(cityDist.Spark * 100).toFixed(2)}% (target 10%), Ember ${(cityDist.Ember * 100).toFixed(2)}% (target 5%)`,
  });

  // Test 3: 100,000-roll Park Habitat Distribution Check (80% Moss, 15% Dust, 5% Tide)
  const parkRng = new SeededRNG(20202);
  const parkCounts: Record<ElementId, number> = {
    Dust: 0,
    Tide: 0,
    Moss: 0,
    Ember: 0,
    Spark: 0,
  };
  for (let i = 0; i < N; i++) {
    const res = rollEyeAndElement('park', parkRng);
    parkCounts[res.element]++;
  }
  const parkDist: Record<ElementId, number> = {
    Dust: parkCounts.Dust / N,
    Tide: parkCounts.Tide / N,
    Moss: parkCounts.Moss / N,
    Ember: parkCounts.Ember / N,
    Spark: parkCounts.Spark / N,
  };
  const parkPassed =
    Math.abs(parkDist.Moss - 0.80) <= 0.01 &&
    Math.abs(parkDist.Dust - 0.15) <= 0.01 &&
    Math.abs(parkDist.Tide - 0.05) <= 0.01 &&
    parkDist.Ember === 0 &&
    parkDist.Spark === 0;

  results.push({
    id: 'park-100k',
    name: '100,000-Roll Park Habitat Distribution (≤1% Tolerance)',
    passed: parkPassed,
    details: `Moss ${(parkDist.Moss * 100).toFixed(2)}% (target 80%), Dust ${(parkDist.Dust * 100).toFixed(2)}% (target 15%), Tide ${(parkDist.Tide * 100).toFixed(2)}% (target 5%)`,
  });

  // Test 4: 100,000-roll Royal Variant Rate Check (1 in 100 = 1.00%)
  const royalRng = new SeededRNG(30303);
  let royalHits = 0;
  for (let i = 0; i < N; i++) {
    if (rollRoyalVariant(royalRng) === 'Royal') royalHits++;
  }
  const royalRate = royalHits / N;
  const royalPassed = Math.abs(royalRate - 0.01) <= 0.0025;

  results.push({
    id: 'royal-100k',
    name: '100,000-Roll Wild Royal Variant Check (1 in 100 Target)',
    passed: royalPassed,
    details: `Royal rolled ${royalHits.toLocaleString()} / 100,000 times (${(royalRate * 100).toFixed(2)}%, target 1.00%)`,
  });

  // Test 5: Eye Colour -> Element Rule Verification
  const eyeRulePassed =
    EYE_TO_ELEMENT.dark_brown === 'Dust' &&
    EYE_TO_ELEMENT.blue === 'Tide' &&
    EYE_TO_ELEMENT.green === 'Moss' &&
    EYE_TO_ELEMENT.red === 'Ember' &&
    EYE_TO_ELEMENT.violet === 'Spark';

  results.push({
    id: 'eye-element-rule',
    name: 'Locked Eye Colour -> Element Rule',
    passed: eyeRulePassed,
    details: 'dark_brown=Dust, blue=Tide, green=Moss, red=Ember, violet=Spark verified.',
  });

  // Test 6: Server-Side Catch Resolution & Anti-Forgery Check
  const enc = createInitialEncyclopedia();
  const flickerCfg = SPECIES_BY_ID.flicker;
  const effectiveDuration = flickerCfg.ringDurationMs / flickerCfg.ringSpeed;
  const perfectTapMs = 1000 + Math.round(effectiveDuration * 0.68);
  const catchA = resolveServerCatch(
    {
      encounterSeed: 777888,
      speciesId: 'flicker',
      habitatId: 'city',
      ringStartTimestampMs: 1000,
      tapTimestampMs: perfectTapMs,
      isSneaking: false,
      isStartled: false,
    },
    enc,
    '2026-10-20T12:00:00.000Z'
  );
  const catchB = resolveServerCatch(
    {
      encounterSeed: 777888,
      speciesId: 'flicker',
      habitatId: 'city',
      ringStartTimestampMs: 1000,
      tapTimestampMs: perfectTapMs,
      isSneaking: false,
      isStartled: false,
    },
    enc,
    '2026-10-20T12:00:00.000Z'
  );
  const forgedCatch = resolveServerCatch(
    {
      encounterSeed: 777888,
      speciesId: 'flicker',
      habitatId: 'city',
      ringStartTimestampMs: 1000,
      tapTimestampMs: 990,
      isSneaking: false,
      isStartled: false,
    },
    enc
  );

  const serverCheckPassed =
    catchA.quality === 'Perfect' &&
    catchA.pet !== null &&
    catchB.pet !== null &&
    catchA.pet.eyeColour === catchB.pet.eyeColour &&
    catchA.pet.element === catchB.pet.element &&
    catchA.pet.variant === catchB.pet.variant &&
    forgedCatch.quality === 'Fail' &&
    forgedCatch.pet === null;

  results.push({
    id: 'server-catch-parity',
    name: 'Server Catch Parity & Anti-Forgery Protection',
    passed: serverCheckPassed,
    details: `Seed 777888 at ${perfectTapMs - 1000}ms -> ${catchA.quality} (${catchA.pet?.element} / ${catchA.pet?.eyeColour}); forged timestamp rejected.`,
  });

  // Test 7: Save Schema v0 -> v1 -> v2 Lossless Migration Check
  const legacyV1Save = {
    schemaVersion: 1,
    ownedPets: [
      {
        id: 'legacy_flicker_001',
        species: 'flicker',
        eyeColour: 'violet',
        element: 'Spark',
        variant: 'Royal',
        character: 'Adamant',
        catchDate: '2026-10-25T14:30:00.000Z',
        catchQuality: 'Perfect',
        seedUsed: 94821,
      },
    ],
    encyclopedia: {
      flicker: {
        species: 'flicker',
        unlocked: true,
        countCaught: 1,
        elementsFound: ['Spark'],
        charactersFound: ['Adamant'],
        royalFound: true,
        firstCaughtDate: '2026-10-25T14:30:00.000Z',
        bestQuality: 'Perfect',
      },
      mossle: {
        species: 'mossle',
        unlocked: false,
        countCaught: 0,
        elementsFound: [],
        charactersFound: [],
        royalFound: false,
        firstCaughtDate: null,
        bestQuality: null,
      },
      rustle: {
        species: 'rustle',
        unlocked: false,
        countCaught: 0,
        elementsFound: [],
        charactersFound: [],
        royalFound: false,
        firstCaughtDate: null,
        bestQuality: null,
      },
    },
    playerPosition: { x: 3.5, y: 0.1, z: -2.0 },
    totalAttempts: 5,
    attemptHistoryBySpecies: {
      flicker: ['Perfect'],
      mossle: [],
      rustle: [],
    },
    lastSavedAt: '2026-10-25T15:05:00.000Z',
  };

  const migratedV2 = migrateSaveData(legacyV1Save);
  const p1 = migratedV2.ownedPets.find((p) => p.id === 'legacy_flicker_001');

  const migrationLosslessPassed =
    migratedV2.schemaVersion === 2 &&
    migratedV2.ownedPets.length === 1 &&
    p1 !== undefined &&
    p1.species === 'flicker' &&
    p1.eyeColour === 'violet' &&
    p1.element === 'Spark' &&
    p1.variant === 'Royal' &&
    p1.character === 'Adamant' &&
    p1.catchDate === '2026-10-25T14:30:00.000Z' &&
    p1.catchQuality === 'Perfect' &&
    p1.seedUsed === 94821 &&
    p1.eyeColour2 === undefined && // No second eye added to legacy pet
    migratedV2.encyclopedia.flicker.unlocked === true &&
    migratedV2.nestSlots.length === 4;

  results.push({
    id: 'save-migration-v2',
    name: 'Save Schema v1 -> v2 100% Lossless Migration',
    passed: migrationLosslessPassed,
    details: 'Legacy pet retained 100% of fields; eyeColour2 absent on legacy catch; schemaVersion=2 set cleanly.',
  });

  // Test 8: Milestone 2: Nest Slots Unlocks & Thresholds (Slot 3 at Lvl 5, Slot 4 at Lvl 10)
  const defaultSlots = createDefaultNestSlots();
  const slot0UnlockedLvl1 = isNestSlotUnlocked(0, 1);
  const slot1UnlockedLvl1 = isNestSlotUnlocked(1, 1);
  const slot2UnlockedLvl1 = isNestSlotUnlocked(2, 1);
  const slot3UnlockedLvl1 = isNestSlotUnlocked(3, 1);

  const slot2UnlockedLvl5 = isNestSlotUnlocked(2, 5);
  const slot3UnlockedLvl9 = isNestSlotUnlocked(3, 9);
  const slot3UnlockedLvl10 = isNestSlotUnlocked(3, 10);

  const slotsCheckPassed =
    defaultSlots.length === 4 &&
    slot0UnlockedLvl1 === true &&
    slot1UnlockedLvl1 === true &&
    slot2UnlockedLvl1 === false &&
    slot3UnlockedLvl1 === false &&
    slot2UnlockedLvl5 === true &&
    slot3UnlockedLvl9 === false &&
    slot3UnlockedLvl10 === true &&
    NEST_SLOT_UNLOCK_THRESHOLDS[1] === 0 &&
    NEST_SLOT_UNLOCK_THRESHOLDS[2] === 0 &&
    NEST_SLOT_UNLOCK_THRESHOLDS[3] === 5 &&
    NEST_SLOT_UNLOCK_THRESHOLDS[4] === 10;

  results.push({
    id: 'starting-nest-slots',
    name: 'Milestone 2: Nest Slot Progression (2 Starting, Slot 3 at Lvl 5, Slot 4 at Lvl 10)',
    passed: slotsCheckPassed,
    details: 'Slots 1-2 unlocked at Lvl 1; Slot 3 unlocks at Lvl 5; Slot 4 unlocks at Lvl 10 (THRESHOLDS: 1:0, 2:0, 3:5, 4:10).',
  });

  // Test 9: Milestone 2: Player XP Progression Curve & Level Thresholds
  // Cost to leave level 1 is 100; Next cost = Math.ceil((prevCost * 1.75) / 10) * 10
  // Costs: 100, 180, 320, 560, 980, 1720, 3010, 5270, 9230
  // Cumulative thresholds: L1=0, L2=100, L3=280, L4=600, L5=1160, L6=2140, L7=3860, L8=6870, L9=12140, L10=21370
  const expectedCosts = [100, 180, 320, 560, 980, 1720, 3010, 5270, 9230];
  const costsMatch = expectedCosts.every((cost, idx) => getLevelCost(idx + 1) === cost);

  const expectedThresholds = [0, 100, 280, 600, 1160, 2140, 3860, 6870, 12140, 21370];
  const thresholdsMatch = expectedThresholds.every((thresh, idx) => getTotalXpForLevel(idx + 1) === thresh);

  const lvlAt0 = calculatePlayerLevelFromXp(0);
  const lvlAt99 = calculatePlayerLevelFromXp(99);
  const lvlAt100 = calculatePlayerLevelFromXp(100);
  const lvlAt279 = calculatePlayerLevelFromXp(279);
  const lvlAt280 = calculatePlayerLevelFromXp(280);
  const lvlAt1159 = calculatePlayerLevelFromXp(1159);
  const lvlAt1160 = calculatePlayerLevelFromXp(1160);
  const lvlAt21370 = calculatePlayerLevelFromXp(21370);

  const xpValuesMatch =
    lvlAt0 === 1 &&
    lvlAt99 === 1 &&
    lvlAt100 === 2 &&
    lvlAt279 === 2 &&
    lvlAt280 === 3 &&
    lvlAt1159 === 4 &&
    lvlAt1160 === 5 &&
    lvlAt21370 === 10 &&
    XP_PER_CATCH === 10 &&
    XP_PER_HATCH === 25;

  const lvlFormulaPassed = costsMatch && thresholdsMatch && xpValuesMatch;

  results.push({
    id: 'player-level-counter',
    name: 'Milestone 2: Player XP Formula (100, 180, 320...) & Exact Level Thresholds',
    passed: lvlFormulaPassed,
    details: `Costs (100..9230) verified; Thresholds (0, 100, 280, 600, 1160, 21370) verified; +${XP_PER_CATCH} XP/catch, +${XP_PER_HATCH} XP/hatch verified.`,
  });

  // Test 10: Milestone 2: Pure Egg Timer Math with Injected Durations
  const now = 1_000_000_000;
  const testDuration = 7200; // 2 hours
  const halfDurationIso = new Date(now - 3600 * 1000).toISOString();
  const fullDurationIso = new Date(now - 7200 * 1000).toISOString();

  const remainingHalf = calculateEggTimeRemaining(halfDurationIso, testDuration, now);
  const progressHalf = calculateEggProgress(halfDurationIso, testDuration, now);
  const isDueHalf = isEggDueToHatch(halfDurationIso, testDuration, now);
  const remainingFull = calculateEggTimeRemaining(fullDurationIso, testDuration, now);
  const progressFull = calculateEggProgress(fullDurationIso, testDuration, now);
  const isDueFull = isEggDueToHatch(fullDurationIso, testDuration, now);

  const timerMathPassed =
    Math.round(remainingHalf) === 3600 &&
    Math.abs(progressHalf - 0.5) < 0.001 &&
    isDueHalf === false &&
    remainingFull === 0 &&
    progressFull === 1.0 &&
    isDueFull === true &&
    HATCH_DURATION_SECONDS === 7200;

  results.push({
    id: 'egg-timer-math',
    name: 'Milestone 2: Pure Egg Timer Math & Confirmed Hatch Duration (7200s)',
    passed: timerMathPassed,
    details: `Remaining time, 0..1 progress, and isDue verified with injected values; HATCH_DURATION_SECONDS confirmed provisionally as ${HATCH_DURATION_SECONDS}s (2h).`,
  });

  // Dummy parents for breeding tests
  const parentBlue: OwnedPet = {
    id: 'p_blue',
    species: 'flicker',
    eyeColour: 'blue',
    element: 'Tide',
    variant: 'Normal',
    character: 'Modest',
    gender: 'male',
    catchDate: new Date().toISOString(),
    catchQuality: 'Perfect',
    seedUsed: 101,
  };

  const parentRed: OwnedPet = {
    id: 'p_red',
    species: 'flicker',
    eyeColour: 'red',
    element: 'Ember',
    variant: 'Normal',
    character: 'Brave',
    gender: 'female',
    catchDate: new Date().toISOString(),
    catchQuality: 'Perfect',
    seedUsed: 202,
  };

  const parentBrownA: OwnedPet = {
    id: 'p_brown_a',
    species: 'flicker',
    eyeColour: 'dark_brown',
    element: 'Dust',
    variant: 'Normal',
    character: 'Hardy',
    catchDate: new Date().toISOString(),
    catchQuality: 'Good',
    seedUsed: 301,
  };

  const parentBrownB: OwnedPet = {
    id: 'p_brown_b',
    species: 'flicker',
    eyeColour: 'dark_brown',
    element: 'Dust',
    variant: 'Normal',
    character: 'Calm',
    catchDate: new Date().toISOString(),
    catchQuality: 'Perfect',
    seedUsed: 302,
  };

  // Test 11: Different-eye parents 100,000-roll check
  // - Injected pairWeights: [0.5, 0.5]
  // - Heterochromia rate: 0.1% ± 0.05% (0.05% to 0.15%)
  // - 99.9% matching pair always matches ONE parent's eyes whole
  // - Pair source splits ~50/50 within tolerance
  const breedRng = new SeededRNG(777123);
  let heterochromiaHits = 0;
  let blueHits = 0;
  let redHits = 0;
  let invalidMatchingPairs = 0;

  for (let i = 0; i < N; i++) {
    const res = rollOffspringEyes(parentBlue, parentRed, [0.5, 0.5], breedRng);
    if (res.isHeterochromic) {
      heterochromiaHits++;
    } else {
      // 99.9% case: must be identical whole to ONE parent's eyes
      if (res.eyeColour === 'blue' && res.element === 'Tide' && !res.eyeColour2) {
        blueHits++;
      } else if (res.eyeColour === 'red' && res.element === 'Ember' && !res.eyeColour2) {
        redHits++;
      } else {
        invalidMatchingPairs++;
      }
    }
  }

  const heterochromiaRate = heterochromiaHits / N;
  const nonHeteroTotal = blueHits + redHits;
  const blueFraction = blueHits / nonHeteroTotal;
  const redFraction = redHits / nonHeteroTotal;

  const test11Passed =
    Math.abs(heterochromiaRate - HETEROCHROMIA_RATE) <= 0.0005 && // 0.1% ± 0.05%
    invalidMatchingPairs === 0 &&
    Math.abs(blueFraction - 0.5) <= 0.01 &&
    Math.abs(redFraction - 0.5) <= 0.01;

  results.push({
    id: 'diff-eye-100k-breeding',
    name: 'Different-Eye Parents 100,000-Roll Check (0.1% ±0.05% Heterochromia, 50/50 Split)',
    passed: test11Passed,
    details: `Heterochromia: ${heterochromiaHits} / 100,000 (${(heterochromiaRate * 100).toFixed(3)}%, target 0.100%); 99.9% matching pairs split ${(blueFraction * 100).toFixed(2)}% Parent1 / ${(redFraction * 100).toFixed(2)}% Parent2; 0 invalid pairs.`,
  });

  // Test 12: Same-eye-colour parents 100,000-roll check
  // - 0 heterochromic babies in 100k rolls
  // - Every baby matches parents' colour on both eyes
  const sameEyeRng = new SeededRNG(888456);
  let sameEyeHeteroCount = 0;
  let sameEyeMatchCount = 0;

  for (let i = 0; i < N; i++) {
    const res = rollOffspringEyes(parentBrownA, parentBrownB, [0.5, 0.5], sameEyeRng);
    if (res.isHeterochromic) {
      sameEyeHeteroCount++;
    }
    if (res.eyeColour === 'dark_brown' && res.element === 'Dust' && !res.eyeColour2) {
      sameEyeMatchCount++;
    }
  }

  const test12Passed = sameEyeHeteroCount === 0 && sameEyeMatchCount === N;

  results.push({
    id: 'same-eye-100k-breeding',
    name: 'Same-Eye Parents 100,000-Roll Check (0 Heterochromic, 100% Match)',
    passed: test12Passed,
    details: `Same-eye parents (dark_brown + dark_brown) produced 0 heterochromic babies across 100,000 rolls (${sameEyeMatchCount.toLocaleString()} / 100,000 match parents).`,
  });

  // Test 13: Heterochromic baby trait integrity
  // - Carries exactly one eye from each parent and two distinct elements
  const singleRollRng = new SeededRNG(12345);
  // Find a seed that generates a heterochromic baby
  let foundHetero: ReturnType<typeof rollOffspringEyes> | null = null;
  for (let i = 0; i < 5000; i++) {
    const res = rollOffspringEyes(parentBlue, parentRed, [0.5, 0.5], singleRollRng);
    if (res.isHeterochromic) {
      foundHetero = res;
      break;
    }
  }

  const test13Passed =
    foundHetero !== null &&
    foundHetero.isHeterochromic === true &&
    foundHetero.eyeColour === 'blue' &&
    foundHetero.element === 'Tide' &&
    foundHetero.eyeColour2 === 'red' &&
    foundHetero.element2 === 'Ember';

  results.push({
    id: 'heterochromia-traits',
    name: 'Heterochromic Baby Trait Integrity (1 Eye from Each Parent, Dual Elements)',
    passed: test13Passed,
    details: `Eye 1 = ${foundHetero?.eyeColour} (${foundHetero?.element}), Eye 2 = ${foundHetero?.eyeColour2} (${foundHetero?.element2}) verified.`,
  });

  // Test 14: Baby Royal Odds Check (Breeding Only: 10% both Royal, 5% one Royal, 1% baseline)
  const royalRollRng = new SeededRNG(999777);
  let royalOneParentHits = 0;
  let royalBothParentsHits = 0;
  let royalNeitherHits = 0;

  for (let i = 0; i < N; i++) {
    if (rollOffspringRoyal(true, false, 0.01, royalRollRng) === 'Royal') {
      royalOneParentHits++;
    }
    if (rollOffspringRoyal(true, true, 0.01, royalRollRng) === 'Royal') {
      royalBothParentsHits++;
    }
    if (rollOffspringRoyal(false, false, 0.01, royalRollRng) === 'Royal') {
      royalNeitherHits++;
    }
  }

  const royalOneRate = royalOneParentHits / N;
  const royalBothRate = royalBothParentsHits / N;
  const royalNeitherRate = royalNeitherHits / N;

  const test14Passed =
    Math.abs(royalOneRate - 0.05) <= 0.005 && // 5% ± 0.5% (1 Royal parent)
    Math.abs(royalBothRate - 0.10) <= 0.005 && // 10% ± 0.5% (Both Royal parents)
    Math.abs(royalNeitherRate - 0.01) <= 0.0025; // 1.0% ± 0.25% (Neither Royal)

  results.push({
    id: 'baby-royal-odds',
    name: 'Baby Royal Odds (1 Parent: 5% ±0.5%, 2 Parents: 10% ±0.5%, Neither: 1% Baseline)',
    passed: test14Passed,
    details: `1 Royal parent: ${(royalOneRate * 100).toFixed(2)}% (target 5%); 2 Royal parents: ${(royalBothRate * 100).toFixed(2)}% (target 10%); Neither: ${(royalNeitherRate * 100).toFixed(2)}% (confirmed 1.00%).`,
  });

  // Test 15: Save v2 Round-Trip of Heterochromic Pet
  // - Persist eyeColour2/element2; v1 migration stays lossless with eyeColour2 absent
  const heterochromicPet: OwnedPet = {
    id: 'hetero_flicker_001',
    species: 'flicker',
    eyeColour: 'blue',
    element: 'Tide',
    eyeColour2: 'red',
    element2: 'Ember',
    isHeterochromic: true,
    variant: 'Royal',
    character: 'Adamant',
    catchDate: '2026-10-27T01:00:00.000Z',
    catchQuality: 'Perfect',
    seedUsed: 987654,
    origin: 'bred',
  };

  const rawSaveWithHetero = {
    schemaVersion: 2,
    ownedPets: [heterochromicPet, p1],
    playerPosition: { x: 0, y: 0.1, z: 12 },
    totalAttempts: 1,
    attemptHistoryBySpecies: { flicker: ['Perfect'] },
    petsBredCount: 1,
    lastSavedAt: new Date().toISOString(),
  };

  const roundTripped = migrateSaveData(rawSaveWithHetero);
  const foundRoundTripHetero = roundTripped.ownedPets.find((p) => p.id === 'hetero_flicker_001');
  const foundRoundTripLegacy = roundTripped.ownedPets.find((p) => p.id === 'legacy_flicker_001');

  const test15Passed =
    foundRoundTripHetero !== undefined &&
    foundRoundTripHetero.isHeterochromic === true &&
    foundRoundTripHetero.eyeColour === 'blue' &&
    foundRoundTripHetero.element === 'Tide' &&
    foundRoundTripHetero.eyeColour2 === 'red' &&
    foundRoundTripHetero.element2 === 'Ember' &&
    foundRoundTripHetero.origin === 'bred' &&
    foundRoundTripLegacy !== undefined &&
    foundRoundTripLegacy.eyeColour2 === undefined && // Legacy pet stays single-eye
    foundRoundTripLegacy.isHeterochromic === undefined;

  results.push({
    id: 'save-v2-heterochromia-roundtrip',
    name: 'Save v2 Round-Trip of Heterochromic Pet (Lossless Integrity)',
    passed: test15Passed,
    details: 'Heterochromic pet preserved with eyeColour2=red & element2=Ember; legacy pet eyeColour2 remains undefined.',
  });

  // Test 16: Gating Checks (calling roll with null pairWeights / baselineOdds throws waiting on Basim error)
  let threwNullPairWeights = false;
  let threwNullBaselineRoyal = false;

  const parentDual: OwnedPet = {
    ...parentBlue,
    id: 'p_dual',
    gender: 'female',
    eyeColour2: 'red',
    element2: 'Ember',
    isHeterochromic: true,
  };

  try {
    rollOffspringEyes(parentBlue, parentRed, null, breedRng);
  } catch (err: unknown) {
    threwNullPairWeights = (err as Error).message.includes('waiting on Basim');
  }

  try {
    rollOffspringRoyal(false, false, null, breedRng);
  } catch (err: unknown) {
    threwNullBaselineRoyal = (err as Error).message.includes('waiting on Basim');
  }

  // Heterochromic parents now breed normally, verify no throw:
  let heteroParentRollSucceeded = false;
  try {
    const res = rollOffspringEyes(parentDual, parentRed, [0.5, 0.5], breedRng);
    heteroParentRollSucceeded = res !== undefined;
  } catch {
    heteroParentRollSucceeded = false;
  }

  const test16Passed =
    threwNullPairWeights &&
    threwNullBaselineRoyal &&
    heteroParentRollSucceeded &&
    CONFIG_PARENT_PAIR_WEIGHTS !== null &&
    CONFIG_PARENT_PAIR_WEIGHTS[0] === 0.5 &&
    CONFIG_PARENT_PAIR_WEIGHTS[1] === 0.5 &&
    CONFIG_BABY_ROYAL_BASELINE_ODDS === 0.01 &&
    HATCH_DURATION_SECONDS === 7200;

  results.push({
    id: 'gating-waiting-on-basim',
    name: 'Genetics Null-Config Gating Checks: Null Pair Weights or Baseline Odds Throw Waiting-On-Basim',
    passed: test16Passed,
    details: 'Passing null for pair weights or royal baseline odds throws cleanly; heterochromic parents breed normally without throwing.',
  });

  // Test 17: Hatch Loop for Ordinary Parents
  // - A due egg hatches into a valid baby (matching pair or dual element)
  // - Bred count increments
  // - Egg is removed from the nest slot
  const hatchBaseSave = createEmptySaveData();
  hatchBaseSave.ownedPets = [parentBlue, parentRed];
  const conceivedDueIso = new Date(Date.now() - (HATCH_DURATION_SECONDS + 30) * 1000).toISOString();
  const saveWithIncubatingEgg = recordBreedingInSave(
    hatchBaseSave,
    0,
    parentBlue,
    parentRed,
    conceivedDueIso
  );

  const hatchResult = hatchEggInSlot(saveWithIncubatingEgg, 0, new Date().toISOString());
  const baby17 = hatchResult.baby;
  const nextSave17 = hatchResult.nextSave;

  const validBabyEyes =
    (baby17.eyeColour === 'blue' && baby17.element === 'Tide') ||
    (baby17.eyeColour === 'red' && baby17.element === 'Ember') ||
    (baby17.isHeterochromic === true);

  const test17Passed =
    validBabyEyes &&
    baby17.origin === 'bred' &&
    baby17.species === 'flicker' &&
    (baby17.gender === 'male' || baby17.gender === 'female') &&
    baby17.catchQuality === undefined && // No fake catch quality on bred babies!
    Array.isArray(baby17.bredFrom) &&
    baby17.bredFrom[0] === parentBlue.id &&
    baby17.bredFrom[1] === parentRed.id &&
    typeof baby17.hatchedAt === 'string' &&
    nextSave17.petsBredCount === 1 && // Bred counter incremented
    nextSave17.xp === 25 && // +25 XP awarded
    nextSave17.nestSlots[0].egg === null && // Slot egg removed
    nextSave17.nestSlots[0].parentPetIds === null &&
    nextSave17.ownedPets[0].id === baby17.id && // Baby prepended to owned roster
    nextSave17.encyclopedia.flicker.unlocked === true;

  results.push({
    id: 'hatch-loop-ordinary-parents',
    name: 'Milestone 2 Hatch Loop: Due Egg Hatches Valid Baby, Increments Bred Count, Frees Slot',
    passed: test17Passed,
    details: `Hatched baby ${baby17.id} (origin=${baby17.origin}, catchQuality=${baby17.catchQuality}); bredCount=${nextSave17.petsBredCount}; slot 0 cleared.`,
  });

  // Test 18: Heterochromic Parent Breeding & Hatch Test + Gender Compatibility
  // - Heterochromic parent breeds and hatches normally
  // - Opposite genders allowed, same genders blocked
  // - Offspring eye colours come from parents
  // - Offspring has gender rolled (male or female)
  // - Save awards +25 XP
  // - Nest slot is freed
  const dualSaveBase = createEmptySaveData();
  dualSaveBase.ownedPets = [parentBlue, parentDual]; // parentBlue (male), parentDual (female)

  // Test gender incompatibility:
  let sameGenderThrew = false;
  try {
    const parentBlueMale2: OwnedPet = { ...parentBlue, id: 'p_blue_male_2', gender: 'male' };
    recordBreedingInSave(dualSaveBase, 0, parentBlue, parentBlueMale2, conceivedDueIso);
  } catch (err: unknown) {
    sameGenderThrew = (err as Error).message.toLowerCase().includes('gender') || (err as Error).message.toLowerCase().includes('male');
  }

  const dualIncubatingSave = recordBreedingInSave(
    dualSaveBase,
    0,
    parentBlue,
    parentDual,
    conceivedDueIso
  );

  const dualHatchResult = hatchEggInSlot(dualIncubatingSave, 0);
  const dualBaby = dualHatchResult.baby;
  const dualNextSave = dualHatchResult.nextSave;

  const dualBabyEye = String(dualBaby.eyeColour);
  const dualBabyEye2 = String(dualBaby.eyeColour2 || '');
  const validDualBabyEyes =
    dualBabyEye === 'blue' ||
    dualBabyEye === 'red' ||
    (dualBaby.isHeterochromic === true &&
      (dualBabyEye === 'blue' || dualBabyEye === 'red') &&
      (dualBabyEye2 === 'blue' || dualBabyEye2 === 'red'));

  const test18Passed =
    sameGenderThrew &&
    validDualBabyEyes &&
    (dualBaby.gender === 'male' || dualBaby.gender === 'female') &&
    dualBaby.origin === 'bred' &&
    dualNextSave.petsBredCount === 1 &&
    dualNextSave.xp === 25 && // +25 XP awarded for hatch!
    dualNextSave.nestSlots[0].egg === null &&
    dualNextSave.nestSlots[0].parentPetIds === null;

  results.push({
    id: 'heterochromic-parent-breeding-and-hatch',
    name: 'Heterochromic Parent Breeding & Hatch: Inherits Parent Eyes, Awards +25 XP, Enforces Gender Compatibility',
    passed: test18Passed,
    details: `Baby ${dualBaby.id} (${dualBaby.gender}) eye=${dualBaby.eyeColour}${dualBaby.eyeColour2 ? '/' + dualBaby.eyeColour2 : ''}; save XP=${dualNextSave.xp}; same-gender pair properly rejected.`,
  });

  // Test 19: Save v2 Round-Trips Bred Baby with origin: 'bred' and No Fake catchQuality
  const rawBredBaby: OwnedPet = {
    id: 'pet_bred_flicker_test_19',
    species: 'flicker',
    eyeColour: 'blue',
    element: 'Tide',
    variant: 'Normal',
    character: 'Modest',
    catchDate: '2026-10-27T02:00:00.000Z',
    hatchedAt: '2026-10-27T02:00:00.000Z',
    origin: 'bred',
    bredFrom: ['p_blue', 'p_red'],
    seedUsed: 543210,
    // catchQuality is deliberately omitted
  };

  const saveWithBredPet = {
    schemaVersion: 2,
    ownedPets: [rawBredBaby, parentBlue],
    petsBredCount: 1,
    lastSavedAt: new Date().toISOString(),
  };

  const roundTrippedSave19 = migrateSaveData(saveWithBredPet);
  const foundBredPet19 = roundTrippedSave19.ownedPets.find((p) => p.id === 'pet_bred_flicker_test_19');

  const test19Passed =
    foundBredPet19 !== undefined &&
    foundBredPet19.origin === 'bred' &&
    foundBredPet19.catchQuality === undefined && // Stays undefined, not coerced to 'Good'
    Array.isArray(foundBredPet19.bredFrom) &&
    foundBredPet19.bredFrom[0] === 'p_blue' &&
    foundBredPet19.bredFrom[1] === 'p_red' &&
    foundBredPet19.hatchedAt === '2026-10-27T02:00:00.000Z';

  results.push({
    id: 'save-v2-bred-pet-roundtrip',
    name: 'Save v2 Round-Trip of Bred Baby (origin: "bred", bredFrom, hatchedAt, No Fake catchQuality)',
    passed: test19Passed,
    details: 'Bred pet persisted with origin="bred", bredFrom preserved, hatchedAt preserved, catchQuality remains undefined.',
  });

  // Test 20: Catch Difficulty Tiers (Lv1-Lv4), Unified Common Ring Speed, Random Multi-Hit Sweetspots & 3-Stage Startle Rules
  const commonRingSpeedsUnified =
    Math.abs(SPECIES_BY_ID.flicker.ringDurationMs - 1500) <= 100 &&
    Math.abs(SPECIES_BY_ID.mossle.ringDurationMs - 1500) <= 100 &&
    Math.abs(SPECIES_BY_ID.rustle.ringDurationMs - 1500) <= 100 &&
    SPECIES_BY_ID.flicker.difficultyClass === 'common' &&
    SPECIES_BY_ID.mossle.difficultyClass === 'common' &&
    SPECIES_BY_ID.rustle.difficultyClass === 'common';

  // Common startle progression: 0 -> 1 -> 2 -> 3, and failed catch -> 3
  const commonStartleOk =
    getNextStartleStage(0, 'common', false) === 1 &&
    getNextStartleStage(1, 'common', false) === 2 &&
    getNextStartleStage(2, 'common', false) === 3 &&
    getNextStartleStage(0, 'common', true) === 3;

  // Uncommon startle progression: skips Stage 1 (0 -> 2 -> 3)
  const uncommonStartleOk =
    getNextStartleStage(0, 'uncommon', false) === 2 &&
    getNextStartleStage(2, 'uncommon', false) === 3 &&
    getNextStartleStage(0, 'uncommon', true) === 3;

  // Rare & Legendary startle progression: only Stage 3 applies (0 -> 3)
  const rareLegendaryStartleOk =
    getNextStartleStage(0, 'rare', false) === 3 &&
    getNextStartleStage(0, 'legendary', false) === 3 &&
    getNextStartleStage(0, 'rare', true) === 3 &&
    getNextStartleStage(0, 'legendary', true) === 3;

  // Random sweetspot & multi-hit plan verification across tiers
  const planCommon = generateEncounterCatchPlan(111222, 'common');
  const planUncommon = generateEncounterCatchPlan(333444, 'uncommon');
  const planRare = generateEncounterCatchPlan(555666, 'rare');
  const planLegendary = generateEncounterCatchPlan(777888, 'legendary');

  const plansValid =
    planCommon.requiredHits >= CATCH_DIFFICULTY_TIERS.common.minHits &&
    planCommon.requiredHits <= CATCH_DIFFICULTY_TIERS.common.maxHits &&
    planUncommon.requiredHits >= CATCH_DIFFICULTY_TIERS.uncommon.minHits &&
    planUncommon.requiredHits <= CATCH_DIFFICULTY_TIERS.uncommon.maxHits &&
    planRare.requiredHits >= CATCH_DIFFICULTY_TIERS.rare.minHits &&
    planRare.requiredHits <= CATCH_DIFFICULTY_TIERS.rare.maxHits &&
    planLegendary.requiredHits >= CATCH_DIFFICULTY_TIERS.legendary.minHits &&
    planLegendary.requiredHits <= CATCH_DIFFICULTY_TIERS.legendary.maxHits &&
    planLegendary.targetRadii.length === planLegendary.requiredHits &&
    planLegendary.targetRadii.every((r) => r >= 0.22 && r <= 0.74);

  // Respawn timer ~50 minutes (3000s ± 300s)
  const respawnSec = rollRandomRespawnDelaySeconds(424242);
  const respawnValid = respawnSec >= 2700 && respawnSec <= 3300;

  const test20Passed =
    commonRingSpeedsUnified &&
    commonStartleOk &&
    uncommonStartleOk &&
    rareLegendaryStartleOk &&
    plansValid &&
    respawnValid;

  results.push({
    id: 'catch-difficulty-and-startle-stages',
    name: 'Catch Difficulty Classes (Lv1–Lv4), Random Multi-Hit Sweetspots, 3-Stage Startle & 50m Respawn',
    passed: test20Passed,
    details: `Common ring speeds unified (~1.5s); Startle stages verified (Common 0->1->2->3, Uncommon 0->2->3, Rare/Legendary 0->3); Multi-hit plans & ~50m (${Math.round(respawnSec / 60)}m) respawn verified.`,
  });

  const passedCount = results.filter((r) => r.passed).length;
  return {
    allPassed: passedCount === results.length,
    totalTests: results.length,
    passedCount,
    durationMs: Math.round((performance.now() - startTime) * 10) / 10,
    results,
    cityDistribution: cityDist,
    parkDistribution: parkDist,
    royalRate,
    heterochromia100kRate: heterochromiaRate,
    royalOneParentRate: royalOneRate,
    royalBothParentsRate: royalBothRate,
  };
}
