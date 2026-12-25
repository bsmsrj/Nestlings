import { festival } from './sky';
import * as T from 'three';
import { dice, paint, patch, sculpture, wash, type Hour, type Point } from './palette';

const tau = Math.PI * 2;

export function cobbles() {
  const random = dice(8419);
  const texture = paint(1024, 1024, (c) => {
    c.fillStyle = '#746060';
    c.fillRect(0, 0, 1024, 1024);
    for (let row = 0; row < 19; row++) {
      const total = row % 3 === 2 ? 12 : 10,
        w = 1024 / total,
        h = 1024 / 19;
      for (let i = -1; i < total; i++) {
        const left = (i + (row % 2) * 0.5) * w,
          top = row * h;
        const v = random(),
          s = random(),
          light = 61 + v * 13;
        const path = (offset: number) => {
          c.beginPath();
          c.roundRect(left + 1, top + offset, w - 2, h - 1 - offset, [3 + s * 7, 5, 5 + 6 * v, 3]);
          c.fill();
        };
        c.fillStyle = '#ffe4bf';
        path(1);
        c.fillStyle = 'hsl(' + (19 + 13 * s) + ',' + (s * 13 + 9) + '%,' + light + '%)';
        path(3.6);
        c.save();
        c.clip();
        for (let j = 0; j < 33; j++) {
          c.fillStyle = j % 3 ? '#fff4d61a' : '#5c39481c';
          c.beginPath();
          c.ellipse(
            left + w * random(),
            top + h * random(),
            j < 5 ? 25 : random() * 5,
            random() * (j < 5 ? 10 : 2.1),
            -0.43,
            0,
            tau,
          );
          c.fill();
        }
        if (s < 0.08) {
          c.strokeStyle = '#4b393847';
          c.lineWidth = 1.4;
          c.beginPath();
          c.moveTo(left + w * 0.41, top);
          c.lineTo(left + w * 0.52, top + 12);
          c.lineTo(left + w * 0.6, top + 17);
          c.lineTo(left + w * 0.61, top + 24);
          c.stroke();
        }
        c.restore();
      }
    }
  });
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(9, 1.03);
  return texture;
}

function insignia() {
  // The feathered compass is laid into the plaza in concentric rows of stone.
  return paint(1536, 1536, (c) => {
    const rng = dice(3141);
    c.translate(768, 768);
    const blue = '#3c737a',
      dark = '#355768',
      gold = '#eeb769',
      red = '#be7052',
      cream = '#ffe7bf';
    function circle(r: number, fill: string) {
      c.beginPath();
      c.arc(0, 0, r, 0, tau);
      c.fillStyle = fill;
      c.fill();
    }
    function pieces(n: number, r: number, w: number, colors: string[]) {
      for (let j = 0; j < n; j++) {
        c.rotate(tau / n);
        c.beginPath();
        c.arc(0, 0, r, 0.002, tau / n - 0.002);
        c.arc(0, 0, r - w, tau / n - 0.002, 0.002, true);
        c.closePath();
        c.fillStyle = colors[j % colors.length];
        c.fill();
        c.strokeStyle = '#7a625079';
        c.lineWidth = 2;
        c.stroke();
      }
    }
    function leaf(x: number, y: number, scale: number, a: number, col: string) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.scale(scale, scale);
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(8, -36, 82, -32, 101, 0);
      c.bezierCurveTo(55, -5, 34, 33, 0, 0);
      c.fill();
      c.restore();
    }
    circle(762, dark);
    pieces(72, 756, 38, [cream, '#e5bd91', '#f6ddbd']);
    circle(716, gold);
    circle(708, blue);
    for (let j = 0; j < 32; j++) {
      c.rotate(tau / 32);
      c.beginPath();
      c.moveTo(-57, -691);
      c.lineTo(0, -639);
      c.lineTo(57, -691);
      c.lineTo(0, -657);
      c.fillStyle = j % 2 ? cream : gold;
      c.fill();
    }
    circle(622, gold);
    circle(611, red);
    pieces(64, 604, 31, ['#c97a5d', '#d78658', '#cd7455']);
    circle(568, cream);
    pieces(40, 556, 252, ['#d8b08c', '#edd0a3', '#efd4b6', '#dcbd9a']);
    for (let j = 0; j < 8; j++) {
      c.rotate(tau / 8);
      const r = j % 2 === 0 ? 672 : 521;
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(0, -r);
        c.lineTo(s * 87, -287);
        c.lineTo(0, -240);
        c.fillStyle = s === -1 ? dark : blue;
        c.fill();
        c.strokeStyle = cream;
        c.lineWidth = 6;
        c.stroke();
        leaf(s * 63, -325, 0.94, s < 0 ? -2.45 : -0.69, red);
        leaf(s * 59, -369, 0.76, s < 0 ? -2.2 : -0.94, red);
      }
      c.save();
      c.rotate(tau / 16);
      c.translate(0, -487);
      c.rotate(Math.PI / 4);
      c.fillStyle = cream;
      c.fillRect(-32, -32, 64, 64);
      c.fillStyle = blue;
      c.fillRect(-21, -21, 42, 42);
      c.restore();
    }
    circle(310, gold);
    circle(296, blue);
    circle(275, cream);
    circle(266, dark);
    for (let j = 0; j < 12; j++) {
      c.rotate(tau / 12);
      leaf(-22, -238, 1.16, 0.29, j % 2 ? cream : gold);
    }
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s, 1);
      for (let k = 0; k < 3; k++)
        leaf(34, 57 - k * 36, 1.4 - k * 0.09, -0.18 - 0.37 * k, k === 0 ? red : gold);
      c.restore();
    }
    c.fillStyle = cream;
    c.beginPath();
    c.ellipse(0, -10, 59, 83, 0, 0, tau);
    c.fill();
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 17000; i++) {
      c.fillStyle = i % 2 ? '#734e481f' : '#fff5de20';
      c.beginPath();
      c.ellipse(rng() * 1536 - 768, rng() * 1536 - 768, 8 * rng(), 4 * rng(), -0.6, 0, tau);
      c.fill();
    }
  });
}

export function plaza(root: T.Group, lamps: Point[], crates: (Point & { s: number })[], barrels: Point[]) {
  const random = dice(955),
    stone = 0xe3c19a,
    oak = 0x663a2a,
    teal = 0x225460,
    gold = 0xe2a250;
  const animateFlags = festival(root);
  const crest = patch(
    root,
    new T.MeshStandardMaterial({ map: insignia(), alphaTest: 0.4, roughness: 0.84 }),
    0,
    0.125,
    11.23,
    6.55,
    6.55,
  );
  crest.receiveShadow = true;
  const { place, stem, finish } = sculpture(root);
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    roll = 0,
    yaw = 0,
  ) => place(new T.BoxGeometry(w, h, d).rotateZ(roll).rotateY(yaw), color, x, y, z);
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  // Flush kerb stones, brass edging, petals gathered against the street.
  for (const z of [7.89, 15.08]) {
    const side = z < 10 ? 1 : -1;
    for (let i = -38; i < 39; i++) {
      const x = i * 0.79;
      block(x, 0.127, z, 0.78, 0.042, 0.26, i % 3 ? 0xc79776 : 0xb38568);
    }
    block(0, 0.129, z + 0.171 * side, 61, 0.012, 0.062, 0x865647);
    block(0, 0.129, z + 0.226 * side, 61, 0.012, 0.031, 0xfbd088);
  }
  for (let i = 0; i < 216; i++) {
    const x = (i % 2 ? 1 : -1) * (2 + random() * 7),
      z = 7.9 + random() ** 2 * 6;
    place(
      new T.OctahedronGeometry(0.056).scale(0.58, 0.08, 1.1).rotateY(tau * random()),
      i % 2 ? 0xf7a297 : 0xffbd99,
      x,
      0.143,
      z,
    );
  }
  finish(false);
  // Sewn scallops on a curved canvas canopy, with a separate piped edge.
  const fabric = [0xd34832, 0xffe6ae];
  for (let i = 0; i < 11; i++) {
    const x = (i - 5) * 0.34 - 2.5;
    const awning = new T.PlaneGeometry(0.343, 1, 1, 10),
      pos = awning.getAttribute('position');
    for (let j = 0; j < pos.count; j++) {
      const u = 0.5 - pos.getY(j);
      pos.setXYZ(j, pos.getX(j), 2.57 - 0.26 * u - 0.25 * u ** 4, -5.62 + 1.22 * u);
    }
    awning.computeVertexNormals();
    place(awning, fabric[i % 2], x, 0, 0);
    block(x, 2, -4.4, 0.34, 0.13, 0.024, fabric[i % 2]);
    place(new T.CircleGeometry(0.17, 16, Math.PI, Math.PI).scale(1, 0.7, 1), fabric[i % 2], x, 1.951, -4.384);
    place(
      new T.TorusGeometry(0.166, 0.011, 4, 16, Math.PI).rotateZ(Math.PI).scale(1, 0.7, 1),
      gold,
      x,
      1.95,
      -4.368,
    );
  }
  for (const side of [-1, 1]) {
    const x = -2.5 + side * 1.83;
    stem(v(x, 1.61, -5.6), v(x, 2, -4.4), 0.036, 0.036, oak);
    block(-2.5 + 0.66 * side, 1, -5.57, 0.081, 2, 0.092, oak);
    if (side === 1) block(-2.5, 0.156, -5.43, 1.55, 0.115, 0.36, stone);
    for (let n = 0; n < 8; n++)
      block(-2.5 + 2.62 * side, 1.02 + 0.122 * n, -5.475, 1.08, 0.024, 0.032, 0x754128);
  }
  // A small daily-special sign with a painted cup.
  for (const s of [-1, 1]) {
    block(-0.98 + 0.333 * s, 0.56, -4.52, 0.064, 0.97, 0.067, oak, 0.031 * s);
    block(-0.98 + 0.33 * s, 0.53, -4.7, 0.068, 0.91, 0.067, oak);
    block(-0.98, 0.62 + s * 0.39, -4.49, 0.73, 0.062, 0.08, gold);
  }
  const board = new T.Mesh(
    new T.PlaneGeometry(0.63, 0.73),
    new T.MeshStandardMaterial({
      map: paint(256, 288, (c) => {
        c.fillStyle = '#19413a';
        c.fillRect(0, 0, 256, 288);
        c.fillStyle = '#ffeabc';
        c.textAlign = 'center';
        c.font = 'italic bold 51px Georgia';
        c.fillText('Luma', 128, 59);
        c.font = '26px Georgia';
        c.fillText('Honey tea', 128, 253);
        c.lineWidth = 8;
        c.strokeStyle = c.fillStyle;
        c.beginPath();
        c.arc(128, 146, 53, 0, Math.PI);
        c.closePath();
        c.stroke();
        c.beginPath();
        c.arc(184, 161, 17, -1.5, 1.88);
        c.stroke();
        for (const x of [98, 126, 154]) {
          c.beginPath();
          c.moveTo(x, 128);
          c.bezierCurveTo(x - 25, 109, x + 15, 103, x, 84);
          c.stroke();
        }
      }),
    }),
  );
  board.position.set(-0.98, 0.62, -4.45);
  root.add(board);
  // Flowering stair rail, gable shingles and gilded fan above NestGym.
  for (let i = 0; i < 18; i++) {
    const y = 0.15 + i * 0.15,
      z = -5.4 - (i * 6) / 17;
    block(2.1, y + 0.09, z + 0.191, 2.34, 0.029, 0.078, 0xca8a48);
    if (i % 3 === 0)
      for (const x of [1.01, 3.19]) {
        block(x, y + 0.46, z, 0.086, 0.93, 0.086, oak);
        place(new T.OctahedronGeometry(0.097), gold, x, y + 0.98, z);
      }
  }
  for (const x of [1.01, 3.19]) stem(v(x, 1.016, -5.32), v(x, 3.656, -11.55), 0.057, 0.057, oak);
  for (const s of [-1, 1]) {
    block(6 + s * 0.91, 1.29, -6.12, 0.116, 2.29, 0.15, teal);
    block(6 + s * 0.91, 0.26, -6.12, 0.24, 0.27, 0.25, stone);
    for (let i = 0; i < 5; i++)
      block(6 + s * (0.97 - 0.08 * i), 2.31 - 0.065 * i, -6.035, 0.22, 0.06, 0.075, gold);
    for (let k = 0; k < 3; k++) {
      place(
        new T.OctahedronGeometry(0.24).scale(1.29, 0.31, 0.24).rotateZ(s * (0.26 + 0.18 * k)),
        gold,
        6 + s * 0.38,
        1.4 + k * 0.12,
        -6.002,
      );
    }
  }
  place(new T.TorusGeometry(0.233, 0.024, 5, 30), gold, 6, 1.53, -5.985);
  place(new T.OctahedronGeometry(0.14).scale(0.77, 1.25, 0.47), 0xffd478, 6, 1.54, -5.96);
  finish();
  // Reinforce the freestanding arches, and break up their silhouettes with curved ribs.
  for (const x of [-9, -21.8])
    for (const z of [2.2, -3.2]) {
      for (const s of [-1, 1]) {
        const xx = x + s * 2.72;
        block(xx, 1.65, z, 0.22, 3.16, 0.28, oak);
        for (let i = 0; i < 3; i++)
          block(xx, 0.26 + 0.28 * i, z, 0.46 - 0.06 * i, 0.27, 0.51 - 0.06 * i, stone);
        for (const y of [1.02, 2.82, 2.99]) block(xx, y, z, 0.32, 0.097, 0.36, gold);
        const arch = new T.QuadraticBezierCurve3(v(xx, 2.18, z), v(xx, 3.72, z), v(x + s * 0.35, 3.72, z));
        place(new T.TubeGeometry(arch, 20, 0.085, 7), oak);
        for (let j = 0; j < 8; j++) {
          const a = arch.getPoint(j / 9);
          stem(a, v(a.x, 3.72, z), 0.022, 0.022, gold);
        }
        // Pendant ivy
        for (let i = 0; i < 8; i++) {
          const xx = x + s * (2.78 - i * 0.14 + random() * 0.09);
          const length = 4 + random() * 13;
          for (let j = 0; j < length; j++) {
            place(
              new T.OctahedronGeometry(0.105)
                .scale(0.55 + random() * 0.48, 1, 0.28)
                .rotateZ((j % 2 ? 0.52 : -0.7) + random() * 0.54),
              [0x357160, 0x729946, 0x93a83a][Math.floor(random() * 3)],
              xx + 0.052 * Math.sin(j * 2),
              4 - j * 0.075 + random() * 0.052,
              z + 0.197 + 0.022 * Math.cos(j * 2),
            );
          }
        }
      }
    }
  for (const { x, z, s } of crates) {
    for (let k = 0; k < 4; k++) {
      const a = (k * tau) / 4;
      const plank = (dx: number, y: number, w: number, h: number, d: number, c: number, rot = 0) =>
        block(
          x + dx * Math.cos(a) + Math.sin(a) * (s * 0.5 + d * 0.5),
          0.12 + y + s / 2,
          z - dx * Math.sin(a) + Math.cos(a) * (s * 0.5 + d * 0.5),
          w,
          h,
          d,
          c,
          rot,
          a,
        );
      for (let i = -2; i <= 2; i++)
        plank(i * s * 0.19, 0, 0.184 * s, 0.9 * s, 0.013, i % 2 ? 0x9e562b : 0xb36d3e);
      for (const side of [-1, 1]) {
        plank(0.45 * s * side, 0, 0.083, s, 0.044, oak);
        plank(0, 0.45 * s * side, s, 0.084, 0.049, 0xda8b47);
      }
      plank(0, 0, 1.13 * s, 0.1, 0.053, 0xb8793d, Math.PI / 4);
    }
    for (let j = -2; j <= 2; j++)
      block(x, 0.14 + s, z + j * s * 0.19, s, 0.04, s * 0.186, j % 2 ? 0xc7824d : 0xae633e);
  }
  for (const { x, z } of barrels) {
    place(new T.CylinderGeometry(0.22, 0.22, 0.024, 14), 0xb07545, x, 0.791, z);
    place(
      new T.LatheGeometry(
        [
          [0.226, 0.02],
          [0.275, 0.23],
          [0.286, 0.36],
          [0.268, 0.52],
          [0.225, 0.68],
        ].map(([u, h]) => new T.Vector2(u, h)),
        12,
      ),
      0xaf6339,
      x,
      0.1,
      z,
    );
    for (const h of [0.15, 0.55])
      place(new T.TorusGeometry(0.264, 0.022, 6, 16).rotateX(Math.PI / 2), 0x333448, x, h + 0.1, z);
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      const at = (y: number, r: number) => v(x + Math.sin(a) * r, 0.1 + y, z + Math.cos(a) * r);
      stem(at(0.03, 0.228), at(0.31, 0.293), 0.014, 0.012, 0x995230);
      stem(at(0.31, 0.293), at(0.65, 0.234), 0.012, 0.014, 0x995230);
    }
  }
  finish();
  // Projected amber light stretches over the paving and slopes, even on mobile.
  const light = new T.MeshBasicMaterial({
    map: wash(),
    transparent: true,
    depthWrite: false,
    opacity: 0.28,
    blending: T.AdditiveBlending,
    color: 0xffa651,
  });
  for (const { x, z } of lamps) patch(root, light, x + 0.6, z < 9 && x > 2 ? 0.186 : 0.141, z, 5.9, 5.4);
  for (const x of [-9, -21.8]) for (const z of [-10, -3.2, 2.2]) patch(root, light, x, 0.148, z, 4, 5.12);
  patch(root, light, -2.5, 0.115, -4.5, 5.1, 3.2);
  patch(root, light, 6, 0.19, -5.3, 4.2, 3.4);
  // A low, denser contact layer holds street furniture on the same ground as the cast.
  const shadow = new T.MeshBasicMaterial({
    map: light.map,
    transparent: true,
    depthWrite: false,
    color: 0x3c1e33,
    opacity: 0.59,
  });
  for (const { x, z } of [...crates, ...barrels]) patch(root, shadow, x, 0.14, z, 2.22, 1.95);
  for (const x of [-9, -21.8])
    for (const z of [-3.2, 2.2])
      for (const d of [-2.72, 2.72]) patch(root, shadow, x + d, 0.142, z, 1.44, 1.62);
  return (time: number, hour: Hour) => {
    animateFlags(time, hour);
    crest.material.color.setHex(hour === 'night' ? 0x708fce : hour === 'dawn' ? 0xf6d1cc : 0xffffff);
    light.opacity =
      (hour === 'night' ? 0.56 : hour === 'sunset' ? 0.12 : hour === 'dawn' ? 0.17 : 0) *
      (1 + 0.03 * Math.sin(time * 3.54));
  };
}
