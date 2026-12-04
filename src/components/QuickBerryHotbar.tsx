import React from 'react';
import { SaveDataV2 } from '../core/saveStore';
import { FORAGE_ITEMS } from '../game/foraging';

interface QuickBerryHotbarProps {
  saveData: SaveDataV2;
  onTossBerry: (itemId: string) => void;
  onOpenBag: () => void;
}

export const QuickBerryHotbar: React.FC<QuickBerryHotbarProps> = ({
  saveData,
  onTossBerry,
  onOpenBag,
}) => {
  const inventory = saveData.inventory || {};
  const slots = saveData.quickBerrySlots || ['ember_berry', 'tide_plum', 'moss_nut'];

  return (
    <div
      className="flex items-center gap-1.5 p-1 rounded-2xl bg-[#141122]/80 backdrop-blur-md border border-white/15 shadow-xl pointer-events-auto select-none"
      title="Quick Berries (Keys [1], [2], [3] to toss bait)"
    >
      {slots.map((itemId, idx) => {
        const item = itemId ? FORAGE_ITEMS[itemId] : null;
        const count = itemId ? (inventory[itemId] || 0) : 0;
        const isEmpty = !item || count <= 0;

        return (
          <button
            key={idx}
            disabled={isEmpty}
            onClick={() => {
              if (item && count > 0) {
                onTossBerry(item.id);
              }
            }}
            className={`relative min-w-[40px] min-h-[40px] w-10 h-10 rounded-xl flex flex-col items-center justify-center transition-all active:scale-95 border ${
              isEmpty
                ? 'bg-black/30 border-white/5 opacity-40 cursor-not-allowed text-slate-500'
                : 'bg-white/10 hover:bg-white/20 border-white/20 hover:border-amber-400/60 shadow-sm text-white cursor-pointer active:bg-amber-400/30'
            }`}
            aria-label={item ? `Quick toss ${item.name} (${count} remaining)` : `Empty berry slot ${idx + 1}`}
            title={item ? `Slot ${idx + 1}: ${item.name} (x${count}) - Click or press [${idx + 1}] to toss` : `Slot ${idx + 1}: Empty`}
          >
            {item ? (
              <>
                <span className="text-base leading-none select-none">{item.icon}</span>
                <span className="text-[9px] font-mono font-black text-amber-200 leading-tight">
                  {count}
                </span>
                <span className="absolute -top-1 -right-1 text-[8px] font-mono font-bold bg-black/60 text-slate-300 px-1 rounded-full border border-white/10">
                  {idx + 1}
                </span>
              </>
            ) : (
              <span className="text-[10px] text-slate-600 font-mono">{idx + 1}</span>
            )}
          </button>
        );
      })}

      <button
        onClick={onOpenBag}
        className="w-7 h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-amber-200 flex items-center justify-center text-xs transition-colors border border-white/10 cursor-pointer"
        title="Open Bag to equip different berries"
        aria-label="Configure Quick Berry Slots"
      >
        ⚙
      </button>
    </div>
  );
};
