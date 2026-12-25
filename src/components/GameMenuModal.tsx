import {soundEngine} from '../audio/soundEngine';
import React, { useState } from 'react';
import { CloseIcon, MenuIcon } from './Icons';
import { SaveDataV2, saveStore } from '../core/saveStore';
import { calculatePlayerLevelFromXp, getTotalXpForLevel, getLevelCost } from '../core/genetics';
import {
  getCreatureLevelAndProgress,
  getBondCeiling,
  isPetEligibleToEvolve,
  getCreatureTotalXpForLevel,
  ELEMENTS_BY_ID,
  CatchDifficultyClass,
  CATCH_DIFFICULTY_TIERS,
} from '../core/rules';

export interface GameMenuModalProps {
  dress:()=>void;
  onTitle:()=>void;
  onGuide:()=>void;
  isOpen: boolean;
  saveData: SaveDataV2;
  isMuted: boolean;
  cameraSubjectMode: 'player' | 'pet';
  royalTestBoost: boolean;
  instantHatchTest: boolean;
  catchDifficultyOverride?: CatchDifficultyClass;
  onSetCatchDifficultyOverride?: (tier: CatchDifficultyClass) => void;
  onToggleMute: () => void;
  onSetCameraSubject: (mode: 'player' | 'pet') => void;
  onResetCamera: () => void;
  onPanCamera: (deltaYaw: number) => void;
  onTeleportPlayer: (x: number, z: number, targetYaw?: number) => void;
  onRespawnAllPets: () => void;
  onResume: () => void;
  onOpenEncyclopedia: () => void;
  onOpenBreeding: () => void;
  onOpenDevTools: () => void;
  onUpdateSave?: (nextSave: SaveDataV2) => void;
  onTriggerEvolutionForPet?: (petId: string) => void;
}

export const GameMenuModal: React.FC<GameMenuModalProps> = ({
  dress,onTitle,onGuide,isOpen,
  saveData,
  isMuted,
  cameraSubjectMode,
  royalTestBoost,
  instantHatchTest,
  catchDifficultyOverride = 'common',
  onSetCatchDifficultyOverride,
  onToggleMute,
  onSetCameraSubject,
  onResetCamera,
  onPanCamera,
  onTeleportPlayer,
  onRespawnAllPets,
  onResume,
  onOpenEncyclopedia,
  onOpenBreeding,
  onOpenDevTools,
  onUpdateSave,
  onTriggerEvolutionForPet,
}) => {
  const [levels,setLevels] = useState(()=>({effects:soundEngine.volume('effects'),ambience:soundEngine.volume('ambience')}));
  const [activeTab, setActiveTab] = useState<'menu' | 'settings' | 'devtools'>('menu');
  const [devSelectedPetId, setDevSelectedPetId] = useState<string>('');
  const [customXpInput, setCustomXpInput] = useState<string>('');

  if (!isOpen) return null;

  const activeTargetPetId =
    devSelectedPetId ||
    saveData.partySlots?.[0] ||
    saveData.activeCompanionId ||
    saveData.ownedPets[0]?.id ||
    '';
  const targetPet = saveData.ownedPets.find((p) => p.id === activeTargetPetId) || saveData.ownedPets[0] || null;
  const targetPetLvl = targetPet ? getCreatureLevelAndProgress(targetPet.creatureXp ?? 0) : null;
  const targetBond = targetPet
    ? (saveData.companionBonds || {})[targetPet.id] || { bondXp: 0, bondLevel: 1 }
    : { bondXp: 0, bondLevel: 1 };
  const targetBondCeiling =
    targetPetLvl && targetPet
      ? getBondCeiling(targetPetLvl.level, targetPet.evolutionStage ?? 0)
      : 600;
  const isTargetEligible = targetPet ? isPetEligibleToEvolve(targetPet, targetBond.bondXp) : false;

  const handleSetCreatureXp = (xp: number) => {
    if (!targetPet) return;
    const safeXp = Math.max(0, Math.floor(xp));
    const nextPets = saveData.ownedPets.map((p) =>
      p.id === targetPet.id ? { ...p, creatureXp: safeXp, evolutionDeclinedStage: undefined } : p
    );
    const nextSave: SaveDataV2 = {
      ...saveData,
      ownedPets: nextPets,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    onUpdateSave?.(nextSave);
  };

  const handleSet1000Bond = () => {
    if (!targetPet) return;
    const nextBonds = { ...(saveData.companionBonds || {}) };
    nextBonds[targetPet.id] = { bondXp: 1000, bondLevel: 5 };
    const nextSave: SaveDataV2 = {
      ...saveData,
      companionBonds: nextBonds,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    onUpdateSave?.(nextSave);
  };

  const handleResetEvolutionStage = () => {
    if (!targetPet) return;
    const nextPets = saveData.ownedPets.map((p) =>
      p.id === targetPet.id ? { ...p, evolutionStage: 0, evolutionDeclinedStage: undefined } : p
    );
    const nextSave: SaveDataV2 = {
      ...saveData,
      ownedPets: nextPets,
      lastSavedAt: new Date().toISOString(),
    };
    saveStore.save(nextSave);
    onUpdateSave?.(nextSave);
  };

  const currentXp = saveData.xp || 0;
  const playerLevel = calculatePlayerLevelFromXp(currentXp);
  const currentLevelBaseXp = getTotalXpForLevel(playerLevel);
  const nextLevelCost = getLevelCost(playerLevel);
  const xpIntoCurrentLevel = currentXp - currentLevelBaseXp;
  const xpProgressPct = Math.min(100, Math.max(0, (xpIntoCurrentLevel / nextLevelCost) * 100));

  const totalCaught = saveData.ownedPets.length;
  const royalCount = saveData.ownedPets.filter((p) => p.variant === 'Royal').length;
  const dexUnlockedCount = Object.values(saveData.encyclopedia).filter((entry) => entry?.unlocked).length;
  const dexTotalCount = Object.keys(saveData.encyclopedia).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pause Menu & Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-150 pointer-events-auto select-none"
      onClick={onResume}
    >
      <div
        className="relative w-full max-w-xl max-h-[92vh] flex flex-col bg-[#14111F] border border-amber-400/40 rounded-3xl p-5 sm:p-7 shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Row with Player Level & Close Button */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <MenuIcon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-amber-100 leading-tight">Paused</h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-bold">
                  Lvl {playerLevel}
                </span>
                <span className="text-xs text-slate-400">
                  {xpIntoCurrentLevel} / {nextLevelCost} XP ({xpProgressPct.toFixed(0)}%)
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onResume}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
            aria-label="Resume game"
            title="Resume (Esc)"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Level XP Bar (Moved from live HUD into menu) */}
        <div className="my-3 p-3 rounded-2xl bg-[#181426] border border-white/10">
          <div className="flex items-center justify-between text-xs mb-1.5 font-medium">
            <span className="text-slate-300">Trainer Progression</span>
            <span className="text-amber-300 font-mono">
              Total XP: {currentXp} · {totalCaught} Caught ({royalCount} ★ Royal)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-black/60 border border-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${xpProgressPct}%` }}
            />
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10 mb-4">
          <button
            onClick={() => setActiveTab('menu')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'menu'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Adventure
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'settings'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Controls
          </button>
          {import.meta.env.DEV && <button
            onClick={() => setActiveTab('devtools')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'devtools'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Studio
          </button>}
        </div>

        {/* TAB 1: Main Menu & Navigation Hub */}
        {activeTab === 'menu' && (
          <div className="space-y-3">
            <button
              onClick={onResume}
              className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm shadow-lg transition-transform active:scale-[0.99] flex items-center justify-between"
            >
              <span>▶ Resume Game</span>
              <span className="text-xs font-mono font-bold opacity-80">Esc</span>
            </button>

            <div className="menu-links"><button onClick={dress}>Dress up</button><button onClick={onGuide}>Field guide</button><button onClick={onTitle}>Title screen</button></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Encyclopedia Modal direct trigger */}
              <button
                onClick={() => {
                  onResume();
                  onOpenEncyclopedia();
                }}
                className="p-4 rounded-2xl bg-[#181426] hover:bg-[#201b33] border border-white/15 text-left transition-all active:scale-[0.99] group"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xl">📖</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/10 text-amber-200">
                    {`${dexUnlockedCount}/${dexTotalCount} Dex`}
                  </span>
                </div>
                <div className="font-bold text-amber-100 group-hover:text-amber-300 transition-colors">
                  Field journal
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  View all caught pets, element badges, and genetics history.
                </div>
              </button>

              {/* Breeding Modal direct trigger */}
              <button
                onClick={() => {
                  onResume();
                  onOpenBreeding();
                }}
                className="p-4 rounded-2xl bg-[#181426] hover:bg-[#201b33] border border-amber-400/30 text-left transition-all active:scale-[0.99] group"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xl">🪺</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold">
                    Nests & Eggs
                  </span>
                </div>
                <div className="font-bold text-amber-100 group-hover:text-amber-300 transition-colors">
                  Nests & Breeding
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Pair parent pets, incubate eggs, and hatch new baby Nestlings.
                </div>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: Controls Guide */}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            {/* Audio & Camera Settings */}
            <div className="p-4 rounded-2xl bg-[#181426] border border-white/10 space-y-3">
              <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                Audio & Camera Controls
              </h3>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-300">Master Sound</span>
                <button
                  onClick={onToggleMute}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    isMuted
                      ? 'bg-rose-950/80 border-rose-400 text-rose-200'
                      : 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                  }`}
                >
                  {isMuted ? '🔇 Muted (M)' : '🔊 Audio On (M)'}
                </button>
              </div>

              {(['effects','ambience'] as const).map(key=>(
                <label key={key} className="flex items-center justify-between gap-3 text-xs text-slate-200">
                  <span className="w-24">{key==='effects'?'Effects':'Ambience'}</span>
                  <input className="w-28 grow accent-amber-300" type="range" min="0" max="100"
                    value={levels[key]} disabled={isMuted} onChange={e=>{
                      const value=e.currentTarget.valueAsNumber;
                      soundEngine.setVolume(key,value);
                      setLevels(v=>({...v,[key]:value}));
                    }}/>
                  <span className="w-10 text-right tabular-nums">{levels[key]}%</span>
                </label>
              ))}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                <span className="text-xs text-slate-300">Camera Orbit Subject</span>
                <button
                  onClick={() => onSetCameraSubject(cameraSubjectMode === 'player' ? 'pet' : 'player')}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    cameraSubjectMode === 'pet'
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-white/10 text-slate-200 border-white/20'
                  }`}
                >
                  {cameraSubjectMode === 'pet' ? 'Subject: Nearby Pet' : 'Subject: Player'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-xs text-slate-300">Quick Camera Pan</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onPanCamera(0.45)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-amber-200"
                    title="Pan left (Q)"
                  >
                    ⟲ Left (Q)
                  </button>
                  <button
                    onClick={() => onPanCamera(-0.45)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-amber-200"
                    title="Pan right (R)"
                  >
                    ⟳ Right (R)
                  </button>
                  <button
                    onClick={onResetCamera}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-300"
                    title="Reset behind player"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* Accurate Verified Controls Guide (PC & Mobile) */}
            <div className="p-4 rounded-2xl bg-[#181426] border border-white/10 space-y-2.5">
              <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                Controls
              </h3>
              <div className="space-y-1.5 text-xs text-slate-300">
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Movement</span>
                  <span className="font-mono text-slate-400">W, A, S, D / Arrow Keys</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Sprint Dash</span>
                  <span className="font-mono text-amber-300 font-bold">Hold X / Mobile ⚡</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Sneak / Crouch</span>
                  <span className="font-mono text-slate-400">Shift / C to toggle / Mobile Crouch</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Quick Toss Berries</span>
                  <span className="font-mono text-amber-300 font-bold">Keys [1], [2], [3] / HUD Hotbar</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Companion Follow / Sit</span>
                  <span className="font-mono text-slate-400">Press F / Mobile 🐾</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Pause camera drag</span>
                  <span className="font-mono text-amber-300 font-bold">Hold [Alt]</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Camera Orbit / Look</span>
                  <span className="font-mono text-slate-400">Drag canvas / Q, R</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Heartbeat Sync</span>
                  <span className="font-mono text-emerald-300 font-bold">Space / E / Tap</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Interact with Nest (Park)</span>
                  <span className="font-mono text-slate-400">Press E near nest spot</span>
                </div>
                <div className="flex items-start justify-between py-1 border-b border-white/5">
                  <span className="font-semibold text-amber-100">Pause / Menu</span>
                  <span className="font-mono text-slate-400">Escape / Tab / Top-right Menu</span>
                </div>
                <div className="flex items-start justify-between py-1">
                  <span className="font-semibold text-amber-100">Mobile Touch</span>
                  <span className="font-mono text-slate-400">Left joystick move, bottom-right sneak/catch</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Developer Tools & Test Suite Access */}
        {activeTab === 'devtools' && (
          <div className="space-y-4">
            {/* Quick-Walk Teleports (Moved out of live HUD into Menu) */}
            <div className="p-4 rounded-2xl bg-[#181426] border border-white/10 space-y-2.5">
              <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                Approach Teleports
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    onTeleportPlayer(2.1, -4.0, Math.PI);
                    onResume();
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 text-xs font-semibold"
                >
                  Rooftop Approach (6.8m)
                </button>
                <button
                  onClick={onRespawnAllPets}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 text-xs font-semibold"
                >
                  Respawn All Wild Pets (Reset Startle)
                </button>
              </div>
            </div>

            {/* Catch Difficulty Tier Test Toggle (Lv1 Common .. Lv4 Legendary) */}
            <div className="p-4 rounded-2xl bg-[#181426] border border-amber-400/40 space-y-2.5">
              <div>
                <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">
                  🎯 Catch Difficulty Class Test Toggle
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Higher tiers add beats and tighten timing. Royals add one extra beat. Changes to Royal odds apply on the next spawn.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['common', 'uncommon', 'rare', 'legendary'] as CatchDifficultyClass[]).map((tier) => {
                  const cfg = CATCH_DIFFICULTY_TIERS[tier];
                  const isActive = catchDifficultyOverride === tier;
                  return (
                    <button
                      key={tier}
                      onClick={() => onSetCatchDifficultyOverride?.(tier)}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-400 text-slate-950 border-white shadow-md font-extrabold'
                          : 'bg-black/40 hover:bg-white/10 text-slate-200 border-white/15 font-semibold'
                      }`}
                    >
                      <div className="text-xs leading-tight">{cfg.label}</div>
                      <div
                        className={`text-[10px] font-mono mt-0.5 ${
                          isActive ? 'text-slate-900' : 'text-amber-300/80'
                        }`}
                      >
                        {3+['common','uncommon','rare','legendary'].indexOf(tier)} beats
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                {catchDifficultyOverride === 'common'
                  ? 'Lv1 Common: Startle Stage 1 relocates (tighter timing), Stage 2 relocates (tight timing), 3rd startle or fail despawns (50m respawn).'
                  : catchDifficultyOverride === 'uncommon'
                  ? 'Lv2 Uncommon: Skips Stage 1! 1st startle goes straight to Stage 2 (relocates with tight timing); 2nd startle or fail despawns.'
                  : 'Lv3 Rare / Lv4 Legendary: Only Stage 3 applies — 1st startle or any failed catch immediately flees & despawns (50m random respawn).'}
              </div>
            </div>

            {/* Creature Progression & Evolution Testing Tool */}
            <div className="p-4 rounded-2xl bg-[#181426] border border-amber-400/40 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-amber-100 text-xs flex items-center gap-1.5">
                    <span>⚡ Creature XP & Evolution Tester</span>
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Set creature XP to test level caps and trigger evolution offers.
                  </p>
                </div>
              </div>

              {saveData.ownedPets.length === 0 ? (
                <div className="text-xs text-slate-400 italic">No owned pets yet. Catch a pet first!</div>
              ) : (
                <>
                  {/* Pet Selector */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-300 shrink-0 font-medium">Selected Pet:</span>
                    <select
                      value={activeTargetPetId}
                      onChange={(e) => setDevSelectedPetId(e.target.value)}
                      className="flex-1 bg-black/60 border border-white/20 rounded-xl px-2.5 py-1.5 text-xs text-white"
                    >
                      {saveData.ownedPets.map((p) => {
                        const cLvl = getCreatureLevelAndProgress(p.creatureXp ?? 0);
                        return (
                          <option key={p.id} value={p.id}>
                            {p.variant === 'Royal' ? '★ ' : ''}{p.species} ({p.element}) · Lv.{cLvl.level} (Stg {p.evolutionStage ?? 0})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {targetPet && targetPetLvl && (
                    <div className="p-2.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300">
                          Creature Level: <strong className="text-amber-300 font-mono">Lv.{targetPetLvl.level}</strong> (Stage {targetPet.evolutionStage ?? 0})
                        </span>
                        <span className="font-mono text-slate-300">
                          {targetPet.creatureXp ?? 0} total XP ({targetPetLvl.isMax ? 'MAX' : `${targetPetLvl.currentXp}/${targetPetLvl.nextLevelCost}`})
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300">
                          Bond: <strong className="text-white font-mono">{targetBond.bondXp.toFixed(0)}</strong> / {targetBondCeiling} XP (Cap)
                        </span>
                        <span className={`font-bold ${isTargetEligible ? 'text-emerald-300' : 'text-slate-400'}`}>
                          {isTargetEligible ? '✨ Ready to Evolve!' : 'Evolution Locked'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Level Presets */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => handleSetCreatureXp(getCreatureTotalXpForLevel(13))}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 text-[11px] font-bold"
                      title="Level 13: 3,960 XP (Stage 1 Eligible)"
                    >
                      Set Lv 13 (Stage 1)
                    </button>
                    <button
                      onClick={() => handleSetCreatureXp(getCreatureTotalXpForLevel(34))}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 text-[11px] font-bold"
                      title="Level 34: 17,820 XP (Stage 2 Eligible)"
                    >
                      Set Lv 34 (Stage 2)
                    </button>
                    <button
                      onClick={() => handleSetCreatureXp(getCreatureTotalXpForLevel(50))}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 text-[11px] font-bold"
                      title="Level 50: 34,300 XP (Stage 3 Ready)"
                    >
                      Set Lv 50 (Max)
                    </button>
                    <button
                      onClick={handleSet1000Bond}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-[11px] font-bold"
                      title="Set Bond XP to 1000"
                    >
                      Set 1000 Bond
                    </button>
                    <button
                      onClick={handleResetEvolutionStage}
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 border border-white/20 text-[11px] font-medium"
                      title="Reset pet evolution stage to 0"
                    >
                      Reset Stage (0)
                    </button>
                  </div>

                  {/* Custom Input */}
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      placeholder="Custom XP..."
                      value={customXpInput}
                      onChange={(e) => setCustomXpInput(e.target.value)}
                      className="flex-1 bg-black/60 border border-white/20 rounded-xl px-2.5 py-1 text-xs text-white"
                    />
                    <button
                      onClick={() => {
                        const val = parseInt(customXpInput, 10);
                        if (!isNaN(val)) handleSetCreatureXp(val);
                      }}
                      className="px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
                    >
                      Set XP
                    </button>
                  </div>

                  {/* Trigger Evolution Offer Button */}
                  {targetPet && (
                    <button
                      onClick={() => {
                        onResume();
                        onTriggerEvolutionForPet?.(targetPet.id);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <span>⚡ Open Evolution Offer Modal</span>
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Complete OwnerHandoffModal & Core Test Suite Button */}
            <div className="p-4 rounded-2xl bg-[#181426] border border-amber-400/40 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-amber-100 text-xs">
                    Full Developer Tools & Core Tests
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Open the complete suite: Dev Mode isolation, instant hatch toggle ({instantHatchTest ? 'ON' : 'OFF'}), Royal boost ({royalTestBoost ? '25%' : '1%'}), seed parity, and test runner.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  onResume();
                  onOpenDevTools();
                }}
                className="w-full min-h-[42px] py-2 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
              >
                <span>⚡ Open Core Verification & Dev Tools</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <span>Nestlings</span>
          <button
            onClick={onResume}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 font-semibold text-xs transition-colors"
          >
            Resume
          </button>
        </div>
      </div>
    </div>
  );
};
