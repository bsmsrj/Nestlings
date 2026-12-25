import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Flower2,
  Feather,
  LockKeyhole,
  Minus,
} from 'lucide-react';
import './dressing.css';
import { useRef, useState } from 'react';
import type { Twin } from '../game/twins';
import { freshFamily, names, outfit, swatches, type Family, type Look } from '../game/art/styling';

import type { Act } from '../game/art/performance';
const actions: Record<Act, string> = {
  Idle: 'Idle',
  Signature: 'Greeting',
  Walk: 'Walk',
  Run: 'Run',
  Sneak: 'Sneak',
  Crouch: 'Crouch',
  Catch: 'Catch',
  Celebrate: 'Celebrate',
};
const order = Object.keys(actions) as Act[];
export interface PortraitPose {
  action: Act;
  angle: number;
  zoom: boolean;
}
export function DressingRoom({
  twin,
  choose,
  family,
  change,
  pose,
  close,
  unlocked,
}: {
  unlocked: boolean[];
  twin: Twin;
  choose: (t: Twin) => void;
  family: Family;
  change: (f: Family) => void;
  pose: PortraitPose;
  close: () => void;
}) {
  const pointer = useRef(0);
  const [action, setAction] = useState(pose.action);
  function play(act: Act) {
    pose.action = act;
    setAction(act);
  }
  function cycle(step: number) {
    play(order[(order.indexOf(action) + step + order.length) % order.length]);
  }
  const look = outfit(family, twin);
  function swatch(key: keyof Look, n: number) {
    change(
      key === 'hair' || key === 'eyes'
        ? { ...family, [key]: n }
        : { ...family, [twin]: { ...family[twin], [key]: n } },
    );
    pose.zoom = key === 'hair' || key === 'eyes';
    if (pose.zoom) pose.angle = 0;
  }
  return (
    <section className="fitting" role="dialog" aria-modal="true" aria-label="Dressing room">
      <div
        className="turntable"
        onPointerDown={(e) => {
          pointer.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            pose.angle += (e.clientX - pointer.current) * 0.014;
            pointer.current = e.clientX;
          }
        }}
      >
        <div className="rehearsal" onPointerDown={(e) => e.stopPropagation()}>
          <button aria-label="Previous movement" onClick={() => cycle(-1)}>
            <ChevronLeft size={19} />
          </button>
          <label>
            <select
              aria-label="Preview movement"
              value={action}
              onChange={(e) => play(e.target.value as Act)}
            >
              {order.map((a) => (
                <option key={a} value={a}>
                  {actions[a]}
                </option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden />
          </label>
          <button aria-label="Next movement" onClick={() => cycle(1)}>
            <ChevronRight size={19} />
          </button>
        </div>
        <div onPointerDown={(e) => e.stopPropagation()}>
          <button aria-label="Rotate left" onClick={() => (pose.angle -= Math.PI / 3)}>
            ↶
          </button>
          <button onClick={() => (pose.zoom = !pose.zoom)}>Zoom</button>
          <button aria-label="Rotate right" onClick={() => (pose.angle += Math.PI / 3)}>
            ↷
          </button>
        </div>
      </div>
      <div className="dresser">
        <div className="sewn-label">Dressing room</div>
        <div className="switch-twin">
          {(['Hana', 'Haru'] as const).map((t) => (
            <button key={t} aria-pressed={t === twin} onClick={() => choose(t)}>
              {t}
            </button>
          ))}
        </div>
        <p>Both twins share their hair and eye colours.</p>
        {(Object.keys(swatches) as (keyof Look)[]).map((key) => (
          <div role="group" aria-label={key} key={key} className="palette-row">
            <span>
              {{ hair: 'Hair', eyes: 'Eyes', coat: 'Jacket', trim: 'Trim' }[key]}
              <small>{names[key][look[key]]}</small>
            </span>
            {swatches[key].map((c, i) => (
              <button
                key={c}
                aria-label={key + ' ' + names[key][i]}
                title={names[key][i]}
                aria-pressed={look[key] === i}
                onClick={() => swatch(key, i)}
                style={{ background: c }}
              />
            ))}
          </div>
        ))}
        <div className="palette-row trinkets">
          <span>
            Bag charm<small>{['None', 'Compass', 'Blossom', 'Wing'][family[twin].charm]}</small>
          </span>
          {[Minus, Compass, Flower2, Feather].map((Icon, i) => (
            <button
              key={i}
              disabled={!unlocked[i]}
              aria-pressed={unlocked[i] && family[twin].charm === i}
              title={['Remove charm', 'Compass', 'Collect all three species', 'Win a Gym medal'][i]}
              aria-label={['Remove charm', 'Compass charm', 'Blossom charm', 'Wing charm'][i]}
              onClick={() => {
                change({ ...family, [twin]: { ...family[twin], charm: i } });
                pose.angle = Math.PI;
                pose.zoom = false;
              }}
            >
              {unlocked[i] ? <Icon size={19} /> : <LockKeyhole size={15} />}
            </button>
          ))}
        </div>
        <div className="fit-actions">
          <button
            onClick={() => {
              const f = freshFamily();
              change({ ...family, hair: 0, eyes: 0, [twin]: f[twin] });
              pose.angle = 0;
              pose.zoom = false;
            }}
          >
            Reset look
          </button>
          <button autoFocus onClick={close}>
            Done
          </button>
        </div>
      </div>
    </section>
  );
}
