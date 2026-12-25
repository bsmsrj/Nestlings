import { fittedLayers } from './art/layers';
import { acting, secondary, type Act } from './art/performance';
import { bagCharms } from './art/charm';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { patch, wash } from './art/palette';
import { twinPaint, outfit, readFamily } from './art/styling';
import { createPlayerModel } from './petModels';

export type Twin = 'Hana' | 'Haru';
export function readTwin(): Twin {
  try {
    return localStorage.getItem('nestlings-twin') === 'Haru' ? 'Haru' : 'Hana';
  } catch {
    return 'Hana';
  }
}

// A model load failure keeps the scout playable. Do not flash a substitute during loading.
export function twinPlayer() {
  const group = new THREE.Group();
  const paint = twinPaint();
  let fitted: ReturnType<typeof fittedLayers> | undefined;
  let swing: ReturnType<typeof bagCharms> | undefined;
  let charm = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shadow = new THREE.MeshBasicMaterial({
    map: wash(),
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    color: 0x312138,
  });
  const contact = patch(group, shadow, 0, 0.014, 0, 1.14, 0.71);
  contact.renderOrder = 2;
  const feet = ['Left', 'Right'].map((side) => {
    const spot = patch(group, shadow.clone(), 0, 0.015, 0, 0.29, 0.36);
    spot.renderOrder = 3;
    spot.visible = false;
    return { name: 'mixamorig' + side + 'Foot', bone: undefined as THREE.Object3D | undefined, spot };
  });
  let still = 0,
    signature = 0,
    cheer = 0,
    turn = 0,
    velocity = 0;
  let lastAngle = 0;
  const fallback = createPlayerModel();
  fallback.group.visible = false;
  group.add(fallback.group);
  let face: ReturnType<typeof acting> | undefined, cloth: ReturnType<typeof secondary> | undefined;
  let activeTwin: Twin = 'Hana',
    generation = 0;
  let blendTime = 0,
    blendLength = 0,
    wasPreview = false,
    idleInterval = 11;
  const transition = new Map<THREE.AnimationAction, number>();
  let requested: Twin | undefined, current: THREE.AnimationAction | undefined;
  let mixer: THREE.AnimationMixer | undefined,
    last = 0,
    disposed = false;
  let clips = new Map<string, THREE.AnimationAction>();
  function disposeScene(scene: THREE.Object3D) {
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.geometry.dispose();
      for (const mat of [obj.material].flat()) {
        for (const tex of Object.values(mat)) if (tex instanceof THREE.Texture) tex.dispose();
        mat.dispose();
      }
    });
  }
  function select(name: Twin) {
    if (requested === name) return;
    requested = name;
    const version = ++generation;
    paint.update(outfit(readFamily(), name));
    new GLTFLoader().load(
      '/twins/' + name + '.glb?motion=03',
      ({ scene, animations }) => {
        if (disposed || version !== generation) {
          disposeScene(scene);
          return;
        }
        if (mixer) {
          const old = mixer.getRoot() as THREE.Group;
          mixer.stopAllAction();
          group.remove(old);
          disposeScene(old);
        }
        fallback.group.visible = false;
        scene.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            if (child.material instanceof THREE.MeshStandardMaterial) paint.apply(child.material, name);
            child.castShadow = true;
            child.frustumCulled = false;
            child.receiveShadow = true;
          }
        });
        activeTwin = name;
        face = acting(name, paint, reduced);
        cloth = secondary(scene, paint, reduced);
        fitted = fittedLayers(scene, name, cloth.response, paint);
        fitted(0, 0, 0);
        transition.clear();
        wasPreview = false;
        blendTime = blendLength = 0;
        // Keep the exported blink for Blender and standalone GLB viewers.
        // The in-game lid follows the expression instead of the cyclic walk.
        for (const clip of animations)
          clip.tracks = clip.tracks.filter((track) => !track.name.startsWith('Eyelids.'));
        swing = bagCharms(scene, name);
        group.add(scene);
        for (const foot of feet) foot.bone = scene.getObjectByName(foot.name);
        still = signature = cheer = turn = velocity = 0;
        lastAngle = group.rotation.y;
        mixer = new THREE.AnimationMixer(scene);
        clips = new Map(animations.map((clip) => [clip.name, mixer!.clipAction(clip)]));
        for (const name of ['Signature', 'Celebrate', 'Catch']) {
          const shot = clips.get(name)!;
          shot.setLoop(THREE.LoopOnce, 1);
          shot.clampWhenFinished = true;
        }
        current = clips.get('Idle')!.play();
        mixer.update(0);
      },
      undefined,
      (err) => {
        if (disposed || version !== generation) return;
        if (!mixer) fallback.group.visible = true;
        requested = undefined;
        console.warn('Twin unavailable', err);
      },
    );
  }
  function updateAnimation(elapsed: number, speed: number, sneak: boolean, throwing: number, preview?: Act) {
    const dt = Math.max(0, Math.min(0.06, elapsed - last));
    last = elapsed;
    if (!mixer || !current) {
      if (fallback.group.visible) fallback.updateAnimation(elapsed, speed, sneak, throwing);
      return;
    }
    if (preview)
      speed = preview === 'Run' ? 3.83 : preview === 'Walk' ? 1.48 : preview === 'Sneak' ? 0.81 : 0;
    const moving = speed > 0.035;
    const delta = group.rotation.y - lastAngle;
    lastAngle = group.rotation.y;
    turn = THREE.MathUtils.damp(
      turn,
      THREE.MathUtils.clamp((Math.sin(delta) / Math.max(0.001, dt)) * 0.17, -1, 1),
      8,
      dt,
    );
    velocity = THREE.MathUtils.damp(velocity, speed / 3.83, 8, dt);

    if (preview || moving || throwing) still = cheer = signature = 0;
    else if (cheer > 0) cheer = Math.max(0, cheer - dt);
    else if (sneak) signature = still = 0;
    else if (signature > 0) signature = Math.max(0, signature - dt);
    else if (!reduced && (still += dt) > idleInterval) {
      signature = clips.get('Signature')!.getClip().duration - 0.18;
      still = 0;
      idleInterval = 14 + 3 * Math.sin(elapsed * 0.73);
    }
    const name: Act =
      preview ??
      (throwing
        ? 'Catch'
        : cheer
          ? 'Celebrate'
          : sneak
            ? moving
              ? 'Sneak'
              : 'Crouch'
            : moving
              ? speed > 1.68
                ? 'Run'
                : 'Walk'
              : signature
                ? 'Signature'
                : 'Idle');
    const next = clips.get(name)!;
    if (next !== current || !!preview !== wasPreview) {
      const old = current.getClip().name;
      const gait = (label: string) => label === 'Walk' || label === 'Run' || label === 'Sneak';
      const low = (label: string) => label === 'Crouch' || label === 'Sneak';
      const phase = current.time / current.getClip().duration;
      // Blend from the exact live weights, including during an interrupted blend.
      // Repeated taps must never leave the unanimated rest pose with a share.
      transition.clear();
      for (const action of clips.values()) {
        if (action.isScheduled()) transition.set(action, action.getEffectiveWeight());
      }
      const reuse = next.isScheduled() && gait(name);
      if (!reuse) next.reset();
      if (gait(old) && gait(name)) next.time = phase * next.getClip().duration;
      else if (gait(name) && !reuse) {
        // Double support at the start of the walk. Match the planted lead leg
        // of the stationary crouch even on Haru's offset cycle.
        const offset = activeTwin === 'Haru' ? 0.17 : 0;
        const lead = old === 'Crouch' || activeTwin === 'Hana' ? 0 : 0.5;
        next.time = ((1 + lead - offset) % 1) * next.getClip().duration * 0.5;
      }
      if (name === 'Catch' || name === 'Celebrate' || name === 'Signature') {
        next.setLoop(preview ? THREE.LoopRepeat : THREE.LoopOnce, preview ? Infinity : 1);
        next.clampWhenFinished = !preview;
      }
      next.play();
      blendLength =
        low(old) !== low(name) ? 0.265 : low(name) ? 0.2 : old === 'Run' && !moving ? 0.205 : 0.165;
      blendTime = 0;
      current = next;
      wasPreview = !!preview;
    }
    const stride = name === 'Run' ? 2.92 : name === 'Sneak' ? 0.61 : 1.2;
    next.timeScale = moving && !throwing ? THREE.MathUtils.clamp(speed / stride, 0.18, 1.36) : 1;
    if (blendTime < blendLength) {
      blendTime = Math.min(blendLength, blendTime + dt);
      const w = THREE.MathUtils.smoothstep(blendTime, 0, blendLength);
      for (const [action, start] of transition) {
        if (action === next) continue;
        if (w === 1) {
          action.stop();
          continue;
        }
        action.setEffectiveWeight(start * (1 - w));
        if (!moving && ['Run', 'Walk', 'Sneak'].includes(action.getClip().name))
          action.timeScale = THREE.MathUtils.damp(action.timeScale, 0.16, 10, dt);
      }
      next.setEffectiveWeight(THREE.MathUtils.lerp(transition.get(next) ?? 0, 1, w));
      if (w === 1) transition.clear();
    }
    if (throwing && !preview) {
      next.paused = true;
      next.time = throwing;
    } else next.paused = false;
    mixer.update(dt);
    face?.(name, next.time, dt, preview ? 0 : turn);
    cloth?.update(dt, velocity, turn);
    fitted?.(reduced ? 0 : elapsed, reduced ? 0 : velocity, reduced ? 0 : turn);
    swing?.(
      charm,
      dt,
      reduced ? 0 : elapsed,
      reduced ? 0 : velocity,
      reduced ? 0 : turn,
      cloth?.response.pack ?? 0,
    );

    // Track each planted shoe separately while leaving the original body keys untouched.
    for (const { bone, spot } of feet) {
      if (!bone) continue;
      bone.getWorldPosition(spot.position);
      group.worldToLocal(spot.position);
      spot.material.opacity = 0.72 * (1 - THREE.MathUtils.smoothstep(spot.position.y, 0.096, 0.246));
      spot.visible = spot.material.opacity > 0.01;
      spot.position.y = 0.016;
      spot.position.z += 0.036;
    }
  }
  function handPosition(out: THREE.Vector3) {
    const hand = group.getObjectByName('mixamorigRightHandMiddle1');
    if (!hand || !mixer) return false;
    hand.getWorldPosition(out);
    return true;
  }
  return {
    group,
    select,
    updateAnimation,
    handPosition,
    ready: () => (!!mixer && requested === activeTwin) || fallback.group.visible,
    headPosition(out: THREE.Vector3) {
      const head = group.getObjectByName('mixamorigHead');
      if (!head) return false;
      head.getWorldPosition(out);
      return true;
    },
    greet() {
      still = 0;
      signature = (clips.get('Signature')?.getClip().duration ?? 2.44) - 0.18;
    },
    style: paint.update,
    wear: (value: number) => {
      charm = value;
    },
    celebrate() {
      if (!reduced && mixer) {
        signature = still = 0;
        cheer = clips.get('Celebrate')!.getClip().duration - 0.18;
      }
    },
    dispose() {
      shadow.map?.dispose();
      shadow.dispose();
      contact.geometry.dispose();
      for (const { spot } of feet) {
        spot.material.dispose();
        spot.geometry.dispose();
      }
      disposed = true;
      mixer?.stopAllAction();
      if (mixer) disposeScene(mixer.getRoot() as THREE.Group);
    },
  };
}
