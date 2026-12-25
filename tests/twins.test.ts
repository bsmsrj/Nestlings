import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { acting, secondary } from '../src/game/art/performance';
import { twinPaint } from '../src/game/art/styling';

// Same reference samples as the approved Motion 02 Blender take. Include time,
// path and interpolation so a new export cannot silently change foot timing.
const walks = {
  Hana: 'f74a72be5a437f2bebd6c36fa8bca7687b4fd64d42cd5d127b2707753944c08d',
  Haru: '81f150d7546032f452abbc35a596abc1ffc8b90df49e5920b3a676d5e535af78',
};
const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

for (const who of ['Hana', 'Haru'] as const) {
  test(who + ' retains the approved Walk, a separate crouch and a neutral rest face', () => {
    const bytes = readFileSync(new URL('../public/twins/' + who + '.glb', import.meta.url));
    const size = bytes.readUInt32LE(12);
    const model = JSON.parse(bytes.toString('utf8', 20, 20 + size));
    const mesh = model.meshes[0];
    assert.ok(mesh.primitives[0].attributes._PAINT !== undefined);
    assert.ok(mesh.weights.every((v: number) => v === 0));
    for (const name of ['Cheeks', 'Jaw', 'Fringe', 'Crown', 'TempleL', 'TempleR', 'Satchel', 'Cuffs', 'Coat'])
      assert.ok(mesh.extras.targetNames.includes(name), name);
    const clips = model.animations.map((a: { name: string }) => a.name);
    for (const name of ['Idle', 'Walk', 'Run', 'Crouch', 'Sneak', 'Signature', 'Catch', 'Celebrate'])
      assert.ok(clips.includes(name), name);
    const walk = model.animations[clips.indexOf('Walk')];
    function samples(index: number) {
      const acc = model.accessors[index],
        view = model.bufferViews[acc.bufferView];
      const width = acc.type === 'VEC4' ? 16 : acc.type === 'VEC3' ? 12 : 4;
      const start = 28 + size + (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      assert.equal(view.byteStride ?? width, width);
      return digest(bytes.subarray(start, start + width * acc.count));
    }
    const tracks: string[][] = [];
    for (const { target, sampler } of walk.channels) {
      const bone = model.nodes[target.node].name;
      if (!bone.startsWith('mixamorig:')) continue;
      const s = walk.samplers[sampler];
      tracks.push([bone, target.path, s.interpolation ?? 'LINEAR', samples(s.input), samples(s.output)]);
    }
    assert.equal(tracks.length, 195);
    assert.equal(digest(JSON.stringify(tracks.sort())), walks[who]);
  });

  test(who + ' changes expression between sneaking, greeting and celebration', () => {
    const paint = twinPaint();
    const animate = acting(who, paint, false);
    for (let i = 0; i < 62; i++) animate('Sneak', i / 60, 1 / 60, 0);
    assert.ok(paint.expression.z > 0.7 && paint.expression.y < 0.1);
    for (let i = 0; i < 67; i++) animate('Signature', i / 60, 1 / 60, 0);
    if (who === 'Hana') assert.ok(paint.eyes.z === 0 && paint.eyes.w > 0.9);
    else assert.ok(paint.eyes.x > 1);
    for (let i = 0; i < 40; i++) animate('Celebrate', i / 60, 1 / 60, 0);
    assert.ok(paint.expression.x > 0.9 && paint.expression.y > 0.64);
  });
}

test('secondary motion stays bounded through stops at different frame rates', () => {
  const run = (fps: number, reduced = false) => {
    const root = new THREE.Group(),
      head = new THREE.Group();
    head.name = 'mixamorigHead';
    root.add(head);
    const { update, response } = secondary(root, twinPaint(), reduced);
    for (let i = 1; i <= fps * 3; i++) {
      const t = i / fps;
      head.position.y = 1.4 + (t <= 1 ? 0.048 * Math.sin(t * Math.PI * 12) : 0);
      update(1 / fps, t <= 1 ? 1 : 0, t < 0.5 ? 1 : 0);
      for (const value of Object.values(response)) assert.ok(Number.isFinite(value) && Math.abs(value) <= 1);
    }
    return response;
  };
  const slow = run(30),
    fast = run(120);
  for (const key of Object.keys(slow) as (keyof typeof slow)[])
    assert.ok(Math.abs(slow[key] - fast[key]) < 0.032, key);
  assert.ok(Object.values(run(30, true)).every((v) => v === 0));
});
