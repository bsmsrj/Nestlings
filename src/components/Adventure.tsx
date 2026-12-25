import type {Twin} from '../game/twins';
import { useState } from 'react';
import { SPECIES_LIST, SPECIES_BY_ID, TUNING, type SpeciesId } from '../core/rules';
import { PawIcon, CloseIcon } from './Icons';
import type { SaveDataV2 } from '../core/saveStore';
import { formName } from '../core/forms';

const glyphs = {
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5',
  full: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  play: 'M7 4L20 12L7 20Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  star: 'M12 2l3 6.5 7 1-5 5 .9 7L12 18l-5.9 3.5 1-7-5-5 7-1Z',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z',
  egg: 'M19 14a7 7 0 1 1-14 0C5 9 9 3 12 3s7 6 7 11ZM9 14l1-3',
};
export function Glyph({ id }: { id: keyof typeof glyphs }) {
  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill={id === 'play' || id === 'star' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={glyphs[id]} />
    </svg>
  );
}

function Wordmark() {
  return (
    <svg className="wordmark" viewBox="0 0 660 245" role="img" aria-label="Nestlings">
      <defs>
        <linearGradient id="cream" x2="0" y2="1">
          <stop stopColor="#fffef2" />
          <stop offset=".62" stopColor="#fff5cd" />
          <stop offset="1" stopColor="#ffd46e" />
        </linearGradient>
        <path id="arch" d="M24 177 Q330 97 636 177" />
        <text id="logo" fontSize="150" letterSpacing="-3" textAnchor="middle">
          <textPath href="#arch" startOffset="50%">
            Nestlings
          </textPath>
        </text>
      </defs>
      <g strokeLinejoin="round">
        <use href="#logo" y="11" stroke="#123b40" strokeWidth="22" />
        <use href="#logo" stroke="#185456" strokeWidth="22" />
        <use href="#logo" y="5" stroke="#ba6426" strokeWidth="2" fill="#ba6426" />
        <use href="#logo" fill="url(#cream)" />
        <g stroke="#185456" strokeWidth="8" fill="#a5dd55">
          <path d="M364 41Q356 1 310 10Q316 48 364 41Z" />
          <path d="M364 41Q372 1 414 6Q408 41 364 41Z" fill="#63c878" />
        </g>
        <path d="M363 39l-29-19 23 21zm2 1 26-24-21 24z" fill="#388851" />
        <path
          d="M95 65q3-21 16-24-14-3-16-22-2 18-17 22 15 4 17 24M563 52q3-13 12-16-10-3-12-16-3 13-12 16 10 4 12 16"
          fill="#fff9c0"
        />
      </g>
    </svg>
  );
}

export function FieldGuide({ touch, close }: { touch: boolean; close: () => void }) {
  const [selected, select] = useState(0);
  const pet = SPECIES_LIST[selected];
  return (
    <div className="guide-back" onClick={close}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Field guide"
        className="guide"
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <Glyph id="book" />
          <h2>Field guide</h2>
          <button className="round" onClick={close} aria-label="Close guide">
            <CloseIcon />
          </button>
        </header>
        <div className="guide-tabs">
          {SPECIES_LIST.map((s, i) => (
            <button key={s.id} aria-pressed={i === selected} onClick={() => select(i)}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="guide-content">
          <img src={pet.conceptArt} alt={pet.name} />
          <div>
            <h3>{['City rooftops', 'Park meadow', 'Brick alleys'][selected]}</h3>
            <p>
              {
                [
                  'Look beside the street lamps or climb the ramp to the roof. Listen for a chime.',
                  'Look beneath the trees and by the pond. Approach slowly to keep Mossle asleep.',
                  'Follow the rattle of a bottle cap past the crates. Rustle moves fast when startled.',
                ][selected]
              }
            </p>
          </div>
        </div>
        <h3>How to catch a Nestling</h3>
        <ol>
          {(touch
            ? [
                'Drag the left stick to move. Drag the view to look around.',
                'Ease the stick forward to sneak within ' + TUNING.catchRangeMeters + ' m.',
                'Tap Catch. Watch the rhythm, then tap on each blue pulse.',
              ]
            : [
                'Move with WASD and drag to look around. Scroll to zoom.',
                'Hold Shift to sneak within ' + TUNING.catchRangeMeters + ' m. C toggles sneak.',
                'Press Space. Watch the rhythm, then press Space on each blue pulse.',
              ]
          ).map((s, i) => (
            <li key={i}>
              <b>{i + 1}</b>
              {s}
            </li>
          ))}
        </ol>
        <p className="guide-note">
          Catch companions for your party. Care builds trust, and training at NestGym earns XP. Your first
          evolution unlocks at level 13.
        </p>
      </section>
    </div>
  );
}

export function Title({
  dress,twin,choose,
  start,
  guide,
  toggle,
  muted,
  resume,
  touch,
}: {
  dress:()=>void; twin:Twin; choose:(name:Twin)=>void;
  start: () => void;
  guide: () => void;
  toggle: () => void;
  muted: boolean;
  resume: boolean;
  touch: boolean;
}) {
  return (
    <main className="welcome">
      <div className="sun-dust" aria-hidden="true">
        {Array.from({ length: 22 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 47) % 100) + '%',
              top: ((i * 23) % 94) + 6 + '%',
              animationDelay: -i * 1.83 + 's',
            }}
          />
        ))}
      </div>
      <div className="system-buttons">
        <button
          className="round"
          title={muted ? 'Enable sound' : 'Mute sound'}
          aria-label={muted ? 'Enable sound' : 'Mute sound'}
          onClick={toggle}
        >
          <Glyph id={muted ? 'muted' : 'sound'} />
        </button>
        {document.fullscreenEnabled && (
          <button
            className="round"
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            <Glyph id="full" />
          </button>
        )}
      </div>
      <div className="title-menu">
        <Wordmark />
        <div className="twins" role="group" aria-label="Choose your explorer">
          {(['Hana','Haru'] as const).map(name=><button key={name} aria-pressed={name===twin}
            onClick={e=>{choose(name);e.currentTarget.blur()}}>{name}</button>)}
        </div>
        <button className="play" onClick={start}>
          <Glyph id="play" />
          {resume ? 'Continue' : 'Start adventure'}
        </button>
        <div className="title-choices">
        <button className="guide-button" onClick={dress}>Dress up</button>
        <button className="guide-button" onClick={guide}>
          <Glyph id="book" />
          Field guide
        </button></div>
      </div>
      {!touch && (
        <div className="enter-hint">
          <kbd>Enter</kbd> to {resume ? 'continue' : 'play'}
        </div>
      )}
    </main>
  );
}

type Wild = { species: SpeciesId; distance: number; isFleeing: boolean; mood: string };
export function Trail({
  save,
  near,
  catching,
  touch,
  sneak,
  guide,
  hidden,
  ready,
}: {
  save: SaveDataV2;
  near: Wild | null;
  catching: boolean;
  touch: boolean;
  sneak: boolean;
  guide: () => void;
  hidden: boolean;
  ready: boolean;
}) {
  const caught = SPECIES_LIST.filter((s) => save.encyclopedia[s.id]?.unlocked);
  const lead = save.ownedPets.find((p) => p.id === save.activeCompanionId);
  const target = near && !near.isFleeing && near.distance < 12 ? near : null;
  const inRange = target && target.distance <= TUNING.catchRangeMeters;
  const name = target ? SPECIES_BY_ID[target.species].name : '';
  const task = catching
    ? 'Watch, then repeat the rhythm'
    : inRange
      ? (touch ? 'Tap Catch for ' : 'Press Space for ') + name
      : target
        ? (sneak ? 'Stay quiet near ' : 'Sneak up on ') + name
        : !caught.length
          ? 'Find a wild Nestling'
          : caught.length < 3
            ? 'Discover all three species'
            : lead
              ? 'Train ' + formName(lead) + ' at NestGym'
              : 'Choose a party leader';
  const hint = catching
    ? 'Watch the heart'
    : target
      ? target.distance.toFixed(1) +
        ' m  ·  ' +
        (inRange
          ? 'Watch, then repeat the rhythm'
          : sneak
            ? 'Move within ' + TUNING.catchRangeMeters + ' m'
            : touch
              ? 'Ease the stick forward'
              : 'Hold Shift to sneak')
      : caught.length === 3
        ? 'Open the map to find your way'
        : 'Follow the gold dots on your map';
  return (
    <>
      {!hidden && (
        <button
          className={'trail ' + (inRange || catching ? 'ready' : '')}
          onClick={guide}
          disabled={catching}
          aria-label="Open field guide"
        >
          {target ? <img src={SPECIES_BY_ID[target.species].conceptArt} alt="" /> : <Glyph id="compass" />}
          <span>
            <strong>{task}</strong>
            <small>{hint}</small>
          </span>
        </button>
      )}
      {!touch && !hidden && !catching && !ready && (
        <div className="key-strip">
          <kbd>WASD</kbd> Move <kbd>Drag</kbd> Look <kbd>X</kbd> Run <kbd>Shift</kbd> Sneak <kbd>Space</kbd> Catch{' '}
          <kbd>G</kbd> Map
        </div>
      )}
      {lead && !touch && (
        <div className="buddy">
          <PawIcon /> {formName(lead)}{' '}
          <span>♥ {Math.floor((save.companionBonds?.[lead.id]?.bondXp || 0) / 10)}%</span>
        </div>
      )}
    </>
  );
}
