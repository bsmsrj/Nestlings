import * as T from 'three';
import { sculpture } from './palette';
import type { Twin } from '../twins';
import type { secondary } from './performance';
import type { twinPaint } from './styling';

type Motion = ReturnType<typeof secondary>['response'];
type Point = [number, number, number];
type Guide = [keyof Motion, number, ...Point[]];
const hana: Guide[] = [
  ['tuft', 4.1, [-27, 1572, 21], [-57, 1675, 13], [-115, 1681, -13], [-133, 1644, -9], [-120, 1630, 0]],
  ['tuft', 2.9, [3, 1575, 18], [38, 1682, 8], [87, 1664, 9], [89, 1637, 22]],
  ['fringe', 5.4, [-32, 1602, 57], [-53, 1570, 112], [-48, 1527, 126], [-12, 1498, 122], [6, 1496, 109]],
  ['fringe', 3.1, [-25, 1580, 82], [-29, 1537, 125], [-7, 1487, 116], [19, 1475, 104]],
  ['fringe', 4.2, [6, 1578, 73], [22, 1557, 111], [74, 1514, 105], [105, 1524, 78]],
  ['fringe', 2.1, [11, 1573, 83], [43, 1544, 122], [81, 1534, 99], [94, 1542, 86]],
  ['right', 5.5, [-80, 1563, 69], [-108, 1521, 107], [-103, 1468, 110], [-87, 1442, 94], [-66, 1446, 79]],
  ['left', 4.3, [69, 1549, 66], [100, 1512, 86], [103, 1460, 90], [85, 1433, 85], [58, 1432, 69]],
  ['right', 3.4, [-96, 1525, 30], [-156, 1500, 65], [-176, 1438, 37], [-148, 1397, 36], [-125, 1407, 51]],
  ['left', 4.2, [84, 1520, 32], [135, 1483, 62], [115, 1427, 57], [132, 1386, 43], [158, 1375, 31]],
  ['right', 5.9, [-94, 1480, 38], [-134, 1412, 48], [-118, 1367, 51], [-124, 1330, 34], [-156, 1322, 14]],
  ['left', 5.3, [77, 1480, 56], [76, 1412, 63], [104, 1368, 55], [107, 1322, 42], [92, 1306, 46]],
  ['right', 3.3, [-48, 1535, -51], [-128, 1481, -93], [-144, 1437, -75], [-127, 1412, -68]],
  ['left', 3.3, [11, 1556, -132], [19, 1513, -146], [64, 1478, -175], [86, 1433, -158], [62, 1418, -134]],
  ['right', 4.2, [-47, 1499, -93], [-86, 1443, -127], [-115, 1422, -122], [-139, 1436, -87]],
];
const haru: Guide[] = [
  ['tuft', 3.9, [7, 1621, 19], [-22, 1722, 11], [-72, 1726, 12], [-85, 1690, 26]],
  ['tuft', 3.5, [4, 1671, -8], [39, 1701, -18], [73, 1680, -24], [62, 1664, -28]],
  ['fringe', 5.2, [-25, 1656, 80], [-63, 1620, 133], [-114, 1608, 104], [-144, 1634, 71]],
  ['fringe', 4.5, [-3, 1661, 77], [-42, 1625, 123], [-51, 1592, 131], [-28, 1555, 116], [-6, 1548, 96]],
  ['fringe', 2.4, [-22, 1644, 78], [-21, 1600, 119], [-31, 1560, 107], [-17, 1536, 85]],
  ['fringe', 4.1, [36, 1630, 52], [64, 1592, 89], [117, 1584, 71], [142, 1603, 51]],
  ['left', 4.5, [56, 1610, 54], [98, 1567, 80], [135, 1567, 71], [159, 1592, 56]],
  ['left', 2.9, [85, 1566, 11], [127, 1550, 38], [145, 1534, 13], [151, 1540, 6]],
  ['right', 3.3, [-73, 1568, 32], [-97, 1515, 73], [-114, 1507, 48], [-131, 1526, 36]],
  ['right', 4.4, [-71, 1614, -28], [-131, 1586, -72], [-162, 1595, -67], [-171, 1612, -49]],
  ['left', 4.2, [80, 1626, -57], [95, 1594, -109], [133, 1585, -96], [166, 1607, -55]],
  ['left', 3.1, [38, 1617, -88], [91, 1628, -82], [129, 1654, -59], [124, 1669, -48]],
  ['right', 4.8, [3, 1631, -102], [-27, 1578, -162], [-69, 1543, -155], [-97, 1543, -123]],
  ['left', 3.4, [33, 1577, -82], [65, 1534, -142], [110, 1527, -122], [124, 1545, -99]],
];
function mount(scene: T.Group, bone: string, mesh: T.Mesh) {
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  scene.getObjectByName('mixamorig' + bone)!.attach(mesh);
}

// Tapered locks follow individual guides in head bind space. All of the locks
// share a draw call, and the root of each stays buried in its own painted clump.
function locks(scene: T.Group, who: Twin, motion: Motion, paint: ReturnType<typeof twinPaint>) {
  const guides = who === 'Hana' ? hana : haru,
    rings = 22,
    sides = 7;
  const verts: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (const [, radius, ...points] of guides) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p).multiplyScalar(0.001)));
    const { normals, binormals } = path.computeFrenetFrames(rings, false);
    for (let j = 0; j <= rings; j++) {
      const t = j / rings,
        center = path.getPointAt(t);
      const w = radius * 0.001 * Math.max(0.015, (1 - t ** 1.62) ** 0.95);
      const start = verts.length / 3;
      for (let k = 0; k < sides; k++) {
        const a = (k * Math.PI * 2) / sides;
        const pt = center
          .clone()
          .addScaledVector(normals[j], Math.cos(a) * w * 0.69)
          .addScaledVector(binormals[j], Math.sin(a) * w);
        verts.push(pt.x, pt.y, pt.z);
        const light = 0.68 + 0.56 * Math.sin(Math.PI * (t * 0.79 + 0.054)) + 0.2 * Math.cos(a);
        colors.push(light, light * (0.74 + 0.32 * t), light * (0.62 + 0.48 * t));
        if (j > 0) {
          const i = start + k,
            n = start + ((k + 1) % sides);
          indices.push(i - sides, n - sides, i, i, n - sides, n);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  const pos = new T.Float32BufferAttribute(verts, 3).setUsage(T.DynamicDrawUsage);
  geo.setIndex(indices);
  geo.setAttribute('position', pos);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ color: 0xf6b66b, vertexColors: true, roughness: 0.55 });
  const part = new T.Mesh(geo, mat);
  part.name = who + ' • flyaways';
  mount(scene, 'Head', part);
  return () => {
    const dye = paint.dyes[0];
    if (dye.lengthSq()) mat.color.setRGB(dye.x, dye.y, dye.z).multiplyScalar(1.17);
    else mat.color.setHex(0xf9b86b);
    let i = 0;
    for (const [key] of guides) {
      const force = motion[key],
        side = key === 'left' ? 1 : -1;
      const tuft = key === 'tuft',
        fringe = key === 'fringe';
      const dx = tuft ? force * 0.037 : fringe ? force * 0.018 : side * force * 0.014 + motion.tuft * 0.007;
      const dy = tuft ? -force * 0.008 : force * (fringe ? 0.007 : 0.019);
      const dz = tuft ? -force * 0.022 : fringe ? force * 0.01 : -force * 0.033;
      for (let j = 0; j <= rings; j++) {
        const scale = (j / rings) ** 1.65;
        for (let k = 0; k < sides; k++, i++) {
          pos.setXYZ(
            i,
            verts[3 * i] + dx * scale,
            verts[3 * i + 1] + dy * scale,
            verts[3 * i + 2] + dz * scale,
          );
        }
      }
    }
    pos.needsUpdate = true;
  };
}

// Bias-cut tails with a gold woven selvedge and a chevron. The shorter panel
// recovers first. Keep the rear of the bag and the courier's wing badge clear.
function fabric(scene: T.Group, who: Twin, motion: Motion, paint: ReturnType<typeof twinPaint>) {
  const scout = who === 'Hana',
    rows = 29,
    cols = 9;
  const verts: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const panels = scout ? 2 : 1;
  for (let p = 0; p < panels; p++) {
    for (let j = 0; j <= rows; j++) {
      for (let k = 0; k <= cols; k++) {
        const i = verts.length / 3,
          t = j / rows,
          u = k / cols;
        verts.push(0, 0, 0);
        const gold = k === 0 || k === cols || j === rows - 3;
        const light = 0.32 + 0.5 * Math.sin(t * 2.2 + u * 0.84) + 0.15 * Math.cos(u * 9 + t * 4);
        colors.push(...(gold ? [0.96, 0.52, 0.12] : [light, light, light]));
        if (k && j) indices.push(i - cols - 2, i - cols - 1, i, i, i - 1, i - cols - 2);
      }
    }
  }
  const geo = new T.BufferGeometry();
  const pos = new T.Float32BufferAttribute(verts, 3).setUsage(T.DynamicDrawUsage);
  geo.setIndex(indices);
  geo.setAttribute('position', pos);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mat = new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 0.79 });
  const dye = new T.Color();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.trim = { value: dye };
    shader.fragmentShader =
      'uniform vec3 trim;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      diffuseColor.rgb*=mix(trim,vec3(1.),smoothstep(.31,.68,vColor.r-vColor.b));
    `,
      );
  };
  const sash = new T.Mesh(geo, mat);
  sash.name = scout ? 'Swallowtail • split tails' : 'Skyline • collar tie';
  mount(scene, scout ? 'Hips' : 'Spine2', sash);
  return (time: number, speed: number, turn: number) => {
    const trim = paint.dyes[3];
    if (trim.lengthSq()) dye.setRGB(trim.x, trim.y, trim.z);
    else dye.setHex(scout ? 0xe34e32 : 0xf5812e);
    let i = 0;
    for (let p = 0; p < panels; p++) {
      const side = p ? 1 : -1;
      const wind = T.MathUtils.clamp(motion.coat * 0.68 + speed * 0.52, -0.55, 1.04);
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const wave = Math.sin(time * 4.58 - t * 5.3 + side * 0.81) * (0.009 + 0.015 * speed);
        for (let k = 0; k <= cols; k++, i++) {
          const u = (k / cols) * 2 - 1;
          const tip = T.MathUtils.smoothstep(t, 0.83, 1);
          const cut = t - 0.117 * tip * (1 - Math.abs(u));
          const fold =
            0.009 * Math.cos(u * 3.1 + t * 3) * T.MathUtils.smoothstep(t, 0.19, 0.4) +
            u * (0.009 + 0.013 * Math.sin(time * 3.41 - t * 5.25)) * t;
          const roll = u * (0.009 + 0.016 * Math.sin(t * 5.1 + time * 3.3 + side)) * t * t;
          const spread = 0.29 + 0.68 * Math.sin(Math.PI * t * 0.8);
          const curl = Math.sin(5 * t + side + time * 2.31) * 0.013 * t;
          const drift = (turn * 0.088 + wave) * t * t;
          if (scout) {
            pos.setXYZ(
              i,
              side * (0.05 + 0.152 * t - 0.047 * t * t + 0.035 * u * spread + curl) + drift,
              0.987 - (0.312 - 0.019 * p) * cut + (0.072 * wind + wave) * t * t + roll,
              -0.064 -
                0.165 * t -
                0.049 * Math.sin(t * Math.PI) -
                Math.max(-0.027, wind * 0.113) * t * t +
                fold,
            );
          } else {
            pos.setXYZ(
              i,
              0.041 + 0.204 * t - 0.066 * t * t + 0.03 * u * spread + drift + curl,
              1.404 - 0.253 * cut + (0.058 * wind + wave) * t * t + roll,
              -0.052 -
                0.137 * t -
                0.034 * Math.sin(t * Math.PI) -
                Math.max(-0.022, wind * 0.129) * t * t +
                fold,
            );
          }
        }
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };
}
// Set a faceted lantern into the existing painted bezel on each collar.
function brooch(scene: T.Group, who: Twin) {
  const anchor = new T.Group();
  const { place, finish } = sculpture(anchor);
  const scout = who === 'Hana';
  const x = scout ? 0.001 : 0.005,
    y = scout ? 1.237 : 1.305,
    z = scout ? 0.094 : 0.098;
  place(new T.OctahedronGeometry(1).scale(0.028, 0.036, 0.012), 0x9f4f26, x, y, z - 0.006);
  place(new T.OctahedronGeometry(1).scale(0.026, 0.034, 0.011), 0xffca57, x, y, z);
  place(new T.OctahedronGeometry(1).scale(0.021, 0.028, 0.01), 0x7b3c26, x, y, z + 0.004);
  place(new T.OctahedronGeometry(1).scale(0.018, 0.025, 0.012), scout ? 0xff7825 : 0x0ba5b7, x, y, z + 0.008);
  place(new T.OctahedronGeometry(1).scale(0.009, 0.017, 0.005), scout ? 0xffde51 : 0x8ef2e3, x, y, z + 0.016);
  place(new T.OctahedronGeometry(1).scale(0.003, 0.006, 0.003), 0xfff5c1, x - 0.007, y + 0.009, z + 0.014);
  const setting = finish(false);
  setting.name = who + ' • lantern clasp';
  setting.material.roughness = 0.32;
  setting.material.metalness = 0.29;
  mount(scene, 'Spine2', setting);
}

export function fittedLayers(scene: T.Group, who: Twin, motion: Motion, paint: ReturnType<typeof twinPaint>) {
  brooch(scene, who);
  const hair = locks(scene, who, motion, paint);
  const sash = fabric(scene, who, motion, paint);
  return (time: number, speed: number, turn: number) => {
    hair();
    sash(time, speed, turn);
  };
}
