import {royalFlourish} from './art/royal';
import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ELEMENTS_BY_ID, EYE_TO_ELEMENT, type EyeColourId, type PetVariant } from '../core/rules';
import type { AnimatedPetRig, PlayerRig } from './petModels';

const models = new Map<string, GLTF>();
export async function prepareModels() {
  const loader = new GLTFLoader();
  await Promise.all(
    ['Flicker', 'Scout'].map(async (name) => {
      try {
        const asset = await loader.loadAsync('/models/' + name + '.glb');
        models.set(name, asset);
      } catch (error) {
        console.warn('Falling back to the procedural rig for ' + name, error);
      }
    }),
  );
}

// Paint is authored per vertex. Quantize the key light while retaining a soft reflected fill.
function paint() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 N = inverseTransformDirection(normal, viewMatrix);
      float light = dot(N, normalize(vec3(-0.71, 0.72, 0.36)));
      float sun = smoothstep(-0.05, 0.04, light);
      float high = smoothstep(0.70, 0.78, light);
      float fres = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
      vec3 shade = mix(vec3(.59,.46,.59), vec3(1.0,.95,.90), sun);
      vec3 rim = vec3(1.,.69,.24)*smoothstep(.52,.88,fres)*max(0.,N.y-.38*N.x);
      outgoingLight = diffuseColor.rgb * (shade + high*.16 + .07*N.y) + .64*rim;
      #include <opaque_fragment>`,
    );
  };
  return mat;
}

function rig(asset: GLTF, radius: number) {
  const group = new T.Group();
  const figure = clone(asset.scene);
  const bones: Record<string, T.Bone> = {};
  const irises: T.Mesh[] = [];
  const color = paint();
  figure.traverse((o) => {
    if (o instanceof T.Bone) bones[o.name] = o;
    if (!(o instanceof T.Mesh)) return;
    o.castShadow = true;
    o.frustumCulled = false;
    const slot = (o.material as T.Material).name;
    if (slot.startsWith('Iris')) {
      o.material = new T.MeshBasicMaterial({ toneMapped: false });
      irises[slot.endsWith('L') ? 0 : 1] = o;
    } else
      o.material =
        slot === 'Shine' ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) : color;
  });
  group.add(figure);
  const shadow = new T.Mesh(
    new T.CircleGeometry(radius, 32),
    new T.MeshBasicMaterial({ color: 0x34213f, opacity: 0.33, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.y = 0.68;
  shadow.position.y = 0.027;
  group.add(shadow);
  return { figure, group, bones, irises, color };
}

export function goldcrest(eye: EyeColourId, variant: PetVariant, other?: EyeColourId): AnimatedPetRig | null {
  const asset = models.get('Flicker');
  if (!asset) return null;
  const { figure, group, bones: b, irises, color } = rig(asset, 0.54);
  const mixer = new T.AnimationMixer(figure);
  mixer.clipAction(asset.animations[0]).play();
  const royalAuraGroup = new T.Group(),
    sparkleGroup = new T.Group();
  const crown = new T.Mesh(
    new T.TorusGeometry(0.22, 0.019, 6, 32),
    new T.MeshBasicMaterial({ color: 0xffec86 }),
  );
  crown.position.y = 1.75;
  crown.rotation.x = Math.PI * 0.46;
  royalAuraGroup.add(crown);
  const twinkle = new T.OctahedronGeometry(0.023);
  const shine = new T.MeshBasicMaterial({ color: 0xfff5ad, toneMapped: false });
  for (let i = 0; i < 8; i++) sparkleGroup.add(new T.Mesh(twinkle, shine));
  group.add(sparkleGroup, royalAuraGroup);
  const gems = [0,1].map(i=>{
    const gem=new T.Mesh(new T.OctahedronGeometry(.071),new T.MeshBasicMaterial({toneMapped:false}));
    gem.position.set(i?.13:-.13,1.8,.175);
    gem.scale.y=1.6;
    royalAuraGroup.add(gem);
    return gem;
  });
  const mantle=royalFlourish(royalAuraGroup,eye,other);
  function setEyeColour(a: EyeColourId, z?: EyeColourId) {
    mantle.colour(a,z);
    gems.forEach((gem,i)=>gem.material.color.set(ELEMENTS_BY_ID[EYE_TO_ELEMENT[i&&z?z:a]].badgeHex));
    irises.forEach((mesh, i) =>
      (mesh.material as T.MeshBasicMaterial).color.set(
        ELEMENTS_BY_ID[EYE_TO_ELEMENT[i && z ? z : a]].eyeIrisHex,
      ),
    );
  }
  function setVariant(v: PetVariant) {
    royalAuraGroup.visible = v === 'Royal';
    sparkleGroup.scale.setScalar(v==='Royal'?1.15:1);
    shine.color.set(v==='Royal'?0xffd04e:0xfff5ad);
    color.color.setRGB(1, v === 'Royal' ? 1.26 : 1, 1);
  }
  setEyeColour(eye, other);
  setVariant(variant);
  // Restore the authored pose before layering movement on a repeated keyframe.
  const poses = [b.Plume, b.WingL, b.WingR, b.Face].map((bone) => ({ bone, pose: bone.quaternion.clone() }));
  const phase = Math.random() * 4;
  return {
    species: 'flicker',
    group,
    bodyGroup: figure as T.Group,
    headGroup: new T.Group(),
    tailGroup: new T.Group(),
    leftWingOrArm: b.WingL,
    rightWingOrArm: b.WingR,
    leftFoot: b.FootL,
    rightFoot: b.FootR,
    eyeIrisMeshes: irises,
    sparkleGroup,
    royalAuraGroup,
    moodIndicatorGroup: new T.Group(),
    setEyeColour,
    setVariant,
    setMoodState() {},
    updateAnimation(time, speed, startled, wariness = 0) {
      mantle.step(time);
      const t = time + phase,
        run = speed > 0.14;
      for (const { bone, pose } of poses) bone.quaternion.copy(pose);
      mixer.setTime(t);
      for (const { bone, pose } of poses) pose.copy(bone.quaternion);
      const beat = Math.sin(t * 12),
        hop = run ? Math.abs(beat) : 0;
      figure.position.y = hop * 0.135;
      figure.rotation.x = run ? 0.13 : -wariness * 0.08;
      b.Plume.rotation.x += wariness * 0.32;
      for (const [side, s] of [
        ['L', -1],
        ['R', 1],
      ] as const) {
        b['Foot' + side].rotation.x = run ? s * beat * 0.58 : 0;
        b['Wing' + side].rotation.y -= s * (run ? 0.58 + 0.42 * Math.sin(t * 16) : 0.21 * wariness);
      }
      if (startled) b.Face.rotation.z += Math.sin(t * 9) * 0.22;
      sparkleGroup.children.forEach((star, i) => {
        const a = i * 2.4 + t * 0.75,
          h = (t * 0.65 + i * 0.57) % 1;
        star.position.set(Math.cos(a) * 0.56, 0.35 + 1.35 * h, Math.sin(a) * 0.49);
        star.scale.setScalar(Math.sin(h * Math.PI) ** 4 * (i % 3 === 0 ? 1.55 : 0.8));
        star.rotation.z = a;
      });
    },
  };
}

export function scout(): PlayerRig | null {
  const asset = models.get('Scout');
  if (!asset) return null;
  const { group, bones: b } = rig(asset, 0.36);
  const rest = b.Spine.position.y;
  let previous = 0,
    cycle = 0,
    blend = 0,
    crouch = 0;
  return {
    group,
    torso: b.Spine,
    head: b.Skull,
    leftArm: b.ShoulderL,
    rightArm: b.ShoulderR,
    leftLeg: b.ThighL,
    rightLeg: b.ThighR,
    wristRing: b.ElbowR,
    updateAnimation(t, speed, sneak, throwing) {
      const dt = Math.min(0.075, Math.max(0, t - previous));
      previous = t;
      blend = T.MathUtils.damp(blend, speed > 0.12 ? 1 : 0, 16, dt);
      crouch = T.MathUtils.damp(crouch, sneak ? 1 : 0, 14, dt);
      cycle += dt * (sneak ? 7.2 : Math.min(15, 7 + speed * 0.72));
      const sway = Math.sin(cycle),
        bob = blend * Math.abs(sway) * 0.042;
      const lift = bob - 0.147 * crouch + 0.005 * Math.sin(t * 2.2);
      b.Spine.position.y = rest + lift;
      b.Hips.position.y = rest + lift;
      b.Spine.rotation.x = -Math.PI / 2 + 0.062 * blend + 0.27 * crouch;
      b.Spine.rotation.z = 0.12 * blend * sway;
      b.Skull.rotation.x = -0.12 * crouch + 0.021 * Math.cos(t * 1.7);
      b.Skull.rotation.z = -0.09 * blend * sway + 0.08 * Math.sin(t * 0.89);
      for (const [side, s] of [
        ['L', -1],
        ['R', 1],
      ] as const) {
        const stride = s * sway * blend;
        const knee = Math.max(0, s * Math.cos(cycle)) * 0.82 * blend + 0.99 * crouch;
        b['Thigh' + side].rotation.x = -0.65 * stride - 0.51 * crouch;
        b['Knee' + side].rotation.x = knee;
        b['Boot' + side].rotation.x = 0.47 * stride - 0.55 * knee + 0.49 * crouch;
        const reach = side === 'R' && throwing > 0 ? Math.sin(Math.PI * throwing) : 0;
        b['Shoulder' + side].rotation.set(0.51 * stride - 0.33 * crouch - reach * 1.37, -s * 0.11, 0);
        b['Elbow' + side].rotation.x = -0.18 - 0.4 * blend - 0.33 * crouch - reach * 0.32;
      }
      b.Scarf.rotation.set(
        0.14 * Math.sin(t * 4.4) + 0.32 * blend,
        0.13 * Math.sin(t * 3.7),
        0.13 * Math.cos(t * 2),
      );
      b.Ponytail.rotation.x = 0.08 * Math.sin(t * 3) + bob * 5;
      b.Pack.rotation.x = 0.04 + 2 * bob;
      b.Tailcoat.rotation.x = 0.04 + 0.2 * blend + 0.05 * Math.sin(t * 4) + 0.38 * crouch;
    },
  };
}
