import React, { useState, useEffect, useRef, useCallback } from 'react';
import { OwnedPet, ELEMENTS_BY_ID, getCreatureLevelAndProgress, getBondCeiling, consumeTrainingAllowance, consumePostFinalStatPoints, POST_FINAL_POINTS_BY_TIER, POST_FINAL_STAT_CAP_PER_STAT } from '../core/rules';
import { getBondLevel } from '../game/companion';
import { SaveDataV2, saveStore } from '../core/saveStore';
import { Pet3DPreview } from './Pet3DPreview';

// STARTING VALUES - course physics pending tuning; medal thresholds approved by Basim (8/14/18 cleared -> 15/25/40 creature+bond XP)
export const GAUNTLET_TUNING = {
  runDurationSec: 45, // Round length: 45 seconds
  baseSpeed: 1.0, // Course scroll speed multiplier
  courseSpeedPx: 170, // Base course scroll speed in px/s
  jumpVelocityPx: 560, // Initial jump velocity in px/s
  gravityHeldPx: 750, // Gravity while jump is still held on the way up (floatier = higher jump)
  gravityFreePx: 1750, // Gravity after release / on the way down
  hurdleHeightPx: 34, // Low hurdle: cleared by a quick tap hop
  doubleHeightPx: 110, // Stacked double hurdle: needs a held high jump
  gapWidthPx: 64, // Floor gap width: must be airborne over it
  stumbleDurationMs: 550, // Stumble wobble duration after hitting an obstacle
  bronzeClearedThreshold: 8, // Bronze: clear 8+ obstacles
  silverClearedThreshold: 14, // Silver: clear 14+ obstacles
  goldClearedThreshold: 18, // Gold: clear 18+ obstacles
  bronzeXpReward: 15,
  silverXpReward: 25,
  goldXpReward: 40,
} as const;

type GauntletMedal = { tier: 'none' | 'bronze' | 'silver' | 'gold'; xpEarned: number; label: string; badgeHex: string };

export function evaluateGauntletMedal(cleared: number): GauntletMedal {
  if (cleared >= GAUNTLET_TUNING.goldClearedThreshold) {
    return { tier: 'gold', xpEarned: GAUNTLET_TUNING.goldXpReward, label: 'Gold Medal', badgeHex: '#FBBF24' };
  }
  if (cleared >= GAUNTLET_TUNING.silverClearedThreshold) {
    return { tier: 'silver', xpEarned: GAUNTLET_TUNING.silverXpReward, label: 'Silver Medal', badgeHex: '#94A3B8' };
  }
  if (cleared >= GAUNTLET_TUNING.bronzeClearedThreshold) {
    return { tier: 'bronze', xpEarned: GAUNTLET_TUNING.bronzeXpReward, label: 'Bronze Medal', badgeHex: '#D97706' };
  }
  return { tier: 'none', xpEarned: 0, label: 'No Medal', badgeHex: '#64748B' };
}

export interface ObstacleGauntletProps {
  pet: OwnedPet;
  saveData: SaveDataV2;
  onUpdateSave?: (nextSave: SaveDataV2) => void;
  onPlayAgain: () => void;
  onChangePet: () => void;
  onLeaveGym: () => void;
}

type ObstacleType = 'hurdle' | 'double' | 'gap';

interface CourseObstacle {
  id: number;
  type: ObstacleType;
  worldX: number; // px position along the course
  resolved: boolean;
  cleared: boolean;
}

interface FloatEffect {
  id: number;
  text: string;
  isClip: boolean;
}

const PLAYER_POS_PCT = 24; // pet anchor, left third of the scene
const PET_HALF_PX = 16;
const FLOOR_H_PX = 10;

// Varied but fair obstacle pattern: low hurdles, double stacks, floor gaps.
const COURSE_PATTERN: ObstacleType[] = ['hurdle', 'hurdle', 'double', 'gap', 'hurdle', 'double', 'hurdle', 'gap', 'double'];
const COURSE_SPACING_PX = [340, 300, 380, 360, 310, 400, 330, 370, 350];
const FIRST_OBSTACLE_PX = 620;

function buildCourse(): CourseObstacle[] {
  const obstacles: CourseObstacle[] = [];
  let x = FIRST_OBSTACLE_PX;
  for (let i = 0; i < 60; i++) {
    obstacles.push({
      id: i,
      type: COURSE_PATTERN[i % COURSE_PATTERN.length],
      worldX: x,
      resolved: false,
      cleared: false,
    });
    x += COURSE_SPACING_PX[i % COURSE_SPACING_PX.length];
  }
  return obstacles;
}

export const ObstacleGauntlet: React.FC<ObstacleGauntletProps> = ({
  pet,
  saveData,
  onUpdateSave,
  onPlayAgain,
  onChangePet,
  onLeaveGym,
}) => {
  const [phase, setPhase] = useState<'round' | 'results'>('round');
  const [timeLeft, setTimeLeft] = useState<number>(GAUNTLET_TUNING.runDurationSec);
  const [clearedCount, setClearedCount] = useState(0);
  const [stumbledCount, setStumbledCount] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [effects, setEffects] = useState<FloatEffect[]>([]);

  // Rewards & XP tracking
  const [rewardAwarded, setRewardAwarded] = useState<boolean>(false);
  const [earnedXp, setEarnedXp] = useState<number>(0);
  const [statPointsEarned, setStatPointsEarned] = useState<number>(0);
  const isPostFinal = (pet.evolutionStage ?? 0) >= 3;
  const [bondXpEarned, setBondXpEarned] = useState<number>(0);
  const [bondCapNote, setBondCapNote] = useState<string | null>(null);
  const [allowanceNote, setAllowanceNote] = useState<string | null>(null);
  const [awardedMedal, setAwardedMedal] = useState<GauntletMedal | null>(null);

  // Physics + course refs (mutable, driven by rAF)
  const obstaclesRef = useRef<CourseObstacle[]>(buildCourse());
  const courseXRef = useRef(0);
  const petYRef = useRef(0); // px above floor
  const vyRef = useRef(0);
  const jumpingRef = useRef(false);
  const holdingRef = useRef(false);
  const stumblingUntilRef = useRef(0);
  const elapsedRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const effectIdRef = useRef(0);

  // Render-state mirrors (cheap to re-render at 60fps for a small scene)
  const [, forceTick] = useState(0);

  const elCfg = ELEMENTS_BY_ID[pet.element] || ELEMENTS_BY_ID.Ember;
  
  const pushEffect = useCallback((text: string, isClip: boolean) => {
    const id = ++effectIdRef.current;
    setEffects((prev) => [...prev.slice(-3), { id, text, isClip }]);
    window.setTimeout(() => {
      setEffects((prev) => prev.filter((e) => e.id !== id));
    }, 700);
  }, []);

  const pressJump = useCallback(() => {
    if (phase !== 'round') return;
    holdingRef.current = true;
    if (!jumpingRef.current) {
      jumpingRef.current = true;
      vyRef.current = GAUNTLET_TUNING.jumpVelocityPx;
    }
  }, [phase]);

  const releaseJump = useCallback(() => {
    holdingRef.current = false;
  }, []);

  // Keyboard support: Space / ArrowUp mirror tap/hold
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        pressJump();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') releaseJump();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('pointerup', releaseJump);
    window.addEventListener('pointercancel', releaseJump);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('pointerup', releaseJump);
      window.removeEventListener('pointercancel', releaseJump);
    };
  }, [pressJump, releaseJump]);

  // When round finishes: award Creature XP and Bond XP to trainee creature (mirrors Strike Training)
  useEffect(() => {
    if (phase !== 'results' || rewardAwarded) return;
    setRewardAwarded(true);
    const medal = evaluateGauntletMedal(clearedCount);
    setAwardedMedal(medal);
    let nextAllowance: NonNullable<SaveDataV2['trainingAllowance']>;
    let grantedXp = 0;
    let grantedPoints = 0;
    if (isPostFinal && medal.tier !== 'none') {
      const trainedSoFar = pet.trainedStats?.Speed ?? 0;
      const statResult = consumePostFinalStatPoints(saveData, pet.id, medal.tier, trainedSoFar);
      nextAllowance = statResult.nextAllowance;
      grantedPoints = statResult.granted;
      setStatPointsEarned(grantedPoints);
      const tierPoints = POST_FINAL_POINTS_BY_TIER[medal.tier];
      if (statResult.capped) {
        setAllowanceNote(`Speed fully trained (+${POST_FINAL_STAT_CAP_PER_STAT} cap) - no allowance used.`);
      } else if (grantedPoints < tierPoints) {
        setAllowanceNote(
          grantedPoints > 0
            ? `Daily training allowance low - awarded ${grantedPoints} of ${tierPoints} stat points. Refills at midnight.`
            : 'Daily training allowance used up - no stat training this round. Refills at midnight.'
        );
      }
    } else {
      const xpResult = consumeTrainingAllowance(saveData, pet.id, medal.xpEarned);
      nextAllowance = xpResult.nextAllowance;
      grantedXp = xpResult.granted;
      setEarnedXp(grantedXp);
      if (medal.xpEarned > 0 && grantedXp < medal.xpEarned) {
        setAllowanceNote(
          grantedXp > 0
            ? `Daily training allowance low - awarded ${grantedXp} of ${medal.xpEarned} XP. Refills at midnight.`
            : 'Daily training allowance used up - no creature XP this round. Refills at midnight.'
        );
      }
    }

    if (medal.xpEarned > 0) {
      // 1. Award Creature XP to the trainee pet in ownedPets
      let updatedPetForLevel: OwnedPet = pet;
      const currentOwnedPets = (saveData.ownedPets || []).map((p) => {
        if (p.id === pet.id) {
          const nextPet: OwnedPet = isPostFinal
            ? {
                ...p,
                trainedStats: {
                  ...(p.trainedStats || {}),
                  Speed: (p.trainedStats?.Speed ?? 0) + grantedPoints,
                },
              }
            : {
                ...p,
                creatureXp: (p.creatureXp ?? 0) + grantedXp,
              };
          updatedPetForLevel = nextPet;
          return nextPet;
        }
        return p;
      });

      // 2. Derive creature level and bond ceiling
      const cLvlInfo = getCreatureLevelAndProgress(updatedPetForLevel.creatureXp ?? 0);
      const bondCeiling = getBondCeiling(cLvlInfo.level, updatedPetForLevel.evolutionStage ?? 0);

      // 3. Award Bond XP respecting the bond ceiling
      const currentBonds = { ...(saveData.companionBonds || {}) };
      const petBond = currentBonds[pet.id] || { bondXp: 0, bondLevel: 1 };
      const currentBondXp = petBond.bondXp;

      let actualBondGain = 0;
      if (currentBondXp >= bondCeiling) {
        actualBondGain = 0;
        setBondCapNote(`Bond capped at ${bondCeiling} XP (Lv.${cLvlInfo.level} cap)`);
      } else {
        actualBondGain = Math.min(medal.xpEarned, Math.max(0, bondCeiling - currentBondXp));
        if (medal.xpEarned > actualBondGain) {
          setBondCapNote(`Bond capped at ${bondCeiling} XP (Lv.${cLvlInfo.level} cap)`);
        }
      }
      setBondXpEarned(actualBondGain);

      const newBondXp = Math.min(bondCeiling, currentBondXp + actualBondGain);
      const lvlInfo = getBondLevel(newBondXp);
      currentBonds[pet.id] = {
        bondXp: newBondXp,
        bondLevel: lvlInfo.level,
      };

      const nextSave: SaveDataV2 = {
        ...saveData,
        ownedPets: currentOwnedPets,
        companionBonds: currentBonds,
        trainingAllowance: nextAllowance,
        lastSavedAt: new Date().toISOString(),
      };

      saveStore.save(nextSave);
      if (onUpdateSave) {
        onUpdateSave(nextSave);
      }
    }
  }, [phase, rewardAwarded, clearedCount, pet, saveData, onUpdateSave]);

  // Main rAF loop
  useEffect(() => {
    if (phase !== 'round') return;

    const step = (ts: number) => {
      if (lastTsRef.current == null) lastTsRef.current = ts;
      const dtRaw = (ts - lastTsRef.current) / 1000;
      const dt = Math.min(0.1, dtRaw); // physics stability cap; game clock uses wall time
      lastTsRef.current = ts;

      elapsedRef.current += dtRaw;
      const remaining = Math.max(0, GAUNTLET_TUNING.runDurationSec - elapsedRef.current);
      setTimeLeft(remaining);
      setProgressPct(Math.min(100, (elapsedRef.current / GAUNTLET_TUNING.runDurationSec) * 100));

      if (remaining <= 0) {
        setPhase('results');
        return;
      }

      // Scroll course
      courseXRef.current += GAUNTLET_TUNING.courseSpeedPx * GAUNTLET_TUNING.baseSpeed * dt;

      // Pet vertical physics
      if (jumpingRef.current) {
        const rising = vyRef.current > 0;
        const g = rising && holdingRef.current ? GAUNTLET_TUNING.gravityHeldPx : GAUNTLET_TUNING.gravityFreePx;
        vyRef.current -= g * dt;
        petYRef.current += vyRef.current * dt;
        if (petYRef.current <= 0) {
          petYRef.current = 0;
          vyRef.current = 0;
          jumpingRef.current = false;
        }
      }

      // Obstacle collision / clear checks against pet position
      const sceneW = sceneRef.current?.clientWidth ?? 360;
      const petScreenX = (PLAYER_POS_PCT / 100) * sceneW;
      const petWorldX = courseXRef.current + petScreenX;
      const petY = petYRef.current;
      const now = performance.now();
      const stumbling = now < stumblingUntilRef.current;

      for (const obs of obstaclesRef.current) {
        if (obs.resolved) continue;
        const halfW = obs.type === 'gap' ? GAUNTLET_TUNING.gapWidthPx / 2 : 14;
        const dx = obs.worldX - petWorldX;

        if (dx < -halfW - PET_HALF_PX) {
          // Fully passed the pet
          obs.resolved = true;
          obs.cleared = true;
          setClearedCount((c) => c + 1);
          pushEffect('CLEARED!', false);
          continue;
        }

        if (Math.abs(dx) <= halfW + PET_HALF_PX && !stumbling) {
          if (obs.type === 'gap') {
            if (petY <= 0.5) {
              obs.resolved = true;
              setStumbledCount((s) => s + 1);
              stumblingUntilRef.current = now + GAUNTLET_TUNING.stumbleDurationMs;
              pushEffect('FELL!', true);
            }
          } else {
            const h = obs.type === 'double' ? GAUNTLET_TUNING.doubleHeightPx : GAUNTLET_TUNING.hurdleHeightPx;
            if (petY < h - 4) {
              obs.resolved = true;
              setStumbledCount((s) => s + 1);
              stumblingUntilRef.current = now + GAUNTLET_TUNING.stumbleDurationMs;
              pushEffect('STUMBLED!', true);
            }
          }
        }
      }

      forceTick((t) => t + 1);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTsRef.current = null;
    };
  }, [phase, pushEffect]);

  const isStumbling = performance.now() < stumblingUntilRef.current;
  const isJumping = jumpingRef.current || petYRef.current > 0;
  const isRunning = phase === 'round' && !isStumbling && !isJumping;

  const SHEET4X2_BY_SPECIES: Record<string, string> = {
      flicker: '/assets/aistudio/flicker-sprite-sheet-v1c.png',
      mossle: '/assets/aistudio/mossle-sprite-sheet-v1.png',
      rustle: '/assets/aistudio/rustle-sprite-sheet-v1.png',
    };
    const RUNCYCLE_BY_SPECIES: Record<string, string> = {
      flicker: '/assets/aistudio/flicker-run-cycle-v1.png',
      mossle: '/assets/aistudio/mossle-run-cycle-v1.png',
      rustle: '/assets/aistudio/rustle-run-cycle-v1.png',
    };
    const sheet4x2 = SHEET4X2_BY_SPECIES[pet.species];
    const runCycle = RUNCYCLE_BY_SPECIES[pet.species];
    const hasSpriteAssets = !!sheet4x2 && !!runCycle;

    // Species sprite sheets share one convention: 4x2 grid (idle (0,0), dizzy (1,1), jump (2,1))
    // for static poses, plus a 4x1 run strip animated by the shared flicker-run-cycle keyframes.
    const getPetSpriteStyle = () => {
    if (phase !== 'round') {
      // Before start / on results: idle pose (row 0, col 0) of the species 4x2 sheet
      return {
        backgroundImage: `url('${sheet4x2}')`,
        backgroundPosition: '0% 0%',
        backgroundSize: '400% 200%',
        imageRendering: 'crisp-edges' as const,
      };
    }

    if (isStumbling) {
      // While stumbling: dizzy pose (row 1, col 1) of the species 4x2 sheet
      return {
        backgroundImage: `url('${sheet4x2}')`,
        backgroundPosition: '33.333% 100%',
        backgroundSize: '400% 200%',
        imageRendering: 'crisp-edges' as const,
      };
    }

    if (isJumping) {
      // While airborne (jumping): jump pose (row 1, col 2) of the species 4x2 sheet
      return {
        backgroundImage: `url('${sheet4x2}')`,
        backgroundPosition: '66.666% 100%',
        backgroundSize: '400% 200%',
        imageRendering: 'crisp-edges' as const,
      };
    }

    // While running (not jumping, not stumbling): 4x1 run strip for this species
    return {
      backgroundImage: `url('${runCycle}')`,
      backgroundSize: '400% 100%',
      imageRendering: 'crisp-edges' as const,
    };
  };

  // Visible obstacles mapped to screen px
  const sceneW = sceneRef.current?.clientWidth ?? 360;
  const petScreenX = (PLAYER_POS_PCT / 100) * sceneW;
  const visibleObstacles = obstaclesRef.current
    .map((obs) => ({ ...obs, screenX: obs.worldX - courseXRef.current }))
    .filter((obs) => obs.screenX > -80 && obs.screenX < sceneW + 400);

  const floorTickOffset = -(courseXRef.current % 48);

  return (
    <div className="flex flex-col gap-2 sm:gap-2.5">
      {phase === 'round' ? (
        <>
          {/* HUD */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/45 border border-white/10 text-[11px] sm:text-xs font-bold">
            <span className="flex items-center gap-1 text-amber-200 font-mono">
              <span>⏱</span>
              <span>{timeLeft.toFixed(1)}s</span>
            </span>
            <span className="flex items-center gap-1.5 flex-1 max-w-[180px]">
              <span className="text-[9px] uppercase tracking-wide text-slate-400 shrink-0">Gauntlet Run</span>
              <span className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <span
                  className="block h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-[width] duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </span>
              <span className="text-[9px] text-slate-400 font-mono">{Math.round(progressPct)}%</span>
            </span>
            <span className="text-emerald-300">Cleared: {clearedCount}</span>
            <span className="text-rose-300">Stumbled: {stumbledCount}</span>
          </div>

          {/* Flat 2D side-on course scene */}
          <div
            ref={sceneRef}
            onPointerDown={pressJump}
            onPointerUp={releaseJump}
            className="relative w-full h-[clamp(290px,44vh,340px)] sm:h-[clamp(310px,48vh,360px)] rounded-2xl border border-white/10 bg-gradient-to-b from-[#1b1633] via-[#221a3d] to-[#2c2145] cursor-pointer touch-none select-none"
          >
            {/* Clipped course background & obstacle track */}
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
              {/* Back wall decoration */}
              <div className="absolute inset-x-0 top-3 flex justify-center opacity-30 pointer-events-none">
                <span className="text-[10px] uppercase tracking-[0.3em] text-amber-200/80">NestGym Obstacle Course</span>
              </div>

              {/* Floor strip */}
              <div className="absolute inset-x-0 bottom-0 bg-slate-700/90 border-t border-slate-500/70" style={{ height: `${FLOOR_H_PX}px` }} />

              {/* Scrolling floor ticks for speed feel */}
              <div className="absolute inset-x-0 overflow-hidden pointer-events-none" style={{ bottom: `${FLOOR_H_PX + 3}px`, height: '4px' }}>
                <div
                  className="absolute top-0 h-full whitespace-nowrap"
                  style={{ left: `${floorTickOffset}px` }}
                >
                  {Array.from({ length: 30 }).map((_, i) => (
                    <span key={i} className="inline-block w-6 h-[3px] rounded bg-slate-500/50 mr-6" />
                  ))}
                </div>
              </div>

              {/* Obstacles */}
              {visibleObstacles.map((obs) => {
                if (obs.type === 'gap') {
                  return (
                    <div
                      key={obs.id}
                      className="absolute z-10 pointer-events-none"
                      style={{
                        left: `${obs.screenX - GAUNTLET_TUNING.gapWidthPx / 2}px`,
                        bottom: 0,
                        width: `${GAUNTLET_TUNING.gapWidthPx}px`,
                        height: `${FLOOR_H_PX}px`,
                      }}
                    >
                      <div className={`w-full h-full ${obs.cleared ? 'bg-emerald-900/60' : 'bg-black'} border-x-2 ${obs.cleared ? 'border-emerald-500/60' : 'border-rose-400/70'}`} />
                      {/* warning chevrons before the gap */}
                      <div className="absolute -left-5 -top-3 text-rose-300 text-[10px] font-black">▼</div>
                    </div>
                  );
                }
                const h = obs.type === 'double' ? GAUNTLET_TUNING.doubleHeightPx : GAUNTLET_TUNING.hurdleHeightPx;
                const bars = obs.type === 'double' ? 2 : 1;
                return (
                  <div
                    key={obs.id}
                    className={`absolute z-20 -translate-x-1/2 flex flex-col-reverse items-center pointer-events-none transition-opacity duration-150 ${
                      obs.cleared ? 'opacity-40' : 'opacity-100'
                    }`}
                    style={{ left: `${obs.screenX}px`, bottom: `${FLOOR_H_PX}px` }}
                  >
                    {/* posts */}
                    <div className="w-6 flex justify-between px-0.5" style={{ height: `${h}px` }}>
                      <div className="w-1 h-full bg-slate-400 rounded-b-xs" />
                      <div className="w-1 h-full bg-slate-400 rounded-b-xs" />
                    </div>
                    {/* crossbars */}
                    {Array.from({ length: bars }).map((_, bi) => (
                      <div
                        key={bi}
                        className={`w-7 h-2 rounded-xs border shadow-md flex items-center justify-between px-0.5 overflow-hidden ${
                          obs.cleared
                            ? 'bg-emerald-400 border-emerald-300'
                            : 'bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500 border-white'
                        }`}
                        style={{ marginBottom: bi === 0 ? 0 : 2 }}
                      >
                        <div className="w-1 h-full bg-white/70" />
                        <div className="w-1 h-full bg-black/40" />
                        <div className="w-1 h-full bg-white/70" />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>

            {/* Pet runner */}
            <div
              className="absolute z-30 pointer-events-none flex flex-col items-center"
              style={{
                left: `${PLAYER_POS_PCT}%`,
                bottom: `${FLOOR_H_PX + petYRef.current}px`,
                transform: 'translateX(-50%)',
              }}
            >
              {isStumbling && (
                <div className="absolute -top-6 animate-bounce text-base pointer-events-none">💫 💥</div>
              )}
              {hasSpriteAssets ? (
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
                  <div
                    style={{
                      ...getPetSpriteStyle(),
                      animation: isRunning ? 'flicker-run-cycle 0.5s linear infinite' : undefined,
                    }}
                    className={`w-full h-full ${
                      isStumbling ? 'scale-95 animate-pulse' : ''
                    }`}
                  />
                  {pet.variant === 'Royal' && (
                    <span className="absolute -top-2 right-1 text-xs filter drop-shadow">👑</span>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    borderColor: isStumbling ? '#f43f5e' : elCfg.badgeHex,
                    boxShadow: isStumbling ? '0 0 16px #f43f5e' : `0 0 14px ${elCfg.badgeHex}66`,
                    transform: `${isJumping ? 'rotate(-12deg) scale(1.08)' : 'rotate(0deg)'}${isStumbling ? ' rotate(14deg)' : ''}`,
                  }}
                  className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-full border-[3px] bg-black/75 flex items-center justify-center shadow-xl transition-transform duration-100 overflow-hidden ${
                    isStumbling ? 'bg-rose-950/80 animate-pulse' : ''
                  }`}
                >
                  <Pet3DPreview
                    species={pet.species}
                    eyeColour={pet.eyeColour}
                    eyeColour2={pet.eyeColour2}
                    variant={pet.variant}
                    animationMode={isStumbling ? 'idle' : 'run'}
                    className="w-full h-full pointer-events-none rounded-full"
                  />
                  {pet.variant === 'Royal' && (
                    <span className="absolute -top-2 -right-1 text-xs filter drop-shadow">👑</span>
                  )}
                </div>
              )}
              {/* Ground shadow */}
              <div
                style={{
                  transform: `scale(${Math.max(0.4, 1 - petYRef.current / 140)}) translateY(${petYRef.current}px)`,
                  opacity: Math.max(0.25, 0.7 - petYRef.current / 180),
                }}
                className="w-10 h-2 rounded-full bg-black/80 blur-[1px] mt-1"
              />
            </div>


            {/* Floating feedback chips */}
            {effects.map((eff) => (
              <div
                key={eff.id}
                className={`absolute z-40 pointer-events-none font-extrabold text-xs sm:text-sm tracking-wide px-2 py-0.5 rounded-lg shadow-2xl animate-in zoom-in-75 fade-out duration-300 ${
                  eff.isClip
                    ? 'bg-rose-600 text-white border border-rose-300 shadow-rose-500/50'
                    : 'bg-emerald-400 text-slate-950 border border-white shadow-emerald-400/50'
                }`}
                style={{ left: '42%', bottom: '120px' }}
              >
                {eff.text}
              </div>
            ))}
          </div>

          {/* Controls */}
          <div className="flex flex-col items-center gap-1 shrink-0">
            <button
              onPointerDown={pressJump}
              onPointerUp={releaseJump}
              className="w-full max-w-md min-h-[44px] sm:min-h-[48px] py-2 sm:py-2.5 px-6 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-sm sm:text-base shadow-lg shadow-amber-500/20 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
            >
              <span className="text-lg">🐦</span>
              <span>JUMP! (tap / hold)</span>
            </button>
            <span className="text-[10px] text-slate-400">Tap: short hop over low hurdles · Hold: high jump over doubles & gaps (Spacebar works too)</span>
          </div>
        </>
      ) : (
        /* End-of-Round Results Panel (REPLACES active round view) */
        <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#14111F] border border-amber-400/50 shadow-2xl space-y-3.5 animate-in fade-in zoom-in-95 duration-200 my-auto">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div>
              <h3 className="text-base font-bold text-amber-200">Round Completed!</h3>
              <p className="text-xs text-slate-400">Obstacle Gauntlet Performance</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold border border-amber-400/30">
              {clearedCount} Cleared
            </span>
          </div>

          {/* Counts */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-emerald-300">Cleared</div>
              <div className="text-xl font-mono font-extrabold text-white">{clearedCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-rose-300">Stumbled</div>
              <div className="text-xl font-mono font-extrabold text-white">{stumbledCount}</div>
            </div>
          </div>

          {/* Medal + Rewards */}
          {awardedMedal && (
            <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-center space-y-1">
              <div className="text-sm font-extrabold" style={{ color: awardedMedal.badgeHex }}>
                {awardedMedal.tier === 'gold' ? '🥇' : awardedMedal.tier === 'silver' ? '🥈' : awardedMedal.tier === 'bronze' ? '🥉' : '⚡'} {awardedMedal.label}
              </div>
              {awardedMedal.xpEarned > 0 ? (
                <div className="text-xs text-emerald-300 font-semibold">
                  {isPostFinal ? `+${statPointsEarned} Speed (permanent)` : `+${earnedXp} Creature XP`}{bondXpEarned > 0 ? ` · +${bondXpEarned} Bond XP` : ''}
                </div>
              ) : (
                <div className="text-xs text-amber-200/90 font-medium leading-relaxed">
                  {isPostFinal ? `Clear ${GAUNTLET_TUNING.bronzeClearedThreshold}+ for Bronze (+1 Speed), ${GAUNTLET_TUNING.silverClearedThreshold}+ for Silver (+2), or ${GAUNTLET_TUNING.goldClearedThreshold}+ for Gold (+3) - permanent stats, 200 bank per point; bond XP still applies.` : `Clear ${GAUNTLET_TUNING.bronzeClearedThreshold}+ for Bronze (${GAUNTLET_TUNING.bronzeXpReward} XP), ${GAUNTLET_TUNING.silverClearedThreshold}+ for Silver (${GAUNTLET_TUNING.silverXpReward} XP), or ${GAUNTLET_TUNING.goldClearedThreshold}+ for Gold (${GAUNTLET_TUNING.goldXpReward} XP).`}
                </div>
              )}
              {bondCapNote && (
                <div className="text-[10px] text-amber-300/80">{bondCapNote}</div>
              )}
              {allowanceNote && (
                <div className="text-[10px] text-sky-300/90">{allowanceNote}</div>
              )}
            </div>
          )}

          {/* Results Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={onPlayAgain}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
            >
              Play again
            </button>
            <button
              onClick={onChangePet}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 font-semibold text-xs transition-colors cursor-pointer"
            >
              Change pet
            </button>
            <button
              onClick={onLeaveGym}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 font-semibold text-xs transition-colors cursor-pointer"
            >
              Leave gym
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
