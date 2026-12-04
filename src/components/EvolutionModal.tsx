import React, { useState, useEffect, useCallback } from 'react';
import { OwnedPet, ELEMENTS_BY_ID, getCreatureLevelAndProgress, getNextEvolutionTargetStage } from '../core/rules';
import { Pet3DPreview } from './Pet3DPreview';
import { CloseIcon } from './Icons';

export interface EvolutionModalProps {
  isOpen: boolean;
  pet: OwnedPet | null;
  bondXp?: number;
  onEvolve: (petId: string) => void;
  onDecline: (petId: string) => void;
  onClose: () => void;
}

export const EvolutionModal: React.FC<EvolutionModalProps> = ({
  isOpen,
  pet,
  bondXp = 0,
  onEvolve,
  onDecline,
  onClose,
}) => {
  const [celebrating, setCelebrating] = useState<boolean>(false);
  const [evolvedStage, setEvolvedStage] = useState<number | null>(null);

  // Reliable dismissal helper: clears local celebration state, handles decline if in offer mode, and closes
  const handleDismiss = useCallback(() => {
    if (!celebrating && pet) {
      onDecline(pet.id);
    }
    setCelebrating(false);
    setEvolvedStage(null);
    onClose();
  }, [celebrating, pet, onDecline, onClose]);

  // Reset local state when modal closes or unmounts
  useEffect(() => {
    if (!isOpen) {
      setCelebrating(false);
      setEvolvedStage(null);
    }
  }, [isOpen]);

  // Global Escape key listener to reliably dismiss modal from either offer or celebration view
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, handleDismiss]);

  if (!isOpen || !pet) return null;

  const currentStage = pet.evolutionStage ?? 0;
  const targetStage = getNextEvolutionTargetStage(pet) ?? (currentStage + 1);
  const cLvlInfo = getCreatureLevelAndProgress(pet.creatureXp ?? 0);
  const elCfg = ELEMENTS_BY_ID[pet.element];

  const handleEvolveClick = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [440, 554.37, 659.25, 880];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.1);
          gain.gain.setValueAtTime(0.2, now + idx * 0.1);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.1);
          osc.stop(now + idx * 0.1 + 0.4);
        });
      }
    } catch {
      // Audio autoplay policy fallback
    }

    setCelebrating(true);
    setEvolvedStage(targetStage);
    onEvolve(pet.id);
  };

  const stageDescriptions: Record<number, { title: string; perk: string }> = {
    1: {
      title: 'First Evolution · Stage 1',
      perk: 'A milestone moment celebrating your bond. Evolution is optional and can be done anytime from the Party Menu.',
    },
    2: {
      title: 'Second Evolution · Stage 2',
      perk: 'Another milestone in your journey together. Evolution is optional and can be done anytime from the Party Menu.',
    },
    3: {
      title: 'Apex Evolution · Stage 3',
      perk: 'The culmination of your journey at Level 50 with a full bond. A truly special moment.',
    },
  };

  const targetStageInfo = stageDescriptions[targetStage] || {
    title: `Stage ${targetStage} Evolution`,
    perk: 'A milestone moment celebrating your bond. Evolution is optional and can be done anytime from the Party Menu.',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Evolution Opportunity"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 pointer-events-auto select-none"
      onClick={handleDismiss}
    >
      <div
        className="relative w-full max-w-md bg-[#14111F] border border-amber-400/50 rounded-3xl p-5 sm:p-6 shadow-2xl overflow-hidden flex flex-col text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Background Radial Glow */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-amber-500/20 via-transparent to-transparent pointer-events-none" />

        {/* Close button (top right) - visible in both offer and celebration view for reliable dismissal */}
        <button
          onClick={handleDismiss}
          className="absolute top-4 right-4 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer z-10"
          aria-label="Close"
        >
          <CloseIcon className="w-5 h-5" />
        </button>

        {!celebrating ? (
          <>
            {/* Modal Header */}
            <div className="mb-2">
              <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 uppercase tracking-widest inline-block mb-1">
                ✨ Ready to Evolve!
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-amber-100 font-['Fredoka']">
                Evolution Available
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                {pet.variant === 'Royal' ? '★ Royal ' : ''}
                {pet.species.toUpperCase()} has reached a major milestone!
              </p>
            </div>

            {/* 3D Pet Showcase (Keeps base-form appearance: approved evolved art does not exist yet) */}
            <div className="relative my-3 p-3 rounded-2xl bg-black/40 border border-white/10 flex flex-col items-center">
              <div className="w-36 h-36 relative flex items-center justify-center">
                {/* Note: Keeps base-form appearance: approved evolved art does not exist yet */}
                <Pet3DPreview
                  species={pet.species}
                  eyeColour={pet.eyeColour}
                  eyeColour2={pet.eyeColour2}
                  variant={pet.variant}
                  animationMode="idle"
                  className="w-full h-full"
                />
              </div>

              {/* Badges row */}
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-mono font-bold text-amber-300 px-2 py-0.5 rounded-md bg-white/10">
                  Lv. {cLvlInfo.level}
                </span>
                <span
                  style={{ backgroundColor: `${elCfg.badgeHex}25`, color: elCfg.badgeHex }}
                  className="text-xs font-bold px-2 py-0.5 rounded-md border border-white/10"
                >
                  {pet.element}
                </span>
                <span className="text-xs text-slate-300 font-mono">
                  Stage {currentStage} → <strong className="text-emerald-300 font-bold">Stage {targetStage}</strong>
                </span>
              </div>
            </div>

            {/* Evolution Description & Unlock Highlights */}
            <div className="p-3.5 rounded-2xl bg-[#1A162B] border border-amber-400/30 text-left space-y-1.5 my-1">
              <div className="text-xs font-bold text-amber-200">
                {targetStageInfo.title}
              </div>
              <div className="text-[11px] text-slate-300 leading-relaxed">
                {targetStageInfo.perk}
              </div>
              <div className="text-[10px] text-slate-400 italic pt-1 border-t border-white/10">
                (Appearance remains in base form pending approved evolved art models)
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={handleEvolveClick}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-slate-950 font-black text-sm shadow-xl active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>✨ Evolve Now!</span>
              </button>
              <button
                onClick={handleDismiss}
                className="w-full min-h-[40px] py-2 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-slate-200 font-semibold text-xs transition-colors cursor-pointer"
              >
                Decide Later (Evolve anytime from Party Menu)
              </button>
            </div>
          </>
        ) : (
          /* Celebration View */
          <div className="py-6 space-y-4 animate-in zoom-in-95 duration-300">
            <div className="text-5xl animate-bounce">🎉 🌟 ✨</div>
            <div>
              <h2 className="text-2xl font-black text-amber-300 font-['Fredoka']">
                Evolution Complete!
              </h2>
              <p className="text-sm font-bold text-white mt-1">
                {pet.variant === 'Royal' ? '★ Royal ' : ''}
                {pet.species.toUpperCase()} evolved to Stage {evolvedStage}!
              </p>
              <p className="text-xs text-slate-300 mt-2 max-w-xs mx-auto">
                A wonderful milestone in your journey together!
              </p>
            </div>

            <div className="pt-3">
              <button
                onClick={handleDismiss}
                className="w-full min-h-[46px] py-2.5 px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition-all cursor-pointer"
              >
                Awesome!
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
