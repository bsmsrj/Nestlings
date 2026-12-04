import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  OwnedPet,
  ELEMENTS_BY_ID,
  getCreatureLevelAndProgress,
  getBondCeiling,
  consumeTrainingAllowance,
  consumePostFinalStatPoints,
  POST_FINAL_POINTS_BY_TIER,
  POST_FINAL_STAT_CAP_PER_STAT,
} from '../core/rules';
import { getBondLevel } from '../game/companion';
import { SaveDataV2, saveStore } from '../core/saveStore';
import {
  getStrikeTrainingTuning,
  evaluateStrikeMedal,
  StrikeTrainingTuning,
} from '../core/strikeTrainingTuning';

export interface StrikeTrainingProps {
  pet: OwnedPet;
  saveData: SaveDataV2;
  onUpdateSave?: (nextSave: SaveDataV2) => void;
  onPlayAgain: () => void;
  onChangePet: () => void;
  onLeaveGym: () => void;
}

type StrikeLane = 'high' | 'mid' | 'low';
type PetPose = 'idle' | 'strike_high' | 'strike_mid' | 'strike_low' | 'lunge' | 'dizzy';

interface Pod {
  id: number;
  lane: StrikeLane;
  spawnTimeMs: number;
  flightDurationMs: number;
  smashed: boolean;
  hitPlayer: boolean;
}

interface StarItem {
  id: number;
  spawnTimeMs: number;
  durationMs: number;
  collected: boolean;
  expired: boolean;
}

interface FloatEffect {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  color: string;
}

interface Particle {
  id: number;
  xPct: number;
  yPct: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
}

export const StrikeTraining: React.FC<StrikeTrainingProps> = ({
  pet,
  saveData,
  onUpdateSave,
  onPlayAgain,
  onChangePet,
  onLeaveGym,
}) => {
  const tuningRef = useRef<StrikeTrainingTuning>(getStrikeTrainingTuning());
  const tuning = tuningRef.current;

  // Game state
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [score, setScore] = useState<number>(0);
  const [podsSmashed, setPodsSmashed] = useState<number>(0);
  const [starsCaught, setStarsCaught] = useState<number>(0);
  const [hitsTaken, setHitsTaken] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  // Trainee pet visual state
  const [petPose, setPetPose] = useState<PetPose>('idle');
  const [isLunging, setIsLunging] = useState<boolean>(false);
  const [dummyRecoil, setDummyRecoil] = useState<boolean>(false);
  const [screenFlash, setScreenFlash] = useState<boolean>(false);

  // Entities
  const [pods, setPods] = useState<Pod[]>([]);
  const [star, setStar] = useState<StarItem | null>(null);
  const [effects, setEffects] = useState<FloatEffect[]>([]);
  const [particles, setParticles] = useState<Particle[]>([]);

  // Results & XP tracking
  const [rewardAwarded, setRewardAwarded] = useState<boolean>(false);
  const [earnedXp, setEarnedXp] = useState<number>(0);
  const [statPointsEarned, setStatPointsEarned] = useState<number>(0);
  const isPostFinal = (pet.evolutionStage ?? 0) >= 3;
  const [bondXpEarned, setBondXpEarned] = useState<number>(0);
  const [bondCapNote, setBondCapNote] = useState<string | null>(null);
  const [allowanceNote, setAllowanceNote] = useState<string | null>(null);
  const [awardedMedal, setAwardedMedal] = useState<ReturnType<typeof evaluateStrikeMedal> | null>(null);

  // Refs for animation frame loop
  const podsRef = useRef<Pod[]>([]);
  podsRef.current = pods;
  const starRef = useRef<StarItem | null>(null);
  starRef.current = star;
  const hitsTakenRef = useRef<number>(0);
  hitsTakenRef.current = hitsTaken;
  const isPlayingRef = useRef<boolean>(true);
  isPlayingRef.current = isPlaying;
  const startTimeRef = useRef<number>(performance.now());
  const lastSpawnRef = useRef<number>(0);
  const lastStarSpawnRef = useRef<number>(0);
  const nextPodIdRef = useRef<number>(1);
  const nextStarIdRef = useRef<number>(1);
  const petPoseTimeoutRef = useRef<number | null>(null);

  // Audio synthesizer for sound effects
  const playSound = useCallback((type: 'hit' | 'smash' | 'star' | 'whoosh' | 'gameover') => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (type === 'smash') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(380, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.12);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      } else if (type === 'hit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.25);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      } else if (type === 'star') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(880, now + 0.08);
        osc.frequency.setValueAtTime(1174.66, now + 0.16);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      } else if (type === 'whoosh') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.09);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      } else if (type === 'gameover') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.4);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      }

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    } catch {
      // Audio autoplay policy or not supported
    }
  }, []);

  const spawnParticles = useCallback((xPct: number, yPct: number, count: number, color: string) => {
    const newParts: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5);
      const speed = 1.2 + Math.random() * 2.2;
      newParts.push({
        id: performance.now() + Math.random(),
        xPct,
        yPct,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + Math.random() * 4,
        color,
        life: 1.0,
      });
    }
    setParticles((prev) => [...prev.slice(-30), ...newParts]);
  }, []);

  const addEffect = useCallback((xPct: number, yPct: number, text: string, color: string = '#FBBF24') => {
    const id = performance.now() + Math.random();
    setEffects((prev) => [...prev.slice(-5), { id, xPct, yPct, text, color }]);
    window.setTimeout(() => {
      setEffects((prev) => prev.filter((e) => e.id !== id));
    }, 600);
  }, []);

  // Set pet animation pose temporarily then return to idle
  const triggerPetPose = useCallback((pose: PetPose, durationMs: number = 220) => {
    if (petPoseTimeoutRef.current) {
      window.clearTimeout(petPoseTimeoutRef.current);
    }
    setPetPose(pose);
    petPoseTimeoutRef.current = window.setTimeout(() => {
      if (isPlayingRef.current) {
        setPetPose('idle');
      }
    }, durationMs);
  }, []);

  // Handle Strike Input (high, mid, low)
  const handleStrike = useCallback(
    (lane: StrikeLane) => {
      if (!isPlayingRef.current) return;
      if (petPose === 'dizzy') return; // Can't attack while stunned

      playSound('whoosh');

      if (lane === 'high') triggerPetPose('strike_high', 200);
      else if (lane === 'mid') triggerPetPose('strike_mid', 200);
      else if (lane === 'low') triggerPetPose('strike_low', 200);

      const now = performance.now();
      const currentPods = podsRef.current;
      const strikeCenter = tuning.strikeZoneCenterPct;
      const strikeTolerance = tuning.strikeZoneWidthPct / 2;

      // Find the closest active pod in this lane within or near the strike zone
      let closestPodIndex = -1;
      let minDistance = 999;

      for (let i = 0; i < currentPods.length; i++) {
        const pod = currentPods[i];
        if (pod.smashed || pod.hitPlayer || pod.lane !== lane) continue;

        const progress = Math.min(1, Math.max(0, (now - pod.spawnTimeMs) / pod.flightDurationMs));
        // Pod moves from X=82% to X=20%
        const currentXPct = 82 - progress * (82 - 20);
        const distance = Math.abs(currentXPct - strikeCenter);

        if (distance <= strikeTolerance && distance < minDistance) {
          minDistance = distance;
          closestPodIndex = i;
        }
      }

      if (closestPodIndex !== -1) {
        // SMASHED!
        const targetPod = currentPods[closestPodIndex];
        playSound('smash');

        setScore((s) => s + 1);
        setPodsSmashed((p) => p + 1);

        const yPctMap: Record<StrikeLane, number> = { high: 32, mid: 52, low: 72 };
        addEffect(strikeCenter, yPctMap[lane], '+1 SMASH!', '#34D399');
        spawnParticles(strikeCenter, yPctMap[lane], 8, '#F59E0B');

        // Mark pod smashed
        setPods((prev) =>
          prev.map((p, idx) => (idx === closestPodIndex ? { ...p, smashed: true } : p))
        );
      }
    },
    [petPose, playSound, triggerPetPose, tuning, addEffect, spawnParticles]
  );

  // Handle Lunge Backward (Left Arrow / Lunge Button)
  const handleLungeBack = useCallback(() => {
    if (!isPlayingRef.current) return;
    if (petPose === 'dizzy') return;

    playSound('whoosh');
    setIsLunging(true);
    triggerPetPose('lunge', 260);

    window.setTimeout(() => {
      setIsLunging(false);
    }, 280);

    // Check if star is in the catch window behind the pet
    const currentStar = starRef.current;
    if (currentStar && !currentStar.collected && !currentStar.expired) {
      const now = performance.now();
      const progress = (now - currentStar.spawnTimeMs) / currentStar.durationMs;
      // Star falls from top (Y=10%) down to ground (Y=80%). Catch zone is Y between 35% and 75%
      if (progress >= 0.35 && progress <= 0.85) {
        // BONUS STAR CAUGHT!
        playSound('star');
        setScore((s) => s + tuning.starBonusPoints);
        setStarsCaught((sc) => sc + 1);
        addEffect(14, 50, `★ BONUS +${tuning.starBonusPoints}!`, '#FBBF24');
        spawnParticles(14, 50, 14, '#FDE047');

        setStar((prev) => (prev ? { ...prev, collected: true } : null));
      }
    }
  }, [petPose, playSound, triggerPetPose, tuning, addEffect, spawnParticles]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPlaying) return;

      if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Digit1') {
        e.preventDefault();
        handleStrike('high');
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Digit2') {
        e.preventDefault();
        handleStrike('mid');
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'Digit3') {
        e.preventDefault();
        handleStrike('low');
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'Space') {
        e.preventDefault();
        handleLungeBack();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaying, handleStrike, handleLungeBack]);

  // Main 60fps Game Simulation Loop
  useEffect(() => {
    let animId = 0;
    const start = performance.now();
    startTimeRef.current = start;
    lastSpawnRef.current = start + 400; // Small grace period before first pod
    lastStarSpawnRef.current = start + 2500;

    const frame = () => {
      const now = performance.now();
      const roundElapsed = (now - start) / 1000;
      setElapsedSec(roundElapsed);

      if (!isPlayingRef.current) return;

      // 1. Calculate difficulty ramp (0..1 over rampDurationSec)
      const rampT = Math.min(1, roundElapsed / tuning.rampDurationSec);
      const currentSpawnInterval =
        tuning.initialSpawnIntervalSec -
        rampT * (tuning.initialSpawnIntervalSec - tuning.minSpawnIntervalSec);
      const currentFlightDuration =
        tuning.podFlightDurationSec -
        rampT * (tuning.podFlightDurationSec - tuning.minPodFlightDurationSec);

      // 2. Spawn new seed pod from clockwork dummy
      if (now - lastSpawnRef.current >= currentSpawnInterval * 1000) {
        lastSpawnRef.current = now;
        const lanes: StrikeLane[] = ['high', 'mid', 'low'];
        const randomLane = lanes[Math.floor(Math.random() * lanes.length)];

        const newPod: Pod = {
          id: nextPodIdRef.current++,
          lane: randomLane,
          spawnTimeMs: now,
          flightDurationMs: currentFlightDuration * 1000,
          smashed: false,
          hitPlayer: false,
        };

        setPods((prev) => [...prev.filter((p) => !p.hitPlayer && !p.smashed), newPod]);

        // Dummy animation recoil on launch
        setDummyRecoil(true);
        window.setTimeout(() => setDummyRecoil(false), 120);
      }

      // 3. Spawn bonus star behind the pet
      if (
        !starRef.current &&
        now - lastStarSpawnRef.current >= tuning.starIntervalSec * 1000
      ) {
        lastStarSpawnRef.current = now;
        const newStar: StarItem = {
          id: nextStarIdRef.current++,
          spawnTimeMs: now,
          durationMs: 3600, // 3.6s fall
          collected: false,
          expired: false,
        };
        setStar(newStar);
      }

      // 4. Update star status
      if (starRef.current) {
        const starAge = now - starRef.current.spawnTimeMs;
        if (starAge > starRef.current.durationMs) {
          setStar(null);
        }
      }

      // 5. Check active pods reaching the pet (missed strike -> hit taken!)
      const currentPods = podsRef.current;
      let newHitOccurred = false;

      currentPods.forEach((pod) => {
        if (pod.smashed || pod.hitPlayer) return;

        const progress = (now - pod.spawnTimeMs) / pod.flightDurationMs;
        // When pod travels past the strike zone to the pet's position (progress >= 0.98)
        if (progress >= 0.98) {
          pod.hitPlayer = true;
          newHitOccurred = true;
        }
      });

      if (newHitOccurred) {
        playSound('hit');
        triggerPetPose('dizzy', 480);
        setScreenFlash(true);
        window.setTimeout(() => setScreenFlash(false), 150);

        const newHits = hitsTakenRef.current + 1;
        setHitsTaken(newHits);
        addEffect(24, 45, '💥 OUCH!', '#EF4444');
        spawnParticles(24, 45, 10, '#EF4444');

        if (newHits >= tuning.maxHitsAllowed) {
          // Game Over! 3 hits taken
          playSound('gameover');
          setIsPlaying(false);
          return;
        }
      }

      // 6. Animate particles
      setParticles((prev) =>
        prev
          .map((p) => ({
            ...p,
            xPct: p.xPct + p.vx * 0.25,
            yPct: p.yPct + p.vy * 0.25,
            life: p.life - 0.05,
          }))
          .filter((p) => p.life > 0)
      );

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(animId);
      if (petPoseTimeoutRef.current) window.clearTimeout(petPoseTimeoutRef.current);
    };
  }, [tuning, playSound, triggerPetPose, addEffect, spawnParticles]);

  // When round finishes: award Creature XP and Bond XP to trainee creature!
  useEffect(() => {
    if (!isPlaying && !rewardAwarded) {
      setRewardAwarded(true);
      const medal = evaluateStrikeMedal(score, tuning);
      setAwardedMedal(medal);
      let nextAllowance: NonNullable<SaveDataV2['trainingAllowance']>;
      let grantedXp = 0;
      let grantedPoints = 0;
      if (isPostFinal && medal.tier !== 'none') {
        const trainedSoFar = pet.trainedStats?.Attack ?? 0;
        const statResult = consumePostFinalStatPoints(saveData, pet.id, medal.tier, trainedSoFar);
        nextAllowance = statResult.nextAllowance;
        grantedPoints = statResult.granted;
        setStatPointsEarned(grantedPoints);
        const tierPoints = POST_FINAL_POINTS_BY_TIER[medal.tier];
        if (statResult.capped) {
          setAllowanceNote(`Attack fully trained (+${POST_FINAL_STAT_CAP_PER_STAT} cap) - no allowance used.`);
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
                    Attack: (p.trainedStats?.Attack ?? 0) + grantedPoints,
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
    }
  }, [isPlaying, rewardAwarded, score, tuning, pet, saveData, onUpdateSave]);

  const elCfg = ELEMENTS_BY_ID[pet.element] || ELEMENTS_BY_ID.Ember;
  const isMossleOrRustle = pet.species !== 'flicker';

  // Species-specific sprite sheets (same 4x2 pose grid convention as the Flicker sheet)
  const SHEET_BY_SPECIES: Record<string, string> = {
    mossle: '/assets/aistudio/mossle-sprite-sheet-v1.png',
    rustle: '/assets/aistudio/rustle-sprite-sheet-v1.png',
  };
  const spriteSheetUrl = SHEET_BY_SPECIES[pet.species] || '/assets/aistudio/flicker-sprite-sheet-v1c.png';
  const hasOwnSpriteSheet = !!SHEET_BY_SPECIES[pet.species];

  // Compute sprite background coordinates from 4x2 grid in flicker-sprite-sheet-v1c.png
  // Row 0: Col 0 = idle, Col 1 = strike up, Col 2 = strike forward, Col 3 = strike down
  // Row 1: Col 0 = crouch, Col 1 = dizzy, Col 2 = jump, Col 3 = run
  const getSpriteStyle = () => {
    let col = 0;
    let row = 0;

    if (petPose === 'idle') {
      col = 0;
      row = 0;
    } else if (petPose === 'strike_high') {
      col = 1;
      row = 0;
    } else if (petPose === 'strike_mid') {
      col = 2;
      row = 0;
    } else if (petPose === 'strike_low') {
      col = 3;
      row = 0;
    } else if (petPose === 'lunge') {
      col = 3; // run frame
      row = 1;
    } else if (petPose === 'dizzy') {
      col = 1; // dizzy frame with stars around head
      row = 1;
    }

    const xPct = (col / 3) * 100;
    const yPct = row === 0 ? 0 : 100;

    return {
      backgroundImage: `url('${spriteSheetUrl}')`,
      backgroundPosition: `${xPct}% ${yPct}%`,
      backgroundSize: '400% 200%',
      imageRendering: 'crisp-edges' as const,
    };
  };

  const laneYMap: Record<StrikeLane, number> = {
    high: 28, // 28% from top of arena
    mid: 50,  // 50%
    low: 72,  // 72%
  };

  return (
    <div className="flex flex-col h-full select-none justify-between overflow-hidden">
      {isPlaying ? (
        <>
          {/* Top HUD: Hearts (Health), Score, Combo, Ramp Timer */}
          <div className="px-3 py-1.5 bg-black/60 rounded-xl sm:rounded-2xl border border-white/10 flex items-center justify-between gap-2 flex-wrap shrink-0">
            {/* Lives / Hearts Remaining */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-400 font-bold uppercase hidden xs:inline">
                Hits:
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: tuning.maxHitsAllowed }).map((_, idx) => {
                  const isAlive = idx >= hitsTaken;
                  return (
                    <span
                      key={idx}
                      className={`text-base sm:text-lg transition-transform ${
                        isAlive ? 'scale-100' : 'scale-90 opacity-30 grayscale'
                      }`}
                    >
                      ❤️
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Score Counter */}
            <div className="flex items-center gap-1.5 font-mono">
              <span className="text-xs text-amber-300 font-bold">SCORE:</span>
              <span className="text-base sm:text-lg font-black text-white">{score}</span>
            </div>

            {/* Run Duration */}
            <div className="flex items-center gap-1 text-xs font-mono text-slate-400 shrink-0">
              <span>⏱️</span>
              <span>{elapsedSec.toFixed(1)}s</span>
            </div>
          </div>

          {/* 2D Side-On Arena Scene */}
          <div
            className={`relative flex-1 min-h-[200px] max-h-[280px] my-1.5 sm:my-2 rounded-2xl sm:rounded-3xl bg-gradient-to-b from-[#1c1629] via-[#141120] to-[#0c0914] border border-amber-400/30 overflow-hidden shadow-inner flex flex-col justify-between transition-colors duration-100 ${
              screenFlash ? 'ring-4 ring-rose-500 bg-rose-950/40' : ''
            }`}
          >
            {/* Subtle Gym Wall Slats & Warm Glow */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-500/15 via-transparent to-transparent pointer-events-none" />

            {/* Gym Floor across lower portion */}
            <div className="absolute inset-x-0 bottom-0 h-[26%] bg-gradient-to-b from-[#2a1d18] via-[#201512] to-[#120b08] border-t-2 border-amber-500/50 shadow-2xl pointer-events-none">
              <div className="w-full h-[1px] bg-amber-500/20 mt-2" />
              <div className="w-full h-[1px] bg-amber-500/10 mt-2" />
            </div>

            {/* 3 Lane Guides (High, Mid, Low) */}
            <div className="absolute inset-x-0 top-0 bottom-[26%] pointer-events-none opacity-20 flex flex-col justify-around px-4">
              <div className="w-full h-[1px] bg-amber-300 border-dashed border-b border-amber-300" />
              <div className="w-full h-[1px] bg-amber-300 border-dashed border-b border-amber-300" />
              <div className="w-full h-[1px] bg-amber-300 border-dashed border-b border-amber-300" />
            </div>

            {/* Strike Zone Visual Target Box */}
            <div
              style={{
                left: `${tuning.strikeZoneCenterPct}%`,
                width: `${tuning.strikeZoneWidthPct}%`,
                top: '12%',
                bottom: '26%',
              }}
              className="absolute -translate-x-1/2 rounded-2xl border-2 border-dashed border-amber-400/40 bg-amber-400/5 pointer-events-none flex flex-col items-center justify-between py-1 z-10"
            >
              <span className="text-[9px] font-mono font-bold text-amber-300/70 uppercase tracking-widest">
                STRIKE ZONE
              </span>
              <div className="w-full flex justify-around text-[10px] text-amber-400/30">
                <span>⬆️</span>
                <span>➡️</span>
                <span>⬇️</span>
              </div>
            </div>

            {/* Bonus Star Falling Behind the Pet (Left Zone) */}
            {star && !star.expired && !star.collected && (
              <div
                style={{
                  left: '14%',
                  top: `${Math.min(
                    82,
                    12 + ((performance.now() - star.spawnTimeMs) / star.durationMs) * 70
                  )}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center"
              >
                <div className="text-2xl animate-spin text-amber-300 filter drop-shadow-[0_0_8px_#fde047]">
                  ⭐
                </div>
                <span className="text-[9px] font-bold text-amber-300 bg-black/60 px-1 rounded animate-pulse">
                  LUNGE!
                </span>
              </div>
            )}

            {/* Trainee Pet Sprite (Left Side) */}
            <div
              style={{
                left: isLunging ? '15%' : '24%',
                bottom: '18%',
                transition: 'left 120ms ease-out',
              }}
              className="absolute -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none"
            >
              {/* Pet Sprite Box */}
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
                {/* Pet Sprite Rendered from Approved Transparent Sheet */}
                <div
                  style={getSpriteStyle()}
                  className={`w-full h-full transition-transform ${
                    petPose === 'strike_high'
                      ? 'scale-110 -translate-y-2'
                      : petPose === 'strike_mid'
                      ? 'scale-110 translate-x-3'
                      : petPose === 'strike_low'
                      ? 'scale-110 translate-y-1'
                      : petPose === 'dizzy'
                      ? 'scale-95 animate-pulse'
                      : 'scale-100'
                  }`}
                />

                {/* Dizzy Stars Effect overlay when hit */}
                {petPose === 'dizzy' && (
                  <div className="absolute -top-3 text-sm animate-bounce">💫 💫</div>
                )}
              </div>

              {/* Floor Shadow beneath Pet */}
              <div className="w-14 h-2.5 rounded-full bg-black/70 blur-[1px] -mt-1" />
            </div>

            {/* Flying Seed Pods across the screen */}
            {pods.map((pod) => {
              if (pod.smashed || pod.hitPlayer) return null;
              const progress = Math.min(
                1,
                (performance.now() - pod.spawnTimeMs) / pod.flightDurationMs
              );
              // Pod flies from right (X=82%) towards left (X=20%)
              const xPct = 82 - progress * (82 - 20);
              const yPct = laneYMap[pod.lane];

              return (
                <div
                  key={pod.id}
                  style={{
                    left: `${xPct}%`,
                    top: `${yPct}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none flex items-center justify-center"
                >
                  {/* Seed Pod Graphic */}
                  <div className="relative flex items-center justify-center">
                    {/* Glowing trail */}
                    <div className="absolute -right-3 w-6 h-3 bg-amber-400/30 rounded-full blur-[2px]" />
                    {/* Pod body */}
                    <div className="w-6 h-6 rounded-full bg-gradient-to-r from-amber-600 via-amber-700 to-amber-900 border-2 border-amber-300 shadow-[0_0_10px_#f59e0b] flex items-center justify-center text-xs animate-spin">
                      🌰
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Wooden Clockwork Training Dummy (Right Side) */}
            <div
              style={{
                right: '8%',
                bottom: '18%',
                transform: dummyRecoil ? 'translateX(6px) scale(0.96)' : 'translateX(0) scale(1)',
                transition: 'transform 80ms ease-out',
              }}
              className="absolute z-20 pointer-events-none flex flex-col items-center"
            >
              {/* Dummy Structure: Head with wind-up key, barrel torso, launcher spout */}
              <div className="relative flex flex-col items-center">
                {/* Brass Wind-Up Key spinning on top */}
                <div className="text-base animate-spin text-amber-300 mb-[-4px]">⚙️</div>

                {/* Wooden Dummy Head */}
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-amber-700 via-amber-800 to-amber-950 border-2 border-amber-500 shadow-md flex items-center justify-center text-xs">
                  🤖
                </div>

                {/* Wooden Barrel Body with metal bands */}
                <div className="relative w-14 h-16 rounded-2xl bg-gradient-to-b from-amber-800 via-amber-900 to-[#2e1d17] border-2 border-amber-600 shadow-xl flex flex-col items-center justify-between py-1 my-[-2px]">
                  {/* Metal reinforcement strap */}
                  <div className="w-full h-1 bg-amber-400/60" />
                  {/* Clockwork Gear in chest */}
                  <span className="text-xs text-amber-300 animate-spin">⚙️</span>
                  <div className="w-full h-1 bg-amber-400/60" />

                  {/* Launcher Spout Tube pointing left at pet */}
                  <div className="absolute -left-3 top-1/2 -translate-y-1/2 w-4 h-3 bg-gradient-to-r from-slate-700 to-slate-900 border border-amber-400 rounded-l shadow" />
                </div>

                {/* Wooden Stand Pole & Base */}
                <div className="w-3.5 h-6 bg-amber-950 border-x border-amber-700" />
                <div className="w-16 h-3 rounded-full bg-amber-950 border border-amber-600 shadow" />
              </div>

              {/* Dummy Floor Shadow */}
              <div className="w-16 h-2.5 rounded-full bg-black/80 blur-[1px] mt-1" />
            </div>

            {/* Particle Burst System */}
            {particles.map((p) => (
              <div
                key={p.id}
                style={{
                  left: `${p.xPct}%`,
                  top: `${p.yPct}%`,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                  opacity: p.life,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none shadow"
              />
            ))}

            {/* Floating Combat Text / Sparks */}
            {effects.map((eff) => (
              <div
                key={eff.id}
                style={{
                  left: `${eff.xPct}%`,
                  top: `${eff.yPct}%`,
                  color: eff.color,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-40 pointer-events-none font-black text-xs sm:text-sm tracking-wide bg-black/80 px-2 py-0.5 rounded-lg border border-white/20 shadow-2xl animate-in zoom-in-75 fade-out duration-300"
              >
                {eff.text}
              </div>
            ))}
          </div>

          {/* Fallback Note for Mossle / Rustle */}
          {isMossleOrRustle && !hasOwnSpriteSheet && (
            <div className="text-[10px] text-amber-200/60 text-center -mt-1 mb-1 italic">
              Sprite stand-in: using Flicker sprites for {pet.species} training
            </div>
          )}

          {/* Interactive Mobile & PC Controls: 4 Distinct Action Zones */}
          <div className="grid grid-cols-4 gap-2 pt-1 pb-0.5 shrink-0">
            {/* Lunge Back Button */}
            <button
              onClick={handleLungeBack}
              className="min-h-[50px] p-2 rounded-2xl bg-gradient-to-b from-purple-600/30 to-purple-950/60 hover:from-purple-600/40 hover:to-purple-950/80 active:scale-95 border-2 border-purple-400/50 flex flex-col items-center justify-center transition-all cursor-pointer shadow-md group touch-manipulation"
              title="Lunge Back (Left Arrow / A) to grab bonus stars"
            >
              <span className="text-lg group-hover:scale-110 transition-transform">⬅️</span>
              <span className="text-[10px] font-bold text-purple-200 uppercase tracking-tight">
                Lunge (←)
              </span>
            </button>

            {/* High Strike Button */}
            <button
              onClick={() => handleStrike('high')}
              className="min-h-[50px] p-2 rounded-2xl bg-gradient-to-b from-amber-500/25 to-amber-950/60 hover:from-amber-500/35 hover:to-amber-950/80 active:scale-95 border-2 border-amber-400/60 flex flex-col items-center justify-center transition-all cursor-pointer shadow-md group touch-manipulation"
              title="Strike High (Up Arrow / W)"
            >
              <span className="text-lg group-hover:scale-110 transition-transform">⬆️</span>
              <span className="text-[10px] font-bold text-amber-200 uppercase tracking-tight">
                High (↑)
              </span>
            </button>

            {/* Mid Strike Button */}
            <button
              onClick={() => handleStrike('mid')}
              className="min-h-[50px] p-2 rounded-2xl bg-gradient-to-b from-amber-500/25 to-amber-950/60 hover:from-amber-500/35 hover:to-amber-950/80 active:scale-95 border-2 border-amber-400/60 flex flex-col items-center justify-center transition-all cursor-pointer shadow-md group touch-manipulation"
              title="Strike Mid (Right Arrow / D)"
            >
              <span className="text-lg group-hover:scale-110 transition-transform">➡️</span>
              <span className="text-[10px] font-bold text-amber-200 uppercase tracking-tight">
                Mid (→)
              </span>
            </button>

            {/* Low Strike Button */}
            <button
              onClick={() => handleStrike('low')}
              className="min-h-[50px] p-2 rounded-2xl bg-gradient-to-b from-amber-500/25 to-amber-950/60 hover:from-amber-500/35 hover:to-amber-950/80 active:scale-95 border-2 border-amber-400/60 flex flex-col items-center justify-center transition-all cursor-pointer shadow-md group touch-manipulation"
              title="Strike Low (Down Arrow / S)"
            >
              <span className="text-lg group-hover:scale-110 transition-transform">⬇️</span>
              <span className="text-[10px] font-bold text-amber-200 uppercase tracking-tight">
                Low (↓)
              </span>
            </button>
          </div>
        </>
      ) : (
        /* Results Panel: Score, Medals, XP Rewards & Progression */
        <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#14111F] border border-amber-400/50 shadow-2xl space-y-3.5 animate-in fade-in zoom-in-95 duration-200 my-auto">
          {/* Header */}
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div>
              <h3 className="text-base font-bold text-amber-200 flex items-center gap-1.5">
                <span>🎯 Strike Training Complete!</span>
              </h3>
              <p className="text-xs text-slate-400">Clockwork Dummy Drill Performance</p>
            </div>
            {awardedMedal && awardedMedal.tier !== 'none' ? (
              <span
                style={{
                  backgroundColor: `${awardedMedal.badgeHex}25`,
                  color: awardedMedal.badgeHex,
                  borderColor: awardedMedal.badgeHex,
                }}
                className="px-3 py-1 rounded-full text-xs font-bold border shadow flex items-center gap-1"
              >
                <span>🏅</span>
                <span>{awardedMedal.label}</span>
              </span>
            ) : (
              <span className="px-3 py-1 rounded-full bg-white/10 text-slate-300 text-xs font-bold border border-white/15">
                Practice Completed
              </span>
            )}
          </div>

          {/* Stat Grid (Score, Pods Smashed, Bonus Stars) */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-amber-300">Score</div>
              <div className="text-lg font-mono font-extrabold text-white">{score}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-emerald-300">Pods Smashed</div>
              <div className="text-lg font-mono font-extrabold text-white">{podsSmashed}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-purple-950/40 border border-purple-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-purple-300">Bonus Stars</div>
              <div className="text-lg font-mono font-extrabold text-white">★ {starsCaught}</div>
            </div>
          </div>

          {/* XP & Rewards Banner (Creature XP & Bond XP) */}
          <div className="p-3 rounded-xl bg-gradient-to-r from-amber-500/20 via-amber-900/30 to-purple-500/20 border border-amber-400/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-xl shrink-0">
                ⚡
              </div>
              <div>
                <div className="text-xs font-bold text-amber-200">
                  {awardedMedal && awardedMedal.xpEarned > 0
                    ? isPostFinal
                      ? `+${statPointsEarned} Attack (permanent) & +${bondXpEarned} Bond XP`
                      : `+${earnedXp} Creature XP & +${bondXpEarned} Bond XP`
                    : 'No Medal Earned'}
                </div>
                <div className="text-[11px] text-slate-300">
                  {awardedMedal && awardedMedal.xpEarned > 0
                    ? `Awarded to ${pet.variant === 'Royal' ? '★ Royal ' : ''}${pet.species}.`
                    : isPostFinal
                      ? `Score 15+ for Bronze (+1 Attack), 35+ for Silver (+2), or 60+ for Gold (+3) - permanent stats, 200 bank per point; bond XP still applies.`
                      : `Score 15+ for Bronze (15 XP), 35+ for Silver (25 XP), or 60+ for Gold (40 XP).`}
                </div>
                {bondCapNote && (
                  <div className="text-[10px] text-amber-300 font-semibold mt-0.5">
                    ⚠️ {bondCapNote}
                  </div>
                )}
                {allowanceNote && (
                  <div className="text-[10px] text-sky-300 font-semibold mt-0.5">
                    {allowanceNote}
                  </div>
                )}
              </div>
            </div>

            {awardedMedal && awardedMedal.xpEarned > 0 && (
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black font-mono text-xs shadow">
                  {isPostFinal ? `+${statPointsEarned} Atk` : `+${earnedXp} XP`}
                </span>
                <span className="text-[10px] font-mono text-amber-200 font-bold">
                  +{bondXpEarned} Bond
                </span>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={onPlayAgain}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors cursor-pointer shadow-md active:scale-95"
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
