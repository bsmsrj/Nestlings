import React, { useState, useEffect } from 'react';
import { SaveDataV2 } from '../core/saveStore';
import {
  calculatePlayerLevelFromXp,
  getTotalXpForLevel,
  getLevelCost,
  calculateEggTimeRemaining,
  isEggDueToHatch,
  TOTAL_PAIRING_TO_HATCH_SECONDS,
  getEggStage,
} from '../core/genetics';

interface TopStatusBarProps {
  saveData: SaveDataV2;
  onOpenNests: () => void;
  instantHatchTest?: boolean;
}

function formatShortTime(seconds: number): string {
  if (seconds <= 0) return 'Ready';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  saveData,
  onOpenNests,
  instantHatchTest = false,
}) => {
  const [nowMs, setNowMs] = useState<number>(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const xp = saveData.xp || 0;
  const level = calculatePlayerLevelFromXp(xp);
  const baseLevelXp = getTotalXpForLevel(level);
  const nextLevelCost = getLevelCost(level);
  const currentLevelXp = Math.max(0, xp - baseLevelXp);
  const levelProgressRatio = Math.min(1, Math.max(0, currentLevelXp / nextLevelCost));

  const nestSlots = saveData.nestSlots || [];
  const readyEggCount = nestSlots.filter(
    (s) => s.egg && (instantHatchTest || isEggDueToHatch(s.egg.conceivedAt, TOTAL_PAIRING_TO_HATCH_SECONDS, nowMs))
  ).length;

  return (
    <div className="flex items-center gap-2 sm:gap-3 bg-[#131021]/85 backdrop-blur-md border border-white/15 px-3 py-1.5 rounded-2xl shadow-xl select-none pointer-events-auto transition-all">
      {/* Player Level & XP Progress */}
      <div className="flex items-center gap-2 pr-2 border-r border-white/10">
        <div className="flex items-center justify-center w-6 h-6 rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-black text-xs shadow-sm">
          {level}
        </div>
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[10px] leading-tight">
            <span className="font-bold text-amber-200">Level {level}</span>
            <span className="text-slate-400 font-mono text-[9px] ml-1.5">
              {currentLevelXp}/{nextLevelCost} XP
            </span>
          </div>
          <div className="w-16 sm:w-20 h-1.5 bg-black/40 rounded-full overflow-hidden border border-white/10">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-amber-300 rounded-full transition-all duration-300"
              style={{ width: `${Math.round(levelProgressRatio * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Quick Look at Nests */}
      <button
        onClick={onOpenNests}
        className="flex items-center gap-1.5 hover:bg-white/10 px-2 py-0.5 rounded-xl transition-all cursor-pointer group"
        title="View Nests & Breeding (Click to open)"
        aria-label="View Nests and Breeding"
      >
        <span className="text-xs">🪺</span>
        <div className="flex items-center gap-1">
          {nestSlots.map((slot, idx) => {
            if (!slot.unlocked) {
              return (
                <div
                  key={idx}
                  className="w-4 h-4 rounded-md bg-white/5 border border-white/10 flex items-center justify-center text-[9px] text-slate-600"
                  title={`Nest ${idx + 1}: Locked (Unlock at higher level)`}
                >
                  🔒
                </div>
              );
            }

            if (!slot.egg) {
              return (
                <div
                  key={idx}
                  className="w-4 h-4 rounded-md bg-amber-400/10 border border-amber-400/20 flex items-center justify-center text-[9px] text-amber-300/60"
                  title={`Nest ${idx + 1}: Empty (Click to breed)`}
                >
                  ·
                </div>
              );
            }

            const stage = instantHatchTest ? 'ready' : getEggStage(slot.egg.conceivedAt, nowMs);
            const isDue = stage === 'ready';
            const remainingSec = calculateEggTimeRemaining(slot.egg.conceivedAt, TOTAL_PAIRING_TO_HATCH_SECONDS, nowMs);

            return (
              <div
                key={idx}
                className={`relative w-4 h-4 rounded-md border flex items-center justify-center text-[9px] font-bold ${
                  isDue
                    ? 'bg-emerald-400/30 border-emerald-400 text-emerald-200 animate-pulse'
                    : 'bg-amber-400/20 border-amber-400/40 text-amber-200'
                }`}
                title={
                  isDue
                    ? `Nest ${idx + 1}: Egg Ready to Hatch!`
                    : `Nest ${idx + 1}: ${stage === 'breeding' ? 'Breeding' : 'Incubating'} (${formatShortTime(remainingSec)} remaining)`
                }
              >
                🥚
                {isDue && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400 ring-1 ring-white animate-ping" />
                )}
              </div>
            );
          })}
        </div>

        {readyEggCount > 0 && (
          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-500 text-slate-950 ml-0.5 animate-bounce">
            Hatch!
          </span>
        )}
      </button>
    </div>
  );
};
