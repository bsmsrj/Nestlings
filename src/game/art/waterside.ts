import * as T from 'three';
import { dice, sculpture, paint, type Hour, type Point } from './palette';

const tau = 2 * Math.PI;
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

// Cross sections follow the tangent so the banks stay level through bends.
function ribbon(root: T.Group, points: Point[], height: number, width: number, material: T.Material) {
  const curve = new T.CatmullRomCurve3(points.map((p) => v(p.x, height, p.z)));
  const count = Math.ceil(curve.getLength() * 6);
  const indices: number[] = [],
    positions: number[] = [],
    uvs: number[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      p = curve.getPointAt(t),
      d = curve.getTangentAt(t);
    for (const side of [-1, 1]) {
      const r = side * width * (1 + 0.058 * Math.sin(0.39 * i + side) + 0.024 * Math.sin(i * 2.08));
      positions.push(p.x + r * d.z, height, p.z - r * d.x);
      uvs.push((side + 1) * 0.5, i / 32);
    }
    const n = i * 2;
    if (i) indices.push(n - 2, n, n - 1, n - 1, n, n + 1);
  }
  const g = new T.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  root.add(mesh);
}

export function waterside(root: T.Group, stream: Point[], path: Point[]) {
  const rng = dice(7131),
    clock = { value: 0 },
    light = { value: new T.Color() };
  const water = new T.MeshBasicMaterial({ side: T.DoubleSide });
  water.onBeforeCompile = (s) => {
    s.uniforms.tide = clock;
    s.uniforms.skyTint = light;
    s.vertexShader =
      'varying vec2 waterXZ;\nvarying float bank;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      waterXZ=(modelMatrix*vec4(position,1.)).xz;
      bank=abs(uv.x*2.-1.);
    `,
      );
    s.fragmentShader =
      'uniform float tide;\nuniform vec3 skyTint;\nvarying vec2 waterXZ;\nvarying float bank;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
      vec2 p=waterXZ;
      float t=tide;
      float rim=min(length(p-vec2(15.2,-11.))/3.24,bank);
      float waves=sin(p.x*3.+p.y*5.-t)+sin(p.y*9.+t*1.4)+sin(6.5*p.x+t);
      float glow=sin(p.x*2.2+t*.42+sin(p.y*4.4+t*.7))*.17+.52;
      vec3 base=mix(vec3(.014,.22,.33),vec3(.034,.59,.58),glow+waves*.09);
      base=mix(base,vec3(.32,.85,.72),smoothstep(.56,1.04,rim+waves*.024));
      float refract=sin(p.y*37.+3.*waves-2.6*t)+sin(p.x*9.+p.y*17.+waves+t);
      float streak=smoothstep(1.48,1.85,refract)*smoothstep(.0,1.,waves+.22);
      float lace=1.-smoothstep(.005,.02,abs(rim+.018*waves-.945));
      diffuseColor.rgb=(base+vec3(.75,.97,1.)*(streak*.83+lace*.49))*skyTint;
    `,
      );
  };
  const geo = new T.CircleGeometry(3.24, 84).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      a = Math.atan2(z, x);
    const r = 1 + 0.038 * Math.sin(6 * a) + 0.021 * Math.sin(9 * a);
    pos.setXYZ(i, x * r, 0, z * r);
    geo.getAttribute('uv').setX(i, i ? 1 : 0.5);
  }
  const pond = new T.Mesh(geo, water);
  pond.position.set(15.2, 0.193, -11);
  pond.raycast = () => {};
  root.add(pond);
  ribbon(root, stream, 0.192, 1.065, water);
  const footpath = paint(256, 640, (c) => {
    const fill = c.createLinearGradient(0, 0, 256, 0);
    ['#c6a26300', '#d0aa67', '#f4d493', '#edd097', '#f3da9b', '#cda461', '#c6a26300'].forEach((color, i) =>
      fill.addColorStop([0, 0.16, 0.33, 0.5, 0.67, 0.84, 1][i], color),
    );
    c.fillStyle = fill;
    c.fillRect(0, 0, 256, 640);
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 2400; i++) {
      const d = i < 210 ? 15 : 3;
      c.fillStyle = i % 2 ? '#82452324' : '#fff5bd33';
      c.beginPath();
      c.ellipse(rng() * 256, rng() * 640, d * rng(), d * rng() * 0.6, rng() * Math.PI, 0, tau);
      c.fill();
    }
  });
  footpath.wrapT = T.RepeatWrapping;
  const dust = new T.MeshStandardMaterial({
    map: footpath,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  ribbon(root, path.slice(0, 8), 0.179, 1.28, dust);
  ribbon(root, path.slice(8), 0.179, 1.28, dust);

  const { place, stem, finish } = sculpture(root);
  for (let i = 0; i < 51; i++) {
    const a = (tau * (i + rng() * 0.38)) / 51;
    if (Math.abs(a - 1.3) < 0.42) continue;
    const r = 3.16 + rng() * 0.22;
    const x = 15.2 + Math.cos(a) * r,
      z = -11 + Math.sin(a) * r;
    const h = 0.11 + 0.22 * rng();
    place(
      new T.DodecahedronGeometry(h).scale(1.3, 0.72, 1).rotateY(a),
      [0x756b63, 0x647478, 0x86945e, 0xb1a58a][i % 4],
      x,
      0.21,
      z,
    );
    if (i % 6 !== 0) continue;
    for (let j = 0; j < 12; j++) {
      const base = v(x + rng() * 0.53, 0.185, z + rng() * 0.35);
      const end = base.clone().add(v((rng() - 0.5) * 0.33, 0.2 + rng() * 0.54, (rng() - 0.5) * 0.35));
      stem(base, end, 0.034, 0.003, j % 2 ? 0x698c36 : 0x99b02e);
      if (j % 4 === 0) stem(end, end.clone().add(v(0.01, 0.14, 0.015)), 0.033, 0.026, 0x8f451a);
    }
  }
  for (const [x, z] of [
    [13.42, -10.14],
    [16.86, -12.4],
    [16.57, -9.73],
    [15.46, -7.32],
    [17.98, -4.19],
    [16.22, 0.13],
  ]) {
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6,
        r = 0.16 + rng() * 0.11;
      place(
        new T.CircleGeometry(r, 16, 4.8 + a, 5.96).rotateX(-Math.PI / 2),
        i % 2 ? 0x72ad56 : 0x49874f,
        x + 0.44 * Math.cos(a),
        0.211 + 0.002 * i,
        z + 0.38 * Math.sin(a),
      );
    }
    for (let k = 0; k < 12; k++) {
      const a = k * 2.39996,
        r = k < 7 ? 0.11 : 0.06;
      place(
        new T.SphereGeometry(0.105, 6, 4)
          .scale(0.52, 0.28, 1.25)
          .rotateX(k < 7 ? -0.45 : -0.91)
          .rotateY(a),
        k < 7 ? 0xfc7199 : 0xffcaca,
        x + Math.sin(a) * r,
        k < 7 ? 0.258 : 0.29,
        z + Math.cos(a) * r,
      );
    }
    place(new T.IcosahedronGeometry(0.058, 1), 0xffb21e, x, 0.306, z);
  }
  finish(false);
  const rings = new T.InstancedMesh(
    new T.RingGeometry(0.981, 1, 48, 1, 0, 5.65).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xe6ffff, transparent: true, opacity: 0.63, depthWrite: false }),
    14,
  );
  rings.frustumCulled = false;
  rings.raycast = () => {};
  root.add(rings);
  const pen = new T.Object3D();
  return (time: number, hour: Hour) => {
    light.value.setHex(
      hour === 'night' ? 0x619bcc : hour === 'sunset' ? 0xffe4cf : hour === 'dawn' ? 0xffdee2 : 0xffffff,
    );
    clock.value = time;
    for (let i = 0; i < rings.count; i++) {
      const t = (time * 0.42 + Math.floor(i / 2) * 0.381) % 1;
      const radius = 0.08 + t * 0.43 + (i % 2) * 0.069;
      const p = [
        [14.34, -11.6],
        [15.8, -10.2],
        [16.14, -7],
        [17.56, -3.4],
        [16.98, -0.02],
        [17.3, 3.2],
        [15.2, -12.9],
      ][i >> 1];
      pen.position.set(p[0], 0.201, p[1] + (i > 3 && i < 12 ? t * 0.54 : 0));
      pen.rotation.y = i * 2.47 + t;
      pen.scale.set(radius, 1, radius * 0.86);
      pen.updateMatrix();
      rings.setMatrixAt(i, pen.matrix);
    }
    rings.instanceMatrix.needsUpdate = true;
    rings.material.color.copy(light.value);
  };
}

// Neutral eggs keep the species, elements and lineage hidden until hatch.
export function nestWeave(root: T.Group) {
  const { place, finish } = sculpture(root);
  for (let j = 0; j < 6; j++) {
    const points = [];
    for (let i = 0; i < 72; i++) {
      const a = (tau * i) / 72,
        r = 0.586 + 0.022 * j + Math.cos(13 * a + j) * 0.017;
      points.push(
        v(Math.cos(a) * r, 0.105 + 0.042 * j + 0.042 * Math.sin(8 * a + j * 2.15), Math.sin(a) * r),
      );
    }
    place(
      new T.TubeGeometry(new T.CatmullRomCurve3(points, true), 80, 0.035, 5, true),
      [0xb56b33, 0x864025, 0xd9994b][j % 3],
    );
  }
  for (let i = 0; i < 36; i++) {
    const a = i * 2.39996,
      r = 0.57 + Math.cos(i) * 0.07;
    place(
      new T.OctahedronGeometry(0.17)
        .scale(0.38, 0.18, 1.2)
        .rotateX(-0.52)
        .rotateY(a + 0.91),
      [0x9dab44, 0xe5ae53, 0x719848][i % 3],
      Math.sin(a) * r,
      0.329,
      Math.cos(a) * r,
    );
  }
  finish();
  const egg = new T.Mesh(
    new T.SphereGeometry(0.275, 24, 20),
    new T.MeshStandardMaterial({ color: 0xffe3ad, roughness: 0.46 }),
  );
  egg.scale.y = 1.35;
  egg.position.y = 0.6;
  egg.rotation.z = -0.24;
  egg.castShadow = true;
  egg.visible = false;
  root.add(egg);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996,
      h = Math.sin(i * 7) * 0.7,
      r = Math.sqrt(1 - h * h);
    place(
      new T.SphereGeometry(i % 2 ? 0.035 : 0.048, 7, 5).scale(1, 1, 0.23).rotateX(-Math.asin(h)).rotateY(a),
      i % 2 ? 0x9a633e : 0xe09759,
      0.274 * r * Math.sin(a),
      0.274 * h,
      0.274 * r * Math.cos(a),
    );
  }
  egg.add(finish(false));
  return egg;
}
