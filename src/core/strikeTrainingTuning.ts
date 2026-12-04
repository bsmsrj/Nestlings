export interface StrikeTrainingTuning {
  /** Maximum hits taken before run ends (starting value: 3) */
  maxHitsAllowed: number;
  /** Initial pod spawn interval in seconds (default: 1.2s) */
  initialSpawnIntervalSec: number;
  /** Minimum pod spawn interval at 90s ramp (default: 0.55s) */
  minSpawnIntervalSec: number;
  /** Seconds to reach maximum ramp intensity (default: 90s) */
  rampDurationSec: number;
  /** Pod flight duration across lane in seconds (start) */
  podFlightDurationSec: number;
  /** Pod flight duration across lane in seconds (max ramp) */
  minPodFlightDurationSec: number;
  /** Bonus star drop interval in seconds */
  starIntervalSec: number;
  /** Bonus points awarded for catching star */
  starBonusPoints: number;
  /** Medal thresholds */
  bronzeScoreThreshold: number;
  silverScoreThreshold: number;
  goldScoreThreshold: number;
  /** XP rewards */
  bronzeXpReward: number;
  silverXpReward: number;
  goldXpReward: number;
  /** Hit strike timing tolerance window in percentage of lane width (e.g. 16%) */
  strikeZoneWidthPct: number;
  /** Strike zone center X percentage (e.g. 26%) */
  strikeZoneCenterPct: number;
}

// STARTING VALUES - approved Clockwork Dummy Attack minigame tuning
export const DEFAULT_STRIKE_TRAINING_TUNING: StrikeTrainingTuning = {
  maxHitsAllowed: 3,
  initialSpawnIntervalSec: 1.2,
  minSpawnIntervalSec: 0.55,
  rampDurationSec: 90,
  podFlightDurationSec: 2.3,
  minPodFlightDurationSec: 1.35,
  starIntervalSec: 14,
  starBonusPoints: 5,
  bronzeScoreThreshold: 15,
  silverScoreThreshold: 35,
  goldScoreThreshold: 60,
  bronzeXpReward: 15,
  silverXpReward: 25,
  goldXpReward: 40,
  strikeZoneWidthPct: 18,
  strikeZoneCenterPct: 28,
};

const STORAGE_KEY_TUNING = 'nestlings_strike_training_tuning_v1';

export function getStrikeTrainingTuning(): StrikeTrainingTuning {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TUNING);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_STRIKE_TRAINING_TUNING, ...parsed };
    }
  } catch {
    // fallback
  }
  return { ...DEFAULT_STRIKE_TRAINING_TUNING };
}

export function saveStrikeTrainingTuning(tuning: Partial<StrikeTrainingTuning>): StrikeTrainingTuning {
  const merged = { ...getStrikeTrainingTuning(), ...tuning };
  try {
    localStorage.setItem(STORAGE_KEY_TUNING, JSON.stringify(merged));
  } catch {
    // Ignore storage issues
  }
  return merged;
}

export function resetStrikeTrainingTuning(): StrikeTrainingTuning {
  try {
    localStorage.removeItem(STORAGE_KEY_TUNING);
  } catch {
    // Ignore storage issues
  }
  return { ...DEFAULT_STRIKE_TRAINING_TUNING };
}

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold';

export function evaluateStrikeMedal(score: number, tuning: StrikeTrainingTuning = getStrikeTrainingTuning()): {
  tier: MedalTier;
  xpEarned: number;
  label: string;
  badgeHex: string;
} {
  if (score >= tuning.goldScoreThreshold) {
    return {
      tier: 'gold',
      xpEarned: tuning.goldXpReward,
      label: 'Gold Medal',
      badgeHex: '#FBBF24',
    };
  }
  if (score >= tuning.silverScoreThreshold) {
    return {
      tier: 'silver',
      xpEarned: tuning.silverXpReward,
      label: 'Silver Medal',
      badgeHex: '#94A3B8',
    };
  }
  if (score >= tuning.bronzeScoreThreshold) {
    return {
      tier: 'bronze',
      xpEarned: tuning.bronzeXpReward,
      label: 'Bronze Medal',
      badgeHex: '#D97706',
    };
  }
  return {
    tier: 'none',
    xpEarned: 0,
    label: 'No Medal',
    badgeHex: '#64748B',
  };
}
