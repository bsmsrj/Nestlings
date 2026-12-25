import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Footprints, Shield, Sparkles, Sun, Target, Trophy, X } from 'lucide-react';
import { formName } from '../core/forms';
import { drills, Round, retrain, rewardTraining, type Drill } from '../core/gym';
import {
  TRAINING_STATS, TRAINING_BUDGET, totalTrained, POST_FINAL_STAT_CAP_PER_STAT,
  getCreatureLevelAndProgress,
  refreshTrainingAllowance,
  SPECIES_BY_ID,
  type OwnedPet,
} from '../core/rules';
import type { SaveDataV2 } from '../core/saveStore';
import { court } from '../game/gymCourt';
import { soundEngine } from '../audio/soundEngine';
import './gym.css';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  saveData: SaveDataV2;
  onUpdateSave: (data: SaveDataV2) => void;
  initialId?: string;
};
const marks = { focus:Target, power:Sparkles, relay: Footprints, pods: Target, guard: Shield, link: Sparkles, ward: Sun };
const ids = Object.keys(drills) as Drill[];
const tones = ['#dca271', '#c2d7e7', '#ffce67'];
function scoreLabel(score: number, goal: string) {
  return score + ' ' + (score === 1 && goal === 'points' ? 'point' : goal);
}

function Training({
  pet,
  drill,
  saveData,
  onDone,
}: {
  pet: OwnedPet;
  drill: Drill;
  saveData: SaveDataV2;
  onDone: (n: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    actor = useRef<HTMLCanvasElement>(null);
  const round = useRef<Round | null>(null);
  const [live, setLive] = useState({
    score: 0,
    combo: 0,
    time: drills[drill].length,
    misses: 0,
    ready: 3,
    holding: -1,
    paused: false,
  });
  const ready = useRef(false);
  const paused = useRef(false);
  const result = useRef(onDone);
  result.current = onDone;
  const config = drills[drill];
  const record = saveData.gymRecords?.[config.stat] ?? 0;
  const target = config.medals.find((v) => v > live.score);
  const shortcuts =
    config.keys.length === 1
      ? ['Space']
      : drill === 'guard'
        ? ['←', '→']
        : drill === 'link'
          ? ['↑', 'Space', '↓']
          : ['1', '2', '3'];
  const heldPointer = useRef<number | null>(null);

  useEffect(() => {
    const view = court(canvas.current!, actor.current!, pet);
    const r = new Round(drill);
    r.cue = (name, n) => soundEngine.arcade(name, n);
    round.current = r;
    let frame = 0,
      previous = performance.now(),
      countdown = 3,
      last = '',
      complete = false;
    const advance = (now: number) => {
      const dt = Math.max(0, Math.min(0.15, (now - previous) / 1000));
      previous = now;
      if (!paused.current) {
        if (countdown > 0) {
          countdown -= dt;
          if (countdown <= 0) {
            ready.current = true;
            soundEngine.arcade('start');
          }
        } else r.step(dt);
        view.draw(r, r.t + 3 - countdown);
      }
      const status = {
        score: r.score,
        time: Math.max(0, Math.ceil(r.duration - r.t)),
        combo: r.combo,
        misses: r.misses,
        ready: Math.max(0, Math.ceil(countdown)),
        holding: r.holding,
        paused: paused.current,
      };
      const snapshot = JSON.stringify(status);
      if (snapshot !== last) {
        setLive(status);
        last = snapshot;
      }
      if (r.done) {
        if (!complete) {
          complete = true;
          ready.current = false;
          result.current(r.score);
        }
        return;
      }
      frame = requestAnimationFrame(advance);
    };
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const i =
        config.keys.length === 1
          ? ['ArrowUp', 'Space'].includes(e.code)
            ? 0
            : -1
          : drill === 'guard'
            ? ['ArrowLeft', 'ArrowRight'].indexOf(e.code)
            : drill === 'link'
              ? ['ArrowUp', 'Space', 'ArrowDown'].indexOf(e.code)
              : ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (i < 0) return;
      e.preventDefault();
      if (!ready.current || paused.current || e.repeat) return;
      if (e.type === 'keydown') r.press(i);
      else r.release(i);
    };
    const blur = () => {
      if (!complete) {
        paused.current = true;
        r.release(undefined, false);
        heldPointer.current = null;
      }
    };
    window.addEventListener('blur', blur);
    window.addEventListener('keyup', key);
    window.addEventListener('keydown', key);
    document.addEventListener('visibilitychange', blur);
    frame = requestAnimationFrame(advance);
    return () => {
      ready.current = false;
      window.removeEventListener('blur', blur);
      window.removeEventListener('keyup', key);
      window.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', blur);
      cancelAnimationFrame(frame);
      view.dispose();
    };
  }, [pet, drill]);

  function aim(e: React.PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    round.current?.aim(
      (800 * (e.clientX - box.left)) / box.width,
      (344 * (e.clientY - box.top)) / box.height,
    );
  }
  function controls(lane: number) {
    return {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (!ready.current || heldPointer.current !== null || paused.current || e.button !== 0) return;
        e.preventDefault();
        heldPointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        round.current?.press(lane);
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
        if (heldPointer.current !== e.pointerId) return;
        heldPointer.current = null;
        round.current?.release(lane);
      },
      onPointerCancel: () => {
        heldPointer.current = null;
        round.current?.release(lane, false);
      },
    };
  }
  const tap = controls(drill === 'link' ? 1 : 0);
  return (
    <>
      <div className="gym-score">
        <strong>{scoreLabel(live.score, config.goal)}</strong>
        <span>{drill === 'pods' ? '♥'.repeat(Math.max(0, 3 - live.misses)) : live.combo + ' streak'}</span>
        <span>{target ? 'Next medal at ' + target : 'Gold earned'}</span>
        <b>{live.time}s</b>
      </div>
      <div className="court">
        <canvas
          ref={canvas}
          aria-label={config.name + ' course'}
          {...(config.keys.length === 1
            ? tap
            : drill === 'link'
              ? {
                  ...tap,
                  onPointerDown: (e) => {
                    aim(e);
                    tap.onPointerDown(e);
                  },
                  onPointerMove: (e) => {
                    if (heldPointer.current === e.pointerId) aim(e);
                  },
                }
              : {})}
        />
        <canvas ref={actor} aria-hidden="true" />
        {live.paused ? (
          <div className="gym-count">
            <button
              onClick={() => {
                paused.current = false;
              }}
            >
              Resume
            </button>
          </div>
        ) : (
          live.ready > 0 && (
            <div className="gym-count">
              <strong>{live.ready}</strong>
              <span>{config.tip}</span>
            </div>
          )
        )}
      </div>
      <div className="gym-input">
        {config.keys.map((k, i) => (
          <button
            key={k}
            aria-label={k}
            aria-pressed={live.holding === i}
            {...controls(i)}
            onClick={(e) => {
              if (e.detail === 0 && ready.current && !paused.current) {
                round.current?.press(i);
                round.current?.release(i);
              }
            }}
          >
            {drill === 'ward' && ['☀ ', '☾ ', '★ '][i]}
            {k}
            <kbd>{shortcuts[i]}</kbd>
          </button>
        ))}
      </div>
      <p className="gym-tip">
        {config.instructions} <b>Best {Math.max(live.score, record)}</b>
      </p>
    </>
  );
}

export function TrainingModal({ isOpen, onClose, saveData, onUpdateSave, initialId }: Props) {
  const list = saveData.ownedPets;
  const [petId, select] = useState(initialId || saveData.activeCompanionId || list[0]?.id);
  const pet = list.find((p) => p.id === petId) ?? list[0];
  const [drill, choose] = useState<Drill>('relay');
  const [step, setStep] = useState<'lobby' | 'active' | 'result'>('lobby');
  const [earned, show] = useState<ReturnType<typeof rewardTraining> | null>(null);
  const config = drills[drill],
    Mark = marks[drill];
  const [draft,edit]=useState<OwnedPet['trainedStats']>();
  const spent=totalTrained(pet?.trainedStats);
  const spare=spent-totalTrained(draft);
  const full=spent>=TRAINING_BUDGET;
  const post = (pet?.evolutionStage ?? 0) >= 3;
  const bank = pet ? refreshTrainingAllowance(saveData, pet.id).remaining : 0;
  function back() {
    if(draft) edit(undefined);
    else if (step === 'lobby') onClose();
    else setStep('lobby');
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  });
  if (!isOpen) return null;
  function complete(score: number) {
    const out = rewardTraining(saveData, pet.id, drill, score);
    show(out);
    setStep('result');
    onUpdateSave(out.next);
    soundEngine.arcade(out.medal === 'none' ? 'land' : 'clear');
  }
  const start = () => {
    soundEngine.notifyUserGesture();
    setStep('active');
  };
  return (
    <div className="gym-shade">
      <section className={'gym-panel ' + step} role="dialog" aria-modal="true" aria-label="NestGym">
        <header>
          {step !== 'lobby' && (
            <button onClick={back} aria-label="Choose another exercise">
              <ChevronLeft />
            </button>
          )}
          <h2>{step === 'lobby' ? 'NestGym' : config.name}</h2>
          {pet && (
            <span>{step === 'lobby' ? bank + ' XP banked' : formName(pet) + '  ·  ' + config.stat}</span>
          )}
          <button onClick={onClose} aria-label="Leave gym">
            <X />
          </button>
        </header>
        {!pet ? (
          <div className="empty-gym">
            <h3>Catch a training partner</h3>
            <p>Look for Flicker by the lamp in the plaza.</p>
            <button className="gym-cta" onClick={onClose}>
              Back to town
            </button>
          </div>
        ) : step === 'lobby' ? (
          <>
            <div className="trainee">
              <img src={SPECIES_BY_ID[pet.species].conceptArt} alt="" />
              <label>
                Training partner
                <select aria-label="Training partner" value={pet.id} disabled={!!draft} onChange={(e) => select(e.target.value)}>
                  {list.map((p, i) => (
                    <option key={p.id} value={p.id}>
                      {formName(p)} · Lv. {getCreatureLevelAndProgress(p.creatureXp ?? 0).level} · #{i + 1}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {post && <div className="gym-budget">
              <div><strong>Specialization · {spent} / {Math.max(spent,TRAINING_BUDGET)}</strong>
                {spent>0 && <button onClick={()=>edit(draft?undefined:{...pet.trainedStats})}>{draft?'Cancel':'Retrain'}</button>}
              </div>
              <small>{draft?spare+' points left to assign. Remove a point to move it elsewhere.':
                full?'Budget filled. Retrain for free or play for a personal best.':'Earn points in drills. Each stat can gain up to '+POST_FINAL_STAT_CAP_PER_STAT+'.'}</small>
              {draft && TRAINING_STATS.map(stat=>{
                const n=draft[stat]??0;
                const add=(delta:number)=>edit({...draft,[stat]:n+delta});
                return <div key={stat}><span>{stat}</span>
                  <button aria-label={'Decrease '+stat} disabled={!n} onClick={()=>add(-1)}>−</button>
                  <b>{n}</b>
                  <button aria-label={'Increase '+stat} disabled={!spare||n>=POST_FINAL_STAT_CAP_PER_STAT} onClick={()=>add(1)}>+</button>
                </div>
              })}
              {draft&&<button className="gym-cta" disabled={!!spare} onClick={()=>{
                onUpdateSave(retrain(saveData,pet.id,draft));edit(undefined);
              }}>Apply changes</button>}
            </div>}
            {!draft&&<div className="gym-select">
              <div className="gym-list">
                {ids.map((id) => {
                  const Icon = marks[id];
                  return (
                    <button
                      key={id}
                      aria-pressed={id === drill}
                      onClick={() => {
                        choose(id);
                        soundEngine.arcade('land');
                      }}
                    >
                      <Icon />
                      <span>
                        {drills[id].name}
                        <small>{drills[id].stat}{post?' +'+(pet.trainedStats?.[drills[id].stat]??0):''}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="gym-info">
                <div className="exercise-banner">
                  <Mark />
                  <span>
                    {config.stat} · {config.length}s
                  </span>
                  <h3>{config.name}</h3>
                </div>
                <div className="gym-explain">
                  <b>{config.tip}</b>
                  <p>{config.instructions}</p>
                  <div className="gym-goals">
                    {config.medals.map((v, i) => (
                      <span key={v}>
                        <Trophy size={16} color={tones[i]} />
                        {v}
                      </span>
                    ))}
                    <small>Best {saveData.gymRecords?.[config.stat] ?? 0}</small>
                  </div>
                  <small>
                    {post
                      ? full || (pet.trainedStats?.[config.stat] ?? 0) >= POST_FINAL_STAT_CAP_PER_STAT
                        ? config.stat + ' training complete. Play for a personal best.'
                        : 'Earn permanent ' + config.stat + ' points at 200 XP each.'
                      : 'Medals earn creature and bond XP. Stat points unlock after final evolution.'}
                  </small>
                  <button className="gym-cta" onClick={start}>
                    {bank < (post ? 200 : 1) || (post && (full || (pet.trainedStats?.[config.stat] ?? 0) >= POST_FINAL_STAT_CAP_PER_STAT))
                      ? 'Practice'
                      : 'Start training'}
                  </button>
                </div>
              </div>
            </div>}
          </>
        ) : step === 'active' ? (
          <Training drill={drill} pet={pet} saveData={saveData} onDone={complete} />
        ) : (
          earned && (
            <div className="gym-result" role="status">
              <Trophy
                size={54}
                color={tones[config.medals.filter((n) => n <= earned.score).length - 1] || '#bad6d6'}
              />
              <h3>{earned.medal === 'none' ? 'Practice complete' : earned.medal + ' medal'}</h3>
              <p>
                {scoreLabel(earned.score, config.goal)} {earned.record ? ' · Personal best' : ''}
              </p>
              <div className="gym-payout">
                <span>
                  {earned.after ? '+' + earned.points + ' ' + earned.stat : '+' + earned.xp + ' creature XP'}
                </span>
                <span>+{earned.bond} bond XP</span>
              </div>
              <p>
                {earned.full?'Training budget filled':earned.capped
                  ? earned.stat + ' training complete'
                  : earned.medal === 'none'
                    ? 'Reach ' + config.medals[0] + ' for bronze'
                    : earned.remaining + ' XP left in the bank'}
              </p>
              <button className="gym-cta" onClick={start}>
                Play again
              </button>
              <button className="gym-other" onClick={back}>
                Choose another exercise
              </button>
            </div>
          )
        )}
      </section>
    </div>
  );
}
