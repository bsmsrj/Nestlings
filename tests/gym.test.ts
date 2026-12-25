import test from 'node:test';
import { lastVisibleRing } from '../src/core/rules';
import assert from 'node:assert/strict';
import { Round, drills, retrain, jumpX, zone, wardX, rewardTraining, type Drill } from '../src/core/gym';
import { createEmptySaveData, recordCatchInSave, migrateSaveData } from '../src/core/saveStore';
import {
  computeNormalizedRingRadius,
  missDirection,
  ringPassMs,
  ringReleaseMs,
  SPECIES_BY_ID,
  type OwnedPet,
} from '../src/core/rules';

function player(stage = 0) {
  const pet = {
    species: 'flicker',
    gender: 'female',
    id: 'first',
    element: 'Dust',
    variant: 'Normal',
    eyeColour: 'dark_brown',
    character: 'Hardy',
    catchDate: new Date().toISOString(),
    evolutionStage: stage,
    creatureXp: 0,
  } as OwnedPet;
  return recordCatchInSave(createEmptySaveData(), pet.species, 'Good', pet);
}

function play(r: Round, hz: number) {
  while (!r.done) {
    const o = r.targets.find((t) => !t.hit && !t.miss);
    switch (r.id) {
      case 'power':
        if(r.holding<0)r.press(0);
        if(r.meter>=r.aimCenter)r.release();
        break;
      case 'focus':
        if(Math.abs(r.meter-r.aimCenter)<r.aimWidth){r.press(0);r.release()}
        break;
      case 'relay':
        if (r.holding !== -1 && r.heldFor > 0.65) r.release();
        if (o && o.x > jumpX && o.x - jumpX < r.speed * 0.52 && !r.leap) r.press(0);
        break;
      case 'guard':
        if (o && Math.abs(o.x - 400) < 115) r.press(o.lane);
        else r.release();
        break;
      case 'ward':
        if (o && o.x <= wardX + 48) r.press(o.lane);
        else r.release();
        break;
      case 'pods':
        if (o && o.x <= zone + 10) {
          r.press(o.lane);
          r.release();
        }
        break;
      case 'link':
        if (!r.shot && o) {
          const arrival = r.t + Math.hypot(o.x - 125, o.y - 226) / 710;
          const y =
            r.count <= 2
              ? o.y
              : 67 +
                o.lane * 49 +
                Math.sin(arrival * (1.3 + (arrival / 45) * 1.5) + r.targets.indexOf(o)) * 23;
          r.aim(o.x, y);
          r.press(1);
          r.release();
        }
        break;
    }
    r.step(1 / hz);
  }
  return r.score;
}

const stats = { focus:'Crit Rate', power:'Crit Damage', relay: 'Speed', pods: 'Attack', guard: 'Defense', link: 'Sp. Atk', ward: 'Sp. Def' } as const;
for (const id of Object.keys(stats) as Drill[]) {
  test(drills[id].name + ' can reach gold at 30 and 60 fps', () => {
    for (const hz of [30, 60]) {
      const score = play(new Round(id), hz);
      assert.ok(score >= drills[id].medals[2], id + ' scored ' + score);
    }
  });
  test(drills[id].name + ' trains only ' + stats[id] + ' after final evolution', () => {
    const stat = stats[id],
      score = drills[id].medals[2];
    const result = rewardTraining(player(3), 'first', id, score);
    assert.equal(result.xp, 0);
    assert.equal(result.points, 3);
    assert.equal(result.remaining, 0);
    const saved = migrateSaveData(JSON.parse(JSON.stringify(result.next)));
    assert.equal(saved.gymRecords?.[stat], score);
    assert.equal(saved.ownedPets[0].trainedStats?.[stat], 3);
    assert.equal(
      Object.values(saved.ownedPets[0].trainedStats!).reduce((a, b) => a + b, 0),
      3,
    );
    const retry = rewardTraining(saved, 'first', id, score - 1);
    assert.equal(retry.record, false);
    assert.equal(retry.points, 0);
    assert.equal(retry.next.gymRecords?.[stat], score);
  });
}

test('Practice and medals apply zero, bronze, silver and gold payouts without mutating the input', () => {
  const save = player();
  for (const [i, score] of [0, 8, 14, 18].entries()) {
    const medal = rewardTraining(save, 'first', 'relay', score);
    assert.equal(medal.xp, [0, 15, 25, 40][i]);
    assert.equal(medal.bond, medal.xp);
    assert.equal(medal.remaining, 600 - medal.xp);
    assert.equal(medal.next.ownedPets[0].creatureXp, medal.xp);
    assert.equal(medal.points, 0);
    assert.equal(save.ownedPets[0].creatureXp, 0);
  }
});

test('A capped stat consumes only its remaining headroom', () => {
  const save = player(3);
  save.ownedPets[0].trainedStats = { Speed: 9 };
  const reward = rewardTraining(save, 'first', 'relay', 18);
  assert.equal(reward.remaining, 400);
  assert.equal(reward.points, 1);
  assert.equal(reward.capped, true);
  assert.equal(reward.next.ownedPets[0].trainedStats?.Speed, 10);
  const retry = rewardTraining(reward.next, 'first', 'relay', 18);
  assert.equal(retry.remaining, 400);
  assert.equal(retry.points, 0);
});

test('A missed pod ends one life, three end the round, and time cannot change a finished result', () => {
  const r = new Round('pods');
  r.step(90);
  assert.equal(r.misses, 3);
  assert.equal(r.done, true);
  const end = r.t;
  r.step(1);
  assert.equal(r.t, end);
  assert.equal(r.score, 0);
});

test('Tapping clears short crates but does not reach the tall ones', () => {
  const r = new Round('relay');
  const results: boolean[] = [];
  r.cue = (cue) => {
    if (cue === 'miss' || cue === 'point') results.push(cue === 'point');
  };
  while (r.t < 8) {
    const o = r.targets.find((t) => !t.hit && !t.miss);
    if (o && !r.leap && o.x - jumpX < r.speed * 0.28 && o.x > jumpX) {
      r.press(0);
      r.release();
    }
    r.step(1 / 60);
  }
  assert.deepEqual(results.slice(0, 3), [true, true, false]);
});

test('Ring direction, cue and scoring agree on inward and outward crossings', () => {
  const pet = SPECIES_BY_ID.flicker;
  for (const stage of [0, 1, 2] as const) {
    const pass = ringPassMs(pet, false, 'common', stage);
    for (const t of [0.7, 1.3, 2.7, 3.3]) {
      assert.ok(Math.abs(computeNormalizedRingRadius(pass * t, pet, false, 'common', stage) - 0.3) < 1e-8);
      assert.equal(missDirection(pass * t - 90, pass, 0.3), 'Early');
      assert.equal(missDirection(pass * t + 90, pass, 0.3), 'Late');
    }
  }
});

test('A recent visible perfect release is honored, stale samples are ignored', () => {
  assert.equal(ringReleaseMs(760, 700, 1000, 0.3), 700);
  assert.equal(ringReleaseMs(1400, 1300, 1000, 0.3), 1300);
  assert.equal(ringReleaseMs(990, 700, 1000, 0.3), 990);
  assert.equal(ringReleaseMs(700, 630, 1000, 0.3), 700);
  assert.equal(ringReleaseMs(10, -800, 1000, 0.3), 70);
});

test('Delayed touch dispatch uses the rendered frame at lift, never a later frame', () => {
  const frames = [
    { sampledAt: 520, committedAt: 593 },
    { sampledAt: 604, committedAt: 680 },
    { sampledAt: 698, committedAt: 766 },
  ];
  assert.equal(lastVisibleRing(frames, 681), 604);
  assert.equal(lastVisibleRing(frames, 590), 0);
  assert.equal(ringReleaseMs(681, lastVisibleRing(frames, 681), 1500, 0.6), 604);
});

test('Total budget limits spending and retraining conserves points, bond and allowance',()=>{
  const save=player(3);
  save.ownedPets[0].trainedStats={Defense:10,Speed:10,Attack:3};
  const reward=rewardTraining(save,'first','focus',30);
  assert.equal(reward.points,1);
  assert.equal(reward.remaining,400);
  assert.equal(rewardTraining(reward.next,'first','power',45).points,0);
  const next=retrain(reward.next,'first',{Attack:10,Speed:10,'Crit Damage':4});
  assert.deepEqual(next.companionBonds,reward.next.companionBonds);
  assert.deepEqual(next.trainingAllowance,reward.next.trainingAllowance);
  assert.equal(migrateSaveData(next).ownedPets[0].trainedStats?.['Crit Damage'],4);
  assert.throws(()=>retrain(next,'first',{Attack:11,Speed:9,Defense:4}));
  assert.throws(()=>retrain(next,'first',{Attack:10}));
  assert.throws(()=>retrain(next,'first',{Attack:10,Defense:10,Speed:6}));
});
