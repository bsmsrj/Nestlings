import * as T from 'three';
import { dice, paint, patch, sculpture, wash, type Point, type Hour } from './palette';

const tau = Math.PI * 2;
const sprout = [0x14374a, 0x175051, 0x23736a, 0x53974c, 0x91bd50, 0xcadd69, 0xffed8c];
const blossom = [0x5c2248, 0x922b51, 0xc63658, 0xeb566a, 0xff858c, 0xffbbb0, 0xffe0bf];
const fern = [0x12364a, 0x195050, 0x247264, 0x38996c, 0x84c568, 0xc6df78, 0xfdf196];
type Tree = Point & { scale: number };
type Bush = Point & { s: number };

function foliageInk(flower: boolean) {
  const random = dice(flower ? 855 : 242);
  return paint(256, 256, (c) => {
    c.translate(128, 128);
    for (let k = 0; k < 32; k++) {
      const angle = random() * tau,
        r = Math.sqrt(random()) * 83;
      const x = Math.cos(angle) * r,
        y = Math.sin(angle) * r * 0.73;
      c.save();
      c.translate(x, y);
      c.rotate(0.55 * (random() - 0.5));
      if (flower) {
        for (let j = 0; j < 6; j++) {
          c.rotate(tau / 6);
          c.fillStyle = j % 2 ? '#ffeded' : '#ffe3e1';
          c.beginPath();
          c.ellipse(0, -14, 12, 19, 0, 0, tau);
          c.fill();
        }
        c.fillStyle = '#ffbbaf';
        c.beginPath();
        c.arc(0, 0, 8, 0, tau);
        c.fill();
        c.fillStyle = '#fff6e4';
        c.beginPath();
        c.arc(0, -3, 4, 0, tau);
        c.fill();
      } else {
        const a = 0.62 + random() * 0.49;
        c.scale(a, a);
        c.rotate(angle * 0.36);
        for (let j = 0; j < 3; j++) {
          c.rotate(1.78);
          c.fillStyle = ['#d3dad1', '#fffde8', '#e4f1dd'][j];
          c.beginPath();
          c.moveTo(-5, 0);
          c.quadraticCurveTo(12, -20, 39, -8);
          c.quadraticCurveTo(17, 16, -5, 0);
          c.fill();
        }
      }
      c.restore();
    }
  });
}
function blades() {
  const rng = dice(453);
  const positions: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 12; i++) {
    const a = rng() * tau,
      w = 0.013 + rng() * 0.023,
      height = 0.11 + 0.2 * rng(),
      lean = 0.045 + rng() * 0.135;
    const x = 0.21 * Math.cos(a) * rng(),
      z = 0.21 * Math.sin(a) * rng(),
      u = Math.sin(a) * w,
      v = Math.cos(a) * w;
    positions.push(x - u, 0, z + v, x + u, 0, z - v, x + Math.cos(a) * lean, height, z + Math.sin(a) * lean);
    colors.push(0.31, 0.45, 0.48, 0.38, 0.5, 0.49, 1.22, 1.14, 0.96);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return g;
}

export function garden(
  root: T.Group,
  trees: Tree[],
  bushes: Bush[],
  isLawn: (x: number, z: number) => boolean,
  stream: Point[],
  path: Point[],
) {
  const rng = dice(235),
    branch = sculpture(root),
    wind = { value: 0 },
    target = { value: new T.Vector3() };
  const shadeTex = wash();
  const shade = new T.MeshBasicMaterial({
    map: shadeTex,
    transparent: true,
    color: 0x181539,
    opacity: 0.56,
    depthWrite: false,
  });
  const tint: T.MeshBasicMaterial[] = [];
  const pen = new T.Object3D();
  function clusterSheet(flower: boolean) {
    const mat = new T.MeshBasicMaterial({ map: foliageInk(flower), alphaTest: 0.45, toneMapped: false });
    tint.push(mat);
    // Branches are solid. These sprays face the viewer and sway at their own world locations.
    mat.onBeforeCompile = (s) => {
      s.uniforms.wind = wind;
      s.uniforms.subject = target;
      s.vertexShader =
        'uniform float wind; uniform vec3 subject;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          `
        vec3 center=instanceMatrix[3].xyz;
        vec4 mvPosition=modelViewMatrix*vec4(center,1.);
        float len=max(.001,length(cameraPosition-subject));
        vec3 f=(cameraPosition-subject)/len;
        vec3 cameraLine=subject+f*clamp(dot(center-subject,f),0.,len);
        float occ=smoothstep(.36,1.08,distance(center,cameraLine));
        float wave=sin(center.x*1.72+center.z+wind*1.55)*.048+sin(center.z*3.+wind*2.)*.018;
        vec2 leaf=mat2(instanceMatrix)*position.xy;
        leaf.x+=wave*(.85+leaf.y);
        mvPosition.xy+=leaf*occ*smoothstep(.22,1.05,-mvPosition.z);
        gl_Position=projectionMatrix*mvPosition;`,
        );
    };
    const obj = new T.InstancedMesh(new T.PlaneGeometry(), mat, flower ? 7900 : 23900);
    obj.frustumCulled = false;
    obj.count = 0;
    obj.raycast = () => {};
    root.add(obj);
    return obj;
  }
  const green = clusterSheet(false),
    pink = clusterSheet(true);
  function cluster(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    count: number,
    colors: number[],
    scale = 1,
  ) {
    const mesh = colors === blossom ? pink : green;
    for (let i = 0; i < count; i++) {
      const a = tau * rng(),
        u = rng() * 2 - 1,
        rad = Math.sqrt(1 - u * u) * (0.55 + rng() * 0.52),
        dx = Math.cos(a) * rad,
        dz = Math.sin(a) * rad;
      const size = (0.48 + rng() * 0.44) * Math.min(1, r ** 0.64) * scale;
      pen.position.set(x + r * dx, y + h * u, z + r * dz * 0.89);
      pen.rotation.set(0, 0, rng() * 1.35 - 0.675);
      pen.scale.set(size * 1.11, size * 0.94, 1);
      const light = 0.64 * u - 0.38 * dx + 0.17 * dz + 0.42 * (rng() - 0.5);
      pen.updateMatrix();
      mesh.setMatrixAt(mesh.count, pen.matrix);
      mesh.setColorAt(
        mesh.count++,
        new T.Color(colors[T.MathUtils.clamp(Math.floor(light * 3.8 + 3.65), 0, 6)]),
      );
    }
  }
  function tree(x: number, z: number, s: number, color: number[], base = 0.17) {
    const at = (dx: number, y: number, dz: number) => new T.Vector3(x + dx * s, base + y * s, z + dz * s);
    const rootPt = at(0, -0.1, 0),
      hip = at(-0.16, 1.03, 0.04),
      neck = at(0.12, 2.07, -0.05);
    const spine = new T.CatmullRomCurve3([rootPt, hip, neck, at(0.05, 2.36, 0)]);
    const trunk = new T.TubeGeometry(spine, 14, 1, 10, false);
    const vertices = trunk.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const t = Math.floor(i / 11) / 14;
      const point = spine.getPointAt(t);
      const r = s * (0.2 + 0.29 * (1 - t) ** 2 + 0.018 * Math.cos((i % 11) * 1.885));
      const pt = new T.Vector3().fromBufferAttribute(vertices, i).sub(point).multiplyScalar(r).add(point);
      vertices.setXYZ(i, pt.x, pt.y, pt.z);
    }
    trunk.computeVertexNormals();
    branch.place(trunk, 0x68413a);
    for (let j = 0; j < 6; j++) {
      let a = j * 1.047 + rng() * 0.35,
        dx = Math.cos(a),
        dz = Math.sin(a);
      branch.stem(at(0, 0.25, 0), at(dx * 0.87, -0.01, dz * 0.87), 0.235 * s, 0.045 * s, 0x583431);
      const high = j === 5,
        len = high ? 0.45 : 1.35 + rng() * 0.6;
      const v = high ? 5.4 : 3.74 + rng() * 0.93;
      const bend = at(0.1 + dx * len * 0.61, 2.66 + rng() * 0.45, dz * len * 0.59);
      const tip = at(dx * len, v, dz * len);
      branch.stem(neck, bend, 0.17 * s, 0.093 * s, 0x674138);
      branch.place(new T.IcosahedronGeometry(0.103 * s, 1), 0x674138, bend.x, bend.y, bend.z);
      branch.stem(bend, tip, 0.098 * s, 0.04 * s, 0x582f3a);
      branch.stem(
        bend,
        at(dx * len - 0.48 * dz, v - 0.38, dz * len + 0.48 * dx),
        0.06 * s,
        0.022 * s,
        0x5d3732,
      );
      const w = s * (high ? 1.58 : 1.18 + rng() * 0.47);
      cluster(tip.x, tip.y, tip.z, w, w * 0.67, 175, color, 1.09);
      const mass = new T.IcosahedronGeometry(0.79 * w, 1).scale(1, 0.65, 0.93);
      branch.place(mass, color[1], tip.x, tip.y, tip.z);
    }
    patch(root, shade, x, base + 0.008, z, 3.9 * s, 3.1 * s);
  }
  tree(-7.48, 6.71, 1.17, blossom, 0.1);
  tree(6.82, 6.62, 1.17, sprout, 0.1);
  tree(9.7, -2.73, 0.98, blossom);
  tree(-8.64, -15.71, 1.12, blossom, 0.1);
  trees.forEach(({ x, z, scale }, i) =>
    tree(x, z, scale * 0.91, i === 1 || i === 8 ? blossom : i % 2 ? sprout : fern),
  );
  branch.finish();
  for (const [x, z] of [
    [-7.48, 6.71],
    [6.82, 6.62],
    [9.7, -2.73],
    [-8.64, -15.71],
  ]) {
    for (let j = -1; j < 2; j++) cluster(x + j * 0.75, 0.52, z + 0.38, 0.77, 0.4, 64, sprout, 0.8);
  }
  for (const { x, z, s } of bushes) {
    if (
      Math.hypot(x - 11.2, z + 4.5) < 1.62 ||
      Math.hypot(x - 10.8, z + 10.5) < 1.34 ||
      Math.hypot(x - 20.5, z - 14) < 1.3
    )
      continue;
    const y = z < 7 || z > 12.5 ? 0.17 : 0.1;
    patch(root, shade, x, y + 0.009, z, 2.8 * s, 2.1 * s);
    cluster(x, y + 0.34 * s, z, 0.78 * s, 0.39 * s, 108, fern, 0.77);
    cluster(x + 0.19 * s, y + 0.74 * s, z - 0.16 * s, 0.47 * s, 0.22 * s, 51, sprout, 0.68);
  }
  // Trailing foliage on the café balcony, ledges and around the flower boxes.
  for (let i = 0; i < 19; i++) {
    if (i > 5 && i < 13) continue;
    const x = -5.95 + i * 0.38;
    cluster(x, 3.13, -5.68, 0.36, 0.24, 44, i % 4 === 0 ? blossom : fern, 0.86);
    for (let n = 0; n < 4 + (i % 4); n++)
      cluster(x + 0.12 * Math.sin(n * 0.95), 3.18 - n * 0.09, -5.51, 0.1, 0.07, 4, sprout, 1);
  }
  for (const [x, z, y] of [
    [-5.12, -5.28, 0.81],
    [0.05, -5.28, 0.81],
    [4.52, -5.86, 0.82],
    [7.48, -5.86, 0.82],
  ]) {
    for (let j = -2; j <= 2; j++)
      cluster(x + j * 0.255, y, z, 0.19, 0.12, 17, j % 2 === 0 ? blossom : sprout, 0.77);
  }

  for (let i = 0; i < 27; i++)
    cluster(
      7.8 + i * 0.97,
      0.75 + Math.sin(i) * 0.19,
      -18.8,
      1.34,
      0.99,
      121,
      i % 3 === 1 ? fern : sprout,
      1.14,
    );
  // A single draw of tapered blades. Leave the stream, central paths and doorways clear.
  const grassMat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: T.DoubleSide });
  tint.push(grassMat);
  grassMat.onBeforeCompile = (s) => {
    s.uniforms.wind = wind;
    s.vertexShader =
      'uniform float wind;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=position;
      transformed.x+=position.y*position.y*.82*sin(wind*2.+instanceMatrix[3].x+instanceMatrix[3].z*1.4);`,
      );
  };
  const lawn = new T.InstancedMesh(blades(), grassMat, 8800);
  lawn.count = 0;
  function distance(route: Point[], x: number, z: number) {
    let d = Infinity;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i],
        u = b.x - a.x,
        v = b.z - a.z;
      const t = T.MathUtils.clamp(((x - a.x) * u + (z - a.z) * v) / (u * u + v * v), 0, 1);
      d = Math.min(d, Math.hypot(x - a.x - t * u, z - a.z - t * v));
    }
    return d;
  }
  for (let i = 0; i < 8800; i++) {
    let x = 2.03 + rng() * 27.8,
      z = -17.99 + rng() * 44.6;
    if (i < 600) {
      x = 2.06 + rng() * 0.7;
      z = 6.94 - rng() * 13;
    } else if (i < 1200) {
      x = 2.25 + rng() * 22;
      z = 6.93 - rng() * 0.49;
    }
    if (
      (i >= 1200 && !isLawn(x, z)) ||
      distance(stream, x, z) < 1.19 ||
      distance(path, x, z) < 0.99 ||
      Math.hypot(x - 15.2, z + 11) < 3.28
    )
      continue;
    if (
      Math.hypot(x - 11.2, z + 4.5) < 1.08 ||
      Math.hypot(x - 10.8, z + 10.5) < 0.95 ||
      Math.hypot(x - 20.5, z - 14) < 0.86
    )
      continue;
    const t = rng(),
      shade = Math.sin(1.39 * x + z) + Math.sin(z * 2.4);
    pen.position.set(x, 0.166, z);
    pen.rotation.set(0, tau * rng(), 0);
    pen.scale.set(1, t * 0.85 + 0.28, 1);
    pen.updateMatrix();
    lawn.setMatrixAt(lawn.count, pen.matrix);
    lawn.setColorAt(
      lawn.count++,
      new T.Color(
        [0x498451, 0x71a348, 0x91b749, 0xadd350, 0xdbe966][
          Math.max(0, Math.min(4, Math.floor(1.35 + shade * 0.77 + 1.8 * rng())))
        ],
      ),
    );
  }
  root.add(lawn);
  // Small wildflowers with a sloped face so a low camera can read the petals.
  const stems = sculpture(root);
  for (const [x, z, y] of [
    [2.5, 6, 0.18],
    [4.7, 6.5, 0.18],
    [3.2, 2.3, 0.18],
    [5.2, -3.4, 0.18],
    [7.36, -1, 0.18],
    [9.6, 1.35, 0.18],
    [10.7, -2, 0.18],
    [13, -0.8, 0.18],
    [18, -7, 0.18],
    [14, -6, 0.18],
    [8.5, 5.2, 0.18],
    [15.1, 2.43, 0.18],
    [21, 14, 0.18],
    [6, 17, 0.18],
    [-6.7, 7, 0.105],
    [-7.8, 7.3, 0.105],
  ]) {
    const tone = [0xeb5973, 0xffae25, 0xfff2b0, 0xb993fd][Math.floor(rng() * 4)];
    for (let j = 0; j < 23; j++) {
      const a = rng() * tau,
        b = rng(),
        xx = x + b * 0.8 * Math.cos(a),
        zz = z + 0.6 * b * Math.sin(a),
        yy = y + 0.18 + rng() * 0.35;
      stems.stem(new T.Vector3(xx, y, zz), new T.Vector3(xx, yy, zz), 0.01, 0.005, 0x45804d);
      for (let k = 0; k < 5; k++) {
        const theta = (k * tau) / 5;
        stems.place(
          new T.OctahedronGeometry(0.052).scale(0.68, 1.2, 0.48).rotateZ(theta).rotateX(-0.54),
          j % 3 ? tone : 0xfff2cc,
          xx - 0.045 * Math.sin(theta),
          yy + 0.041 * Math.cos(theta),
          zz - 0.02 * Math.cos(theta),
        );
      }
      stems.place(new T.IcosahedronGeometry(0.032), 0xffb42a, xx, yy + 0.016, zz + 0.02);
    }
  }
  stems.finish(false);
  const petals = new T.InstancedMesh(
    new T.SphereGeometry(1, 6, 4),
    new T.MeshStandardMaterial({ roughness: 1 }),
    145,
  );
  const seeds = Array.from({ length: petals.count }, (_, i) => {
    const [x, z] = [
      [-7.48, 6.71],
      [9.7, -2.73],
      [-8.64, -15.71],
      [17.5, -15],
    ][i % 4];
    petals.setColorAt(i, new T.Color(i % 2 ? 0xffb6a5 : 0xff7892));
    return [x + rng() * 6 - 3, z + rng() * 5 - 2, rng(), rng() * tau, 0.3 + 0.45 * rng()];
  });
  petals.frustumCulled = false;
  root.add(petals);
  if (green.count > green.instanceMatrix.count || pink.count > pink.instanceMatrix.count)
    throw Error('Foliage capacity exceeded');
  return (seconds: number, hour: Hour, subject: T.Vector3) => {
    wind.value = seconds;
    target.value.copy(subject);
    for (const m of tint)
      m.color.setHex(
        hour === 'night' ? 0x7391c7 : hour === 'dawn' ? 0xfcd7df : hour === 'day' ? 0xf0fffa : 0xfff1dd,
      );
    seeds.forEach(([x, z, k, a, v], i) => {
      const t = (k + seconds * v * 0.18) % 1;
      pen.position.set(
        x + t * 4 + Math.sin(seconds * 0.85 + a) * 0.8,
        5.2 - t * 5,
        z + Math.cos(seconds * 0.86 + a),
      );
      pen.rotation.set(seconds * 1.9 + a, seconds * v + a, t * 11 + a);
      const r = 0.046 * Math.sin(t * Math.PI) ** 0.38;
      pen.scale.set(r, r * 0.14, r * 0.67);
      pen.updateMatrix();
      petals.setMatrixAt(i, pen.matrix);
    });
    petals.instanceMatrix.needsUpdate = true;
  };
}
