import React, { useState, useEffect } from 'react';
import { CloseIcon } from './Icons';
import { SaveDataV2 } from '../core/saveStore';
import { OwnedPet, ELEMENTS_BY_ID, getCreatureLevelAndProgress, refreshTrainingAllowance } from '../core/rules';
import { Pet3DPreview } from './Pet3DPreview';
import { StrikeTraining } from './StrikeTraining';
import { ObstacleGauntlet } from './ObstacleGauntlet';

export interface TrainingModalProps {
  isOpen: boolean;
  onClose: () => void;
  saveData: SaveDataV2;
  onUpdateSave?: (nextSave: SaveDataV2) => void;
}

type TrainingStep = 'choose_pet' | 'choose_game' | 'play_game';
type GameChoice = 'strike_training' | 'obstacle_gauntlet';

export const TrainingModal: React.FC<TrainingModalProps> = ({
  isOpen,
  onClose,
  saveData,
  onUpdateSave,
}) => {
  const [step, setStep] = useState<TrainingStep>('choose_pet');
  const [selectedPetId, setSelectedPetId] = useState<string | null>(null);
  const [selectedGame, setSelectedGame] = useState<GameChoice>('strike_training');
  const [gameSessionKey, setGameSessionKey] = useState<number>(0);

  const ownedPets = saveData.ownedPets || [];
  const partySlots = saveData.partySlots || [saveData.activeCompanionId ?? null, null, null];

  // Auto-select party lead or first pet when modal opens if none selected
  useEffect(() => {
    if (isOpen && !selectedPetId) {
      const initialId = partySlots[0] || saveData.activeCompanionId || ownedPets[0]?.id || null;
      setSelectedPetId(initialId);
      setStep('choose_pet');
    }
  }, [isOpen]);

  // Escape key closes modal and returns to the map
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Sort owned pets: party-slotted pets first (Lead, Slot 2, Slot 3), then the rest
  const sortedPets: OwnedPet[] = [...ownedPets].sort((a, b) => {
    const slotA = partySlots.indexOf(a.id);
    const slotB = partySlots.indexOf(b.id);
    const isPartyA = slotA !== -1;
    const isPartyB = slotB !== -1;

    if (isPartyA && !isPartyB) return -1;
    if (!isPartyA && isPartyB) return 1;
    if (isPartyA && isPartyB) return slotA - slotB;
    return 0;
  });

  const chosenPet = ownedPets.find((p) => p.id === selectedPetId) || sortedPets[0] || null;

  const handleStartGame = () => {
    if (selectedGame === 'strike_training' || selectedGame === 'obstacle_gauntlet') {
      setGameSessionKey((k) => k + 1);
      setStep('play_game');
    }
  };

  const handlePlayAgain = () => {
    setGameSessionKey((k) => k + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="NestGym Training"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-150 pointer-events-auto select-none"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-[#14111F] border border-amber-400/40 rounded-3xl p-3.5 sm:p-6 shadow-2xl overflow-hidden flex flex-col max-h-[100dvh] sm:max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 text-lg">
              {step === 'play_game' && selectedGame === 'obstacle_gauntlet' ? '🏃' : '🎯'}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-amber-100 leading-tight">
                NestGym
              </h2>
              <span className="text-[11px] text-amber-300/80">
                {step === 'choose_pet'
                  ? 'Step 1: Choose a Pet to Train'
                  : step === 'choose_game'
                  ? 'Step 2: Choose Training Game'
                  : selectedGame === 'obstacle_gauntlet'
                  ? 'Obstacle Gauntlet · Platform Course Mini-game'
                  : 'Strike Training · Attack Mini-game'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {step !== 'choose_pet' && (
              <button
                onClick={() => setStep(step === 'play_game' ? 'choose_game' : 'choose_pet')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Back
              </button>
            )}
            <button
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
              aria-label="Close gym modal"
              title="Close (Esc)"
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto pr-1 py-2 sm:py-4 flex flex-col">
          {/* STEP 1: CHOOSE A PET */}
          {step === 'choose_pet' && (
            <div className="space-y-4">
              <div className="text-xs text-slate-300 leading-relaxed">
                Select an owned Nestling from your party or roster to enter the gym:
              </div>

              {sortedPets.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white/5 border border-white/10 text-center text-xs text-slate-400 italic">
                  No Nestlings caught yet! Catch wild pets in the city to begin training.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[52vh] overflow-y-auto pr-1">
                  {sortedPets.map((pet) => {
                    const isSelected = pet.id === selectedPetId;
                    const slotIndex = partySlots.indexOf(pet.id);
                    const isParty = slotIndex !== -1;
                    const elCfg = ELEMENTS_BY_ID[pet.element];
                    const elCfg2 = pet.element2 ? ELEMENTS_BY_ID[pet.element2] : null;

                    return (
                      <button
                        key={pet.id}
                        onClick={() => setSelectedPetId(pet.id)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-amber-400/20 border-amber-400 ring-2 ring-amber-400/60 shadow-md'
                            : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                      >
                        {/* Pet Mini 3D Avatar */}
                        <div className="w-14 h-14 rounded-xl overflow-hidden border border-white/15 bg-black/40 shrink-0">
                          <Pet3DPreview
                            species={pet.species}
                            eyeColour={pet.eyeColour}
                            eyeColour2={pet.eyeColour2}
                            variant={pet.variant}
                            className="w-full h-full"
                          />
                        </div>

                        {/* Pet Details */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-white truncate">
                              {pet.variant === 'Royal' ? '★ Royal ' : ''}{pet.species ? pet.species.charAt(0).toUpperCase() + pet.species.slice(1) : 'Flicker'}
                            </span>
                            <span
                              style={{ backgroundColor: `${elCfg.badgeHex}25`, color: elCfg.badgeHex }}
                              className="text-[10px] px-1.5 py-0.2 rounded font-bold border border-white/10"
                            >
                              {pet.element}
                            </span>
                            {elCfg2 && (
                              <span
                                style={{ backgroundColor: `${elCfg2.badgeHex}25`, color: elCfg2.badgeHex }}
                                className="text-[10px] px-1.5 py-0.2 rounded font-bold border border-white/10"
                              >
                                {elCfg2.id}
                              </span>
                            )}
                            <span className="text-[10px] text-amber-300 font-mono font-bold">
                              Lv.{getCreatureLevelAndProgress(pet.creatureXp ?? 0).level}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              (Stg {pet.evolutionStage ?? 0})
                            </span>
                            <span className="text-[10px] text-sky-300 font-mono">
                              · {refreshTrainingAllowance(saveData, pet.id).remaining}{(pet.evolutionStage ?? 0) >= 3 ? " bank (200/pt post-final)" : " XP allowance"}
                            </span>
                          </div>

                          <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                            <span>{pet.gender === 'male' ? '♂' : '♀'}</span>
                            <span>·</span>
                            <span>{pet.character}</span>
                            {isParty && (
                              <>
                                <span>·</span>
                                <span className="text-amber-300 font-bold">
                                  {slotIndex === 0 ? 'Lead' : `Party #${slotIndex + 1}`}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Radio selection indicator */}
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-amber-400 bg-amber-400 text-slate-950 font-bold text-xs'
                              : 'border-white/30 bg-transparent'
                          }`}
                        >
                          {isSelected && '✓'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* STEP 2: CHOOSE A GAME */}
          {step === 'choose_game' && chosenPet && (
            <div className="space-y-4">
              {/* Selected Pet Header Card */}
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden border border-amber-400/30 bg-black/40 shrink-0">
                    <Pet3DPreview
                      species={chosenPet.species}
                      eyeColour={chosenPet.eyeColour}
                      eyeColour2={chosenPet.eyeColour2}
                      variant={chosenPet.variant}
                      className="w-full h-full"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span>Trainee: {chosenPet.variant === 'Royal' ? '★ Royal ' : ''}{chosenPet.species ? chosenPet.species.charAt(0).toUpperCase() + chosenPet.species.slice(1) : 'Flicker'}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-amber-400/20 text-amber-300 font-bold">
                        {chosenPet.element}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {chosenPet.character} nature · Ready for training
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setStep('choose_pet')}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs text-amber-200 font-semibold cursor-pointer"
                >
                  Change
                </button>
              </div>

              {/* Game Options */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                  Available Training Disciplines
                </h3>

                {/* Entry 1: Strike Training (Playable Attack Game) */}
                <button
                  onClick={() => setSelectedGame('strike_training')}
                  className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    selectedGame === 'strike_training'
                      ? 'bg-gradient-to-r from-amber-500/20 via-[#1F1930] to-purple-500/15 border-amber-400 ring-2 ring-amber-400/50 shadow-md'
                      : 'bg-white/5 hover:bg-white/10 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className="text-3xl p-2.5 rounded-2xl bg-amber-400/15 border border-amber-400/30">
                      🎯
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Strike Training</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          Playable
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 mt-1">
                        Clockwork dummy combat! Strike high, mid, low to smash flying seed pods & catch bonus stars. Trains Attack.
                      </div>
                    </div>
                  </div>

                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selectedGame === 'strike_training'
                        ? 'border-amber-400 bg-amber-400 text-slate-950 font-bold text-xs'
                        : 'border-white/30'
                    }`}
                  >
                    {selectedGame === 'strike_training' && '✓'}
                  </div>
                </button>

                {/* Entry 2: Obstacle Gauntlet (Playable) */}
                <button
                  onClick={() => setSelectedGame('obstacle_gauntlet')}
                  className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    selectedGame === 'obstacle_gauntlet'
                      ? 'bg-gradient-to-r from-amber-500/20 via-[#1F1930] to-purple-500/15 border-amber-400 ring-2 ring-amber-400/50 shadow-md'
                      : 'bg-white/5 hover:bg-white/10 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className="text-3xl p-2.5 rounded-2xl bg-amber-400/15 border border-amber-400/30">
                      🏃
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Obstacle Gauntlet</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          Playable
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        High-speed obstacle course mini-game. Trains Speed, Defense & Element Resist later.
                      </div>
                    </div>
                  </div>

                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selectedGame === 'obstacle_gauntlet'
                        ? 'border-amber-400 bg-amber-400 text-slate-950 font-bold text-xs'
                        : 'border-white/30'
                    }`}
                  >
                    {selectedGame === 'obstacle_gauntlet' && '✓'}
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: PLAYING MINI-GAME */}
          {step === 'play_game' && chosenPet && (
            selectedGame === 'obstacle_gauntlet' ? (
              <ObstacleGauntlet
                key={gameSessionKey}
                pet={chosenPet}
                saveData={saveData}
                onUpdateSave={onUpdateSave}
                onPlayAgain={handlePlayAgain}
                onChangePet={() => setStep('choose_pet')}
                onLeaveGym={onClose}
              />
            ) : (
              <StrikeTraining
                key={gameSessionKey}
                pet={chosenPet}
                saveData={saveData}
                onUpdateSave={onUpdateSave}
                onPlayAgain={handlePlayAgain}
                onChangePet={() => setStep('choose_pet')}
                onLeaveGym={onClose}
              />
            )
          )}
        </div>

        {/* Modal Footer (for Step 1 & Step 2) */}
        {step !== 'play_game' && (
          <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
            <button
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
            >
              Close
            </button>

            {step === 'choose_pet' && (
              <button
                disabled={!selectedPetId}
                onClick={() => setStep('choose_game')}
                className={`min-h-[44px] px-6 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                  selectedPetId
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md active:scale-95'
                    : 'bg-white/10 text-slate-500 cursor-not-allowed'
                }`}
              >
                Next: Choose Game →
              </button>
            )}

            {step === 'choose_game' && (
              <button
                onClick={handleStartGame}
                className="min-h-[44px] px-6 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer flex items-center gap-2"
              >
                <span>🥊 Start Training</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
