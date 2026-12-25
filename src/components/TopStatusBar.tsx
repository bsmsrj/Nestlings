import { Glyph } from './Adventure';
import React, { useState, useEffect } from 'react';
import { SaveDataV2 } from '../core/saveStore';
import {
  calculatePlayerLevelFromXp,
  getTotalXpForLevel,
  getLevelCost,
  isEggDueToHatch,
  TOTAL_PAIRING_TO_HATCH_SECONDS,
} from '../core/genetics';

interface TopStatusBarProps {
  saveData: SaveDataV2;
  onOpenNests: () => void;
  instantHatchTest?: boolean;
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
    (s) =>
      s.egg &&
      (instantHatchTest || isEggDueToHatch(s.egg.conceivedAt, TOTAL_PAIRING_TO_HATCH_SECONDS, nowMs)),
  ).length;

  const eggs = nestSlots.filter((s) => s.egg).length;
  return (
    <div className="rank">
      <Glyph id="star" />
      <div>
        Level {level}
        <small>
          {currentLevelXp} / {nextLevelCost} XP
        </small>
        <div>
          <i style={{ width: levelProgressRatio * 100 + '%' }} />
        </div>
      </div>
      <button onClick={onOpenNests} aria-label="View nests and breeding" title="Nests and breeding">
        <Glyph id="egg" />
        {readyEggCount ? 'Hatch!' : eggs ? eggs + ' eggs' : 'Nests'}
      </button>
    </div>
  );
};
