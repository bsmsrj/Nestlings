import React from 'react';
import {
  CatchResolution,
  SPECIES_BY_ID,
  ELEMENTS_BY_ID,
  CHARACTERS_BY_ID,
  STAT_ORDER,
  STAT_COLORS,
  computePetStats,
} from '../core/rules';
import { Pet3DPreview } from './Pet3DPreview';

interface CatchRevealModalProps {
  isTouchDevice?: boolean;
  resolution: CatchResolution;
  speciesHistory: ('Perfect' | 'Good' | 'Fail')[];
  onContinue: () => void;
  onOpenEncyclopedia: () => void;
}

export const CatchRevealModal: React.FC<CatchRevealModalProps> = ({
  resolution,
  speciesHistory,
  onContinue,
  onOpenEncyclopedia,
  isTouchDevice = false,
}) => {
  const pet = resolution.pet;
  if (!pet) return null;

  const species = SPECIES_BY_ID[pet.species];
  const elementCfg = ELEMENTS_BY_ID[pet.element];
  const charCfg = CHARACTERS_BY_ID[pet.character] || CHARACTERS_BY_ID.Hardy;
  const stats = computePetStats(pet.species, pet.character, pet.variant);
  const isRoyal = pet.variant === 'Royal';
  const recentFive = Array.isArray(speciesHistory) ? speciesHistory.slice(-5) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto overflow-y-auto">
      <div
        className={`w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border shadow-2xl bg-[#181524] my-auto ${
          isRoyal ? 'border-amber-400' : 'border-amber-200/20'
        }`}
      >
        {/* Top Banner */}
        <div
          className={`px-6 py-3.5 text-center border-b border-white/10 ${
            isRoyal ? 'bg-amber-500/20' : 'bg-[#13101D]'
          }`}
        >
          <div className="text-xs font-semibold text-amber-300 tracking-wide">
            {resolution.quality === 'Perfect' ? '★ PERFECT RESONANCE CATCH ★' : 'GOOD RESONANCE CATCH'}
            {resolution.isFirstSpeciesUnlock ? ' · NEW ENCYCLOPEDIA ENTRY!' : ''}
          </div>
          <h2 className="text-2xl font-bold text-white mt-0.5 font-['Fredoka'] flex items-center justify-center gap-2 flex-wrap">
            <span>{isRoyal ? `Royal ${species.name}!` : `${species.name} Caught!`}</span>
            {pet.gender && (
              <span
                className={`text-xs font-extrabold px-2 py-0.5 rounded-full border ${
                  pet.gender === 'female'
                    ? 'bg-pink-500/25 text-pink-300 border-pink-400/50'
                    : 'bg-blue-500/25 text-blue-300 border-blue-400/50'
                }`}
              >
                {pet.gender === 'female' ? '♀ Female' : '♂ Male'}
              </span>
            )}
          </h2>
          <p className="text-xs text-amber-100/70 mt-0.5">
            {species.subtitle} · Character: <strong className="text-amber-300">{charCfg.id}</strong> ({charCfg.summary})
          </p>
        </div>

        {/* 3D Interactive Reveal Viewport */}
        <div className="p-4 flex flex-col items-center bg-[#120F1C]">
          <Pet3DPreview
            species={pet.species}
            eyeColour={pet.eyeColour}
            variant={pet.variant}
            animationMode="idle"
            className="w-full h-48"
          />
          <div className="text-[11px] text-slate-400 mt-1">
            Drag to rotate · Rolled eye colour and variant applied live to 3D pet
          </div>
        </div>

        {/* Rolled Attributes Readout */}
        <div className="p-5 space-y-3.5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[10px] text-slate-400">Eye Colour</div>
              <div className="flex items-center justify-center gap-1.5 mt-1">
                <span
                  className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                  style={{ backgroundColor: elementCfg.eyeIrisHex }}
                />
                <span className="text-xs font-bold text-white truncate">{elementCfg.eyeColourLabel}</span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[10px] text-slate-400">Element</div>
              <div className="text-xs font-bold text-amber-200 mt-1">
                {elementCfg.id}
                {resolution.isNewElementUnlock ? ' (New!)' : ''}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[10px] text-slate-400">Gender</div>
              <div
                className={`text-xs font-bold mt-1 ${
                  pet.gender === 'female' ? 'text-pink-300' : 'text-blue-300'
                }`}
              >
                {pet.gender === 'female' ? '♀ Female' : '♂ Male'}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[10px] text-slate-400">Character</div>
              <div className="text-xs font-bold text-emerald-300 mt-1 truncate">
                {charCfg.id}
                {resolution.isNewCharacterUnlock ? ' (New!)' : ''}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[10px] text-slate-400">Variant</div>
              <div
                className={`text-xs font-bold mt-1 ${
                  isRoyal ? 'text-amber-300' : 'text-slate-200'
                }`}
              >
                {isRoyal ? '★ Royal' : 'Normal'}
              </div>
            </div>
          </div>

          {/* Character Stat Modifiers Panel */}
          <div className="p-3.5 rounded-xl bg-[#13101D] border border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-100">
                  Character Stat Profile: <span className="text-emerald-300">{charCfg.id}</span>
                </span>
                {isRoyal && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-[10px] font-bold text-amber-300">
                    ★ Royal +5% All Stats
                  </span>
                )}
              </div>
              <span className="text-[11px] font-mono text-slate-300">
                {charCfg.isNeutral ? (
                  <span className="text-slate-400">Neutral · No stat modifiers</span>
                ) : (
                  <>
                    <span className="text-emerald-400 font-semibold">↑ {charCfg.increasedStat} (+10%)</span>
                    {' · '}
                    <span className="text-rose-400 font-semibold">
                      ↓ {charCfg.decreasedStat} ({isRoyal ? '-5% Royal' : '-10%'})
                    </span>
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-center">
              {STAT_ORDER.map((statName) => {
                const st = stats[statName];
                const col = STAT_COLORS[statName];
                return (
                  <div
                    key={statName}
                    className={`p-2 rounded-lg border ${
                      st.modifier === 'up'
                        ? 'bg-emerald-500/15 border-emerald-400/60'
                        : st.modifier === 'down'
                        ? 'bg-rose-500/15 border-rose-400/50'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <div className={`text-[10px] font-bold ${col.text} truncate`}>
                      {statName}
                      {st.modifier === 'up' ? ' ↑' : st.modifier === 'down' ? ' ↓' : ''}
                    </div>
                    <div
                      className={`text-xs font-mono font-bold mt-0.5 tabular-nums ${
                        st.modifier === 'up'
                          ? 'text-emerald-300'
                          : st.modifier === 'down'
                          ? 'text-rose-300'
                          : 'text-white'
                      }`}
                    >
                      {st.value}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ring Mastery Progression (Last 5 Tries on this Species) */}
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-amber-100">
                {species.name} Ring Mastery (Last {recentFive.length} Tries)
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                Timing delta: {(resolution.timingError * 100).toFixed(1)}% from sweet spot center
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {recentFive.map((res, idx) => (
                <span
                  key={idx}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                    res === 'Perfect'
                      ? 'bg-emerald-400 text-slate-950'
                      : res === 'Good'
                      ? 'bg-emerald-500/30 text-emerald-200'
                      : 'bg-rose-500/30 text-rose-200'
                  }`}
                >
                  {res[0]}
                </span>
              ))}
            </div>
          </div>

          {/* Actions (sticky so dismiss stays reachable on small screens) */}
          <div className="flex items-center gap-3 pt-1 sticky bottom-0 bg-[#181524] pb-1 -mx-5 px-5 border-t border-white/10">
            <button
              onClick={onOpenEncyclopedia}
              className="flex-1 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-amber-100 transition-colors whitespace-nowrap shrink-0"
            >
              View in Encyclopedia
            </button>
            <button
              onClick={onContinue}
              className="flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-xs font-bold text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              {isTouchDevice ? 'Continue Exploring' : 'Continue Exploring (Space)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
