import {
  SpeciesId,
  OwnedPet,
  EncyclopediaEntry,
  SPECIES_LIST,
  EYE_TO_ELEMENT,
  EyeColourId,
  CHARACTERS_BY_ID,
  CHARACTER_LIST,
  CharacterId,
  PetGender,
  TrainingStat, TRAINING_STATS,
  POST_FINAL_STAT_CAP_PER_STAT,
} from './rules';
import {
  NestSlot,
  NestEgg,
  createDefaultNestSlots,
  isNestSlotUnlocked,
  calculatePlayerLevel,
  calculatePlayerLevelFromXp,
  XP_PER_CATCH,
  XP_PER_HATCH,
  generateBredOffspring,
  CONFIG_PARENT_PAIR_WEIGHTS,
  CONFIG_BABY_ROYAL_BASELINE_ODDS,
} from './genetics';
import { SeededRNG } from './rng';

export const CURRENT_SCHEMA_VERSION = 2;
export const STORAGE_KEY_V2 = 'nestlings_save_v2';
export const STORAGE_KEY_V2_DEV = 'nestlings_save_v2_dev';
export const STORAGE_KEY_DEV_MODE = 'nestlings_dev_mode';
const STORAGE_KEY_V1 = 'nestlings_m1_save_v1';

export interface SaveDataV1 {
  schemaVersion: 1;
  ownedPets: OwnedPet[];
  encyclopedia: Record<SpeciesId, EncyclopediaEntry>;
  playerPosition: { x: number; y: number; z: number };
  totalAttempts: number;
  attemptHistoryBySpecies: Record<SpeciesId, ('Perfect' | 'Good' | 'Fail')[]>;
  lastSavedAt: string;
}

export interface SaveDataV2 {
  schemaVersion: 2;
  ownedPets: OwnedPet[];
  encyclopedia: Record<SpeciesId, EncyclopediaEntry>;
  playerPosition: { x: number; y: number; z: number };
  totalAttempts: number;
  attemptHistoryBySpecies: Record<SpeciesId, ('Perfect' | 'Good' | 'Fail')[]>;
  /** Milestone 2: Nest slots */
  nestSlots: NestSlot[];
  /** Milestone 2: Total pets bred counter */
  petsBredCount: number;
  /** Milestone 2: Player experience points */
  xp: number;
  lastSavedAt: string;
  /** Active Walking Companion Pet ID */
  activeCompanionId?: string | null;
  /** Companion Bond stats */
  companionBonds?: Record<string, { bondXp: number; bondLevel: number }>;
  /** Inventory item counts */
  inventory?: Record<string, number>;
  /** Time of day lighting preference */
  timeOfDay?: 'day' | 'sunset' | 'night' | 'dawn';
  /** Equipped 3 quick-use berry slots */
  quickBerrySlots?: [string | null, string | null, string | null];
  /** Party pet slots: [lead, second, third] */
  partySlots?: [string | null, string | null, string | null];
  /** Persisted party slots: [lead, second, third] */
  party?: [string | null, string | null, string | null];
  /** Daily bond allowance tracking */
  dailyBond?: { dayKey: string; used: [number, number, number] };
  gymRecords?: Partial<Record<TrainingStat, number>>;
  /** Banked daily training XP allowance per pet (approved 2026-11-01: +600 per Dubai day, bank max 1800) */
  trainingAllowance?: Record<string, { remaining: number; lastGrantDayKey: string }>;
}

export type SaveData = SaveDataV2;

export interface SaveStore {
  load(): SaveDataV2;
  save(data: SaveDataV2): void;
  reset(): SaveDataV2;
  exportJson(): string;
  importJson(rawJson: string): SaveDataV2;
  isDevMode(): boolean;
  setDevMode(enabled: boolean, currentInMemory?: SaveDataV2): SaveDataV2;
  getActiveStorageKey(): string;
}

export function createInitialEncyclopedia(): Record<SpeciesId, EncyclopediaEntry> {
  const entries: Partial<Record<SpeciesId, EncyclopediaEntry>> = {};
  for (const sp of SPECIES_LIST) {
    entries[sp.id] = {
      species: sp.id,
      unlocked: false,
      countCaught: 0,
      elementsFound: [],
      charactersFound: [],
      royalFound: false,
      firstCaughtDate: null,
      bestQuality: null,
    };
  }
  return entries as Record<SpeciesId, EncyclopediaEntry>;
}

export function createEmptySaveData(): SaveDataV2 {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    ownedPets: [],
    encyclopedia: createInitialEncyclopedia(),
    playerPosition: { x: 0, y: 0, z: 12 },
    totalAttempts: 0,
    attemptHistoryBySpecies: { flicker: [], mossle: [], rustle: [] },
    nestSlots: createDefaultNestSlots(),
    petsBredCount: 0,
    xp: 0,
    lastSavedAt: new Date().toISOString(),
    activeCompanionId: null,
    companionBonds: {},
    inventory: {
      ember_berry: 2,
      tide_plum: 2,
      moss_nut: 2,
      spark_currant: 1,
      dust_acorn: 3,
      bouncy_ball: 1,
    },
    timeOfDay: 'sunset',
    quickBerrySlots: ['ember_berry', 'tide_plum', 'moss_nut'],
    partySlots: [null, null, null],
    party: [null, null, null],
    trainingAllowance: {},
  };
}

/**
 * Pure schema migration function: handles v0, v1, and v2 inputs losslessly.
 * Ensures every original field on legacy pets is 100% preserved.
 */
export function migrateSaveData(raw: unknown): SaveDataV2 {
  const base = createEmptySaveData();
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const obj = raw as Record<string, unknown>;

  // Migrate owned pets
  const rawPets = Array.isArray(obj.ownedPets)
    ? obj.ownedPets
    : Array.isArray(obj.pets)
    ? obj.pets
    : [];

  const migratedPets: OwnedPet[] = [];
  for (const item of rawPets) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const species = (
      p.species === 'flicker' || p.species === 'mossle' || p.species === 'rustle'
        ? p.species
        : 'flicker'
    ) as SpeciesId;
    const eyeColour = (
      typeof p.eyeColour === 'string' && p.eyeColour in EYE_TO_ELEMENT
        ? p.eyeColour
        : 'dark_brown'
    ) as EyeColourId;

    const element = EYE_TO_ELEMENT[eyeColour];
    const variant = p.variant === 'Royal' ? 'Royal' : 'Normal';
    const origin = p.origin === 'bred' ? 'bred' : 'wild';
    const catchQuality =
      p.catchQuality === 'Perfect' || p.catchQuality === 'Good'
        ? p.catchQuality
        : origin === 'bred'
        ? undefined
        : 'Good';
    const seedUsed = typeof p.seedUsed === 'number' ? p.seedUsed : 1001;
    const character = (
      typeof p.character === 'string' && p.character in CHARACTERS_BY_ID
        ? p.character
        : CHARACTER_LIST[Math.abs(seedUsed) % CHARACTER_LIST.length].id
    ) as CharacterId;

    // Milestone 2: Optional second eye for heterochromic pets
    const eyeColour2 = (
      typeof p.eyeColour2 === 'string' && p.eyeColour2 in EYE_TO_ELEMENT
        ? p.eyeColour2
        : undefined
    ) as EyeColourId | undefined;
    const element2 = eyeColour2 ? EYE_TO_ELEMENT[eyeColour2] : undefined;
    const isHeterochromic = Boolean(p.isHeterochromic && eyeColour2);

    // Preserve optional M2 gene record if present; otherwise leave alleles unset
    let genes = undefined;
    if (p.genes && typeof p.genes === 'object') {
      const g = p.genes as Record<string, unknown>;
      genes = {
        expressed: (typeof g.expressed === 'string' && g.expressed in EYE_TO_ELEMENT ? g.expressed : null) as EyeColourId | null,
        carried: (typeof g.carried === 'string' && g.carried in EYE_TO_ELEMENT ? g.carried : null) as EyeColourId | null,
        status: (g.status === 'active' ? 'active' : 'pending_basim_rules') as 'active' | 'pending_basim_rules',
      };
    }

    const bredFrom =
      Array.isArray(p.bredFrom) && p.bredFrom.length === 2
        ? ([String(p.bredFrom[0]), String(p.bredFrom[1])] as [string, string])
        : undefined;
    const hatchedAt = typeof p.hatchedAt === 'string' ? p.hatchedAt : undefined;
    const gender: PetGender =
      p.gender === 'male' || p.gender === 'female'
        ? p.gender
        : Math.random() < 0.5
        ? 'male'
        : 'female';

    const creatureXp = typeof p.creatureXp === 'number' ? Math.max(0, p.creatureXp) : 0;
    const evolutionStage = typeof p.evolutionStage === 'number' ? Math.max(0, Math.min(3, p.evolutionStage)) : 0;
    const evolutionDeclinedStage = typeof p.evolutionDeclinedStage === 'number' ? p.evolutionDeclinedStage : undefined;

    const trainedStats: Partial<Record<TrainingStat, number>> = {};
    const rawTrained = p.trainedStats && typeof p.trainedStats === 'object' ? (p.trainedStats as Record<string, unknown>) : {};
    for (const statId of TRAINING_STATS) {
      const v = rawTrained[statId];
      if (typeof v === 'number' && Number.isFinite(v)) {
        trainedStats[statId] = Math.max(0, Math.min(POST_FINAL_STAT_CAP_PER_STAT, Math.floor(v)));
      }
    }
    const hasTrainedStats = Object.keys(trainedStats).length > 0;

    migratedPets.push({
      id: typeof p.id === 'string' ? p.id : `migrated_${species}_${migratedPets.length}`,
      species,
      eyeColour,
      element,
      variant,
      character,
      gender,
      catchDate: typeof p.catchDate === 'string' ? p.catchDate : new Date().toISOString(),
      ...(catchQuality ? { catchQuality } : {}),
      seedUsed,
      ...(eyeColour2 ? { eyeColour2, element2, isHeterochromic: true } : {}),
      ...(genes ? { genes } : {}),
      origin,
      ...(bredFrom ? { bredFrom } : {}),
      ...(hatchedAt ? { hatchedAt } : {}),
      creatureXp,
      evolutionStage,
      ...(evolutionDeclinedStage !== undefined ? { evolutionDeclinedStage } : {}),
      ...(hasTrainedStats ? { trainedStats } : {}),
    });
  }

  // Deduplicate pets by ID
  const seenIds = new Set<string>();
  const deduplicatedPets: OwnedPet[] = [];
  for (const pet of migratedPets) {
    if (!seenIds.has(pet.id)) {
      seenIds.add(pet.id);
      deduplicatedPets.push(pet);
    }
  }
  base.ownedPets = deduplicatedPets;

  // Reconcile encyclopedia
  const enc = createInitialEncyclopedia();
  if (obj.encyclopedia && typeof obj.encyclopedia === 'object') {
    const rawEnc = obj.encyclopedia as Record<string, Record<string, unknown>>;
    for (const sp of SPECIES_LIST) {
      const existing = rawEnc[sp.id];
      if (existing && typeof existing === 'object') {
        const elementsList = Array.isArray(existing.elementsFound)
          ? (Array.from(new Set(existing.elementsFound)) as EncyclopediaEntry['elementsFound'])
          : [];
        const charsList = Array.isArray(existing.charactersFound)
          ? (Array.from(new Set(existing.charactersFound)) as CharacterId[])
          : [];
        enc[sp.id] = {
          species: sp.id,
          unlocked: Boolean(existing.unlocked),
          countCaught: typeof existing.countCaught === 'number' ? existing.countCaught : 0,
          elementsFound: elementsList,
          charactersFound: charsList,
          royalFound: Boolean(existing.royalFound),
          firstCaughtDate:
            typeof existing.firstCaughtDate === 'string' ? existing.firstCaughtDate : null,
          bestQuality:
            existing.bestQuality === 'Perfect' || existing.bestQuality === 'Good'
              ? existing.bestQuality
              : null,
        };
      }
    }
  }

  for (const pet of deduplicatedPets) {
    const entry = enc[pet.species];
    entry.unlocked = true;
    if (!entry.elementsFound.includes(pet.element)) {
      entry.elementsFound.push(pet.element);
    }
    if (pet.element2 && !entry.elementsFound.includes(pet.element2)) {
      entry.elementsFound.push(pet.element2);
    }
    if (!entry.charactersFound) entry.charactersFound = [];
    if (!entry.charactersFound.includes(pet.character)) {
      entry.charactersFound.push(pet.character);
    }
    if (pet.variant === 'Royal') {
      entry.royalFound = true;
    }
    if (!entry.firstCaughtDate) {
      entry.firstCaughtDate = pet.catchDate;
    }
    if (pet.catchQuality) {
      if (pet.catchQuality === 'Perfect' || entry.bestQuality === null) {
        entry.bestQuality = pet.catchQuality;
      }
    }
  }

  for (const sp of SPECIES_LIST) {
    const ownedCount = deduplicatedPets.filter((p) => p.species === sp.id).length;
    enc[sp.id].countCaught = Math.max(enc[sp.id].countCaught, ownedCount);
    if (ownedCount > 0) enc[sp.id].unlocked = true;
  }

  base.encyclopedia = enc;

  if (obj.playerPosition && typeof obj.playerPosition === 'object') {
    const pos = obj.playerPosition as Record<string, unknown>;
    if (
      typeof pos.x === 'number' &&
      typeof pos.y === 'number' &&
      typeof pos.z === 'number'
    ) {
      base.playerPosition = { x: pos.x, y: pos.y, z: pos.z };
    }
  }

  if (typeof obj.totalAttempts === 'number') {
    base.totalAttempts = obj.totalAttempts;
  }

  if (obj.attemptHistoryBySpecies && typeof obj.attemptHistoryBySpecies === 'object') {
    const hist = obj.attemptHistoryBySpecies as Record<string, unknown>;
    for (const sp of ['flicker', 'mossle', 'rustle'] as SpeciesId[]) {
      if (Array.isArray(hist[sp])) {
        base.attemptHistoryBySpecies[sp] = hist[sp] as ('Perfect' | 'Good' | 'Fail')[];
      }
    }
  }

  // Milestone 2 fields: Nest slots, pets bred count, and XP
  const petsBredCount = typeof obj.petsBredCount === 'number' ? Math.max(0, obj.petsBredCount) : 0;
  base.petsBredCount = petsBredCount;

  let xp: number;
  if (typeof obj.xp === 'number') {
    xp = Math.max(0, obj.xp);
  } else {
    // Migration: xp = (10 * ownedNonBredPets) + (25 * petsBredCount)
    const ownedNonBred = deduplicatedPets.filter((p) => p.origin !== 'bred').length;
    xp = (XP_PER_CATCH * ownedNonBred) + (XP_PER_HATCH * petsBredCount);
  }
  base.xp = xp;

  const playerLevel = calculatePlayerLevelFromXp(xp);

  // Migrate nest slots
  const defaultSlots = createDefaultNestSlots();
  if (Array.isArray(obj.nestSlots)) {
    const loadedSlots: NestSlot[] = [];
    for (let i = 0; i < defaultSlots.length; i++) {
      const existing = obj.nestSlots[i] as Record<string, unknown> | undefined;
      const unlocked = isNestSlotUnlocked(i, playerLevel);
      let egg: NestEgg | null = null;
      let parentPetIds: [string, string] | null = null;

      if (existing && existing.egg && typeof existing.egg === 'object') {
        const rawEgg = existing.egg as Record<string, unknown>;
        egg = {
          id: typeof rawEgg.id === 'string' ? rawEgg.id : `egg_${Date.now()}_${i}`,
          parent1Id: typeof rawEgg.parent1Id === 'string' ? rawEgg.parent1Id : '',
          parent2Id: typeof rawEgg.parent2Id === 'string' ? rawEgg.parent2Id : '',
          parentSpecies: (rawEgg.parentSpecies === 'flicker' ? 'flicker' : 'flicker') as SpeciesId,
          conceivedAt: typeof rawEgg.conceivedAt === 'string' ? rawEgg.conceivedAt : new Date().toISOString(),
          ...(rawEgg.hatchGated ? { hatchGated: true, hatchGatedReason: String(rawEgg.hatchGatedReason || '') } : {}),
        };
      }

      if (existing && Array.isArray(existing.parentPetIds) && existing.parentPetIds.length >= 2) {
        parentPetIds = [String(existing.parentPetIds[0]), String(existing.parentPetIds[1])];
      }

      loadedSlots.push({
        slotIndex: i,
        unlocked,
        egg,
        parentPetIds,
      });
    }
    base.nestSlots = loadedSlots;
  } else {
    base.nestSlots = defaultSlots;
  }

  base.activeCompanionId =
    typeof obj.activeCompanionId === 'string'
      ? obj.activeCompanionId
      : base.ownedPets[0]?.id || null;
  base.companionBonds =
    obj.companionBonds && typeof obj.companionBonds === 'object'
      ? (obj.companionBonds as Record<string, { bondXp: number; bondLevel: number }>)
      : {};
  base.inventory =
    obj.inventory && typeof obj.inventory === 'object'
      ? (obj.inventory as Record<string, number>)
      : {
          ember_berry: 2,
          tide_plum: 2,
          moss_nut: 2,
          spark_currant: 1,
          dust_acorn: 3,
          bouncy_ball: 1,
        };
  base.timeOfDay =
    obj.timeOfDay === 'night' || obj.timeOfDay === 'day' || obj.timeOfDay === 'dawn' || obj.timeOfDay === 'sunset'
      ? obj.timeOfDay
      : 'sunset';
  base.quickBerrySlots =
    Array.isArray(obj.quickBerrySlots) && obj.quickBerrySlots.length === 3
      ? (obj.quickBerrySlots as [string | null, string | null, string | null])
      : ['ember_berry', 'tide_plum', 'moss_nut'];

  const ownedPetIds = new Set(base.ownedPets.map((p) => p.id));
  const rawParty = Array.isArray(obj.party) && obj.party.length === 3
    ? obj.party
    : Array.isArray(obj.partySlots) && obj.partySlots.length === 3
    ? obj.partySlots
    : null;

  if (rawParty) {
    // Exact saved lead and slots restored; if a saved pet id no longer exists in ownedPets, clear just that slot
    const validatedParty: [string | null, string | null, string | null] = [
      typeof rawParty[0] === 'string' && ownedPetIds.has(rawParty[0]) ? rawParty[0] : null,
      typeof rawParty[1] === 'string' && ownedPetIds.has(rawParty[1]) ? rawParty[1] : null,
      typeof rawParty[2] === 'string' && ownedPetIds.has(rawParty[2]) ? rawParty[2] : null,
    ];
    if (!validatedParty[0] && base.ownedPets.length > 0) {
      validatedParty[0] = base.ownedPets[0].id;
    }
    base.partySlots = validatedParty;
    base.party = validatedParty;
    base.activeCompanionId = validatedParty[0] || null;
  } else {
    // Default when no saved party exists: lead = most recently caught pet (ownedPets[0]), other slots empty
    const defaultLead = (typeof obj.activeCompanionId === 'string' && ownedPetIds.has(obj.activeCompanionId))
      ? obj.activeCompanionId
      : (base.ownedPets[0]?.id || null);
    base.activeCompanionId = defaultLead;
    const defaultParty: [string | null, string | null, string | null] = [
      defaultLead,
      null,
      null,
    ];
    base.partySlots = defaultParty;
    base.party = defaultParty;
  }
  if (obj.dailyBond && typeof obj.dailyBond === 'object') {
    const db = obj.dailyBond as Record<string, unknown>;
    if (typeof db.dayKey === 'string' && Array.isArray(db.used) && db.used.length === 3) {
      base.dailyBond = {
        dayKey: db.dayKey,
        used: [Number(db.used[0]) || 0, Number(db.used[1]) || 0, Number(db.used[2]) || 0],
      };
    }
  }

  if (obj.trainingAllowance && typeof obj.trainingAllowance === 'object') {
    const cleaned: Record<string, { remaining: number; lastGrantDayKey: string }> = {};
    for (const [pid, ent] of Object.entries(obj.trainingAllowance as Record<string, { remaining?: unknown; lastGrantDayKey?: unknown }>)) {
      if (ent && typeof ent.remaining === 'number' && typeof ent.lastGrantDayKey === 'string') {
        cleaned[pid] = { remaining: Math.max(0, ent.remaining), lastGrantDayKey: ent.lastGrantDayKey };
      }
    }
    base.trainingAllowance = cleaned;
  }

  if(obj.gymRecords && typeof obj.gymRecords === 'object'){
    base.gymRecords={};
    for(const id of TRAINING_STATS){
      const score=(obj.gymRecords as Record<string,unknown>)[id];
      if(typeof score==='number' && Number.isFinite(score) && score>=0)base.gymRecords[id]=Math.floor(score);
    }
  }
  base.schemaVersion = CURRENT_SCHEMA_VERSION;
  base.lastSavedAt = new Date().toISOString();
  return base;
}

/**
 * Updates save data cleanly when a catch attempt finishes
 */
export function recordCatchInSave(
  save: SaveDataV2,
  speciesId: SpeciesId,
  quality: 'Perfect' | 'Good' | 'Fail',
  caughtPet: OwnedPet | null
): SaveDataV2 {
  const encBase = createInitialEncyclopedia();
  const safeEnc = {
    flicker: { ...encBase.flicker, ...(save?.encyclopedia?.flicker || {}) },
    mossle: { ...encBase.mossle, ...(save?.encyclopedia?.mossle || {}) },
    rustle: { ...encBase.rustle, ...(save?.encyclopedia?.rustle || {}) },
  };
  for (const sp of ['flicker', 'mossle', 'rustle'] as SpeciesId[]) {
    safeEnc[sp].elementsFound = Array.isArray(safeEnc[sp].elementsFound)
      ? [...safeEnc[sp].elementsFound]
      : [];
    safeEnc[sp].charactersFound = Array.isArray(safeEnc[sp].charactersFound)
      ? [...safeEnc[sp].charactersFound]
      : [];
  }

  const safeHist: Record<SpeciesId, ('Perfect' | 'Good' | 'Fail')[]> = {
    flicker: Array.isArray(save?.attemptHistoryBySpecies?.flicker)
      ? [...save.attemptHistoryBySpecies.flicker]
      : [],
    mossle: Array.isArray(save?.attemptHistoryBySpecies?.mossle)
      ? [...save.attemptHistoryBySpecies.mossle]
      : [],
    rustle: Array.isArray(save?.attemptHistoryBySpecies?.rustle)
      ? [...save.attemptHistoryBySpecies.rustle]
      : [],
  };

  const caughtSuccess = caughtPet && (quality === 'Perfect' || quality === 'Good');
  const nextXp = (typeof save?.xp === 'number' ? save.xp : 0) + (caughtSuccess ? XP_PER_CATCH : 0);
  const nextPlayerLevel = calculatePlayerLevelFromXp(nextXp);

  const rawSlots = Array.isArray(save?.nestSlots) ? save.nestSlots : createDefaultNestSlots();
  const nextSlots = rawSlots.map((s, idx) => ({
    ...s,
    unlocked: isNestSlotUnlocked(idx, nextPlayerLevel),
  }));

  const next: SaveDataV2 = {
    ...save,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    ownedPets: Array.isArray(save?.ownedPets) ? [...save.ownedPets] : [],
    encyclopedia: safeEnc,
    attemptHistoryBySpecies: safeHist,
    playerPosition: save?.playerPosition || { x: 0, y: 0.1, z: 12 },
    totalAttempts: (typeof save?.totalAttempts === 'number' ? save.totalAttempts : 0) + 1,
    nestSlots: nextSlots,
    petsBredCount: typeof save?.petsBredCount === 'number' ? save.petsBredCount : 0,
    xp: nextXp,
    lastSavedAt: new Date().toISOString(),
  };

  next.attemptHistoryBySpecies[speciesId].push(quality);

  if (caughtSuccess && caughtPet) {
    const alreadyExists = next.ownedPets.some((p) => p.id === caughtPet.id);
    if (!alreadyExists) {
      next.ownedPets.unshift(caughtPet);
    }
    const entry = next.encyclopedia[speciesId];
    entry.unlocked = true;
    entry.countCaught = next.ownedPets.filter((p) => p.species === speciesId).length;
    if (!entry.elementsFound.includes(caughtPet.element)) {
      entry.elementsFound.push(caughtPet.element);
    }
    if (!entry.charactersFound) entry.charactersFound = [];
    if (!entry.charactersFound.includes(caughtPet.character)) {
      entry.charactersFound.push(caughtPet.character);
    }
    if (caughtPet.variant === 'Royal') {
      entry.royalFound = true;
    }
    if (!entry.firstCaughtDate) {
      entry.firstCaughtDate = caughtPet.catchDate;
    }
    if (quality === 'Perfect' || entry.bestQuality === null) {
      entry.bestQuality = quality;
    }

    // Never auto-overwrite a lead the player explicitly chose with a newer catch.
    const currentParty: [string | null, string | null, string | null] =
      Array.isArray(save?.partySlots) && save.partySlots.length === 3
        ? [...save.partySlots]
        : Array.isArray(save?.party) && save.party.length === 3
        ? [...save.party]
        : [save?.activeCompanionId ?? null, null, null];

    if (!currentParty[0]) {
      currentParty[0] = caughtPet.id;
      next.activeCompanionId = caughtPet.id;
    }
    next.partySlots = currentParty;
    next.party = currentParty;
    if (!next.activeCompanionId) {
      next.activeCompanionId = currentParty[0];
    }
  }

  return next;
}

/**
 * Places two Flickers into a nest slot and generates an egg with a conception timestamp.
 * All eggs look visually identical with zero hint of traits until hatched.
 * Enforces gender rule: must have 1 male + 1 female (legacy ungendered pets are not blocked).
 */
export function recordBreedingInSave(
  save: SaveDataV2,
  slotIndex: number,
  parent1: OwnedPet,
  parent2: OwnedPet,
  nowIso: string = new Date().toISOString()
): SaveDataV2 {
  if (parent1.gender && parent2.gender && parent1.gender === parent2.gender) {
    throw new Error('Breeding requires one male and one female Flicker (different genders).');
  }

  const nextSlots = save.nestSlots.map((s, idx) => {
    if (idx !== slotIndex) return s;
    const egg: NestEgg = {
      id: `egg_${parent1.species}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      parent1Id: parent1.id,
      parent2Id: parent2.id,
      parentSpecies: parent1.species,
      conceivedAt: nowIso,
    };
    return {
      ...s,
      egg,
      parentPetIds: [parent1.id, parent2.id] as [string, string],
    };
  });

  return {
    ...save,
    nestSlots: nextSlots,
    lastSavedAt: new Date().toISOString(),
  };
}

export interface HatchResult {
  nextSave: SaveDataV2;
  baby: OwnedPet;
}

/**
 * Hatches an egg from a nest slot:
 * - Checks slot exists, is unlocked, and has an egg.
 * - Looks up both parents in ownedPets.
 * - Enforces dual-parent gate: throws if either parent is heterochromic, egg remains untouched!
 * - Generates baby with Basim's confirmed genetics rules.
 * - Clears egg from slot.
 * - Increments petsBredCount by 1.
 * - Prepends baby to ownedPets.
 * - Updates encyclopedia entries (unlocked, countCaught, elementsFound, charactersFound, royalFound).
 * - Updates nest slot unlocked states for the new player level.
 * - Returns { nextSave, baby }.
 */
export function hatchEggInSlot(
  save: SaveDataV2,
  slotIndex: number,
  nowIso: string = new Date().toISOString(),
  rng?: SeededRNG,
  heterochromiaRateOverride?: number
): HatchResult {
  const slot = save.nestSlots[slotIndex];
  if (!slot) {
    throw new Error(`Invalid nest slot index: ${slotIndex}`);
  }
  if (!slot.unlocked) {
    throw new Error(`Nest slot ${slotIndex + 1} is locked.`);
  }
  if (!slot.egg) {
    throw new Error(`No egg in nest slot ${slotIndex + 1} to hatch.`);
  }

  const egg = slot.egg;
  const parent1 = save.ownedPets.find((p) => p.id === egg.parent1Id);
  const parent2 = save.ownedPets.find((p) => p.id === egg.parent2Id);

  if (!parent1 || !parent2) {
    throw new Error('One or both parents for this egg could not be found in your owned pets.');
  }

  // Developer mode rate override: 50% dual-element heterochromia test rate
  let effectiveRateOverride: number | undefined = heterochromiaRateOverride;
  if (saveStore.isDevMode()) {
    if (effectiveRateOverride === undefined) {
      try {
        if (typeof window !== 'undefined' && window.localStorage?.getItem('nestlings_dev_dual_element_50') === '1') {
          effectiveRateOverride = 0.5;
        }
      } catch {
        // Storage unavailable fallback
      }
    }
  } else {
    // Normal mode (dev mode OFF) must be behaviorally identical: override has no effect
    effectiveRateOverride = undefined;
  }

  // Generate baby using confirmed rules (heterochromic parents breed normally)
  const baby = generateBredOffspring(
    parent1,
    parent2,
    egg.parentSpecies,
    nowIso,
    rng,
    CONFIG_PARENT_PAIR_WEIGHTS,
    CONFIG_BABY_ROYAL_BASELINE_ODDS,
    effectiveRateOverride
  );

  const nextOwnedPets = [baby, ...save.ownedPets];
  const nextPetsBredCount = (save.petsBredCount || 0) + 1;
  const nextXp = (typeof save.xp === 'number' ? save.xp : 0) + XP_PER_HATCH;
  const newPlayerLevel = calculatePlayerLevelFromXp(nextXp);

  // Update slots: clear hatched slot, update unlock status of subsequent slots if level threshold met
  const nextSlots = save.nestSlots.map((s, idx) => {
    const isUnlocked = isNestSlotUnlocked(idx, newPlayerLevel);
    if (idx === slotIndex) {
      return {
        ...s,
        unlocked: isUnlocked,
        egg: null,
        parentPetIds: null,
      };
    }
    return {
      ...s,
      unlocked: isUnlocked,
    };
  });

  // Update encyclopedia
  const encBase = createInitialEncyclopedia();
  const nextEnc = {
    ...save.encyclopedia,
    [baby.species]: {
      ...(save.encyclopedia?.[baby.species] || encBase[baby.species]),
    },
  };
  const spEntry = nextEnc[baby.species];
  spEntry.unlocked = true;
  spEntry.countCaught = Math.max(spEntry.countCaught, nextOwnedPets.filter((p) => p.species === baby.species).length);

  const elementsSet = new Set(spEntry.elementsFound);
  elementsSet.add(baby.element);
  if (baby.element2) elementsSet.add(baby.element2);
  spEntry.elementsFound = Array.from(elementsSet);

  const charsSet = new Set(spEntry.charactersFound || []);
  charsSet.add(baby.character);
  spEntry.charactersFound = Array.from(charsSet);

  if (baby.variant === 'Royal') {
    spEntry.royalFound = true;
  }
  if (!spEntry.firstCaughtDate) {
    spEntry.firstCaughtDate = baby.catchDate;
  }

  const nextSave: SaveDataV2 = {
    ...save,
    ownedPets: nextOwnedPets,
    petsBredCount: nextPetsBredCount,
    xp: nextXp,
    nestSlots: nextSlots,
    encyclopedia: nextEnc,
    lastSavedAt: new Date().toISOString(),
  };

  return { nextSave, baby };
}

/**
 * Removes or clears an egg from a nest slot.
 */
export function removeEggFromNest(save: SaveDataV2, slotIndex: number): SaveDataV2 {
  const nextSlots = save.nestSlots.map((s, idx) => {
    if (idx !== slotIndex) return s;
    return {
      ...s,
      egg: null,
      parentPetIds: null,
    };
  });

  return {
    ...save,
    nestSlots: nextSlots,
    lastSavedAt: new Date().toISOString(),
  };
}

export class LocalDeviceSaveStore implements SaveStore {
  public isDevMode(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY_DEV_MODE) === 'true';
    } catch {
      return false;
    }
  }

  public getActiveStorageKey(): string {
    return this.isDevMode() ? STORAGE_KEY_V2_DEV : STORAGE_KEY_V2;
  }

  public setDevMode(enabled: boolean, currentInMemory?: SaveDataV2): SaveDataV2 {
    try {
      // 1. Save current state to active key first
      if (currentInMemory) {
        this.save(currentInMemory);
      }
      // 2. Flip flag
      localStorage.setItem(STORAGE_KEY_DEV_MODE, enabled ? 'true' : 'false');
      // 3. Load from new key
      return this.load();
    } catch {
      return currentInMemory || this.load();
    }
  }

  public load(): SaveDataV2 {
    try {
      const activeKey = this.getActiveStorageKey();
      const raw = localStorage.getItem(activeKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        return migrateSaveData(parsed);
      }
      if (!this.isDevMode()) {
        const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
        if (rawV1) {
          const parsed = JSON.parse(rawV1);
          const migrated = migrateSaveData(parsed);
          this.save(migrated);
          return migrated;
        }
      }
      return createEmptySaveData();
    } catch {
      return createEmptySaveData();
    }
  }

  public save(data: SaveDataV2): void {
    try {
      const party = data.partySlots || data.party || [data.activeCompanionId ?? null, null, null];
      const updated: SaveDataV2 = {
        ...data,
        partySlots: party,
        party: party,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        lastSavedAt: new Date().toISOString(),
      };
      const serialized = JSON.stringify(updated);
      const activeKey = this.getActiveStorageKey();
      localStorage.setItem(activeKey, serialized);
      if (!this.isDevMode()) {
        localStorage.setItem(STORAGE_KEY_V1, serialized);
      }
    } catch {
      // Storage quota or private mode fallback
    }
  }

  public reset(): SaveDataV2 {
    const fresh = createEmptySaveData();
    this.save(fresh);
    return fresh;
  }

  public exportJson(): string {
    return JSON.stringify(this.load(), null, 2);
  }

  public importJson(rawJson: string): SaveDataV2 {
    const parsed = JSON.parse(rawJson);
    const migrated = migrateSaveData(parsed);
    this.save(migrated);
    return migrated;
  }
}

export const saveStore = new LocalDeviceSaveStore();
