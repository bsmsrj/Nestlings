import React, { useState, useEffect } from 'react';
import { BackpackIcon, PawIcon, CloseIcon } from './Icons';
import { SaveDataV2 } from '../core/saveStore';
import {
  ELEMENTS_BY_ID,
  SPECIES_BY_ID,
  OwnedPet,
  BOND_DAILY_ALLOWANCE,
  dubaiDayKey,
  msUntilDubaiMidnight,
  getCreatureLevelAndProgress,
  getBondCeiling,
  isPetEligibleToEvolve,
} from '../core/rules';
import { FORAGE_ITEMS, ForageItemDef } from '../game/foraging';
import { BOND_LEVELS, getBondLevel } from '../game/companion';

const getPetDisplayName = (pet: OwnedPet): string => {
  const sp = SPECIES_BY_ID[pet.species];
  const name = sp?.name || (pet.species ? pet.species.charAt(0).toUpperCase() + pet.species.slice(1) : 'Flicker');
  return pet.variant === 'Royal' ? `★ Royal ${name}` : name;
};

interface BagModalProps {
  isOpen: boolean;
  onClose: () => void;
  saveData: SaveDataV2;
  onTossBait: (itemId: string) => void;
  onPlayFetch: () => void;
  onSetQuickSlots?: (slots: [string | null, string | null, string | null]) => void;
}

export const BagModal: React.FC<BagModalProps> = ({
  isOpen,
  onClose,
  saveData,
  onTossBait,
  onPlayFetch,
  onSetQuickSlots,
}) => {
  const [activeTab, setActiveTab] = useState<'berries' | 'toys' | 'journal'>('berries');
  const [selectedItemId, setSelectedItemId] = useState<string>('ember_berry');

  if (!isOpen) return null;

  const inventory = saveData.inventory || {};
  const selectedItem: ForageItemDef = FORAGE_ITEMS[selectedItemId] || FORAGE_ITEMS.ember_berry;
  const count = inventory[selectedItemId] || 0;

  const berryKeys = ['ember_berry', 'tide_plum', 'moss_nut', 'spark_currant', 'dust_acorn'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bag & Inventory"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-150 pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-[#14111F] border border-amber-400/40 rounded-3xl p-5 sm:p-6 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <BackpackIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-amber-100 leading-tight">Field Pack & Bag</h2>
              <span className="text-[11px] text-amber-300/80">
                Elemental Berries, Lures & Research Notes
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close bag panel"
            title="Close (Esc)"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1.5 p-1 bg-white/5 rounded-2xl my-3 text-xs">
          <button
            onClick={() => setActiveTab('berries')}
            className={`flex-1 py-2 px-3 rounded-xl font-bold transition-all cursor-pointer text-center ${
              activeTab === 'berries'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            🍓 Berries & Treats
          </button>
          <button
            onClick={() => setActiveTab('toys')}
            className={`flex-1 py-2 px-3 rounded-xl font-bold transition-all cursor-pointer text-center ${
              activeTab === 'toys'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            🎾 Toys & Tools
          </button>
          <button
            onClick={() => setActiveTab('journal')}
            className={`flex-1 py-2 px-3 rounded-xl font-bold transition-all cursor-pointer text-center ${
              activeTab === 'journal'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            📖 Field Journal
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {activeTab === 'berries' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {berryKeys.map((key) => {
                  const item = FORAGE_ITEMS[key];
                  const qty = inventory[key] || 0;
                  const isSelected = selectedItemId === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setSelectedItemId(key)}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[96px] ${
                        isSelected
                          ? 'bg-white/15 border-amber-400 shadow-md ring-1 ring-amber-400/40'
                          : 'bg-white/5 hover:bg-white/10 border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{item.icon}</span>
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-black/40 text-amber-200 border border-white/10">
                          x{qty}
                        </span>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white leading-tight">{item.name}</div>
                        <div className="text-[10px] text-slate-400">{item.element} Element</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Berry Inspection & Toss Action */}
              <div className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl p-2 rounded-2xl bg-white/5 border border-white/10">
                      {selectedItem.icon}
                    </span>
                    <div>
                      <div className="text-sm font-bold text-amber-100 flex items-center gap-2">
                        {selectedItem.name}
                        {selectedItem.element && (
                          <span
                            style={{
                              backgroundColor: `${ELEMENTS_BY_ID[selectedItem.element].badgeHex}33`,
                              color: ELEMENTS_BY_ID[selectedItem.element].badgeHex,
                            }}
                            className="text-[10px] px-2 py-0.5 rounded-full font-bold border border-white/10"
                          >
                            {selectedItem.element}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-300 mt-1 leading-relaxed">
                        {selectedItem.description}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">
                    Scent Radius: <strong className="text-amber-200">{selectedItem.scentRadiusMeters}m</strong>
                  </span>
                  <button
                    disabled={count <= 0}
                    onClick={() => {
                      onTossBait(selectedItemId);
                      onClose();
                    }}
                    className={`min-h-[44px] px-5 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-2 ${
                      count > 0
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md'
                        : 'bg-white/10 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span>🎯 Toss Bait into World</span>
                  </button>
                </div>
              </div>

              {/* Quick Berries Hotbar Setup */}
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <span>⚡ Quick Berry Slots</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Use in 1 click or keys [1], [2], [3] from HUD
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const sorted = [...berryKeys].sort(
                        (a, b) => (inventory[b] || 0) - (inventory[a] || 0)
                      );
                      onSetQuickSlots?.([
                        sorted[0] || null,
                        sorted[1] || null,
                        sorted[2] || null,
                      ]);
                    }}
                    className="min-h-[36px] px-3 py-1 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/30 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                    title="Equip your 3 highest quantity berries with 1 click"
                  >
                    <span>⚡ Auto-Set Top 3</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {([0, 1, 2] as const).map((slotIdx) => {
                    const currentSlots = saveData.quickBerrySlots || ['ember_berry', 'tide_plum', 'moss_nut'];
                    const assignedId = currentSlots[slotIdx];
                    const assignedDef = assignedId ? FORAGE_ITEMS[assignedId] : null;
                    const slotCount = assignedId ? (inventory[assignedId] || 0) : 0;
                    return (
                      <div
                        key={slotIdx}
                        className="p-2 rounded-xl bg-black/40 border border-white/10 flex flex-col items-center justify-between min-h-[80px]"
                      >
                        <div className="text-[10px] text-slate-400 font-mono">Slot {slotIdx + 1}</div>
                        {assignedDef ? (
                          <div className="flex flex-col items-center text-center my-0.5">
                            <span className="text-xl">{assignedDef.icon}</span>
                            <span className="text-[10px] text-slate-200 font-bold truncate max-w-[90px]">
                              {assignedDef.name}
                            </span>
                            <span className="text-[9px] font-mono text-amber-300">x{slotCount}</span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic my-auto">Empty</span>
                        )}
                        <button
                          onClick={() => {
                            const next = [...currentSlots] as [string | null, string | null, string | null];
                            next[slotIdx] = selectedItemId;
                            onSetQuickSlots?.(next);
                          }}
                          className="w-full py-1 rounded text-[9px] font-bold bg-white/10 hover:bg-amber-400 hover:text-slate-950 text-slate-300 transition-colors cursor-pointer"
                        >
                          Set Selected
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-950/30 border border-emerald-500/20 text-xs text-emerald-200/90 leading-relaxed">
                🌿 <strong>Park Foraging Tip:</strong> Explore the central park garden and alley. Rustling bushes and planter caches regrow fresh berries every 30 seconds!
              </div>
            </div>
          )}

          {activeTab === 'toys' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="flex items-center gap-3">
                  <span className="text-3xl p-2 rounded-2xl bg-amber-400/20 border border-amber-400/30">
                    🎾
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-white">Bouncy Star Ball</h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Toss this springy ball into the 3D world. Your active companion will chase it down, play fetch, and earn +25 Bond XP!
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 flex justify-end">
                  <button
                    onClick={() => {
                      onPlayFetch();
                      onClose();
                    }}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors cursor-pointer flex items-center gap-2"
                  >
                    <span>🎾 Throw Ball for Fetch</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'journal' && (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-200">🐾 Companion Pioneer</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold">
                    Active
                  </span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Designate any caught Flicker as your active walking companion from the Party menu.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-200">🌙 Night Ecology</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/30 font-bold">
                    Exploration
                  </span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Switch the time of day to Night using the Minimap moon toggle. Spot a wild pet perching asleep on the park bench!
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-200">🍓 Master Forager</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 font-bold">
                    Harvest
                  </span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Approach rustling shrubs in the park and press [E] or tap to harvest elemental berries.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-white/10 flex justify-end">
          <button
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 font-bold text-xs transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

interface PartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  saveData: SaveDataV2;
  onSelectCompanion: (petId: string) => void;
  onSetPartySlot: (slotIndex: number, petId: string | null) => void;
  onPetCompanion: () => void;
  onPlayFetch: () => void;
  onOpenRoster?: () => void;
  onTriggerEvolution?: (petId: string) => void;
}

export const PartyModal: React.FC<PartyModalProps> = ({
  isOpen,
  onClose,
  saveData,
  onSelectCompanion,
  onSetPartySlot,
  onPetCompanion,
  onPlayFetch,
  onOpenRoster,
  onTriggerEvolution,
}) => {
  const [selectingSlot, setSelectingSlot] = useState<number | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!isOpen) return;
    const interval = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen]);

  if (!isOpen) return null;

  const ownedPets = saveData.ownedPets || [];
  const activeCompanionId = saveData.activeCompanionId || ownedPets[0]?.id || null;

  // Party slots: [lead, second, third]
  const partySlots: [string | null, string | null, string | null] = saveData.partySlots
    ? [...saveData.partySlots]
    : [activeCompanionId, null, null];

  const currentDay = dubaiDayKey(now);
  const isFreshDay = !saveData.dailyBond || saveData.dailyBond.dayKey !== currentDay;
  const usedArray: [number, number, number] = isFreshDay
    ? [0, 0, 0]
    : [
        saveData.dailyBond?.used[0] ?? 0,
        saveData.dailyBond?.used[1] ?? 0,
        saveData.dailyBond?.used[2] ?? 0,
      ];

  const companionBonds = saveData.companionBonds || {};

  // Midnight UAE countdown: H:MM
  const msLeft = msUntilDubaiMidnight(now);
  const totalMins = Math.floor(Math.max(0, msLeft) / 60000);
  const countdownHours = Math.floor(totalMins / 60);
  const countdownMins = totalMins % 60;
  const countdownStr = `${countdownHours}:${String(countdownMins).padStart(2, '0')}`;

  const slotLabels = ['Lead Companion', 'Party Slot 2', 'Party Slot 3'];
  const assignedPetIds = new Set(partySlots.filter((id): id is string => Boolean(id)));

  const currentSlotPetId = selectingSlot !== null ? partySlots[selectingSlot] : null;
  const availablePetsForSlot = ownedPets.filter(
    (p) => !assignedPetIds.has(p.id) || p.id === currentSlotPetId
  );

  const handleAssignPet = (petId: string) => {
    if (selectingSlot === null) return;
    if (selectingSlot === 0) {
      onSelectCompanion(petId);
      onSetPartySlot(0, petId);
    } else {
      onSetPartySlot(selectingSlot, petId);
    }
    setSelectingSlot(null);
  };

  const handleClearSlot = (slotIdx: number) => {
    if (slotIdx === 0) return;
    onSetPartySlot(slotIdx, null);
    if (selectingSlot === slotIdx) {
      setSelectingSlot(null);
    }
  };

  const leadPetId = partySlots[0] || activeCompanionId;
  const leadPet = ownedPets.find((p) => p.id === leadPetId) || ownedPets[0] || null;
  const leadBond = leadPet ? companionBonds[leadPet.id] || { bondXp: 0, bondLevel: 1 } : null;
  const leadBondInfo = leadBond ? getBondLevel(leadBond.bondXp) : BOND_LEVELS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Party & Companions"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-150 pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-[#14111F] border border-amber-400/40 rounded-3xl p-5 sm:p-6 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <PawIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-amber-100 leading-tight">
                Party & Companions
              </h2>
              <div className="flex items-center gap-2 text-[11px] text-amber-300/80">
                <span>3 Party Slots</span>
                <span>·</span>
                <span className="font-mono text-amber-200">
                  resets in {countdownStr} (midnight UAE)
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close party panel"
            title="Close (Esc)"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto pr-1 py-3 space-y-3.5">
          {selectingSlot !== null ? (
            /* Sub-view: Pet Selector for Slot */
            <div className="space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <div>
                  <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                    Assign Pet to {slotLabels[selectingSlot]}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Select an owned pet from your roster.
                  </p>
                </div>
                <button
                  onClick={() => setSelectingSlot(null)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {selectingSlot > 0 && partySlots[selectingSlot] && (
                <button
                  onClick={() => handleClearSlot(selectingSlot)}
                  className="w-full py-2 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs font-bold transition-all cursor-pointer text-center"
                >
                  Remove Pet from Slot (Leave Empty)
                </button>
              )}

              {availablePetsForSlot.length === 0 ? (
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 text-center text-xs text-slate-400">
                  No other owned pets available to assign. Catch more wild pets in the city to fill your party!
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1">
                  {availablePetsForSlot.map((pet) => {
                    const isCurrentInSlot = pet.id === partySlots[selectingSlot];
                    const pBond = companionBonds[pet.id] || { bondXp: 0, bondLevel: 1 };
                    const lvl = getBondLevel(pBond.bondXp);
                    const cLvl = getCreatureLevelAndProgress(pet.creatureXp ?? 0);
                    const evoStage = pet.evolutionStage ?? 0;
                    const bondCeiling = getBondCeiling(cLvl.level, evoStage);
                    const isEvolvable = isPetEligibleToEvolve(pet, pBond.bondXp);

                    return (
                      <button
                        key={pet.id}
                        onClick={() => handleAssignPet(pet.id)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isCurrentInSlot
                            ? 'bg-amber-400/20 border-amber-400 ring-1 ring-amber-400/50'
                            : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                            <span>{getPetDisplayName(pet)}</span>
                            <span
                              style={{
                                backgroundColor: `${ELEMENTS_BY_ID[pet.element].badgeHex}33`,
                                color: ELEMENTS_BY_ID[pet.element].badgeHex,
                              }}
                              className="text-[10px] px-1.5 py-0.5 rounded font-bold border border-white/10"
                            >
                              {pet.element}
                            </span>
                            <span className="text-[10px] text-amber-300 font-mono font-bold">
                              Lv.{cLvl.level}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              (Stg {evoStage})
                            </span>
                            {isEvolvable && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-amber-400 text-slate-950 animate-pulse">
                                ✨ Evolve!
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span>{pet.gender === 'male' ? '♂' : '♀'}</span>
                            <span>·</span>
                            <span>{pet.character}</span>
                            <span>·</span>
                            <span>XP: {cLvl.isMax ? 'MAX' : `${cLvl.currentXp}/${cLvl.nextLevelCost}`}</span>
                            <span>·</span>
                            <span>Bond: {pBond.bondXp.toFixed(0)}/{bondCeiling}</span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 shrink-0">
                          {isCurrentInSlot ? 'Assigned' : 'Select'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Main 3 Party Slots View */
            <div className="space-y-3">
              <div className="space-y-2.5">
                {[0, 1, 2].map((slotIdx) => {
                  const petId = partySlots[slotIdx];
                  const pet = petId ? ownedPets.find((p) => p.id === petId) : null;
                  const allowance = BOND_DAILY_ALLOWANCE[slotIdx];
                  const used = usedArray[slotIdx] ?? 0;
                  const remaining = Math.max(0, allowance - used);
                  const isLead = slotIdx === 0;

                  const pBond = pet
                    ? companionBonds[pet.id] || { bondXp: 0, bondLevel: 1 }
                    : null;
                  const lvl = pBond ? getBondLevel(pBond.bondXp) : BOND_LEVELS[0];
                  const bondPct = pBond ? Math.min(100, (pBond.bondXp / 1000) * 100) : 0;
                  const cLvl = pet ? getCreatureLevelAndProgress(pet.creatureXp ?? 0) : null;
                  const evoStage = pet?.evolutionStage ?? 0;
                  const bondCeiling = cLvl ? getBondCeiling(cLvl.level, evoStage) : 600;
                  const isEvolvable = pet && pBond ? isPetEligibleToEvolve(pet, pBond.bondXp) : false;

                  return (
                    <div
                      key={slotIdx}
                      className={`p-3.5 rounded-2xl border transition-all ${
                        pet
                          ? isLead
                            ? 'bg-gradient-to-br from-amber-500/15 via-[#181426] to-purple-500/10 border-amber-400/50 shadow-md'
                            : 'bg-white/5 border-white/15'
                          : 'bg-white/[0.02] border-dashed border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                              isLead
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {isLead ? '★ Lead Slot (3D Companion)' : `Slot ${slotIdx + 1}`}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {isLead ? '1.5% max/day' : '0.75% max/day'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => setSelectingSlot(slotIdx)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            {pet ? 'Change' : '+ Assign'}
                          </button>
                          {!isLead && pet && (
                            <button
                              onClick={() => handleClearSlot(slotIdx)}
                              className="min-h-[32px] px-2 py-1 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-200 text-[11px] font-medium cursor-pointer transition-colors"
                              title="Clear slot"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {pet && pBond && cLvl ? (
                        <div
                          className="space-y-2 cursor-pointer"
                          onClick={() => setSelectingSlot(slotIdx)}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white">
                                {getPetDisplayName(pet)}
                              </span>
                              <span
                                style={{
                                  backgroundColor: `${ELEMENTS_BY_ID[pet.element].badgeHex}33`,
                                  color: ELEMENTS_BY_ID[pet.element].badgeHex,
                                }}
                                className="text-[10px] px-1.5 py-0.5 rounded font-bold border border-white/10"
                              >
                                {pet.element}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {pet.gender === 'male' ? '♂' : '♀'} · {pet.character}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-mono font-bold text-amber-300">
                                Lv.{cLvl.level}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                (Stage {evoStage})
                              </span>
                            </div>
                          </div>

                          {/* Creature XP Progress Bar */}
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-300">
                                Creature XP: <strong className="font-mono text-amber-200">{cLvl.isMax ? 'MAX' : `${cLvl.currentXp} / ${cLvl.nextLevelCost}`}</strong>
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                {cLvl.isMax ? 'Level 50 Cap' : `${cLvl.progressPct.toFixed(0)}%`}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden border border-white/10">
                              <div
                                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                                style={{ width: `${cLvl.progressPct}%` }}
                              />
                            </div>
                          </div>

                          {/* Bond XP Bar with Ceiling */}
                          <div className="space-y-1 pt-1 border-t border-white/5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-300">
                                Bond: <strong className="font-mono text-white">{pBond.bondXp.toFixed(1)}</strong> / {bondCeiling} XP <span className="text-[10px] text-slate-400">(Cap)</span>
                              </span>
                              <span className="text-amber-200 font-medium text-[10px]">
                                Rem today: <strong className="font-mono text-amber-300">{remaining.toFixed(1)}</strong> / {allowance.toFixed(1)} XP
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden border border-white/10">
                              <div
                                className="h-full bg-gradient-to-r from-amber-400 to-rose-400 transition-all duration-300"
                                style={{ width: `${Math.min(100, (pBond.bondXp / bondCeiling) * 100)}%` }}
                              />
                            </div>
                          </div>

                          {/* Evolution CTA button if eligible */}
                          {isEvolvable && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onTriggerEvolution?.(pet.id);
                              }}
                              className="w-full mt-2 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-slate-950 font-black text-xs shadow-md animate-pulse cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <span>✨ Ready to Evolve to Stage {evoStage + 1}!</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div
                          className="py-2 text-center cursor-pointer hover:bg-white/[0.02] rounded-xl"
                          onClick={() => setSelectingSlot(slotIdx)}
                        >
                          <div className="text-xs text-slate-400 italic">
                            Empty slot — tap to assign an owned pet
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Daily allowance: {allowance.toFixed(1)} XP · Resets in {countdownStr}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Active Perk Spotlight for Lead */}
              {leadPet && leadBond && (
                <div className="p-3 rounded-2xl bg-black/40 border border-white/10 text-xs text-slate-300 flex items-start gap-2.5">
                  <span className="text-base leading-none">✨</span>
                  <div className="min-w-0">
                    <div className="font-bold text-amber-200 text-[11px]">
                      Lead Companion Perk ({leadBondInfo.title}):
                    </div>
                    <div className="text-[11px] leading-relaxed text-slate-300">
                      {leadBondInfo.perkDescription}
                    </div>
                  </div>
                </div>
              )}

              {/* Interactive Care & Bond Actions across the Party */}
              <div className="p-3 rounded-2xl bg-[#181426] border border-amber-400/30 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-amber-200 uppercase tracking-wider">
                    Party Bonding Care
                  </span>
                  <span className="text-slate-400">
                    Resets at midnight UAE (in {countdownStr})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={onPetCompanion}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>💖 Pet & Brush (+2.5 Lead / +1.25 Party)</span>
                  </button>
                  <button
                    onClick={() => {
                      onPlayFetch();
                      onClose();
                    }}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>🎾 Play Fetch (+5 Lead / +2.5 Party)</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
          {onOpenRoster && (
            <button
              onClick={() => {
                onClose();
                onOpenRoster();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 font-semibold text-xs transition-colors cursor-pointer"
            >
              Open Nestclopedia
            </button>
          )}
          <button
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors cursor-pointer ml-auto"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
