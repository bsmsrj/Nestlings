import React, { useState, useEffect } from 'react';
import { OwnedPet, ELEMENTS_BY_ID, CHARACTERS_BY_ID } from '../core/rules';
import {
  SaveDataV2,
  recordBreedingInSave,
  removeEggFromNest,
  hatchEggInSlot,
  saveStore,
} from '../core/saveStore';
import {
  calculatePlayerLevel,
  calculatePlayerLevelFromXp,
  getTotalXpForLevel,
  getLevelCost,
  STARTING_UNLOCKED_NEST_SLOTS,
  TOTAL_DISPLAYED_NEST_SLOTS,
  NEST_SLOT_UNLOCK_THRESHOLDS,
  UNASSIGNED_DECISIONS_WAITING_ON_BASIM,
  NestSlot,
  HATCH_DURATION_SECONDS,
  BREEDING_DURATION_SECONDS,
  TOTAL_PAIRING_TO_HATCH_SECONDS,
  getEggStage,
  calculateEggTimeRemaining,
  calculateEggProgress,
} from '../core/genetics';

function formatSecondsRemaining(seconds: number): string {
  if (seconds <= 0) return 'Ready to Hatch!';
  const total = Math.ceil(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}h ${m.toString().padStart(2, '0')}m ${s.toString().padStart(2, '0')}s`;
  }
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

interface BreedingModalProps {
  saveData: SaveDataV2;
  onUpdateSave: (nextSave: SaveDataV2) => void;
  onClose: () => void;
  /** TEST ONLY (playtest): when true, eggs are treated as due immediately. Normal 2h provisional timing unchanged. */
  instantHatchTest?: boolean;
  onToggleInstantHatchTest?: (enabled: boolean) => void;
  /** TEST ONLY (dev mode): when true and dev mode is ON, breeding offspring heterochromia rate is 50% instead of 0.1%. */
  dualElement50Test?: boolean;
  onToggleDualElement50Test?: (enabled: boolean) => void;
}

export function BreedingModal({
  saveData,
  onUpdateSave,
  onClose,
  instantHatchTest = false,
  onToggleInstantHatchTest,
  dualElement50Test = false,
  onToggleDualElement50Test,
}: BreedingModalProps) {
  const [selectedSlotForPairing, setSelectedSlotForPairing] = useState<number | null>(null);
  const [selectedParent1Id, setSelectedParent1Id] = useState<string | null>(null);
  const [selectedParent2Id, setSelectedParent2Id] = useState<string | null>(null);
  const [pairError, setPairError] = useState<string | null>(null);
  const [showBasimDecisions, setShowBasimDecisions] = useState<boolean>(false);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(() => Date.now());
  const [hatchedBaby, setHatchedBaby] = useState<OwnedPet | null>(null);
  const [gatedMessage, setGatedMessage] = useState<string | null>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTimeMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const currentXp = saveData.xp || 0;
  const playerLevel = calculatePlayerLevelFromXp(currentXp);
  const currentLevelThreshold = getTotalXpForLevel(playerLevel);
  const currentLevelCost = getLevelCost(playerLevel);
  const xpIntoLevel = Math.max(0, currentXp - currentLevelThreshold);

  // Only Flickers are eligible for breeding in Milestone 2
  const ownedFlickers = saveData.ownedPets.filter((p) => p.species === 'flicker');

  // Currently incubating parent IDs (prevent pairing a Flicker that is already sitting on an egg)
  const currentlyNestingPetIds = new Set<string>();
  saveData.nestSlots.forEach((s) => {
    if (s.parentPetIds) {
      currentlyNestingPetIds.add(s.parentPetIds[0]);
      currentlyNestingPetIds.add(s.parentPetIds[1]);
    }
  });

  const handleStartPairing = (slotIndex: number) => {
    setSelectedSlotForPairing(slotIndex);
    setSelectedParent1Id(null);
    setSelectedParent2Id(null);
    setPairError(null);
  };

  const handleSelectFlicker = (petId: string) => {
    setPairError(null);
    if (currentlyNestingPetIds.has(petId)) {
      setPairError('This Flicker is currently nurturing an egg in another nest!');
      return;
    }

    if (selectedParent1Id === petId) {
      setSelectedParent1Id(null);
    } else if (selectedParent2Id === petId) {
      setSelectedParent2Id(null);
    } else if (!selectedParent1Id) {
      setSelectedParent1Id(petId);
    } else if (!selectedParent2Id) {
      setSelectedParent2Id(petId);
    } else {
      // Replace second selection
      setSelectedParent2Id(petId);
    }
  };

  const handleConfirmPairing = () => {
    if (selectedSlotForPairing === null) return;
    if (!selectedParent1Id || !selectedParent2Id) {
      setPairError('Please select two distinct Flickers to form a breeding pair.');
      return;
    }
    if (selectedParent1Id === selectedParent2Id) {
      setPairError('A pair requires two different Flickers.');
      return;
    }

    const p1 = ownedFlickers.find((p) => p.id === selectedParent1Id);
    const p2 = ownedFlickers.find((p) => p.id === selectedParent2Id);
    if (!p1 || !p2) {
      setPairError('One or both selected Flickers could not be found.');
      return;
    }

    if (p1.gender && p2.gender && p1.gender === p2.gender) {
      setPairError(
        `Breeding requires one male (♂) and one female (♀). Both selected are ${
          p1.gender === 'male' ? 'male (♂)' : 'female (♀)'
        }.`
      );
      return;
    }

    const nextSave = recordBreedingInSave(saveData, selectedSlotForPairing, p1, p2);
    onUpdateSave(nextSave);
    setSelectedSlotForPairing(null);
    setSelectedParent1Id(null);
    setSelectedParent2Id(null);
  };

  const isDevMode = saveStore.isDevMode();

  const handleSkipEggTimer = (slotIndex: number) => {
    const pastIso = new Date(Date.now() - (TOTAL_PAIRING_TO_HATCH_SECONDS + 60) * 1000).toISOString();
    const nextSlots = saveData.nestSlots.map((s, idx) => {
      if (idx !== slotIndex || !s.egg) return s;
      return {
        ...s,
        egg: {
          ...s.egg,
          conceivedAt: pastIso,
        },
      };
    });
    const nextSave: SaveDataV2 = {
      ...saveData,
      nestSlots: nextSlots,
      lastSavedAt: new Date().toISOString(),
    };
    onUpdateSave(nextSave);
  };

  const handleClearNest = (slotIndex: number) => {
    const nextSave = removeEggFromNest(saveData, slotIndex);
    onUpdateSave(nextSave);
  };

  const handleHatchEgg = (slotIndex: number) => {
    setGatedMessage(null);
    try {
      const result = hatchEggInSlot(saveData, slotIndex);
      onUpdateSave(result.nextSave);
      setHatchedBaby(result.baby);
    } catch (err: unknown) {
      setGatedMessage((err as Error).message);
    }
  };


  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="breeding-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl bg-[#14111F] border border-amber-200/25 shadow-2xl overflow-hidden text-amber-50">
        {/* Top Header Bar */}
        <div className="p-4 sm:p-6 border-b border-amber-200/15 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-amber-950/30 to-[#14111F]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-2xl" role="img" aria-label="Nest">🪺</span>
              <h2 id="breeding-modal-title" className="text-xl sm:text-2xl font-bold tracking-tight text-amber-200">
                Nests & Breeding
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40">
                Milestone 2
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              Pair your caught Flickers (1 male ♂ + 1 female ♀) in city nests to produce eggs.
            </p>
          </div>

          {/* Player Level Progression Pill */}
          <div className="flex items-center gap-3 bg-[#1C182B] border border-amber-400/30 rounded-2xl px-3.5 py-2">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center text-base shadow-md">
              {playerLevel}
            </div>
            <div className="text-left text-xs leading-tight">
              <div className="font-bold text-amber-300 uppercase tracking-wider text-[10px]">
                Player Level
              </div>
              <div className="text-slate-300 text-[11px] mt-0.5">
                <span className="text-white font-semibold">{xpIntoLevel}</span> / {currentLevelCost} XP{' '}
                <span className="text-slate-400">({currentXp} total)</span>
              </div>
            </div>
          </div>

          {/* Close Button */}
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
            title="Close Nests (Esc)"
          >
            ✕
          </button>
        </div>

        {/* Modal Body / Scrollable Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {(isDevMode || instantHatchTest) && (
            <div className="p-3 rounded-2xl bg-purple-950/40 border border-purple-400/30 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-purple-500/30 text-purple-200 font-bold text-[10px] border border-purple-400/40">
                  🛠️ DEV MODE
                </span>
                <span className="text-purple-100 font-medium">
                  Hatch Timing: {instantHatchTest ? 'Removed (0s Instant Hatch)' : 'Standard (4h Breeding + 2h Incubation)'}
                </span>
                {isDevMode && (
                  <span className="text-purple-200/90 font-medium">
                    · Dual Eyes: {dualElement50Test ? '50% Rate' : '0.1% Rate'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onToggleInstantHatchTest && (
                  <button
                    onClick={() => onToggleInstantHatchTest(!instantHatchTest)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      instantHatchTest
                        ? 'bg-sky-400 text-slate-950 shadow-sm'
                        : 'bg-purple-500/30 hover:bg-purple-500/50 text-purple-100 border border-purple-400/40'
                    }`}
                  >
                    {instantHatchTest ? '⚡ Instant Hatch: ON (Click to Restore Timers)' : '⚡ Remove Hatch Timing (Instant Hatch)'}
                  </button>
                )}
                {isDevMode && onToggleDualElement50Test && (
                  <button
                    onClick={() => onToggleDualElement50Test(!dualElement50Test)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      dualElement50Test
                        ? 'bg-emerald-400 text-slate-950 shadow-sm'
                        : 'bg-purple-500/30 hover:bg-purple-500/50 text-purple-100 border border-purple-400/40'
                    }`}
                  >
                    {dualElement50Test ? '🧪 Dual-element rate: 50% (ON)' : 'Dual-element rate: 50%'}
                  </button>
                )}
              </div>
            </div>
          )}
          {gatedMessage && (
            <div className="p-3.5 rounded-2xl bg-amber-950/90 border border-amber-400/80 text-xs text-amber-200 flex items-start justify-between gap-3 shadow-lg animate-in fade-in">
              <div className="flex items-start gap-2.5">
                <span className="text-base leading-none">⚠️</span>
                <div>
                  <div className="font-bold text-amber-100">Hatch Gated · Waiting on Basim</div>
                  <div className="mt-1 leading-relaxed text-amber-200/90">{gatedMessage}</div>
                </div>
              </div>
              <button
                onClick={() => setGatedMessage(null)}
                className="text-amber-300 hover:text-white px-2 py-0.5 rounded text-xs shrink-0"
              >
                ✕
              </button>
            </div>
          )}

          {/* PAIRING SELECTION OVERLAY (when user clicks 'Pair Flickers' on an empty slot) */}
          {selectedSlotForPairing !== null ? (
            <div className="rounded-2xl bg-[#1B1629] border border-amber-400/40 p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-amber-200">
                    Select Two Flickers for Nest {selectedSlotForPairing + 1}
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Choose 2 distinct Flickers from your collection. Same-species breeding only.
                  </p>
                </div>
                <button
                  onClick={() => setSelectedSlotForPairing(null)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-white/10 hover:bg-white/20 text-slate-300"
                >
                  Cancel
                </button>
              </div>

              {pairError && (
                <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-400/60 text-xs text-rose-200">
                  ⚠️ {pairError}
                </div>
              )}

              {/* Selection Summary Pill */}
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-[#14111F] border border-white/10 text-xs">
                <div className="font-semibold text-amber-300">Selected Pair:</div>
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-lg font-mono font-medium ${selectedParent1Id ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40' : 'bg-white/5 text-slate-400'}`}>
                    Parent 1: {(() => {
                      const p = ownedFlickers.find((f) => f.id === selectedParent1Id);
                      if (!p) return 'None';
                      const genderTag = p.gender === 'female' ? ' ♀' : p.gender === 'male' ? ' ♂' : '';
                      const elTag = p.isHeterochromic && p.element2 ? `${p.element}/${p.element2}` : p.element;
                      return `${elTag}${genderTag}`;
                    })()}
                  </span>
                  <span className="text-slate-500">+</span>
                  <span className={`px-2.5 py-1 rounded-lg font-mono font-medium ${selectedParent2Id ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40' : 'bg-white/5 text-slate-400'}`}>
                    Parent 2: {(() => {
                      const p = ownedFlickers.find((f) => f.id === selectedParent2Id);
                      if (!p) return 'None';
                      const genderTag = p.gender === 'female' ? ' ♀' : p.gender === 'male' ? ' ♂' : '';
                      const elTag = p.isHeterochromic && p.element2 ? `${p.element}/${p.element2}` : p.element;
                      return `${elTag}${genderTag}`;
                    })()}
                  </span>
                </div>

                <button
                  onClick={handleConfirmPairing}
                  disabled={!selectedParent1Id || !selectedParent2Id}
                  className={`ml-auto px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md ${
                    selectedParent1Id && selectedParent2Id
                      ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer active:scale-95'
                      : 'bg-white/10 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Place in Nest
                </button>
              </div>

              {/* Flickers Grid */}
              {ownedFlickers.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">
                  You have not caught any Flickers yet. Explore the city block and sneak near a rooftop Flicker to catch one!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-72 overflow-y-auto pr-1">
                  {ownedFlickers.map((pet) => {
                    const isParent1 = selectedParent1Id === pet.id;
                    const isParent2 = selectedParent2Id === pet.id;
                    const isSelected = isParent1 || isParent2;
                    const isBusy = currentlyNestingPetIds.has(pet.id);
                    const elCfg = ELEMENTS_BY_ID[pet.element];
                    const elCfg2 = pet.element2 ? ELEMENTS_BY_ID[pet.element2] : null;

                    return (
                      <button
                        key={pet.id}
                        onClick={() => handleSelectFlicker(pet.id)}
                        disabled={isBusy}
                        className={`text-left p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                          isBusy
                            ? 'bg-white/5 border-white/5 opacity-50 cursor-not-allowed'
                            : isSelected
                            ? 'bg-amber-500/20 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)] ring-1 ring-amber-400'
                            : 'bg-[#14111F]/90 border-white/10 hover:border-amber-400/50 hover:bg-[#201B30]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="font-bold text-xs text-amber-100 flex items-center gap-1.5 flex-wrap">
                            <span>Flicker</span>
                            {pet.gender && (
                              <span
                                className={`text-[11px] font-extrabold px-1.5 py-0.2 rounded border ${
                                  pet.gender === 'female'
                                    ? 'bg-pink-500/20 text-pink-300 border-pink-400/40'
                                    : 'bg-blue-500/20 text-blue-300 border-blue-400/40'
                                }`}
                                title={pet.gender === 'female' ? 'Female' : 'Male'}
                              >
                                {pet.gender === 'female' ? '♀' : '♂'}
                              </span>
                            )}
                            {pet.variant === 'Royal' && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded font-extrabold bg-amber-400 text-slate-950">
                                ★ ROYAL
                              </span>
                            )}
                            {pet.isHeterochromic && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded font-extrabold bg-purple-500/30 text-purple-200 border border-purple-400/50">
                                ✦ DUAL
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              style={{ backgroundColor: `${elCfg.badgeHex}25`, color: elCfg.badgeHex }}
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-white/10"
                            >
                              {pet.element}
                            </span>
                            {elCfg2 && (
                              <span
                                style={{ backgroundColor: `${elCfg2.badgeHex}25`, color: elCfg2.badgeHex }}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-white/10"
                              >
                                {elCfg2.id}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-[11px] text-slate-300 space-y-0.5">
                          {pet.isHeterochromic && pet.eyeColour2 ? (
                            <div>
                              Eyes: <span className="text-amber-200 capitalize">{pet.eyeColour.replace('_', ' ')}</span> / <span className="text-purple-300 capitalize">{pet.eyeColour2.replace('_', ' ')}</span>
                            </div>
                          ) : (
                            <div>Eye: <span className="text-amber-200 capitalize">{pet.eyeColour.replace('_', ' ')}</span></div>
                          )}
                          <div>Nature: <span className="text-slate-200">{pet.character}</span></div>
                          {isBusy && <div className="text-amber-400 text-[10px] font-medium">Currently in nest</div>}
                        </div>

                        <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400 border-t border-white/5 pt-1.5">
                          <span>
                            {pet.gender === 'female' ? '♀ Female' : pet.gender === 'male' ? '♂ Male' : ''}
                            {pet.gender ? ' · ' : ''}
                            {pet.origin === 'bred' ? 'Bred' : `${pet.catchQuality || 'Good'} Catch`}
                          </span>
                          <span className="font-semibold text-amber-300">
                            {isParent1 ? 'Parent 1' : isParent2 ? 'Parent 2' : 'Click to Pick'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* NEST SLOTS GRID (4 Total: 2 Unlocked Starting, 2 Level-Gated) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {saveData.nestSlots.map((slot, index) => {
              const isStartingSlot = index < STARTING_UNLOCKED_NEST_SLOTS;
              const isUnlocked = slot.unlocked;

              // 1. LOCKED SLOT (Slots 3 & 4)
              if (!isUnlocked) {
                return (
                  <div
                    key={index}
                    className="relative rounded-2xl border-2 border-dashed border-white/15 bg-white/[0.02] p-5 flex flex-col items-center justify-center text-center min-h-[220px]"
                  >
                    <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-2xl text-slate-500 mb-2">
                      🔒
                    </div>
                    <div className="font-bold text-slate-400 text-sm">
                      Nest Slot {index + 1}
                    </div>
                    <div className="inline-block mt-2 px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 border border-amber-400/30 text-amber-300">
                      Unlocks at Level {NEST_SLOT_UNLOCK_THRESHOLDS[index + 1] ?? '?'}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-2 max-w-xs leading-relaxed">
                      Reach player level {NEST_SLOT_UNLOCK_THRESHOLDS[index + 1] ?? '?'} to unlock this nest slot.
                    </p>
                  </div>
                );
              }

              // 2. UNLOCKED SLOT WITH EGG
              if (slot.egg) {
                const conceivedDate = new Date(slot.egg.conceivedAt);
                const dateStr = !isNaN(conceivedDate.getTime())
                  ? conceivedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : 'Recent';

                const stage = instantHatchTest ? 'ready' as const : getEggStage(slot.egg.conceivedAt, currentTimeMs);
                const isDue = stage === 'ready';
                const stageRemainingSec = stage === 'breeding'
                  ? calculateEggTimeRemaining(slot.egg.conceivedAt, BREEDING_DURATION_SECONDS, currentTimeMs)
                  : calculateEggTimeRemaining(slot.egg.conceivedAt, TOTAL_PAIRING_TO_HATCH_SECONDS, currentTimeMs);
                const progress = instantHatchTest
                  ? 1
                  : stage === 'breeding'
                    ? calculateEggProgress(slot.egg.conceivedAt, BREEDING_DURATION_SECONDS, currentTimeMs)
                    : Math.min(1, Math.max(0, 1 - stageRemainingSec / HATCH_DURATION_SECONDS));
                const laidDate = new Date(conceivedDate.getTime() + BREEDING_DURATION_SECONDS * 1000);
                const laidStr = !isNaN(laidDate.getTime())
                  ? laidDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : 'Soon';

                const p1 = saveData.ownedPets.find((p) => p.id === slot.egg?.parent1Id);
                const p2 = saveData.ownedPets.find((p) => p.id === slot.egg?.parent2Id);
                const isDualParentEgg = Boolean(p1?.isHeterochromic || p2?.isHeterochromic);

                return (
                  <div
                    key={index}
                    className="rounded-2xl border border-amber-400/40 bg-gradient-to-b from-[#1F1932] to-[#14111F] p-5 flex flex-col justify-between shadow-lg min-h-[240px]"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">🪺</span>
                        <span className="font-bold text-amber-200 text-sm">Nest Slot {index + 1}</span>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        isDue
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                          : 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                      }`}>
                        {isDue ? 'Ready to Hatch' : stage === 'breeding' ? 'Breeding' : 'Egg Incubating'}
                      </span>
                    </div>

                    {/* Visually Identical Egg Display */}
                    <div className="my-4 flex items-center gap-4">
                      {/* Stylised identical egg graphic: uniform warm cream pearlescent, NO eye colour or element hint */}
                      {stage === 'breeding' ? (
                        <div className="relative w-16 h-20 rounded-2xl bg-gradient-to-tr from-[#2A1B3D] via-[#3A2549] to-[#2A1B3D] border-2 border-purple-300/50 shadow-[0_0_20px_rgba(192,132,252,0.25)] flex flex-col items-center justify-center shrink-0">
                          <span className="text-2xl">💞</span>
                          <span className="text-[8px] text-purple-200/80 font-bold mt-1 tracking-wider">BREEDING</span>
                        </div>
                      ) : (
                        <div className="relative w-16 h-20 rounded-[50%_50%_45%_45%_/_60%_60%_40%_40%] bg-gradient-to-tr from-[#E6D7BD] via-[#FFF8EE] to-[#E8DCB5] border-2 border-amber-200/80 shadow-[0_0_20px_rgba(253,230,138,0.35)] flex items-center justify-center shrink-0">
                          <div className="absolute top-2 right-3 w-3 h-5 rounded-full bg-white/70 blur-[1px] rotate-12" />
                          <span className="text-xs text-amber-900/60 font-black">✦</span>
                        </div>
                      )}

                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-amber-100 text-sm">{stage === 'breeding' ? 'Breeding Pair' : 'Flicker Egg'}</span>
                          <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${
                            isDue
                              ? 'bg-emerald-400 text-slate-950 shadow-sm animate-pulse'
                              : 'bg-amber-400/20 text-amber-200 border border-amber-400/30'
                          }`}>
                            {instantHatchTest ? 'TEST: instant' : formatSecondsRemaining(stageRemainingSec)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {stage === 'breeding' ? 'Paired' : 'Egg laid'}: <span className="text-amber-200 font-mono">{stage === 'breeding' ? dateStr : laidStr}</span>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden border border-white/5">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isDue ? 'bg-gradient-to-r from-emerald-400 to-amber-300' : 'bg-gradient-to-r from-amber-500 to-amber-300'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(3, Math.round(progress * 100)))}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>Progress: {Math.round(progress * 100)}%</span>
                          <span>{isDue ? (instantHatchTest ? 'TEST: instant hatch' : 'Hatch ready!') : stage === 'breeding' ? '4h breeding → then 2h incubation' : '2h incubation stage'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleClearNest(index)}
                          className="px-2.5 py-1 rounded-lg text-[10px] text-rose-300 hover:text-rose-100 hover:bg-rose-950/60 border border-rose-500/30 transition-colors"
                          title={stage === 'breeding' ? 'Cancel breeding to free up the nest' : 'Remove egg to free up the nest'}
                        >
                          {stage === 'breeding' ? 'Cancel Pairing' : 'Remove Egg'}
                        </button>
                        {!isDue && isDevMode && (
                          <button
                            onClick={() => handleSkipEggTimer(index)}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-sky-300 hover:text-sky-100 bg-sky-950/50 hover:bg-sky-900/60 border border-sky-500/40 transition-colors cursor-pointer"
                            title="Dev Mode: Remove all remaining time so this egg is ready to hatch"
                          >
                            ⚡ Skip Timer
                          </button>
                        )}
                      </div>

                      {isDue && (
                        <button
                          onClick={() => handleHatchEgg(index)}
                          className="px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 hover:from-amber-300 hover:to-amber-200 text-slate-950 shadow-lg shadow-amber-500/30 transition-transform active:scale-95 flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="text-base">🐣</span>
                          <span>Hatch Flicker!</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              // 3. UNLOCKED EMPTY SLOT
              return (
                <div
                  key={index}
                  className="rounded-2xl border border-white/15 bg-[#181426] p-5 flex flex-col justify-between min-h-[220px] hover:border-amber-400/30 transition-colors"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🪺</span>
                      <span className="font-bold text-amber-100 text-sm">Nest Slot {index + 1}</span>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      Empty & Ready
                    </span>
                  </div>

                  <div className="my-auto py-4 text-center">
                    <p className="text-xs text-slate-300 max-w-xs mx-auto leading-relaxed">
                      Place two caught Flickers in this nest to start incubating an egg.
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex justify-end">
                    <button
                      onClick={() => handleStartPairing(index)}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-md transition-transform active:scale-95 flex items-center justify-center gap-1.5"
                    >
                      <span>Pair Flickers</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Collapsible Design Decisions Waiting on Basim Audit Drawer */}
          <div className="rounded-2xl border border-amber-300/20 bg-[#161224] p-4 text-xs">
            <button
              onClick={() => setShowBasimDecisions((prev) => !prev)}
              className="w-full flex items-center justify-between text-left font-bold text-amber-300 hover:text-amber-200 transition-colors"
            >
              <div className="flex items-center gap-2">
                <span>📋</span>
                <span>Open Design Decisions Waiting on Basim ({UNASSIGNED_DECISIONS_WAITING_ON_BASIM.length})</span>
              </div>
              <span className="text-slate-400 text-xs">
                {showBasimDecisions ? '▲ Hide' : '▼ View Details'}
              </span>
            </button>

            {showBasimDecisions && (
              <div className="mt-3 space-y-2.5 pt-3 border-t border-white/10">
                {UNASSIGNED_DECISIONS_WAITING_ON_BASIM.map((d) => (
                  <div key={d.id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-200">{d.title}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">
                        {d.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">{d.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-amber-200/15 bg-[#110E1C] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-400 text-[11px]">
            Walkable nests located in the Park Corner. Press <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-amber-200">E</kbd> near a nest in the world to open this menu.
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs transition-colors"
          >
            Close
          </button>
        </div>
      </div>

      {/* Hatched Baby Reveal Modal */}
      {hatchedBaby && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in"
        >
          <div className="relative w-full max-w-md bg-[#161224] border-2 border-amber-400 rounded-3xl p-6 shadow-2xl text-amber-50 space-y-5 animate-in zoom-in-95">
            <div className="text-center space-y-1">
              <span className="text-4xl inline-block animate-bounce">🐣</span>
              <h3 className="text-2xl font-black text-amber-300 font-['Fredoka']">
                A Baby Flicker Hatched!
              </h3>
              <p className="text-xs text-slate-300">
                Successfully bred and joined your roster!
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#0F0C18] border border-amber-400/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-white flex items-center gap-1.5">
                  <span>{hatchedBaby.variant === 'Royal' ? '★ Royal Flicker' : 'Flicker'}</span>
                  {hatchedBaby.variant === 'Royal' && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded font-extrabold bg-amber-400 text-slate-950">
                      ★ ROYAL (+5% ALL STATS)
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    style={{
                      backgroundColor: `${ELEMENTS_BY_ID[hatchedBaby.element].badgeHex}25`,
                      color: ELEMENTS_BY_ID[hatchedBaby.element].badgeHex,
                    }}
                    className="text-xs font-bold px-2.5 py-0.5 rounded-full border border-white/10"
                  >
                    {hatchedBaby.element}
                  </span>
                  {hatchedBaby.element2 && (
                    <span
                      style={{
                        backgroundColor: `${ELEMENTS_BY_ID[hatchedBaby.element2].badgeHex}25`,
                        color: ELEMENTS_BY_ID[hatchedBaby.element2].badgeHex,
                      }}
                      className="text-xs font-bold px-2.5 py-0.5 rounded-full border border-white/10"
                    >
                      {hatchedBaby.element2}
                    </span>
                  )}
                </div>
              </div>

              {hatchedBaby.isHeterochromic && (
                <div className="px-2.5 py-1.5 rounded-lg bg-purple-500/20 border border-purple-400/50 text-[11px] font-bold text-purple-200 text-center">
                  ✦ {isDevMode && dualElement50Test ? 'DEV 50% HETEROCHROMIA TEST · DUAL ELEMENT' : 'RARE HETEROCHROMIA (0.1% CHANCE) · DUAL ELEMENT'}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-white/10">
                <div>
                  <span className="text-slate-400 text-[11px] block">Primary (Left) Eye:</span>
                  <span className="capitalize font-semibold text-amber-200">
                    {hatchedBaby.eyeColour.replace('_', ' ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block">Secondary (Right) Eye:</span>
                  <span className="capitalize font-semibold text-purple-200">
                    {(hatchedBaby.eyeColour2 || hatchedBaby.eyeColour).replace('_', ' ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block">Gender:</span>
                  <span className={`font-semibold ${hatchedBaby.gender === 'female' ? 'text-pink-300' : 'text-blue-300'}`}>
                    {hatchedBaby.gender === 'female' ? '♀ Female' : '♂ Male'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block">Nature / Character:</span>
                  <span className="font-semibold text-emerald-300">
                    {hatchedBaby.character} ({CHARACTERS_BY_ID[hatchedBaby.character]?.summary})
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block">Origin:</span>
                  <span className="font-semibold text-amber-300">
                    Bred (Nest Egg)
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={() => setHatchedBaby(null)}
                className="w-full py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-lg transition-transform active:scale-95 cursor-pointer"
              >
                Welcome to Roster!
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
