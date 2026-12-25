import * as T from 'three';
import { dice, paint, sculpture, type Hour } from './palette';

// Each flag has a fixed top seam. Wind bends only the loose lower edge.
export function festival(root: T.Group) {
  const { place, stem, finish } = sculpture(root),
    lights = sculpture(root);
  const palette = [0xc34831, 0x198375, 0xfabe49, 0xf6e4b9];
  const time = { value: 0 };
  const point = (x: number, z: number) => new T.Vector3(x, 3.27 + 0.72 * (x / 5.2) ** 2, z);
  for (const z of [6.8, -2.8]) {
    for (const sign of [-1, 1]) {
      const cap = point(sign * 5.2, z);
      stem(new T.Vector3(cap.x, 0.1, z), cap, 0.072, 0.049, 0x733d2e);
      for (const y of [0.24, 0.39, 3.87, 4])
        place(new T.CylinderGeometry(0.084, 0.084, 0.064, 8), 0xe2a250, cap.x, y, z);
      place(new T.OctahedronGeometry(0.104).scale(0.83, 1.77, 0.83), 0xffc24c, cap.x, 4.14, z);
    }
    for (let i = 0; i < 24; i++) {
      const x = ((i - 11.5) * 10.4) / 24;
      const a = point(x - 5.2 / 24, z),
        b = point(x + 5.2 / 24, z);
      stem(a, b, 0.012, 0.012, 0x58372d);
      const mid = point(x, z);
      if (i % 4 === 1) {
        lights.place(new T.SphereGeometry(0.063, 9, 7), 0xffcf7f, x, mid.y - 0.081, z);
        place(new T.CylinderGeometry(0.036, 0.069, 0.08, 7), 0xb2672e, x, mid.y - 0.027, z);
        continue;
      }
      for (const [w, h, offset, color] of [
        [0.196, 0.361, 0, 0xf7cf79],
        [0.176, 0.319, 0.009, palette[(i + Math.floor(i / 4)) % 4]],
      ]) {
        const panel = new T.PlaneGeometry(1, 1, 4, 6);
        const p = panel.getAttribute('position');
        for (let j = 0; j < p.count; j++) {
          const drop = 0.5 - p.getY(j),
            dx = p.getX(j) * w * 2 * (1 - drop * 0.995);
          p.setXYZ(j, dx, dx * 0.053 * x - drop * h, offset + 0.036 * Math.sin(dx * 24) * drop);
        }
        panel.computeVertexNormals();
        lights.place(panel, color, x, mid.y, z);
      }
      lights.place(
        new T.OctahedronGeometry(0.063).scale(0.77, 1.23, 0.08),
        0xffebac,
        x,
        mid.y - 0.116,
        z + 0.03,
      );
    }
  }
  finish();
  const cloth = lights.finish();
  cloth.material.onBeforeCompile = (shader) => {
    shader.uniforms.t = time;
    shader.vertexShader =
      'uniform float t;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float drop=max(0.,3.27+.72*pow(abs(position.x)/5.2,2.)-position.y);
      float breeze=sin(t*2.43+position.x*1.68+position.z)+.32*sin(t*4.2+position.x);
      transformed.z+=drop*breeze*.32;
      transformed.x+=drop*(.085+.13*breeze);`,
      );
  };
  const random = dice(8289);
  const stars = new T.BufferGeometry(),
    vertices = [];
  for (let i = 0; i < 1650; i++) {
    const a = random() * Math.PI * 2,
      h = random(),
      r = Math.sqrt(1 - h * h);
    vertices.push(103 * r * Math.cos(a), 103 * h, 103 * r * Math.sin(a));
  }
  stars.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  const glitter = paint(32, 32, (c) => {
    c.fillStyle = '#fff6dd';
    c.beginPath();
    c.moveTo(16, 0);
    c.quadraticCurveTo(18, 14, 32, 16);
    c.quadraticCurveTo(18, 18, 16, 32);
    c.quadraticCurveTo(14, 18, 0, 16);
    c.quadraticCurveTo(14, 14, 16, 0);
    c.fill();
  });
  const starscape = new T.Points(
    stars,
    new T.PointsMaterial({
      size: 3.2,
      map: glitter,
      sizeAttenuation: false,
      depthWrite: false,
      fog: false,
      transparent: true,
      toneMapped: false,
      blending: T.AdditiveBlending,
    }),
  );
  starscape.raycast = () => {};
  root.add(starscape);
  return (seconds: number, hour: Hour) => {
    time.value = seconds;
    starscape.visible = hour === 'night';
    starscape.material.opacity = 0.79 + 0.13 * Math.sin(seconds * 1.6);
  };
}
