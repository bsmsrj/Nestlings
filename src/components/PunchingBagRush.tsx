import React, { useState, useEffect, useRef, useCallback } from 'react';
import { OwnedPet, ELEMENTS_BY_ID } from '../core/rules';
import { Pet3DPreview } from './Pet3DPreview';

// STARTING VALUES - pending Basim
export const PBR_TUNING = {
  runDurationSec: 45, // Round length: 45 seconds
  dashDurationMs: 130, // Fast translate to tapped bag
  punchDurationMs: 160, // Lean-in punch duration
  autoReturnDelayMs: 200, // Delay after punch before auto-returning to neutral
  autoReturnDurationMs: 240, // Duration of auto-return to neutral
  bagSwingAwayMs: 360, // Swing-away + wind-up BEFORE the backswing clip check; must exceed autoReturnDelayMs (200) so a clean hit that auto-returns can never self-clip (fairness fix)
  bagSwingBackMs: 320, // Time bag swings back through the strike zone
  stumbleDurationMs: 460, // Stumble wobble duration when clipped
} as const;

export interface PunchingBagRushProps {
  pet: OwnedPet;
  onPlayAgain: () => void;
  onChangePet: () => void;
  onLeaveGym: () => void;
}

interface BagConfig {
  id: number;
  label: string;
  xPct: number; // 0..100
  chainHeightPx: number;
  bagHeightPx: number;
  bagWidthPx: number;
}

const BAGS: BagConfig[] = [
  { id: 0, label: '1', xPct: 15, chainHeightPx: 34, bagHeightPx: 86, bagWidthPx: 46 },
  { id: 1, label: '2', xPct: 38, chainHeightPx: 24, bagHeightPx: 92, bagWidthPx: 48 },
  { id: 2, label: '3', xPct: 62, chainHeightPx: 40, bagHeightPx: 82, bagWidthPx: 44 },
  { id: 3, label: '4', xPct: 85, chainHeightPx: 28, bagHeightPx: 88, bagWidthPx: 46 },
];

const NEUTRAL_X_PCT = 50;

type PetActionState = 'idle' | 'dashing' | 'punching' | 'returning' | 'stumbling';

interface HitEffect {
  id: number;
  xPct: number;
  yPx: number;
  text: string;
  isClip?: boolean;
}

export const PunchingBagRush: React.FC<PunchingBagRushProps> = ({
  pet,
  onPlayAgain,
  onChangePet,
  onLeaveGym,
}) => {
  // Game session states
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [timeLeft, setTimeLeft] = useState<number>(PBR_TUNING.runDurationSec);
  const [hits, setHits] = useState<number>(0);
  const [clipped, setClipped] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [bestCombo, setBestCombo] = useState<number>(0);

  // Trainee pet visual state in flat 2D scene
  const [petXPct, setPetXPct] = useState<number>(NEUTRAL_X_PCT);
  const [petFacing, setPetFacing] = useState<'left' | 'right'>('right');
  const [petAction, setPetAction] = useState<PetActionState>('idle');
  const [currentBagId, setCurrentBagId] = useState<number | null>(null);

  // Bag swing states: bagId -> { angle: number, isSwinging: boolean }
  const [bagRotations, setBagRotations] = useState<Record<number, number>>({
    0: 0,
    1: 0,
    2: 0,
    3: 0,
  });
  const [bagDanger, setBagDanger] = useState<Record<number, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });

  // Floating hit / combo effects
  const [effects, setEffects] = useState<HitEffect[]>([]);

  // Refs for animation loops & timers
  const startTimeRef = useRef<number>(performance.now());
  const petActionRef = useRef<PetActionState>('idle');
  petActionRef.current = petAction;
  const currentBagIdRef = useRef<number | null>(null);
  currentBagIdRef.current = currentBagId;
  const petXPctRef = useRef<number>(NEUTRAL_X_PCT);
  petXPctRef.current = petXPct;
  const comboRef = useRef<number>(0);
  comboRef.current = combo;
  const isPlayingRef = useRef<boolean>(true);
  isPlayingRef.current = isPlaying;

  const returnTimeoutRef = useRef<number | null>(null);
  const stumbleTimeoutRef = useRef<number | null>(null);
  const bagTimeoutsRef = useRef<Record<number, number[]>>({});

  // Clean audio synthesizer click/thump
  const playThump = useCallback((isClip: boolean = false) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;

      if (isClip) {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.18);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.12);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      }

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Audio not permitted or unavailable
    }
  }, []);

  const addEffect = useCallback((xPct: number, yPx: number, text: string, isClip: boolean = false) => {
    const id = performance.now() + Math.random();
    setEffects((prev) => [...prev.slice(-4), { id, xPct, yPx, text, isClip }]);
    window.setTimeout(() => {
      setEffects((prev) => prev.filter((e) => e.id !== id));
    }, 600);
  }, []);

  // Punch a specific bag by ID (0..3)
  const punchBag = useCallback(
    (targetId: number) => {
      if (!isPlayingRef.current) return;
      // If currently stumbling from being clipped, player is briefly stunned
      if (petActionRef.current === 'stumbling') return;

      const bag = BAGS[targetId];
      if (!bag) return;

      // Clear any pending return timer
      if (returnTimeoutRef.current) {
        window.clearTimeout(returnTimeoutRef.current);
        returnTimeoutRef.current = null;
      }

      // Check approach direction: stand to the left or right of the bag
      const approachFromLeft = petXPctRef.current <= bag.xPct;
      const targetXPct = approachFromLeft ? bag.xPct - 6.5 : bag.xPct + 6.5;
      const facing = approachFromLeft ? 'right' : 'left';

      // Check if this bag is currently swinging back (DANGER ZONE!)
      const isBagSwingingBack = bagDanger[targetId];
      if (isBagSwingingBack) {
        // Pet ran straight into the swinging back bag! CLIPPED!
        playThump(true);
        setClipped((c) => c + 1);
        setCombo(0);
        setPetAction('stumbling');
        setPetFacing(facing);
        setPetXPct(targetXPct);
        addEffect(targetXPct, 120, '💥 CLIPPED!', true);

        if (stumbleTimeoutRef.current) window.clearTimeout(stumbleTimeoutRef.current);
        stumbleTimeoutRef.current = window.setTimeout(() => {
          if (!isPlayingRef.current) return;
          setPetAction('returning');
          setPetXPct(NEUTRAL_X_PCT);
          window.setTimeout(() => {
            if (isPlayingRef.current) setPetAction('idle');
          }, PBR_TUNING.autoReturnDurationMs);
        }, PBR_TUNING.stumbleDurationMs);
        return;
      }

      // Safe punch dash!
      setCurrentBagId(targetId);
      setPetFacing(facing);
      setPetAction('dashing');
      setPetXPct(targetXPct);

      // Dash arrives after dashDurationMs -> execute punch
      const dashTimer = window.setTimeout(() => {
        if (!isPlayingRef.current) return;

        playThump(false);
        setPetAction('punching');

        // Increment Hits & Combo
        setHits((h) => h + 1);
        setCombo((c) => {
          const nextCombo = c + 1;
          setBestCombo((b) => Math.max(b, nextCombo));
          return nextCombo;
        });

        const currentC = comboRef.current + 1;
        const comboText = currentC >= 3 ? `🔥 COMBO x${currentC}!` : '+1 Hit!';
        addEffect(bag.xPct, 100, comboText, false);

        // Bag swings AWAY from pet punch
        const swingAwayAngle = approachFromLeft ? 32 : -32;
        setBagRotations((prev) => ({ ...prev, [targetId]: swingAwayAngle }));

        // Clear any previous timers for this bag
        if (bagTimeoutsRef.current[targetId]) {
          bagTimeoutsRef.current[targetId].forEach((t) => window.clearTimeout(t));
        }
        bagTimeoutsRef.current[targetId] = [];

        // Phase 2: Bag begins swinging BACK toward the pet (danger window!)
        const swingBackTimer = window.setTimeout(() => {
          if (!isPlayingRef.current) return;
          // Reverse swing angle
          const backswingAngle = approachFromLeft ? -18 : 18;
          setBagRotations((prev) => ({ ...prev, [targetId]: backswingAngle }));
          setBagDanger((prev) => ({ ...prev, [targetId]: true }));

          // If the pet is STILL beside this bag when backswing arrives -> CLIPPED!
          if (currentBagIdRef.current === targetId && petActionRef.current !== 'returning') {
            playThump(true);
            setClipped((c) => c + 1);
            setCombo(0);
            setPetAction('stumbling');
            addEffect(bag.xPct, 120, '💥 CLIPPED!', true);

            if (stumbleTimeoutRef.current) window.clearTimeout(stumbleTimeoutRef.current);
            stumbleTimeoutRef.current = window.setTimeout(() => {
              if (!isPlayingRef.current) return;
              setPetAction('returning');
              setPetXPct(NEUTRAL_X_PCT);
              setCurrentBagId(null);
              window.setTimeout(() => {
                if (isPlayingRef.current) setPetAction('idle');
              }, PBR_TUNING.autoReturnDurationMs);
            }, PBR_TUNING.stumbleDurationMs);
          }
        }, PBR_TUNING.bagSwingAwayMs);

        // Phase 3: Bag settles to vertical neutral
        const settleTimer = window.setTimeout(() => {
          setBagRotations((prev) => ({ ...prev, [targetId]: 0 }));
          setBagDanger((prev) => ({ ...prev, [targetId]: false }));
        }, PBR_TUNING.bagSwingAwayMs + PBR_TUNING.bagSwingBackMs);

        bagTimeoutsRef.current[targetId] = [swingBackTimer, settleTimer];

        // Pet auto-returns to neutral after punch if not interrupted by next bag tap
        returnTimeoutRef.current = window.setTimeout(() => {
          if (!isPlayingRef.current) return;
          // If pet is not already stumbling or dashing to a new bag, return to neutral
          if (petActionRef.current === 'punching') {
            setPetAction('returning');
            setPetXPct(NEUTRAL_X_PCT);
            setCurrentBagId(null);

            window.setTimeout(() => {
              if (isPlayingRef.current && petActionRef.current === 'returning') {
                setPetAction('idle');
              }
            }, PBR_TUNING.autoReturnDurationMs);
          }
        }, PBR_TUNING.autoReturnDelayMs);
      }, PBR_TUNING.dashDurationMs);

      if (!bagTimeoutsRef.current[targetId]) {
        bagTimeoutsRef.current[targetId] = [];
      }
      bagTimeoutsRef.current[targetId].push(dashTimer);
    },
    [bagDanger, playThump, addEffect]
  );

  // Keyboard navigation support: Left / Right arrows & Number keys 1..4
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPlaying) return;

      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        const current = currentBagIdRef.current ?? 2;
        const next = Math.max(0, current - 1);
        punchBag(next);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        const current = currentBagIdRef.current ?? 1;
        const next = Math.min(3, current + 1);
        punchBag(next);
      } else if (e.code === 'Digit1') {
        e.preventDefault();
        punchBag(0);
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        punchBag(1);
      } else if (e.code === 'Digit3') {
        e.preventDefault();
        punchBag(2);
      } else if (e.code === 'Digit4') {
        e.preventDefault();
        punchBag(3);
      } else if (e.code === 'Space') {
        e.preventDefault();
        // Space punches the next alternating bag
        const current = currentBagIdRef.current ?? 1;
        const next = (current + 1) % 4;
        punchBag(next);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaying, punchBag]);

  // Main 60fps Countdown Timer Loop
  useEffect(() => {
    let animId = 0;
    const roundStart = performance.now();
    startTimeRef.current = roundStart;

    const frame = () => {
      const now = performance.now();
      const elapsedSec = (now - roundStart) / 1000;
      const remaining = Math.max(0, PBR_TUNING.runDurationSec - elapsedSec);
      setTimeLeft(remaining);

      if (remaining <= 0) {
        setIsPlaying(false);
      } else {
        animId = requestAnimationFrame(frame);
      }
    };

    animId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(animId);
      if (returnTimeoutRef.current) window.clearTimeout(returnTimeoutRef.current);
      if (stumbleTimeoutRef.current) window.clearTimeout(stumbleTimeoutRef.current);
      Object.values(bagTimeoutsRef.current).forEach((list) => {
        list.forEach((t) => window.clearTimeout(t));
      });
    };
  }, []);

  const elCfg = ELEMENTS_BY_ID[pet.element] || ELEMENTS_BY_ID.Ember;
  
  return (
    <div className="flex flex-col h-full select-none justify-between">
      {isPlaying ? (
        <>
          {/* Top HUD: Countdown Timer, Hits, Clipped, Combo */}
          <div className="px-3 py-1.5 sm:py-2 bg-black/50 rounded-xl sm:rounded-2xl border border-white/10 flex items-center justify-between gap-2 flex-wrap shrink-0">
            {/* Countdown Timer */}
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-base sm:text-lg">⏱️</span>
              <div className="flex items-baseline gap-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 hidden xs:inline">
                  Time
                </span>
                <span className="text-sm sm:text-base font-extrabold font-mono text-amber-300">
                  {timeLeft.toFixed(1)}s
                </span>
              </div>
            </div>

            {/* Hits Counter */}
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-mono font-bold text-emerald-400 shrink-0">
              <span>🥊 Hits:</span>
              <span className="text-white text-sm">{hits}</span>
            </div>

            {/* Clipped Counter */}
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-mono font-bold text-rose-400 shrink-0">
              <span>💥 Clipped:</span>
              <span className="text-white text-sm">{clipped}</span>
            </div>

            {/* Combo Badge */}
            <div
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] sm:text-xs font-mono font-bold shrink-0 transition-transform ${
                combo >= 3
                  ? 'bg-amber-400/25 border-amber-400 text-amber-300 shadow-[0_0_10px_#f59e0b] scale-105'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              <span>{combo >= 3 ? '🔥' : '⚡'}</span>
              <span>Combo: {combo}</span>
              <span className="text-[10px] text-slate-400 hidden sm:inline">(Best: {bestCombo})</span>
            </div>
          </div>

          {/* 2D Flat Side-On Gym Scene */}
          <div className="relative flex-1 min-h-[220px] max-h-[290px] my-2 rounded-2xl sm:rounded-3xl bg-gradient-to-b from-[#1b1527] via-[#141020] to-[#0e0a17] border border-amber-400/30 overflow-hidden shadow-inner flex flex-col justify-between">
            {/* Overhead Steel Rail running across the top */}
            <div className="absolute top-3.5 inset-x-3 h-3 bg-gradient-to-r from-amber-950 via-[#3d2f24] to-amber-950 rounded-full border border-amber-500/40 shadow-md flex items-center justify-around px-4 pointer-events-none z-10">
              {BAGS.map((b) => (
                <div
                  key={b.id}
                  style={{ left: `${b.xPct}%` }}
                  className="absolute -translate-x-1/2 w-4 h-4 rounded-full bg-slate-700 border-2 border-amber-500/60 shadow flex items-center justify-center"
                >
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
                </div>
              ))}
            </div>

            {/* Subtle Gym Wall Vertical Slats & Warm Glow */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
            <div className="absolute inset-x-0 top-6 bottom-[30%] opacity-15 flex justify-around pointer-events-none">
              <div className="w-[1px] h-full bg-amber-200" />
              <div className="w-[1px] h-full bg-amber-200" />
              <div className="w-[1px] h-full bg-amber-200" />
            </div>

            {/* Gym Floor Line across lower third */}
            <div className="absolute inset-x-0 bottom-0 h-[28%] bg-gradient-to-b from-[#241a18] via-[#1c1412] to-[#120c0a] border-t-2 border-amber-500/50 shadow-2xl flex flex-col justify-end pointer-events-none">
              {/* Floor wood plank seam lines */}
              <div className="w-full h-[1px] bg-amber-500/20 mb-2" />
              <div className="w-full h-[1px] bg-amber-500/10 mb-2" />
            </div>

            {/* Neutral Mat Marker at Center Floor */}
            <div className="absolute bottom-[20%] left-1/2 -translate-x-1/2 w-20 h-5 rounded-full bg-amber-400/10 border border-amber-400/25 blur-[0.5px] pointer-events-none" />

            {/* Four Punching Bags (Tappable Targets) */}
            <div className="absolute inset-x-0 top-3.5 bottom-0 pointer-events-auto">
              {BAGS.map((bag) => {
                const rot = bagRotations[bag.id] || 0;
                const isThreat = bagDanger[bag.id];

                return (
                  <div
                    key={bag.id}
                    onClick={() => punchBag(bag.id)}
                    style={{ left: `${bag.xPct}%` }}
                    className="absolute top-0 -translate-x-1/2 w-20 sm:w-24 h-full flex flex-col items-center cursor-pointer group active:scale-95 touch-manipulation z-20"
                    title={`Tap to punch Bag ${bag.label}`}
                  >
                    {/* Metal Hanging Chain */}
                    <div
                      style={{ height: `${bag.chainHeightPx}px` }}
                      className="w-1 bg-gradient-to-b from-slate-400 via-slate-500 to-slate-700 rounded-full shadow-sm mt-1"
                    />

                    {/* Swinging Punching Bag */}
                    <div
                      style={{
                        transformOrigin: 'top center',
                        transform: `rotate(${rot}deg)`,
                        transition: 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                      }}
                      className="relative flex flex-col items-center"
                    >
                      {/* Heavy Leather Punching Bag Body */}
                      <div
                        style={{
                          width: `${bag.bagWidthPx}px`,
                          height: `${bag.bagHeightPx}px`,
                        }}
                        className={`rounded-3xl border-2 transition-all duration-100 flex flex-col items-center justify-between py-2 shadow-2xl ${
                          isThreat
                            ? 'bg-gradient-to-b from-amber-500 via-rose-600 to-red-950 border-amber-300 ring-4 ring-amber-400/60 shadow-amber-500/40'
                            : 'bg-gradient-to-b from-rose-700 via-rose-800 to-red-950 border-rose-500/90 group-hover:border-amber-400 group-hover:brightness-110'
                        }`}
                      >
                        {/* Upper Reinforcement Strap */}
                        <div className="w-full h-1 bg-black/50" />

                        {/* Bag Number & Boxing Icon */}
                        <div className="w-7 h-7 rounded-full bg-black/50 border border-white/15 flex items-center justify-center text-amber-300 font-bold text-xs shadow-inner">
                          {bag.label}
                        </div>

                        {/* Lower Reinforcement Strap */}
                        <div className="w-full h-1 bg-black/50" />
                      </div>

                      {/* Swing threat warning glow */}
                      {isThreat && (
                        <div className="absolute -inset-2 rounded-3xl bg-amber-400/20 animate-pulse pointer-events-none" />
                      )}

                      {/* Floor shadow of the bag */}
                      <div className="w-8 h-2 rounded-full bg-black/60 blur-[1px] mt-1 opacity-70" />
                    </div>

                    {/* Touch / Tap Target Helper Badge */}
                    <div className="absolute bottom-2 px-2 py-0.5 rounded-full bg-black/60 border border-white/10 text-[9px] font-mono text-slate-300 group-hover:border-amber-400 group-hover:text-amber-200">
                      Bag {bag.label}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Trainee Pet in Scene (Flat 2D Animated Emoji Avatar) */}
            <div
              style={{
                left: `${petXPct}%`,
                bottom: '16%',
                transform: `translateX(-50%) ${
                  petFacing === 'left' ? 'scaleX(-1)' : 'scaleX(1)'
                } ${
                  petAction === 'punching'
                    ? 'scale(1.18) rotate(14deg) translateY(-2px)'
                    : petAction === 'stumbling'
                    ? 'scale(0.92) rotate(-24deg) translateY(3px)'
                    : petAction === 'dashing'
                    ? 'scale(1.08) translateY(-4px)'
                    : 'scale(1.0) translateY(0)'
                }`,
                transition:
                  petAction === 'dashing'
                    ? `left ${PBR_TUNING.dashDurationMs}ms cubic-bezier(0.2, 0.8, 0.2, 1), transform 110ms ease-out`
                    : petAction === 'returning'
                    ? `left ${PBR_TUNING.autoReturnDurationMs}ms ease-in-out, transform 180ms ease-out`
                    : 'transform 120ms ease-out',
              }}
              className="absolute z-30 pointer-events-none flex flex-col items-center"
            >
              {/* Dizzy Stumble Stars 💫 when clipped */}
              {petAction === 'stumbling' && (
                <div className="absolute -top-6 animate-bounce text-base pointer-events-none">
                  💫 💥
                </div>
              )}

              {/* Pet Emoji Avatar Orb with Element-Colored Ring */}
              <div
                style={{
                  borderColor: elCfg.badgeHex,
                  boxShadow:
                    petAction === 'stumbling'
                      ? '0 0 16px #f43f5e'
                      : `0 0 14px ${elCfg.badgeHex}66`,
                }}
                className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-full border-[3px] bg-black/75 flex items-center justify-center shadow-xl transition-colors overflow-hidden ${
                  petAction === 'stumbling'
                    ? 'bg-rose-950/80 border-rose-500 animate-pulse'
                    : petAction === 'punching'
                    ? 'bg-amber-950/60'
                    : ''
                }`}
              >
                <Pet3DPreview
                  species={pet.species}
                  eyeColour={pet.eyeColour}
                  eyeColour2={pet.eyeColour2}
                  variant={pet.variant}
                  animationMode={petAction === 'dashing' || petAction === 'returning' ? 'run' : 'idle'}
                  className="w-full h-full pointer-events-none rounded-full"
                />

                {/* Royal Variant Crown Badge */}
                {pet.variant === 'Royal' && (
                  <span className="absolute -top-2 -right-1 text-xs filter drop-shadow">👑</span>
                )}
              </div>

              {/* Floor Shadow following pet */}
              <div
                style={{
                  transform: `scale(${petAction === 'dashing' ? 0.8 : 1.0})`,
                }}
                className="w-10 h-2 rounded-full bg-black/80 blur-[1px] mt-1"
              />
            </div>

            {/* Floating Hit / Combo Sparks */}
            {effects.map((eff) => (
              <div
                key={eff.id}
                style={{
                  left: `${eff.xPct}%`,
                  bottom: `${eff.yPx}px`,
                }}
                className={`absolute -translate-x-1/2 z-40 pointer-events-none font-extrabold text-xs sm:text-sm tracking-wide px-2 py-0.5 rounded-lg shadow-2xl animate-in zoom-in-75 fade-out duration-300 ${
                  eff.isClip
                    ? 'bg-rose-600 text-white border border-rose-300 shadow-rose-500/50'
                    : 'bg-amber-400 text-slate-950 border border-white shadow-amber-400/50'
                }`}
              >
                {eff.text}
              </div>
            ))}
          </div>

          {/* Bottom Controls / Keyboard Hint Bar */}
          <div className="flex items-center justify-between px-3 py-1 bg-black/30 rounded-xl border border-white/5 text-[10px] text-slate-400 shrink-0">
            <span className="flex items-center gap-1">
              <span className="text-amber-400 font-bold">Touch:</span> Tap any bag to dash & punch
            </span>
            <span className="hidden sm:inline text-slate-400">
              <span className="text-amber-400 font-bold">Keys:</span> ← / → or [1..4]
            </span>
            <span className="text-amber-300/80 font-medium">Chain different bags to build combo!</span>
          </div>
        </>
      ) : (
        /* End-of-Round Results Panel (REPLACES active round view) */
        <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-[#14111F] border border-amber-400/50 shadow-2xl space-y-3.5 animate-in fade-in zoom-in-95 duration-200 my-auto">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div>
              <h3 className="text-base font-bold text-amber-200">Round Completed!</h3>
              <p className="text-xs text-slate-400">Punching Bag Rush Performance</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold border border-amber-400/30">
              {hits} Total Hits
            </span>
          </div>

          {/* Stat Tiles: Hits / Clipped / Best combo */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-emerald-300">Hits</div>
              <div className="text-lg font-mono font-extrabold text-white">{hits}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-rose-300">Clipped</div>
              <div className="text-lg font-mono font-extrabold text-white">{clipped}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-center">
              <div className="text-[10px] uppercase font-bold text-amber-300">Best Combo</div>
              <div className="text-lg font-mono font-extrabold text-white">{bestCombo}</div>
            </div>
          </div>

          {/* EXACT Required Line */}
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-center text-xs text-amber-200/90 font-medium leading-relaxed">
            Rewards are being tuned - this run earns no XP or stats yet.
          </div>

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
