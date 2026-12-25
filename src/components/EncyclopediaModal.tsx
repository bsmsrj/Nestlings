import {formName} from '../core/forms';
import React, { useState } from 'react';
import {
  SPECIES_LIST,
  ELEMENTS_BY_ID,
  ElementId,
  SpeciesId,
  EyeColourId,
  ELEMENT_TO_EYE,
  CHARACTERS_BY_ID,
  CHARACTER_MATRIX,
  STAT_ORDER,
  STAT_COLORS,
  CharacterId,
  computePetStats,
  getCreatureLevelAndProgress,
} from '../core/rules';
import { SaveDataV2 } from '../core/saveStore';
import { Pet3DPreview } from './Pet3DPreview';
import { soundEngine } from '../audio/soundEngine';

interface EncyclopediaModalProps {
  saveData: SaveDataV2;
  onClose: () => void;
}

const ALL_ELEMENTS: ElementId[] = ['Dust', 'Moss', 'Spark', 'Ember', 'Tide'];

const M1_ACTIVE_SPECIES: SpeciesId[] = ['flicker', 'mossle', 'rustle'];

export const EncyclopediaModal: React.FC<EncyclopediaModalProps> = ({
  saveData,
  onClose,
}) => {
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<SpeciesId>('flicker');
  const [previewMode, setPreviewMode] = useState<'3d' | 'concept'>('concept');
  const [previewAnim, setPreviewAnim] = useState<'idle' | 'run'>('idle');
  const [previewEye, setPreviewEye] = useState<EyeColourId>('dark_brown');
  const [previewEye2, setPreviewEye2] = useState<EyeColourId | undefined>(undefined);
  const [previewRoyal, setPreviewRoyal] = useState<boolean>(false);
  const [previewCharacter, setPreviewCharacter] = useState<CharacterId>('Hardy');
  const [previewGender,setPreviewGender]=useState<'male'|'female'>('male');
  const [previewStage, setPreviewStage] = useState<number>(0);
  const [previewTrained, setPreviewTrained] = useState<Record<string, number> | null>(null);

  const visibleSpeciesList = SPECIES_LIST.filter((s) => M1_ACTIVE_SPECIES.includes(s.id));
  const selectedSpecies = visibleSpeciesList.find((s) => s.id === selectedSpeciesId) || visibleSpeciesList[0];
  const entry = saveData?.encyclopedia?.[selectedSpecies.id] || {
    species: selectedSpecies.id,
    unlocked: false,
    countCaught: 0,
    elementsFound: [],
    charactersFound: [],
    royalFound: false,
    firstCaughtDate: null,
    bestQuality: null,
  };
  const unlockedCount = M1_ACTIVE_SPECIES.filter((id) => saveData?.encyclopedia?.[id]?.unlocked).length;
  const ownedOfSpecies = (saveData?.ownedPets || []).filter((p) => p.species === selectedSpecies.id);
  const discoveredCharacters: CharacterId[] = Array.isArray(entry.charactersFound)
    ? entry.charactersFound
    : Array.from(new Set(ownedOfSpecies.map((p) => p.character).filter(Boolean)));

  const activeCharCfg = CHARACTERS_BY_ID[previewCharacter] || CHARACTERS_BY_ID.Hardy;
  const previewStats = computePetStats(
    selectedSpecies.id,
    previewCharacter,
    previewRoyal ? 'Royal' : 'Normal',
    previewStage,
    previewTrained ?? undefined
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="journal w-full max-w-5xl bg-[#181524] border border-amber-200/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#13101D]">
          <div>
            <h2 className="text-xl font-bold text-amber-50 tracking-tight font-['Fredoka']">
              Field journal
            </h2>
            <p className="text-xs text-amber-100/60 mt-0.5 tabular-nums">
              Species {unlockedCount} / {M1_ACTIVE_SPECIES.length} · In your care {ownedOfSpecies.length} · Traits {discoveredCharacters.length} / 25
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-amber-100 bg-white/10 hover:bg-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>

        {/* Main Split Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Left Column: Species List & Owned Roster */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 p-5 flex flex-col gap-5 bg-[#151220]">
            <div>
              <div className="text-xs font-semibold text-amber-200/70 mb-2.5">
                Species
              </div>
              <div className="flex flex-col gap-2">
                {visibleSpeciesList.map((sp) => {
                  const spEntry = saveData.encyclopedia[sp.id] || {
                    species: sp.id,
                    unlocked: false,
                    countCaught: 0,
                    elementsFound: [],
                    charactersFound: [],
                    royalFound: false,
                    firstCaughtDate: null,
                    bestQuality: null,
                  };
                  const isSelected = sp.id === selectedSpeciesId;
                  return (
                    <button
                      key={sp.id}
                      onClick={() => {
                        setSelectedSpeciesId(sp.id);
                        setPreviewEye2(undefined);setPreviewGender('male');setPreviewStage(0); setPreviewTrained(null);
                        if (spEntry.unlocked && spEntry.elementsFound.length > 0) {
                          setPreviewEye(ELEMENT_TO_EYE[spEntry.elementsFound[0]]);
                        } else {
                          setPreviewEye('dark_brown');
                        }
                        setPreviewRoyal(spEntry.royalFound);
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-400/50 text-amber-50'
                          : 'bg-white/5 border-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#0E0C16] border border-white/10 flex items-center justify-center shrink-0">
                          <img
                            src={sp.conceptArt}
                            alt={sp.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover ${
                              spEntry.unlocked ? '' : 'saturate-50'
                            }`}
                          />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-amber-50">
                            {sp.name}
                          </div>
                          <div className="text-xs text-amber-100/60 tabular-nums">
                            {spEntry.unlocked
                              ? `Caught: ${spEntry.countCaught} · Elements: ${spEntry.elementsFound.length}/5`
                              : sp.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-amber-300/80 tabular-nums">
                        {spEntry.unlocked ? '✓' : '–'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Caught Pets Collection for Selected Species */}
            <div className="flex-1 flex flex-col min-h-0">
              <div className="text-xs font-semibold text-amber-200/70 mb-2">
                Your companions ({ownedOfSpecies.length})
              </div>
              {ownedOfSpecies.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/5 border border-white/5 text-xs text-slate-400 leading-relaxed">
                  Find {selectedSpecies.name} near{' '}
                  <strong className="text-amber-200">{selectedSpecies.habitatLabel}</strong> to add one to your party.
                </div>
              ) : (
                <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
                  {ownedOfSpecies.map((pet) => {
                    const elCfg = ELEMENTS_BY_ID[pet.element];
                    const elCfg2 = pet.element2 ? ELEMENTS_BY_ID[pet.element2] : null;
                    const charCfg = CHARACTERS_BY_ID[pet.character] || CHARACTERS_BY_ID.Hardy;
                    return (
                      <button
                        key={pet.id}
                        onClick={() => {
                          setPreviewMode('3d');
                          setPreviewEye(pet.eyeColour);
                          setPreviewEye2(pet.eyeColour2);
                          setPreviewRoyal(pet.variant === 'Royal');
                          setPreviewCharacter(charCfg.id);
                          setPreviewGender(pet.gender??'male');setPreviewStage(pet.evolutionStage ?? 0); setPreviewTrained(pet.trainedStats ?? null);
                        }}
                        className="p-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left flex items-center justify-between transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex items-center -space-x-1 shrink-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/40"
                              style={{ backgroundColor: elCfg.eyeIrisHex }}
                            />
                            {elCfg2 && (
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/40"
                                style={{ backgroundColor: elCfg2.eyeIrisHex }}
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-amber-50 truncate flex items-center gap-1.5 flex-wrap">
                              <span>
                                {pet.variant === 'Royal' ? '★ Royal ' : ''}
                                {formName(pet)} · {pet.element}
                                {pet.element2 ? `/${pet.element2}` : ''} ·{' '}
                                <span className="text-emerald-300">{charCfg.id}</span>
                              </span>
                              <span className="text-[10px] text-amber-300 font-mono font-bold">
                                Lv.{getCreatureLevelAndProgress(pet.creatureXp ?? 0).level}
                              </span>
                              {(pet.evolutionStage ?? 0) > 0 && (
                                <span className="text-[9px] px-1 py-0.2 rounded font-bold bg-amber-400/20 text-amber-200 border border-amber-400/40">
                                  Form {(pet.evolutionStage??0)+1}
                                </span>
                              )}
                              {pet.isHeterochromic && (
                                <span className="text-[9px] px-1 py-0.2 rounded font-extrabold bg-purple-500/30 text-purple-200 border border-purple-400/50">
                                  ✦ DUAL
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums truncate">
                              {charCfg.summary} · {pet.origin === 'bred' ? 'Bred' : `${pet.catchQuality || 'Good'} Catch`}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] text-amber-300/80 font-mono shrink-0 ml-2">Inspect</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Detailed Species Entry + 25-Character Matrix */}
          <div className="lg:col-span-8 p-6 flex flex-col gap-6">
            {/* Top Showcase Row: 3D view / Portrait + Core Info */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
              <div className="md:col-span-6 bg-[#110E1B] border border-white/10 rounded-xl p-3 flex flex-col justify-between relative">
                <div className="flex items-center justify-between gap-2 mb-2 z-10">
                  <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg">
                    <button
                      onClick={() => setPreviewMode('3d')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        previewMode === '3d'
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      3D view
                    </button>
                    <button
                      onClick={() => setPreviewMode('concept')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        previewMode === 'concept'
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Portrait
                    </button>
                  </div>

                  {previewMode === '3d' && (
                    <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg">
                      <button
                        onClick={() => setPreviewAnim('idle')}
                        className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          previewAnim === 'idle'
                            ? 'bg-white/20 text-white font-semibold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Idle
                      </button>
                      <button
                        onClick={() => setPreviewAnim('run')}
                        className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          previewAnim === 'run'
                            ? 'bg-white/20 text-white font-semibold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Run
                      </button>
                    </div>
                  )}
                </div>

                {previewMode === '3d' ? (
                  <Pet3DPreview
                    species={selectedSpecies.id} stage={previewStage} gender={previewGender}
                    eyeColour={previewEye}
                    eyeColour2={previewEye2}
                    variant={previewRoyal ? 'Royal' : 'Normal'}
                    isSilhouette={false}
                    animationMode={previewAnim}
                    className="w-full h-56"
                  />
                ) : (
                  <div className="w-full h-56 rounded-lg overflow-hidden flex items-center justify-center bg-[#0C0A14]">
                    <img
                      src={selectedSpecies.conceptArt}
                      alt={selectedSpecies.name}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover ${
                        ''
                      }`}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2 pt-2 border-t border-white/5">
                  <span>
                    {entry.unlocked
                      ? 'Drag 3D pet to rotate · Switch eye colour or character below'
                      : 'Listen for this call'}
                  </span>
                  <button
                    onClick={() => { soundEngine.stopRing(); soundEngine.ringCue(selectedSpecies.ringTone, 0, 1000, .64) }}
                    className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    Play {selectedSpecies.ringToneLabel}
                  </button>
                </div>
              </div>

              {/* Species Details & Active Character Stat Preview */}
              <div className="md:col-span-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="text-xs text-amber-300/80 font-medium">
                    {selectedSpecies.habitatLabel} · Heartbeat Sync
                  </div>
                  <h3 className="text-2xl font-bold text-white mt-1 font-['Fredoka']">
                    {formName({species:selectedSpecies.id,gender:previewGender,evolutionStage:previewStage})}
                  </h3>
                  <p className="text-xs text-amber-100/70 mt-0.5">{selectedSpecies.subtitle}</p>

                  <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                    {entry.unlocked
                      ? selectedSpecies.personality
                      : selectedSpecies.catchTips}
                  </p>
                </div>

                {/* Live Character Stat Preview Box */}
                <div className="p-3.5 rounded-xl bg-[#13101D] border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-amber-200">
                        Trait <strong className="text-emerald-300">{activeCharCfg.id}</strong>
                        <span className="text-[10px] font-mono text-slate-400">{previewStage > 0 ? `· Form ${previewStage+1}` : '· Base'}</span>
                      </span>
                      {previewRoyal && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-[10px] font-bold text-amber-300">
                          ★ Royal +5% All Stats
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-slate-300">
                      {activeCharCfg.isNeutral ? (
                        activeCharCfg.summary
                      ) : (
                        <>
                          <span className="text-emerald-400 font-semibold">
                            ↑ {activeCharCfg.increasedStat} (+10%)
                          </span>
                          {' · '}
                          <span className="text-rose-400 font-semibold">
                            ↓ {activeCharCfg.decreasedStat} ({previewRoyal ? '-5% Royal' : '-10%'})
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 text-center">
                    {STAT_ORDER.map((statName) => {
                      const st = previewStats[statName];
                      const col = STAT_COLORS[statName];
                      return (
                        <div
                          key={statName}
                          className={`p-1.5 rounded-lg border ${
                            st.modifier === 'up'
                              ? 'bg-emerald-500/15 border-emerald-400/60'
                              : st.modifier === 'down'
                              ? 'bg-rose-500/15 border-rose-400/50'
                              : 'bg-white/5 border-white/10'
                          }`}
                        >
                          <div className={`text-[9px] font-bold ${col.text} truncate`}>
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
              </div>
            </div>

            <section className="evo-path">
              <h3>Evolution path</h3>
              <div>{[0,1,2,3].map(stage=>{
                const name=(gender:'male'|'female')=>formName({species:selectedSpecies.id,gender,evolutionStage:stage})
                return <div key={stage} className={stage===previewStage?'current':''}>
                  <b>{name('male')}{name('female')!==name('male')?' / '+name('female'):''}</b>
                  <small>{['Base','Level 13','Level 34','Level 50 + full bond'][stage]}</small>
                </div>
              })}</div>
            </section>
            <details><summary className="journal-more">Compare all 25 character traits</summary>
            {/* 5x5 Core Character Stat Matrix (Matches the uploaded Character Reference Table) */}
            <div className="p-4 rounded-xl bg-[#13101D] border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <div className="text-xs font-semibold text-amber-100">
                    Choose a character to preview its stats.
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Rows boost <strong className="text-emerald-300">↑ Increased Stat (+10%)</strong> · Columns lower <strong className="text-rose-300">↓ Decreased Stat (-10% Normal / -5% Royal)</strong> · <strong className="text-amber-300">★ Royals gain +5% to all stats</strong>
                  </div>
                </div>
                <span className="text-xs font-mono text-emerald-300">
                  Discovered: {discoveredCharacters.length} / 25
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-center text-xs">
                  <thead>
                    <tr>
                      <th className="p-1.5 border border-white/10 bg-[#181524] text-[10px] font-semibold text-slate-400">
                        ↑ Inc \ ↓ Dec
                      </th>
                      {STAT_ORDER.map((decStat) => {
                        const col = STAT_COLORS[decStat];
                        return (
                          <th
                            key={decStat}
                            className={`p-1.5 border border-white/10 ${col.bg} ${col.text} font-bold text-[11px]`}
                          >
                            ↓ {decStat}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {CHARACTER_MATRIX.map((row, rIdx) => {
                      const incStat = STAT_ORDER[rIdx];
                      const rowCol = STAT_COLORS[incStat];
                      return (
                        <tr key={incStat}>
                          <th
                            className={`p-1.5 border border-white/10 ${rowCol.bg} ${rowCol.text} font-bold text-[11px] whitespace-nowrap`}
                          >
                            ↑ {incStat}
                          </th>
                          {row.map((charId, cIdx) => {
                            const isNeutral = rIdx === cIdx;
                            const isFound = discoveredCharacters.includes(charId);
                            const isSelected = previewCharacter === charId;
                            return (
                              <td
                                key={charId}
                                onClick={() => { setPreviewCharacter(charId); setPreviewTrained(null); }}
                                className={`p-1.5 border cursor-pointer transition-all select-none ${
                                  isSelected
                                    ? 'border-amber-400 bg-amber-400/25 text-white font-bold'
                                    : isNeutral
                                    ? 'border-white/10 bg-slate-500/25 text-slate-200 hover:bg-slate-500/35'
                                    : isFound
                                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                                }`}
                              >
                                <div className="flex items-center justify-center gap-1">
                                  <span>{charId}</span>
                                  {isFound && (
                                    <span className="text-[9px] text-emerald-400" title="Caught!">
                                      ●
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div></details>

            {/* Bottom Section: Elements Discovered & Eye Colour Swatches (Recolours 3D view Live) */}
            <div className="p-4 rounded-xl bg-[#13101D] border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <div className="text-xs font-semibold text-amber-100">
                    Eye Colour & Element Resonance (Click any swatch to preview on 3D pet)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Locked Rule: Eye colour sets the element for every species. Royal variant adds a 1-in-100 golden glow.
                  </div>
                </div>
                <button
                  onClick={() => { setPreviewRoyal((r) => !r); setPreviewTrained(null); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    previewRoyal
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {previewRoyal ? '★ Previewing Royal Variant' : 'Preview Normal / Royal'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {ALL_ELEMENTS.map((elId) => {
                  const elCfg = ELEMENTS_BY_ID[elId];
                  const isDiscovered = entry.elementsFound.includes(elId);
                  const isActivePreview = previewEye === elCfg.eyeColour;
                  return (
                    <button
                      key={elId}
                      onClick={() => {
                        setPreviewMode('3d');
                        setPreviewEye(elCfg.eyeColour);
                        setPreviewEye2(undefined);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        isActivePreview
                          ? 'bg-white/15 border-amber-400/70'
                          : 'bg-white/5 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className="w-4 h-4 rounded-full border border-white/50"
                          style={{ backgroundColor: elCfg.eyeIrisHex }}
                        />
                        <span className="text-[10px] font-mono text-slate-400">
                          {isDiscovered ? 'FOUND' : 'UNSEEN'}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-white">{elCfg.id}</div>
                      <div className="text-[11px] text-slate-400">{elCfg.eyeColourLabel}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
