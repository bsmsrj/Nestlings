import React, { useState, useEffect } from 'react';
import { runCoreTestSuite, CoreTestSuiteReport } from '../core/tests';
import {
  OWNER_STEP_BY_STEP_GUIDE,
  ROBLOX_SERVER_CATCH_SERVICE_LUAU,
  ROJO_PROJECT_JSON,
} from '../roblox/robloxAdapterReference';
import { SaveDataV2, migrateSaveData, saveStore } from '../core/saveStore';
import {
  SpeciesId,
  HabitatId,
  ElementId,
  CharacterId,
  PetGender,
  ELEMENT_TO_EYE,
  CHARACTER_LIST,
  OwnedPet,
  resolveServerCatch,
  dubaiDayKey,
  CatchDifficultyClass,
  CATCH_DIFFICULTY_TIERS,
} from '../core/rules';
import {
  UNASSIGNED_DECISIONS_WAITING_ON_BASIM,
  calculatePlayerLevelFromXp,
  getTotalXpForLevel,
  getLevelCost,
  isNestSlotUnlocked,
  HATCH_DURATION_SECONDS,
  BREEDING_DURATION_SECONDS,
} from '../core/genetics';
import {
  getStrikeTrainingTuning,
  saveStrikeTrainingTuning,
  resetStrikeTrainingTuning,
  StrikeTrainingTuning,
} from '../core/strikeTrainingTuning';

interface OwnerHandoffModalProps {
  saveData: SaveDataV2;
  onUpdateSave: (nextSave: SaveDataV2) => void;
  royalTestBoost: boolean;
  onToggleRoyalTestBoost: (enabled: boolean) => void;
  instantHatchTest: boolean;
  onToggleInstantHatchTest: (enabled: boolean) => void;
  catchDifficultyOverride?: CatchDifficultyClass;
  onSetCatchDifficultyOverride?: (tier: CatchDifficultyClass) => void;
  onAdvanceBondDay?: () => void;
  onResetSave: () => void;
  onSimulateLegacyV0Load: (migrated: SaveDataV2) => void;
  onClose: () => void;
}

export const OwnerHandoffModal: React.FC<OwnerHandoffModalProps> = ({
  saveData,
  onUpdateSave,
  royalTestBoost,
  onToggleRoyalTestBoost,
  instantHatchTest,
  onToggleInstantHatchTest,
  catchDifficultyOverride = 'common',
  onSetCatchDifficultyOverride,
  onAdvanceBondDay,
  onResetSave,
  onSimulateLegacyV0Load,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'tests' | 'dev-mode' | 'm2-basim' | 'seed-parity' | 'roblox-guide'>('tests');
  const [report, setReport] = useState<CoreTestSuiteReport | null>(null);
  const [testSeed, setTestSeed] = useState<number>(20261020);
  const [testSpecies, setTestSpecies] = useState<SpeciesId>('flicker');
  const [testHabitat, setTestHabitat] = useState<HabitatId>('city');
  const [testTapElapsedMs, setTestTapElapsedMs] = useState<number>(1020);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Dev Mode & Test Tooling State
  const [isDevMode, setIsDevMode] = useState<boolean>(() => saveStore.isDevMode());
  const [customXpInput, setCustomXpInput] = useState<number>(saveData.xp || 0);
  const [parentElem1, setParentElem1] = useState<ElementId>('Dust');
  const [parentElem2, setParentElem2] = useState<ElementId | 'none'>('none');
  const [parentVariant, setParentVariant] = useState<'Normal' | 'Royal'>('Normal');
  const [parentGender, setParentGender] = useState<PetGender>('male');
  const [parentNature, setParentNature] = useState<CharacterId>('Hardy');
  const [strikeTuning, setStrikeTuning] = useState<StrikeTrainingTuning>(() => getStrikeTrainingTuning());

  const handleUpdateStrikeTuning = (key: keyof StrikeTrainingTuning, value: number) => {
    const updated = saveStrikeTrainingTuning({ [key]: value });
    setStrikeTuning(updated);
    setStatusMessage(`[DEV TOOL] Strike Training tuning updated: ${key} = ${value}`);
  };

  const handleResetStrikeTuning = () => {
    const reset = resetStrikeTrainingTuning();
    setStrikeTuning(reset);
    setStatusMessage('[DEV TOOL] Strike Training tuning reset to approved baseline defaults.');
  };

  useEffect(() => {
    setReport(runCoreTestSuite());
  }, []);

  const handleToggleDevMode = (enabled: boolean) => {
    const nextSave = saveStore.setDevMode(enabled, saveData);
    setIsDevMode(enabled);
    onUpdateSave(nextSave);
    setStatusMessage(
      enabled
        ? 'Switched to DEV MODE! Active save key: "nestlings_save_v2_dev". Production save safely preserved.'
        : 'Switched to PRODUCTION MODE! Active save key: "nestlings_save_v2".'
    );
  };

  const handleAdvanceBondDay = () => {
    if (onAdvanceBondDay) {
      onAdvanceBondDay();
    } else {
      const nextSave: SaveDataV2 = {
        ...saveData,
        dailyBond: { dayKey: dubaiDayKey(), used: [0, 0, 0] },
        lastSavedAt: new Date().toISOString(),
      };
      saveStore.save(nextSave);
      onUpdateSave(nextSave);
    }
    setStatusMessage(
      'Advanced bond day! dailyBond has been reset to [0, 0, 0] for testing midnight rollover.'
    );
  };

  const handleAddTestParent = () => {
    const eye1 = ELEMENT_TO_EYE[parentElem1];
    const isHetero = parentElem2 !== 'none' && parentElem2 !== parentElem1;
    const eye2 = isHetero ? ELEMENT_TO_EYE[parentElem2 as ElementId] : undefined;

    const testPet: OwnedPet = {
      id: `pet_test_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      species: 'flicker',
      eyeColour: eye1,
      element: parentElem1,
      ...(isHetero && eye2
        ? {
            eyeColour2: eye2,
            element2: parentElem2 as ElementId,
            isHeterochromic: true,
          }
        : {}),
      variant: parentVariant,
      character: parentNature,
      gender: parentGender,
      catchDate: new Date().toISOString(),
      origin: 'wild',
      seedUsed: 100000 + Math.floor(Math.random() * 900000),
    };

    const nextOwned = [testPet, ...saveData.ownedPets];
    const nextSave: SaveDataV2 = {
      ...saveData,
      ownedPets: nextOwned,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    onUpdateSave(nextSave);
    setStatusMessage(
      `[DEV TOOL] Added test ${testPet.variant} ${testPet.element}${isHetero ? '/' + testPet.element2 : ''} Flicker (${testPet.gender === 'female' ? '♀ Female' : '♂ Male'}, ${testPet.character}) to roster!`
    );
  };

  const handleApplyXp = (targetXp: number) => {
    const safeXp = Math.max(0, targetXp);
    const lvl = calculatePlayerLevelFromXp(safeXp);
    const nextSlots = saveData.nestSlots.map((s, idx) => ({
      ...s,
      unlocked: isNestSlotUnlocked(idx, lvl),
    }));
    const nextSave: SaveDataV2 = {
      ...saveData,
      xp: safeXp,
      nestSlots: nextSlots,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    onUpdateSave(nextSave);
    setStatusMessage(`[DEV TOOL] Player XP set to ${safeXp} (Player Level ${lvl})! Nest slots updated.`);
  };

  const handleFastForwardAllEggs = () => {
    const pastIso = new Date(Date.now() - (BREEDING_DURATION_SECONDS + HATCH_DURATION_SECONDS + 60) * 1000).toISOString();
    let updatedCount = 0;
    const nextSlots = saveData.nestSlots.map((slot) => {
      if (!slot.egg) return slot;
      updatedCount++;
      return {
        ...slot,
        egg: {
          ...slot.egg,
          conceivedAt: pastIso,
        },
      };
    });
    const nextSave: SaveDataV2 = {
      ...saveData,
      nestSlots: nextSlots,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    onUpdateSave(nextSave);
    setStatusMessage(
      updatedCount > 0
        ? `[DEV TOOL] Fast-forwarded ${updatedCount} egg(s) past breeding and incubation — ready to hatch immediately!`
        : '[DEV TOOL] No eggs currently in nests to fast-forward.'
    );
  };

  const handleResetCurrentSave = () => {
    const fresh = saveStore.reset();
    onUpdateSave(fresh);
    setStatusMessage(
      isDevMode
        ? '[DEV TOOL] Dev test save (nestlings_save_v2_dev) reset to clean empty state.'
        : 'Production save (nestlings_save_v2) reset.'
    );
  };

  const seedParityResult = resolveServerCatch(
    {
      encounterSeed: testSeed,
      speciesId: testSpecies,
      habitatId: testHabitat,
      ringStartTimestampMs: 1000,
      tapTimestampMs: 1000 + testTapElapsedMs,
      isSneaking: true,
      isStartled: false,
    },
    saveData.encyclopedia,
    '2026-10-20T12:00:00.000Z'
  );

  const handleLoadSampleLegacySave = () => {
    const sampleV0 = {
      schemaVersion: 0,
      pets: [
        {
          id: 'legacy_flicker_royal',
          species: 'flicker',
          eyeColour: 'violet',
          variant: 'Royal',
          catchQuality: 'Perfect',
        },
        {
          id: 'legacy_mossle_moss',
          species: 'mossle',
          eyeColour: 'green',
          variant: 'Normal',
          catchQuality: 'Good',
        },
      ],
    };
    const migrated = migrateSaveData(sampleV0);
    onSimulateLegacyV0Load(migrated);
    setStatusMessage('Migrated legacy v0 save file (Royal Spark Flicker + Moss Mossle) into v1 SaveStore!');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-4xl bg-[#181524] border border-amber-200/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#13101D]">
          <div>
            <h2 className="text-xl font-bold text-amber-50 font-['Fredoka']">
              Pause · Milestone 1 Owner Handoff & Core Verification
            </h2>
            <p className="text-xs text-amber-100/60 mt-0.5">
              Owner: Basim · Shared Core (`nestlings-core`) + 100,000-Roll Distribution Check + Roblox Studio Guide
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Resume Game (Esc)
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between px-6 py-3 bg-[#151220] border-b border-white/10 overflow-x-auto">
          <div className="flex items-center gap-1.5 p-1 bg-white/5 rounded-lg shrink-0">
            <button
              onClick={() => setActiveTab('tests')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tests'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Core Rules & 100k Roll Tests
            </button>
            <button
              onClick={() => setActiveTab('dev-mode')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dev-mode'
                  ? 'bg-purple-400 text-slate-950 font-bold'
                  : 'text-purple-300 hover:text-white'
              }`}
            >
              🛠️ Dev Mode & Tools {isDevMode ? '(ON)' : ''}
            </button>
            <button
              onClick={() => setActiveTab('seed-parity')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'seed-parity'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Flicker Timing & Save Tools
            </button>
            <button
              onClick={() => setActiveTab('m2-basim')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'm2-basim'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              M2 Decisions
            </button>
            <button
              onClick={() => setActiveTab('roblox-guide')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'roblox-guide'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Roblox Guide (Untested Stub)
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-3">
            <button
              onClick={() => handleToggleDevMode(!isDevMode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                isDevMode
                  ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
              title="Toggle Dev Mode (isolated test save)"
            >
              {isDevMode ? '🛠️ Dev Mode: ON' : '🛠️ Dev Mode: OFF'}
            </button>
            <button
              onClick={() => onToggleRoyalTestBoost(!royalTestBoost)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                royalTestBoost
                  ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              {royalTestBoost ? '★ Royal Odds: 25%' : 'Royal Odds: 1 in 100'}
            </button>
            <button
              onClick={() => onToggleInstantHatchTest(!instantHatchTest)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                instantHatchTest
                  ? 'bg-sky-400/20 border-sky-400 text-sky-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              {instantHatchTest ? '⚡ Instant Hatch: ON' : '4h + 2h'}
            </button>
            <button
              onClick={handleAdvanceBondDay}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 bg-rose-500/20 hover:bg-rose-500/30 border-rose-400 text-rose-200 cursor-pointer"
              title="Reset daily bond allowances to a fresh day"
            >
              Advance bond day
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {statusMessage && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200">
              {statusMessage}
            </div>
          )}

          {activeTab === 'tests' && report && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#120F1D] border border-white/10">
                <div>
                  <div className="text-sm font-bold text-white">
                    Automated Milestone 1 Acceptance Suite:{' '}
                    <span className={report.allPassed ? 'text-emerald-400' : 'text-rose-400'}>
                      {report.passedCount} / {report.totalTests} PASSED
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                    Executed 300,000 seeded Monte Carlo rolls in {report.durationMs} ms · Zero external engine dependencies
                  </div>
                </div>
                <button
                  onClick={() => setReport(runCoreTestSuite())}
                  className="px-3.5 py-2 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-xs font-semibold text-amber-200 transition-colors whitespace-nowrap shrink-0"
                >
                  Re-Run 100,000-Roll Suite
                </button>
              </div>

              <div className="space-y-2">
                {report.results.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{r.name}</div>
                      <div className="text-xs text-slate-300 font-mono mt-0.5 tabular-nums">
                        {r.details}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-mono font-bold px-2.5 py-1 rounded ${
                        r.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {r.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'dev-mode' && (
            <div className="space-y-5">
              {/* Dev Mode Banner & Storage Key */}
              <div className="p-4 rounded-xl bg-purple-950/30 border border-purple-500/30 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-purple-200">🛠️ Developer Mode & Isolated Save Tooling</span>
                      <span
                        className={
                          isDevMode
                            ? 'px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/30 text-purple-300 border border-purple-400/40'
                            : 'px-2 py-0.5 rounded text-[10px] font-bold bg-slate-700/40 text-slate-400 border border-slate-600/40'
                        }
                      >
                        {isDevMode ? 'ACTIVE (DEV SAVE)' : 'OFF (PROD SAVE)'}
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/70 mt-1">
                      Active Storage Key:{' '}
                      <code className="px-1.5 py-0.5 rounded bg-black/40 text-amber-300 font-mono text-[11px]">
                        {saveStore.getActiveStorageKey()}
                      </code>
                    </p>
                  </div>
                  <button
                    onClick={() => handleToggleDevMode(!isDevMode)}
                    className={
                      isDevMode
                        ? 'px-4 py-2 rounded-lg text-xs font-bold transition-all shrink-0 shadow-lg bg-purple-500 hover:bg-purple-400 text-white'
                        : 'px-4 py-2 rounded-lg text-xs font-bold transition-all shrink-0 shadow-lg bg-white/10 hover:bg-white/20 text-white border border-white/20'
                    }
                  >
                    {isDevMode ? 'Disable Dev Mode (Switch to Prod Save)' : 'Enable Dev Mode (Switch to Dev Save)'}
                  </button>
                </div>
                <p className="text-[11px] text-purple-300/60 leading-relaxed">
                  Switching modes saves in-memory progress to the current key first, flips the flag, and reloads from the target key without data contamination.
                </p>
              </div>

              {/* Catch Difficulty Tier Override (Lv1 Common .. Lv4 Legendary) */}
              <div className="p-4 rounded-xl bg-[#120F1D] border border-amber-500/30 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>🎯</span> Catch Difficulty Class & Startle Stage Tester
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Flicker, Mossle, and Rustle are classified as <strong className="text-amber-300">Lv1 Common</strong> with unified brisk ring speeds (~1.5s) and random sweet spots on every attempt. Select a tier below to override wild encounters and test multi-hit sweetspot chains and startle rules:
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(['common', 'uncommon', 'rare', 'legendary'] as CatchDifficultyClass[]).map((tier) => {
                    const cfg = CATCH_DIFFICULTY_TIERS[tier];
                    const isActive = catchDifficultyOverride === tier;
                    return (
                      <button
                        key={tier}
                        onClick={() => {
                          onSetCatchDifficultyOverride?.(tier);
                          setStatusMessage(`[DEV TOOL] Catch Difficulty Tier set to ${cfg.label} (${cfg.minHits}–${cfg.maxHits} random sweetspot hits, ${cfg.ringSpeedMultiplier}x ring speed).`);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isActive
                            ? 'bg-amber-400 text-slate-950 border-white font-extrabold shadow-md'
                            : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10 font-semibold'
                        }`}
                      >
                        <div className="text-xs">{cfg.label}</div>
                        <div className={`text-[10px] font-mono mt-0.5 ${isActive ? 'text-slate-900' : 'text-amber-300/80'}`}>
                          {cfg.minHits}–{cfg.maxHits} hits · {Math.round(cfg.sweetSpotWindowMultiplier * 100)}% width
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hatch Timing & Incubation Bypass (Dev Mode) */}
              <div className="p-4 rounded-xl bg-[#120F1D] border border-sky-500/25 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <span>⏱️</span> Hatch Timing & Incubation Bypass
                      </h3>
                      <span
                        className={
                          instantHatchTest
                            ? 'px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/25 text-sky-300 border border-sky-400/40'
                            : 'px-2 py-0.5 rounded text-[10px] font-bold bg-slate-700/40 text-slate-400 border border-slate-600/40'
                        }
                      >
                        {instantHatchTest ? 'TIMING REMOVED (0s INSTANT)' : 'STANDARD (4h + 2h)'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Remove the 4-hour breeding and 2-hour hatch countdowns so all newly placed and existing eggs can be hatched immediately, or fast-forward active eggs in nests.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        const next = !instantHatchTest;
                        onToggleInstantHatchTest(next);
                        setStatusMessage(
                          next
                            ? '[DEV TOOL] Hatch timing removed! All eggs in nests can now be hatched immediately (0s countdown).'
                            : '[DEV TOOL] Standard timing restored (4h breeding + 2h incubation).'
                        );
                      }}
                      className={
                        instantHatchTest
                          ? 'px-3.5 py-2 rounded-lg text-xs font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-md transition-all cursor-pointer'
                          : 'px-3.5 py-2 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-all cursor-pointer'
                      }
                    >
                      {instantHatchTest ? '⚡ Hatch Timing Removed: ON' : 'Remove Hatch Timing (Instant Hatch)'}
                    </button>
                    <button
                      onClick={handleFastForwardAllEggs}
                      className="px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition-all cursor-pointer"
                      title="Immediately complete the breeding and incubation timers on all eggs currently sitting in nests"
                    >
                      ⏩ Fast-Forward Active Eggs ({saveData.nestSlots.filter((s) => s.egg !== null).length})
                    </button>
                  </div>
                </div>
              </div>

              {/* Add Test Parent Tool */}
              <div className="p-4 rounded-xl bg-[#120F1D] border border-white/10 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>🐣</span> Spawn Custom Test Parent
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Inject a specific Flicker with element, optional heterochromia, gender, nature, and Royal variant directly into your active roster.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Primary Element</label>
                    <select
                      value={parentElem1}
                      onChange={(e) => setParentElem1(e.target.value as ElementId)}
                      className="w-full px-2.5 py-2 rounded-lg bg-white/5 border border-white/10 text-white capitalize"
                    >
                      {(['Dust', 'Tide', 'Moss', 'Ember', 'Spark'] as ElementId[]).map((elem) => (
                        <option key={elem} value={elem} className="bg-slate-900 text-white">
                          {elem} ({ELEMENT_TO_EYE[elem]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Secondary Eye (Hetero)</label>
                    <select
                      value={parentElem2}
                      onChange={(e) => setParentElem2(e.target.value as ElementId | 'none')}
                      className="w-full px-2.5 py-2 rounded-lg bg-white/5 border border-white/10 text-white capitalize"
                    >
                      <option value="none" className="bg-slate-900 text-white">None (Single Eye)</option>
                      {(['Dust', 'Tide', 'Moss', 'Ember', 'Spark'] as ElementId[]).map((elem) => (
                        <option key={elem} value={elem} className="bg-slate-900 text-white">
                          {elem} ({ELEMENT_TO_EYE[elem]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Gender</label>
                    <select
                      value={parentGender}
                      onChange={(e) => setParentGender(e.target.value as PetGender)}
                      className="w-full px-2.5 py-2 rounded-lg bg-white/5 border border-white/10 text-white"
                    >
                      <option value="male" className="bg-slate-900 text-white">♂ Male</option>
                      <option value="female" className="bg-slate-900 text-white">♀ Female</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Variant</label>
                    <select
                      value={parentVariant}
                      onChange={(e) => setParentVariant(e.target.value as 'Normal' | 'Royal')}
                      className="w-full px-2.5 py-2 rounded-lg bg-white/5 border border-white/10 text-white"
                    >
                      <option value="Normal" className="bg-slate-900 text-white">Normal</option>
                      <option value="Royal" className="bg-slate-900 text-amber-300 font-bold">★ Royal</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Nature</label>
                    <select
                      value={parentNature}
                      onChange={(e) => setParentNature(e.target.value as CharacterId)}
                      className="w-full px-2.5 py-2 rounded-lg bg-white/5 border border-white/10 text-white capitalize"
                    >
                      {CHARACTER_LIST.map((c) => (
                        <option key={c.id} value={c.id} className="bg-slate-900 text-white capitalize">
                          {c.id}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="text-[11px] text-slate-400">
                    Will spawn:{' '}
                    <span className="text-amber-300 font-semibold">
                      {parentVariant === 'Royal' ? '★ Royal ' : ''}Flicker ({parentElem1}
                      {parentElem2 !== 'none' ? ' / ' + parentElem2 : ''}) {parentGender === 'male' ? '♂' : '♀'} - {parentNature}
                    </span>
                  </div>
                  <button
                    onClick={handleAddTestParent}
                    className="px-4 py-2 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-400 hover:to-indigo-500 text-white text-xs font-bold rounded-lg shadow-md transition-all"
                  >
                    + Add Test Parent to Roster
                  </button>
                </div>
              </div>

              {/* XP & Level Manipulation */}
              <div className="p-4 rounded-xl bg-[#120F1D] border border-white/10 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>⚡</span> Player XP & Nest Slot Progression Testing
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Current XP: <span className="text-purple-300 font-mono font-bold">{saveData.xp || 0} XP</span> · Level:{' '}
                    <span className="text-amber-300 font-mono font-bold">Lvl {calculatePlayerLevelFromXp(saveData.xp || 0)}</span> · Unlocked Nest Slots:{' '}
                    <span className="text-emerald-300 font-bold">{saveData.nestSlots.filter((s) => s.unlocked).length} / 4</span>
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="number"
                      min="0"
                      value={customXpInput}
                      onChange={(e) => setCustomXpInput(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="flex-1 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-white font-mono"
                      placeholder="Set total XP"
                    />
                    <button
                      onClick={() => handleApplyXp(customXpInput)}
                      className="px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg whitespace-nowrap transition-colors"
                    >
                      Set Exact XP
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-400 mb-2">Jump to Progression Milestones:</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <button
                      onClick={() => handleApplyXp(0)}
                      className="p-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-colors"
                    >
                      <div className="font-bold text-white">Lvl 1 (0 XP)</div>
                      <div className="text-[10px] text-slate-400">Baseline (2 Nest Slots)</div>
                    </button>
                    <button
                      onClick={() => handleApplyXp(100)}
                      className="p-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-colors"
                    >
                      <div className="font-bold text-white">Lvl 2 (100 XP)</div>
                      <div className="text-[10px] text-slate-400">+100 to level up</div>
                    </button>
                    <button
                      onClick={() => handleApplyXp(1160)}
                      className="p-2.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-left transition-colors"
                    >
                      <div className="font-bold text-emerald-300">Lvl 5 (1,160 XP)</div>
                      <div className="text-[10px] text-emerald-400/80 font-semibold">✨ Unlocks Nest Slot 3!</div>
                    </button>
                    <button
                      onClick={() => handleApplyXp(21370)}
                      className="p-2.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-left transition-colors"
                    >
                      <div className="font-bold text-amber-300">Lvl 10 (21,370 XP)</div>
                      <div className="text-[10px] text-amber-400/80 font-semibold">🏆 Unlocks Nest Slot 4!</div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Strike Training (Clockwork Dummy Attack Game) Tuning Panel */}
              <div className="p-4 rounded-xl bg-[#120F1D] border border-amber-500/30 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>🎯</span> Strike Training Mini-Game Tuning (Clockwork Dummy Attack Drill)
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Adjust medal score thresholds, XP rewards, max hits, and spawn pacing. Values persist across test sessions.
                    </p>
                  </div>
                  <button
                    onClick={handleResetStrikeTuning}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-amber-200 border border-white/15 transition-colors cursor-pointer shrink-0"
                  >
                    Reset Tuning Defaults
                  </button>
                </div>

                {/* Medal Thresholds & XP Rewards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Bronze */}
                  <div className="p-3 rounded-lg bg-amber-950/20 border border-amber-600/30 space-y-2">
                    <div className="text-xs font-bold text-amber-500 flex items-center justify-between">
                      <span>🥉 Bronze Medal</span>
                      <span className="text-[10px] text-slate-400 font-mono">Tier 1</span>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1">
                        Score Needed
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={strikeTuning.bronzeScoreThreshold}
                        onChange={(e) =>
                          handleUpdateStrikeTuning('bronzeScoreThreshold', parseInt(e.target.value, 10) || 1)
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-white/5 border border-white/10 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1">
                        XP Reward
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={strikeTuning.bronzeXpReward}
                        onChange={(e) =>
                          handleUpdateStrikeTuning('bronzeXpReward', parseInt(e.target.value, 10) || 0)
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-white/5 border border-white/10 text-xs font-mono text-emerald-400"
                      />
                    </div>
                  </div>

                  {/* Silver */}
                  <div className="p-3 rounded-lg bg-slate-800/20 border border-slate-400/30 space-y-2">
                    <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                      <span>🥈 Silver Medal</span>
                      <span className="text-[10px] text-slate-400 font-mono">Tier 2</span>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1">
                        Score Needed
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={strikeTuning.silverScoreThreshold}
                        onChange={(e) =>
                          handleUpdateStrikeTuning('silverScoreThreshold', parseInt(e.target.value, 10) || 1)
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-white/5 border border-white/10 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1">
                        XP Reward
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={strikeTuning.silverXpReward}
                        onChange={(e) =>
                          handleUpdateStrikeTuning('silverXpReward', parseInt(e.target.value, 10) || 0)
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-white/5 border border-white/10 text-xs font-mono text-emerald-400"
                      />
                    </div>
                  </div>

                  {/* Gold */}
                  <div className="p-3 rounded-lg bg-yellow-950/20 border border-yellow-500/30 space-y-2">
                    <div className="text-xs font-bold text-amber-300 flex items-center justify-between">
                      <span>🥇 Gold Medal</span>
                      <span className="text-[10px] text-slate-400 font-mono">Tier 3</span>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1">
                        Score Needed
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={strikeTuning.goldScoreThreshold}
                        onChange={(e) =>
                          handleUpdateStrikeTuning('goldScoreThreshold', parseInt(e.target.value, 10) || 1)
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-white/5 border border-white/10 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1">
                        XP Reward
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={strikeTuning.goldXpReward}
                        onChange={(e) =>
                          handleUpdateStrikeTuning('goldXpReward', parseInt(e.target.value, 10) || 0)
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-white/5 border border-white/10 text-xs font-mono text-emerald-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Mechanics & Pacing */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                  <div className="p-2 rounded bg-white/5 border border-white/5">
                    <div className="text-[10px] text-slate-400 mb-1">Max Hits (Hearts)</div>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={strikeTuning.maxHitsAllowed}
                      onChange={(e) =>
                        handleUpdateStrikeTuning('maxHitsAllowed', Math.max(1, parseInt(e.target.value, 10) || 1))
                      }
                      className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 font-mono text-white"
                    />
                  </div>
                  <div className="p-2 rounded bg-white/5 border border-white/5">
                    <div className="text-[10px] text-slate-400 mb-1">Start Interval (s)</div>
                    <input
                      type="number"
                      step="0.05"
                      min="0.3"
                      value={strikeTuning.initialSpawnIntervalSec}
                      onChange={(e) =>
                        handleUpdateStrikeTuning('initialSpawnIntervalSec', parseFloat(e.target.value) || 1.2)
                      }
                      className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 font-mono text-white"
                    />
                  </div>
                  <div className="p-2 rounded bg-white/5 border border-white/5">
                    <div className="text-[10px] text-slate-400 mb-1">Min Interval (s)</div>
                    <input
                      type="number"
                      step="0.05"
                      min="0.2"
                      value={strikeTuning.minSpawnIntervalSec}
                      onChange={(e) =>
                        handleUpdateStrikeTuning('minSpawnIntervalSec', parseFloat(e.target.value) || 0.55)
                      }
                      className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 font-mono text-white"
                    />
                  </div>
                  <div className="p-2 rounded bg-white/5 border border-white/5">
                    <div className="text-[10px] text-slate-400 mb-1">Star Bonus Pts</div>
                    <input
                      type="number"
                      min="1"
                      value={strikeTuning.starBonusPoints}
                      onChange={(e) =>
                        handleUpdateStrikeTuning('starBonusPoints', parseInt(e.target.value, 10) || 5)
                      }
                      className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 font-mono text-amber-300"
                    />
                  </div>
                </div>
              </div>

              {/* Reset Storage */}
              <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-rose-200">Reset Active Save Data</div>
                  <div className="text-xs text-rose-300/70 mt-0.5">
                    Resets <code className="text-amber-300 font-mono">{saveStore.getActiveStorageKey()}</code> to empty state with starter Flickers.
                  </div>
                </div>
                <button
                  onClick={handleResetCurrentSave}
                  className="px-4 py-2 bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold rounded-lg transition-colors shrink-0"
                >
                  Reset Active Save
                </button>
              </div>
            </div>
          )}

          {activeTab === 'seed-parity' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-[#120F1D] border border-white/10 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Deterministic Cross-Target Seed & Input Verifier
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Acceptance Criterion 6: &ldquo;Same core code and data drive both builds; a catch with the same seed and input gives the same result in both.&rdquo;
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Fixed Seed</label>
                    <input
                      type="number"
                      value={testSeed}
                      onChange={(e) => setTestSeed(Number(e.target.value) || 1)}
                      className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Species</label>
                    <select
                      value={testSpecies}
                      onChange={(e) => setTestSpecies(e.target.value as SpeciesId)}
                      className="w-full px-3 py-2 rounded-lg bg-[#1E1A2E] border border-white/10 text-xs text-white"
                    >
                      <option value="flicker">Flicker (City)</option>
                      <option value="mossle">Mossle (Park)</option>
                      <option value="rustle">Rustle (Alley)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Habitat</label>
                    <select
                      value={testHabitat}
                      onChange={(e) => setTestHabitat(e.target.value as HabitatId)}
                      className="w-full px-3 py-2 rounded-lg bg-[#1E1A2E] border border-white/10 text-xs text-white"
                    >
                      <option value="city">City (85/10/5)</option>
                      <option value="park">Park (80/15/5)</option>
                      <option value="alley">Alley (85/10/5)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Tap Timestamp (ms)</label>
                    <input
                      type="number"
                      value={testTapElapsedMs}
                      onChange={(e) => setTestTapElapsedMs(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-white font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-white/5 border border-white/10 font-mono text-xs text-amber-100 space-y-1 tabular-nums">
                  <div>
                    Result Quality: <strong className="text-amber-300">{seedParityResult.quality}</strong> (Normalized Ring Radius: {seedParityResult.normalizedRingRadius.toFixed(3)}, Target: {seedParityResult.targetRadius})
                  </div>
                  {seedParityResult.pet ? (
                    <div>
                      Rolled Eye Colour: <strong className="text-emerald-300">{seedParityResult.pet.eyeColour}</strong> → Element: <strong className="text-emerald-300">{seedParityResult.pet.element}</strong> · Variant: <strong className="text-amber-300">{seedParityResult.pet.variant}</strong>
                    </div>
                  ) : (
                    <div className="text-rose-300">No pet rolled on Fail timing (try ~1020 ms for Flicker Perfect sweet spot at 1.5s fast cycle).</div>
                  )}
                </div>
              </div>

              {/* Save & Migration Controls */}
              <div className="p-4 rounded-xl bg-[#120F1D] border border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Save Schema & Persistence Verification</h3>
                  <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                    Schema v{saveData.schemaVersion} · Owned Pets: {saveData.ownedPets.length} · Last Autosaved: {new Date(saveData.lastSavedAt).toLocaleTimeString()}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={handleLoadSampleLegacySave}
                    className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-amber-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    Test Legacy v0 Save Migration
                  </button>
                  <button
                    onClick={() => {
                      onResetSave();
                      setStatusMessage('Save data reset to fresh Milestone 1 state.');
                    }}
                    className="px-3 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-semibold text-rose-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    Reset Save Data
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'm2-basim' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#120F1D] border border-amber-400/30 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-amber-200">
                    Milestone 2 Scaffold & Basim Decisions Tracker
                  </h3>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40">
                    Strict Zero-Guessing Policy
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  In accordance with explicit instructions, no genetics formula, hatch duration, Royal inheritance odds, or progression unlock numbers have been invented. All structural interfaces, timer pure functions, and lossless v2 save persistence are active, with design values waiting on Basim.
                </p>
              </div>

              <div className="space-y-3">
                {UNASSIGNED_DECISIONS_WAITING_ON_BASIM.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl bg-white/5 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <span>{d.title}</span>
                      </div>
                      <div className="text-xs text-slate-300 mt-1">
                        {d.details}
                      </div>
                    </div>
                    <span className="self-start sm:self-center px-2.5 py-1 rounded text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30 whitespace-nowrap">
                      {d.status}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 space-y-2">
                <div className="font-bold text-amber-200">Verified Scaffold Behaviors:</div>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li>2 walkable nest spots placed in the Park Corner with interaction prompts.</li>
                  <li>Player starts with exactly 2 unlocked nest slots; slots 3 & 4 show &ldquo;Waiting on Basim&rdquo;.</li>
                  <li>Player level counter computed as: (pets caught) + (pets bred).</li>
                  <li>Conception timestamp stored in ISO 8601 wall-clock format so reload preserves nest state.</li>
                  <li>All eggs appear visually identical with no hints of eye colour, element, or Royal status.</li>
                  <li>Hatching is gated with explicit &ldquo;Hatch rules waiting on Basim&rdquo; status.</li>
                  <li>Carried (hidden) allele is strictly shielded from all UI displays and cards.</li>
                  <li>Legacy M1 pets retain 100% of their fields with zero data loss on save migration.</li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'roblox-guide' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200 leading-relaxed">
                <strong>STATUS: EXPLICITLY UNTESTED IN ROBLOX</strong><br />
                The Luau server script and Rojo configuration below are preliminary architecture stubs. Unconditional Perfect resolution and complete DataStore read/write remain UNTESTED until the browser prototype loop is validated and locked. No cross-platform parity is claimed from this reference guide.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {OWNER_STEP_BY_STEP_GUIDE.map((item) => (
                  <div
                    key={item.step}
                    className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1.5"
                  >
                    <div className="text-xs font-bold text-amber-300">
                      0{item.step}. {item.title}
                    </div>
                    <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                      {item.instructions}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-[#110E1B] border border-white/10">
                  <div className="text-xs font-semibold text-amber-200 mb-2">
                    default.project.json (Rojo Sync Config)
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto max-h-48">
                    {ROJO_PROJECT_JSON}
                  </pre>
                </div>
                <div className="p-3.5 rounded-xl bg-[#110E1B] border border-white/10">
                  <div className="text-xs font-semibold text-amber-200 mb-2">
                    Server-Authoritative Roblox CatchService.server.luau
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto max-h-48">
                    {ROBLOX_SERVER_CATCH_SERVICE_LUAU}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
