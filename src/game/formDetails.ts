import * as T from 'three';
import type { AnimatedPetRig } from './petModels';
import type { OwnedPet } from '../core/rules';

// Attach each detail to the animated joint so it follows the pet's gait.
export function applyForm(rig: AnimatedPetRig, stage = 0, gender: OwnedPet['gender'] = 'male') {
  if (!stage) return;
  const female = gender === 'female';
  const { headGroup: head, tailGroup: tail, bodyGroup: body } = rig;
  const colors = new Map<number, T.MeshStandardMaterial>();
  function material(color: number) {
    if (!colors.has(color)) colors.set(color, new T.MeshStandardMaterial({ color, roughness: 0.55 }));
    return colors.get(color)!;
  }
  const shape = (
    parent: T.Object3D,
    g: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const mesh = new T.Mesh(g, material(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const sphere = new T.SphereGeometry(1, 14, 10);
  function leaf(
    parent: T.Object3D,
    c: number,
    x: number,
    y: number,
    z: number,
    size: number,
    angle: number,
  ) {
    const mesh = shape(parent, sphere, c, x, y, z);
    mesh.scale.set(0.37 * size, size, 0.25 * size);
    mesh.rotation.z = angle;
    return mesh;
  }
  const gold = 0xffc14d;
  if (rig.species === 'flicker') {
    const color = female ? 0xf4818f : 0xf08a2c;
    if (female) {
      const adjusted = new Map<T.Material, T.MeshToonMaterial>();
      body.traverse((obj) => {
        if (
          !(obj instanceof T.Mesh) ||
          !(obj.material instanceof T.MeshToonMaterial) ||
          rig.eyeIrisMeshes.includes(obj)
        )
          return;
        const src = obj.material;
        if (!src.map && (src.color.r < 0.65 || src.color.b > 0.36)) return;
        if (!adjusted.has(src)) {
          const tinted = src.clone();
          tinted.map = null;
          tinted.color.set(src.map ? 0xf58e93 : 0xe26e72);
          tinted.emissive.set(0xa33755);
          adjusted.set(src, tinted);
        }
        obj.material = adjusted.get(src);
      });
    }
    const n = stage + 1;
    head.scale.setScalar(0.92 - 0.045 * stage);
    body.scale.set(0.95, 1 + 0.055 * stage, 1.12);
    for (let i = -n; i <= n; i++) {
      const a = i / n,
        h = 0.47 + 0.11 * stage - 0.14 * a * a;
      const plume = leaf(head, color, 0.32 * a, h, -0.18, 0.21 + 0.055 * stage, -a * 0.92);
      plume.rotation.x = female ? -0.39 : -0.93;
      if (female) leaf(head, gold, 0.44 * a, h + 0.12, -0.17, 0.086, -a * 0.83);
      const path = new T.CatmullRomCurve3([
        new T.Vector3(0, 0, 0),
        new T.Vector3(0.16 * a, -0.1, -0.51),
        new T.Vector3(0.38 * a, -0.25, -0.64 - stage * 0.22),
        new T.Vector3(0.56 * a, 0.12 + 0.2 * a * a, -0.82 - stage * 0.28 + 0.2 * a * a),
      ]);
      shape(tail, new T.TubeGeometry(path, 16, 0.053, 8, false), i % 2 === 0 ? color : gold, 0, 0, 0);
      const end = path.getPoint(1);
      leaf(tail, female ? 0xffabb1 : 0xffd059, end.x, end.y, end.z, 0.14, -0.7 * a).rotation.x = -0.45;
    }
    for (const wing of [rig.leftWingOrArm, rig.rightWingOrArm]) {
      wing.scale.set(1 + 0.11 * stage, 1 + 0.05 * stage, 1 + 0.32 * stage);
      if (stage === 3 && !female) {
        const sign = Math.sign(wing.position.x);
        for (let i = 0; i < 6; i++)
          leaf(
            wing,
            i % 2 ? gold : color,
            sign * (0.47 + i * 0.105),
            0.02 + i * 0.095,
            -0.24 + i * 0.032,
            0.57,
            -sign * (1.58 - i * 0.16),
          );
      }
    }
  } else if (rig.species === 'mossle') {
    body.scale.y += stage * 0.062;
    for (let i = -stage - 1; i <= stage + 1; i++) {
      const a = i / (stage + 1);
      leaf(
        body,
        i % 2 ? 0x437252 : 0xa5c652,
        0.49 * a,
        0.56 + 0.19 * a * a,
        0.57 - 0.2 * a * a,
        0.195,
        a * 0.72,
      );
      leaf(
        head,
        i % 2 ? 0x6d9847 : 0x98bc42,
        0.28 * a,
        0.43 - 0.1 * a * a,
        -0.14,
        0.13 + stage * 0.044,
        -a,
      );
      if (stage === 3 && female) leaf(head, 0xffadbb, 0.34 * a, 0.54 - 0.1 * a * a, 0.05, 0.1, -a);
    }
    if (stage === 3 && !female)
      for (const side of [-1, 1]) {
        shape(head, new T.ConeGeometry(0.087, 0.49, 9), 0x855932, side * 0.35, 0.54, -0.08).rotation.z =
          -side * 0.45;
        shape(head, new T.ConeGeometry(0.053, 0.29, 9), 0xa07a48, side * 0.48, 0.55, -0.08).rotation.z =
          -side * 1.1;
      }
    tail.scale.setScalar(1 + stage * 0.12);
  } else {
    tail.scale.setScalar(1 + 0.1 * stage);
    const band = shape(body, new T.TorusGeometry(0.37, 0.071, 10, 30), 0xb84534, 0, 0.65, 0.06);
    band.rotation.x = Math.PI / 2;
    leaf(body, 0xb84534, -0.26, 0.52, 0.35, 0.23, -0.28);
    if (stage > 1) {
      shape(head, new T.CylinderGeometry(0.54, 0.54, 0.045, 24), 0x422f36, 0, 0.385, 0);
      shape(head, new T.CylinderGeometry(0.31, 0.37, 0.29, 24), 0x4d3840, 0, 0.53, 0);
      shape(head, new T.CylinderGeometry(0.37, 0.38, 0.08, 24), stage === 3 ? gold : 0xad4336, 0, 0.45, 0);
    }
    if (stage === 3)
      shape(body, new T.CylinderGeometry(0.11, 0.11, 0.04, 14), gold, 0, 0.54, 0.47).rotation.x =
        Math.PI / 2;
  }
}
