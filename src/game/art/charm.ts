import * as T from 'three';
import type { Twin } from '../twins';
import { sculpture } from './palette';

export function bagCharms(scene: T.Group, name: Twin) {
  const pin = new T.Group();
  const hana = name === 'Hana';
  pin.position.set(hana ? -0.079 : -0.124, hana ? 1.123 : 1.011, hana ? -0.213 : -0.207);
  scene.add(pin);
  const bone = scene.getObjectByName(hana ? 'mixamorigSpine2' : 'mixamorigSpine');
  bone?.attach(pin); // preserve the measured anchor in bind space
  const origin = pin.position.clone(),
    offset = new T.Vector3();
  const rest = pin.quaternion.clone(),
    motion = new T.Euler();
  const items = [1, 2, 3].map((index) => {
    const shape = new T.Group();
    const { place, finish } = sculpture(shape);
    const gold = 0xf7bd50;
    for (let j = 0; j < 3; j++)
      place(
        new T.TorusGeometry(0.015, 0.0038, 5, 14).rotateY(j % 2 ? Math.PI / 2 : 0),
        gold,
        0,
        -0.02 * j,
        0,
      );
    if (index === 1) {
      place(new T.TorusGeometry(0.048, 0.008, 6, 25), gold, 0, -0.094, 0);
      place(new T.CylinderGeometry(0.045, 0.045, 0.012, 24).rotateX(Math.PI / 2), 0x13444a, 0, -0.094, 0);
      for (let j = 0; j < 4; j++) {
        const a = (j * Math.PI) / 2 + 0.47;
        place(
          new T.OctahedronGeometry(0.022).scale(0.38, 1, 0.35).rotateZ(a),
          j === 2 ? 0xff5c29 : 0xffe298,
          -Math.sin(a) * 0.021,
          -0.094 + Math.cos(a) * 0.021,
          -0.012,
        );
      }
    } else if (index === 2) {
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * 0.4;
        place(
          new T.SphereGeometry(0.035, 8, 5).scale(0.6, 1, 0.31).rotateZ(a),
          j % 2 ? 0xffb3aa : 0xff7190,
          -Math.sin(a) * 0.031,
          -0.097 + Math.cos(a) * 0.031,
          0,
        );
      }
      place(new T.IcosahedronGeometry(0.021, 1), gold, 0, -0.097, -0.012);
    } else {
      for (const dir of [-1, 1])
        for (let j = 0; j < 3; j++) {
          place(
            new T.OctahedronGeometry(0.045 - j * 0.007).scale(1, 0.31, 0.21).rotateZ(dir * 0.48),
            gold,
            dir * (0.041 - 0.004 * j),
            -0.076 - 0.019 * j,
            0,
          );
        }
      place(new T.OctahedronGeometry(0.042).scale(0.64, 1, 0.48), 0x27e7e1, 0, -0.101, -0.016);
    }
    finish(false);
    shape.visible = false;
    pin.add(shape);
    return shape;
  });
  let angle = 0,
    velocity = 0,
    carry = 0;
  return (choice: number, dt: number, time: number, speed: number, turn: number, pack: number) => {
    pin.visible = choice > 0;
    if (!pin.visible) return;
    offset
      .set(hana ? 0.012 : -0.016, 0.018, -0.009)
      .multiplyScalar(pack)
      .applyQuaternion(rest);
    pin.position.copy(origin).add(offset);
    items.forEach((item, i) => (item.visible = choice === i + 1));
    // Fixed time steps keep the loaded pivot from oscillating after a slow frame.
    carry = Math.min(0.08, carry + dt);
    const target = 0.29 * turn + (0.19 + 0.16 * speed) * pack + 0.018 * Math.sin(time * 2.6);
    while (carry >= 1 / 120) {
      velocity += ((target - angle) * 132 - 12 * velocity) / 120;
      angle = T.MathUtils.clamp(angle + velocity / 120, -0.52, 0.52);
      carry -= 1 / 120;
    }
    pin.quaternion.setFromEuler(motion.set(0.092 + 0.21 * speed, 0, angle)).premultiply(rest);
  };
}
