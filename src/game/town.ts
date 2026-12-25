import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Keep tiny architectural details in one draw call per district.
export function dressTown(world: T.Group) {
  let pieces: T.BufferGeometry[] = [];
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: T.DoubleSide });
  function add(g: T.BufferGeometry, x: number, y: number, z: number, color: number, angle = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    geo.rotateZ(angle).translate(x, y, z);
    const c = new T.Color(color),
      n = geo.getAttribute('position').count;
    const colors = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) c.toArray(colors, 3 * i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    pieces.push(geo);
  }
  function batch() {
    const mesh = new T.Mesh(mergeGeometries(pieces), mat);
    mesh.raycast=()=>{};
    mesh.castShadow = mesh.receiveShadow = true;
    world.add(mesh);
    for (const g of pieces) g.dispose();
    pieces = [];
  }
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, angle = 0) =>
    add(new T.BoxGeometry(w, h, d), x, y, z, c, angle);
  const ball = (x: number, y: number, z: number, r: number, c: number) =>
    add(new T.IcosahedronGeometry(r, 1), x, y, z, c);
  const wood = 0x714437,
    red = 0xd56038,
    ivory = 0xffe7af,
    blue = 0x245767,
    gold = 0xf6ad32;
  function flowers(x: number, y: number, z: number) {
    block(x, y, z, 1.35, 0.22, 0.34, red);
    block(x, y + 0.08, z, 1.42, 0.09, 0.38, wood);
    for (let i = -3; i <= 3; i++) {
      const xx = x + i * 0.18,
        yy = y + 0.18 + Math.cos(i * 7 + x) * 0.05;
      ball(xx, yy, z, 0.156, i % 2 ? 0x477f48 : 0x6eac44);
      ball(xx, yy + 0.1, z + 0.1, 0.087, [0xffae16, 0xff6353, 0xffedc0][(i + 3) % 3]);
    }
  }
  // Cafe windows and flower boxes beneath the starter roof.
  for (const x of [-5.12, 0.05]) {
    block(x, 1.23, -5.71, 1.37, 1.46, 0.14, wood);
    block(x, 1.23, -5.61, 1.16, 1.25, 0.1, blue);
    block(x, 1.23, -5.54, 0.075, 1.31, 0.06, ivory);
    block(x, 1.39, -5.54, 1.18, 0.07, 0.06, ivory);
    for (const side of [-1, 1]) block(x + side * 0.79, 1.23, -5.61, 0.24, 1.4, 0.15, 0x39887e);
    flowers(x, 0.52, -5.43);
  }
  block(-2.5, 1, -5.69, 1.31, 1.92, 0.15, 0x185c58);
  block(-2.5, 1.28, -5.58, 0.99, 0.96, 0.1, 0xffc269);
  block(-2.5, 1.28, -5.5, 0.065, 1, 0.07, wood);
  ball(-2.04, 0.68, -5.5, 0.063, gold);
  for (const x of [-5.35, 0.3]) flowers(x, 2.92, -5.81);
  batch();
  // Ornamental lanterns. The same poles bound the walk from the road to the café.
  const iron = 0x26314a,
    brass = 0xc98036,
    tile = 0xb3402c;
  for (const [x, z] of [
    [-4.5, 6.8],
    [3.5, 6.8],
    [-4.5, 15.8],
    [6.5, 15.8],
    [-22, 6.8],
    [-14.5, 6.8],
    [10.5, 6.8],
  ]) {
    const post = (xx: number, y: number, r: number, b: number, h: number, c: number, segments = 8) =>
      add(new T.CylinderGeometry(r, b, h, segments), xx, y, z, c);
    post(x, 0.35, 0.158, 0.22, 0.46, iron);
    for (const y of [0.18, 0.51, 0.64, 2.89, 3.54, 3.75]) post(x, y, 0.15, 0.15, 0.055, brass);
    post(x, 3.84, 0.028, 0.14, 0.31, iron);
    ball(x, 4, z, 0.057, gold);
    block(x + 0.324, 3.31, z, 0.86, 0.053, 0.053, iron, 0.79);
    const bulb = x + 0.7;
    post(bulb, 3.665, 0.066, 0.351, 0.26, iron, 6);
    post(bulb, 3.525, 0.35, 0.35, 0.039, brass, 6);
    post(bulb, 3.119, 0.26, 0.12, 0.115, iron, 6);
    post(bulb, 3, 0.068, 0.02, 0.15, brass);
    for (let i = 0; i < 6; i++) {
      const t = (i * Math.PI) / 3;
      block(bulb + 0.252 * Math.sin(t), 3.346, z + 0.252 * Math.cos(t), 0.027, 0.406, 0.027, iron);
    }
  }
  batch();
  function panes(x: number, y: number, z: number, w: number, h: number) {
    block(x, y, z, w + 0.13, h + 0.17, 0.095, wood);
    block(x, y, z + 0.07, w, h, 0.07, blue);
    for (const s of [-1, 1]) {
      block(x + s * w * 0.29, y, z + 0.108, w * 0.34, h * 0.9, 0.018, 0xffc27a);
      block(x + s * (w * 0.5 + 0.19), y, z + 0.016, 0.25, h, 0.12, 0x226767);
      for (let k = -2; k <= 2; k++)
        block(x + s * (w * 0.5 + 0.19), y + k * h * 0.18, z + 0.085, 0.244, 0.034, 0.045, 0x184754);
    }
    block(x, y, z + 0.138, w, 0.047, 0.062, wood);
    block(x, y - h * 0.5, z + 0.08, w + 0.48, 0.093, 0.284, ivory);
  }
  function peak(x: number, y: number, z: number, w: number, d: number, c: number) {
    for (const s of [-1, 1]) {
      const a = -s * 0.68;
      block(x + s * w * 0.252, y + w * 0.192, z, w * 0.69, 0.21, d, c, a);
      for (let j = 0; j < 8; j++)
        block(
          x + s * w * (0.543 - j * 0.07),
          y + w * (-0.016 + j * 0.056),
          z,
          w * 0.019,
          0.067,
          d - 0.27,
          j % 3 ? tile : 0xd45d30,
          a,
        );
      block(x + s * w * 0.254, y + w * 0.164, z + d * 0.5, w * 0.693, 0.105, 0.13, wood, a);
      for (let i = 0; i < 8; i++)
        block(
          x + s * w * (0.026 + i * 0.062),
          y + (w * (0.377 - i * 0.05)) / 2,
          z,
          0.069 * w,
          w * (0.377 - i * 0.05),
          d - 0.55,
          ivory,
        );
    }
    block(x, y + w * 0.41, z, 0.19, 0.19, d + 0.35, 0xf09750);
  }
  peak(6, 3.34, -8.5, 4.86, 5.31, 0x315660);
  for (const s of [-1, 1]) {
    block(6 + s * 1.93, 1.63, -6.24, 0.2, 3.15, 0.21, wood);
    panes(6 + s * 1.34, 1.56, -6.21, 0.52, 1.31);
    block(6 + s * 0.85, 2.37, -6.03, 0.134, 2.12, 0.13, 0x25625d);
    flowers(6 + s * 1.49, 0.58, -5.98);
    block(6 + s * 0.79, 3.97, -6.046, 1.98, 0.134, 0.12, wood, -s * 0.61);
  }
  block(6, 3.17, -6.19, 4.36, 0.128, 0.19, wood);
  add(new T.CylinderGeometry(0.51, 0.51, 0.16, 32).rotateX(Math.PI / 2), 6, 4.012, -6, brass);
  add(new T.CylinderGeometry(0.432, 0.432, 0.18, 32).rotateX(Math.PI / 2), 6, 4.012, -5.97, blue);
  for (let i = 0; i < 4; i++) block(6, 4.01, -5.86, 0.77, 0.036, 0.03, ivory, i * 0.785);
  for (let j = -2; j <= 2; j++) {
    peak(-2.5 + j * 2.09, 6.4, -19.69, 2.02, 1.76, tile);
    panes(-2.5 + j * 2.09, 5.08, -18.92, 1, 1.52);
    flowers(-2.5 + j * 2.09, 4.2, -18.74);
  }
  peak(-2.5, 8.55, -23, 7.05, 5.51, tile);
  for (const s of [-1, 1]) panes(-2.5 + 1.66 * s, 7.585, -20.67, 1.06, 1.25);
  for (let j = 0; j < 4; j++) {
    const x = -12,
      z = -12 + j * 4.2;
    for (const y of [2.4, 5]) {
      block(x + 0.05, y, z, 0.175, 1.72, 1.34, wood);
      block(x + 0.145, y, z, 0.035, 1.43, 1.07, 0xffbf69);
      for (const s of [-1, 0, 1]) block(x + 0.187, y, z + 0.52 * s, 0.065, 1.48, 0.065, blue);
      for (const s of [-1, 1]) {
        block(x + 0.177, y + 0.32 * s, z, 0.043, 0.065, 1.1, blue);
        block(x + 0.12, y, z + 0.83 * s, 0.154, 1.5, 0.31, 0x285856);
      }
      block(x + 0.09, y - 0.81, z, 0.424, 0.137, 1.74, ivory);
    }
    block(x + 0.03, 3.88, z + 1.6, 0.18, 7.6, 0.16, wood);
  }
  for (const x of [-17.64, -15.5, -13.36])
    for (const y of [2.34, 5]) {
      panes(x, y, 3.09, 1.02, 1.52);
      flowers(x, y - 0.84, 3.32);
    }
  for (const y of [0.32, 3.57, 6.68]) {
    block(-15.5, y, 3.06, 7.3, 0.2, 0.19, wood);
    block(-11.92, y, -6, 0.21, 0.25, 18.2, wood);
  }
  batch();

  function sign(text: string, x: number, y: number, z: number, w: number) {
    const can = document.createElement('canvas');
    can.width = 640;
    can.height = 168;
    const ctx = can.getContext('2d')!;
    ctx.fillStyle = '#20283f';
    ctx.fillRect(0, 0, 640, 168);
    ctx.fillStyle = '#f9d887';
    ctx.strokeStyle = '#da9b54';
    ctx.lineWidth = 7;
    ctx.strokeRect(9, 9, 622, 150);
    ctx.font = 'bold 88px Georgia,serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 320, 114, 515);
    for (const side of [37, 603]) {
      ctx.beginPath();
      ctx.moveTo(side, 60);
      ctx.lineTo(side + 13, 84);
      ctx.lineTo(side, 108);
      ctx.lineTo(side - 13, 84);
      ctx.fill();
    }
    const tex = new T.CanvasTexture(can);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    const board = new T.Mesh(
      new T.PlaneGeometry(w, (w * 168) / 640),
      new T.MeshBasicMaterial({ map: tex, toneMapped: false }),
    );
    board.position.set(x, y, z);
    world.add(board);
  }
  sign('NestGym', 6, 2.75, -5.87, 2.68);
  sign('Café Luma', -2.5, 2.79, -5.21, 2.34);
  // Flowering trees along the pedestrian route, with hand-placed pools of leaf shade.
  let seed = 13771;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const dapple = document.createElement('canvas');
  dapple.width = dapple.height = 1024;
  const c = dapple.getContext('2d')!;
  c.fillStyle = '#fff';
  for (let i = 0; i < 4200; i++) {
    const a = random() * 6.28,
      r = Math.sqrt(random()) * 480;
    c.globalAlpha = (0.38 + 0.53 * random()) * (1 - r / 548);
    c.beginPath();
    c.ellipse(
      512 + r * Math.cos(a),
      512 + r * Math.sin(a),
      12 + random() * 23,
      7 + random() * 14,
      random() * 3,
      0,
      6.29,
    );
    c.fill();
  }
  const tex = new T.CanvasTexture(dapple);
  const shade = new T.MeshBasicMaterial({
    map: tex,
    color: 0x392c52,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  for (const [x, z, w, y] of [
    [-5.8, 11, 11, 0.125],
    [5.6, 11.6, 9, 0.125],
    [-5, 3.94, 10, 0.106],
    [1.86, 1.6, 6, 0.106],
    [6.9, 4, 6, 0.176],
  ]) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w, Math.min(6.36, w)), shade);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.userData.isOutline = true;
    world.add(mesh);
  }
  // A distant bell tower acts as a north landmark.
  const x = 6.45,
    z = -32;
  block(x, 6, z, 4, 12, 4, 0xe79c63);
  for (const y of [7.3, 11.9, 12.25]) block(x, y, z, 4.52, 0.25, 4.52, ivory);
  for (const dx of [-1.85, 1.85]) block(x + dx, 9.5, z + 2, 0.28, 4.4, 0.26, ivory);
  add(new T.CylinderGeometry(1.48, 1.48, 0.18, 40).rotateX(Math.PI / 2), x, 9.7, z + 2.04, wood);
  add(new T.CylinderGeometry(1.3, 1.3, 0.2, 40).rotateX(Math.PI / 2), x, 9.7, z + 2.12, ivory);
  block(x, 10.08, z + 2.32, 0.14, 0.86, 0.1, blue);
  block(x + 0.32, 9.54, z + 2.32, 0.77, 0.13, 0.1, blue, -0.45);
  add(new T.ConeGeometry(3.7, 4.0, 4).rotateY(Math.PI / 4), x, 14.2, z, 0x285f72);
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6;
    block(x + 1.11 * Math.sin(a), 9.7 + 1.11 * Math.cos(a), z + 2.32, 0.083, 0.221, 0.047, wood, -a);
  }
  for (const dx of [-1.8, 1.8]) {
    block(x + dx, 10, z + 2.27, 0.135, 4.31, 0.14, wood);
    add(new T.ConeGeometry(0.32, 1.24, 6), x + dx, 12.88, z + 1.78, blue);
  }
  block(x, 12.26, z, 4.78, 0.24, 4.78, blue);
  ball(x, 16.13, z, 0.35, gold);
  batch();
}
