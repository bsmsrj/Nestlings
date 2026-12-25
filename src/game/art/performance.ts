import * as T from 'three';
import type { Twin } from '../twins';
import type { twinPaint } from './styling';

export type Act = 'Idle' | 'Walk' | 'Run' | 'Sneak' | 'Crouch' | 'Signature' | 'Celebrate' | 'Catch';
const { damp, clamp, smoothstep } = T.MathUtils;
type Paint = ReturnType<typeof twinPaint>;
function windowAt(t: number, a: number, b: number, c: number, d: number) {
  return smoothstep(t, a, b) * (1 - smoothstep(t, c, d));
}
function blinkAt(t: number, at: number) {
  return windowAt(t, at - 0.071, at, at + 0.035, at + 0.156);
}

// Expression time is independent of gait frequency. The eyes lead the head and
// settle on a new target. Mouth, cheeks and brows overlap the action's accents.
export function acting(twin: Twin, paint: Paint, reduce: boolean) {
  const hana = twin === 'Hana';
  const { expression, eyes } = paint;
  let clock = 0,
    nextBlink = hana ? 2.86 : 3.24;
  expression.set(hana ? 0.31 : 0.16, 0, 0, 0);
  eyes.set(0, 0, 0, 0);
  return (act: Act, t: number, dt: number, turn: number) => {
    clock += dt;
    if (clock > nextBlink + 0.25) nextBlink = clock + 3.61 + Math.sin(clock * 2.77) * 0.98;
    const beat = (a: number, b: number, c: number, d: number) => windowAt(t, a, b, c, d);
    let blink = blinkAt(clock, nextBlink),
      wink = 0,
      joy = hana ? 0.32 : 0.13,
      open = 0,
      intent = 0,
      awe = 0;
    let x = turn * 3.4,
      y = 0;
    if (act === 'Idle') {
      const up = hana ? beat(0.91, 1.06, 1.81, 2.32) : beat(0.63, 0.79, 2.36, 2.84);
      const down = hana ? beat(3.42, 3.56, 4.88, 5.32) : beat(4.71, 4.86, 5.86, 6.21);
      x += (hana ? 1 : -1) * (up * 3.78 - down * 3.06);
      y = 2.65 * up - 2.91 * down;
      awe = up * (hana ? 0.84 : 0.32);
      open = up * (hana ? 0.36 : 0.11);
      joy = joy * (1 - up) + down * (hana ? 0.37 : 0.29);
      blink = Math.max(blink, blinkAt(t, hana ? 3.58 : 2.77));
    } else if (act === 'Run') {
      intent = hana ? 0.51 : 0.71;
      joy = hana ? 0.31 : 0.08;
      open = 0.23 + 0.05 * Math.sin(t * 11);
      y = 0.77;
    } else if (act === 'Sneak' || act === 'Crouch') {
      intent = act === 'Crouch' ? 0.71 : 0.82;
      joy = 0.012;
      open = hana ? 0.085 : 0;
      x +=
        act === 'Crouch'
          ? 2.68 * beat(0.12, 0.27, 1.36, 2.11)
          : (hana ? 1 : -1) * (2.82 * beat(0.24, 0.38, 0.91, 1.28) - 3.56 * beat(1.7, 1.85, 2.46, 2.73));
      y = -1.48;
    } else if (act === 'Catch') {
      intent = beat(0.04, 0.29, 0.81, 1.34);
      awe = beat(0.73, 0.91, 1.07, 1.38) * 0.71;
      joy = 0.24 * beat(1, 1.42, 1.65, 1.8);
      open = 0.67 * beat(0.62, 0.8, 0.905, 1.23);
      x = 0.46;
      y = -1.17 + 3.4 * beat(0.61, 0.8, 0.97, 1.18);
      blink = blinkAt(t, 1.41);
    } else if (act === 'Celebrate') {
      joy = beat(0.08, 0.36, 1.62, 2.24);
      open = (hana ? 0.99 : 0.77) * beat(0.28, 0.54, 0.92, 1.41);
      awe = beat(0.06, 0.19, 0.25, 0.43);
      blink = Math.max(
        blinkAt(t, hana ? 0.32 : 0.268),
        hana ? beat(0.51, 0.638, 0.915, 1.18) : beat(0.733, 0.85, 1, 1.15),
      );
      y = 2.1 * beat(0.18, 0.37, 0.56, 1.12);
    } else if (act === 'Signature') {
      if (hana) {
        awe = 0.94 * beat(0.04, 0.21, 0.342, 0.654);
        open = 0.36 * awe + 0.88 * beat(0.403, 0.763, 1.43, 1.87);
        joy = beat(0.3, 0.638, 1.812, 2.45) + 0.16 * (1 - beat(0.04, 0.21, 2, 2.34));
        wink = beat(0.938, 1.012, 1.218, 1.36);
        x = -2.1 * beat(0.012, 0.098, 0.24, 0.45);
        blink = blinkAt(t, 1.842);
      } else {
        x = -2.78 * beat(0, 0.08, 0.66, 1.03) + 3.42 * beat(0.84, 1.14, 1.41, 1.77);
        y = 2.1 * beat(0.074, 0.21, 1.295, 1.71);
        intent = 0.74 * beat(0.18, 0.514, 1.204, 1.68);
        joy = 0.12 + 0.8 * beat(1.37, 1.67, 2.08, 2.65);
        open = 0.49 * beat(1.51, 1.74, 1.935, 2.22);
        blink = Math.max(blinkAt(t, 0.265), blinkAt(t, 1.94));
      }
    }
    if (reduce) {
      x = y = wink = 0;
      blink = blinkAt(clock, nextBlink);
    }
    expression.x = damp(expression.x, joy, 14, dt);
    expression.y = damp(expression.y, open, 19, dt);
    expression.z = damp(expression.z, intent, 16, dt);
    expression.w = damp(expression.w, awe, 19, dt);
    eyes.x = damp(eyes.x, clamp(x, -4.3, 4.3), 29, dt);
    eyes.y = damp(eyes.y, y, 24, dt);
    eyes.z = blink;
    eyes.w = Math.max(wink, blink);
  };
}

// Driven by the rig's displacement. Semimplicit springs integrate at 120 Hz,
// including on low frame rate devices. Each piece has a different mass and drag.
function spring(frequency: number, drag: number) {
  let x = 0,
    v = 0;
  return (target: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      v += ((clamp(target, -1, 1) - x) * frequency * frequency - drag * v) / 120;
      x = clamp(x + v / 120, -1, 1);
    }
    return x;
  };
}
export function secondary(scene: T.Group, paint: Paint, reduce: boolean) {
  const fringe = spring(21, 15),
    tuft = spring(16, 9),
    left = spring(14, 10),
    right = spring(17, 11);
  const tails = spring(13, 11),
    sleeves = spring(24, 18),
    bag = spring(17, 15);
  const head = scene.getObjectByName('mixamorigHead')!;
  const pos = new T.Vector3(),
    previous = new T.Vector3();
  let started = false,
    carry = 0,
    time = 0,
    prevSpeed = 0;
  const targets: T.Mesh[] = [];
  scene.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.morphTargetDictionary?.Jaw !== undefined) targets.push(obj);
  });
  function set(key: string, value: number) {
    for (const mesh of targets) mesh.morphTargetInfluences![mesh.morphTargetDictionary![key]] = value;
  }
  const response = { left: 0, right: 0, tuft: 0, fringe: 0, coat: 0, pack: 0 };
  return {
    response,
    update(dt: number, speed: number, turn: number) {
      set('Jaw', paint.expression.y);
      set('Cheeks', paint.expression.x);
      if (reduce || dt < 0.00001) return;
      time += dt;
      carry += dt * 120;
      const n = Math.floor(carry);
      carry -= n;
      scene.worldToLocal(head.getWorldPosition(pos));
      if (!started) {
        previous.copy(pos);
        started = true;
      }
      const bounce = clamp((previous.y - pos.y) / dt, -1.15, 1.15);
      const sway = clamp((previous.x - pos.x) / dt, -1, 1);
      const drive = clamp(((speed - prevSpeed) * 0.25) / dt, -1, 1);
      prevSpeed = speed;
      previous.copy(pos);
      const gust = 0.14 * Math.sin(time * 2.43) + 0.085 * Math.sin(time * 4.3 + 0.81);
      response.fringe = fringe(sway * 0.8 - turn * 0.77 + gust + bounce * 0.32, n);
      response.tuft = tuft(sway * 0.88 - turn * 0.69 + gust * 1.3 + drive * 0.56 + bounce * 0.31, n);
      const wind = 0.54 * speed + 0.36 * drive + 0.68 * bounce + gust;
      response.left = left(wind - turn * 0.44 + sway * 0.51, n);
      response.right = right(wind + turn * 0.5 - sway * 0.63 + 0.1 * Math.sin(time * 2.75), n);
      response.coat = tails(
        0.53 * speed + 0.61 * drive + bounce * 0.8 + 0.24 * Math.abs(turn) + gust * 0.68,
        n,
      );
      response.pack = bag(bounce * 0.83 + drive * 0.24 + turn * 0.37, n);
      set('Fringe', response.fringe);
      set('Crown', response.tuft);
      set('TempleL', response.left);
      set('TempleR', response.right);
      set('Coat', response.coat);
      set('Cuffs', sleeves(-bounce - 0.46 * drive + 0.13 * Math.sin(time * 3.54), n));
      set('Satchel', response.pack);
    },
  };
}
