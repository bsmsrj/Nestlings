import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Hour = 'day' | 'sunset' | 'night' | 'dawn';
export type Point = { x: number; z: number };
export function dice(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Bake static vertex colours and transforms once, per district.
export function sculpture(root: T.Object3D) {
  let pieces: T.BufferGeometry[] = [];
  function place(g: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    const n = g.getAttribute('position').count,
      c = new T.Color(color),
      values = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(values, i * 3);
    g.setAttribute('color', new T.BufferAttribute(values, 3));
    pieces.push(g);
  }
  function finish(cast = true) {
    const mesh = new T.Mesh(
      mergeGeometries(pieces),
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.89, side: T.DoubleSide }),
    );
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    mesh.raycast = () => {};
    root.add(mesh);
    pieces.forEach((g) => g.dispose());
    pieces = [];
    return mesh;
  }
  function stem(a: T.Vector3, b: T.Vector3, base: number, tip: number, color: number) {
    const center = a.clone().lerp(b, 0.5),
      axis = b.clone().sub(a);
    const geo = new T.CylinderGeometry(tip, base, axis.length(), 7);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()));
    place(geo, color, center.x, center.y, center.z);
  }
  return { place, stem, finish };
}

export function wash() {
  return paint(128, 128, (c) => {
    const gradient = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'white');
    gradient.addColorStop(0.42, 'rgba(255,255,255,.54)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 128, 128);
  });
}
export function patch<M extends T.Material>(
  root: T.Object3D,
  mat: M,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  angle = 0,
) {
  const mesh = new T.Mesh(new T.PlaneGeometry(width, depth), mat);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.set(-Math.PI / 2, angle, 0);
  mesh.position.set(x, y, z);
  mesh.raycast = () => {};
  root.add(mesh);
  return mesh;
}
