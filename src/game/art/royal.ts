import * as T from 'three';
import { EYE_TO_ELEMENT, ELEMENTS_BY_ID, type EyeColourId } from '../../core/rules';

// The gold filigree always means Royal. The two bands inherit the eyes,
// including both elements on a heterochromic hatchling.
export function royalFlourish(root: T.Group, eye: EyeColourId, second?: EyeColourId) {
  const dawn = new T.MeshBasicMaterial({ color: 0xffdc77, toneMapped: false, side: T.DoubleSide });
  const circlet = new T.Group();
  root.add(circlet);
  const bands = [-1, 1].map((side) => {
    const curve: T.Vector3[] = [];
    for (let j = 0; j <= 22; j++) {
      const t = j / 22,
        a = t * 2.45 - 0.37;
      curve.push(
        new T.Vector3(side * (0.76 + 0.16 * Math.cos(a * 2.7)), 0.12 + t * 1.12, -0.64 * Math.sin(a)),
      );
    }
    const glass = new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      toneMapped: false,
    });
    const ribbon = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(curve), 32, 0.024, 5, false), glass);
    const edge = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(curve), 32, 0.009, 4, false), dawn);
    edge.position.y = 0.046;
    const jewel = new T.Mesh(new T.OctahedronGeometry(0.082), glass);
    jewel.position.copy(curve[curve.length - 1]);
    jewel.scale.y = 1.96;
    circlet.add(ribbon, edge, jewel);
    return glass;
  });
  const flecks = new T.InstancedMesh(new T.OctahedronGeometry(0.043), dawn, 16);
  flecks.frustumCulled = false;
  root.add(flecks);
  const stamp = new T.Object3D();
  function colour(a: EyeColourId, b?: EyeColourId) {
    bands.forEach((mat, i) => mat.color.set(ELEMENTS_BY_ID[EYE_TO_ELEMENT[i && b ? b : a]].badgeHex));
  }
  colour(eye, second);
  return {
    colour,
    step(time: number) {
      if (!root.visible) return;
      circlet.rotation.y = 0.15 * Math.sin(time * 1.42);
      circlet.position.y = 0.092 * Math.sin(time * 2.94);
      for (let i = 0; i < 16; i++) {
        const p = (time * 0.49 + i * 0.38197) % 1,
          a = i * 2.4 + time * 0.44;
        stamp.position.set(0.83 * Math.cos(a), 0.12 + p * 1.7, 0.73 * Math.sin(a));
        stamp.rotation.y = a;
        stamp.scale
          .set(0.81, 2.1, 0.79)
          .multiplyScalar(
            (Math.abs(stamp.position.x) < 0.5 && stamp.position.z > 0 ? 0 : 1) * Math.sin(p * Math.PI) ** 2,
          );
        stamp.updateMatrix();
        flecks.setMatrixAt(i, stamp.matrix);
      }
      flecks.instanceMatrix.needsUpdate = true;
    },
  };
}
