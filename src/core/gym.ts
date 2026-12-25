import { getBondLevel } from '../game/companion';
import type { SaveDataV2 } from './saveStore';
import {
  TRAINING_STATS, TRAINING_BUDGET, totalTrained, POST_FINAL_STAT_CAP_PER_STAT,
  consumePostFinalStatPoints,
  consumeTrainingAllowance,
  getCreatureLevelAndProgress,
  getBondCeiling,
  type TrainingStat,
} from './rules';

export type Drill = 'relay' | 'pods' | 'guard' | 'link' | 'ward' | 'focus' | 'power';
export type Cue = 'point' | 'miss' | 'jump' | 'land' | 'guard' | 'strike' | 'spark';
export type Exercise = {
  name: string;
  stat: TrainingStat;
  tip: string;
  instructions: string;
  goal: string;
  keys: string[];
  medals: number[];
  length: number;
};
export const drills: Record<Drill, Exercise> = {
  focus:{
    name:'Pinpoint',stat:'Crit Rate',tip:'Find the weak point.',
    instructions:'Tap when the white sight crosses the gold target. Each hit moves the target. The sight gets faster.',
    keys:['Strike'],goal:'hits',medals:[6,12,19],length:35,
  },
  power:{
    name:'Crystal Break',stat:'Crit Damage',tip:'Release a charged hit at peak power.',
    instructions:'Hold to charge, then release inside the gold band. Hit the bright center to break two crystals. Overcharging shatters your combo.',
    keys:['Charge'],goal:'crystals',medals:[8,17,28],length:35,
  },
  relay: {
    name: 'Rooftop Relay',
    stat: 'Speed',
    tip: 'Keep your stride over the roof gaps.',
    instructions: 'Tap just before a low crate. Hold longer to clear a tall stack or the gap between flags.',
    goal: 'cleared',
    keys: ['Jump'],
    medals: [8, 14, 18],
    length: 45,
  },
  pods: {
    name: 'Pod Pop',
    stat: 'Attack',
    tip: 'Break seed pods with a well-timed strike.',
    instructions:
      'Strike the matching lane when the pod crosses the gold strip. Star pods score five. Three misses end the round.',
    goal: 'points',
    keys: ['High', 'Mid', 'Low'],
    medals: [15, 35, 60],
    length: 90,
  },
  guard: {
    name: 'Hold the Nest',
    stat: 'Defense',
    tip: 'Plant your feet to protect the nest.',
    instructions:
      'Brace on the side the cushion comes from as it enters the gold zone. Release after impact. Red cushions need a later brace.',
    goal: 'blocked',
    keys: ['Left', 'Right'],
    medals: [7, 14, 21],
    length: 45,
  },
  link: {
    name: 'Lantern Link',
    stat: 'Sp. Atk',
    tip: 'Channel an elemental spark through lanterns.',
    instructions:
      'Aim at a lantern and release. Bank a shot off the ceiling or floor to light several at once. Aim with the arrows and fire with Space.',
    goal: 'lit',
    keys: ['Aim up', 'Fire', 'Aim down'],
    medals: [8, 17, 27],
    length: 45,
  },
  ward: {
    name: 'Quiet Circle',
    stat: 'Sp. Def',
    tip: 'Sustain a ward to absorb a wave of energy.',
    instructions:
      'Match the incoming symbol. Hold its key from the front of the wave until the glowing tail passes through the circle.',
    goal: 'absorbed',
    keys: ['Sun', 'Moon', 'Star'],
    medals: [6, 12, 18],
    length: 45,
  },
};

export function retrain(save:SaveDataV2,id:string,stats:Partial<Record<TrainingStat,number>>):SaveDataV2 {
  const pet=save.ownedPets.find(p=>p.id===id);
  if(!pet || pet.evolutionStage!==3 || totalTrained(stats)!==totalTrained(pet.trainedStats)
    || Object.entries(stats).some(([k,v])=>!TRAINING_STATS.includes(k as TrainingStat)||!Number.isInteger(v)||v<0||v>POST_FINAL_STAT_CAP_PER_STAT))
    throw new Error('Redistribute only earned points within each stat limit.');
  return {...save,lastSavedAt:new Date().toISOString(),ownedPets:save.ownedPets.map(p=>p===pet?{...p,trainedStats:{...stats}}:p)};
}

export function rewardTraining(save: SaveDataV2, petId: string, id: Drill, score: number) {
  const pet = save.ownedPets.find((p) => p.id === petId);
  if (!pet) throw new Error('Missing trainee');
  const { stat, medals } = drills[id];
  const tier = medals.filter((m) => score >= m).length;
  const medal = (['none', 'bronze', 'silver', 'gold'] as const)[tier];
  const after = (pet.evolutionStage ?? 0) >= 3;
  const prior = pet.trainedStats?.[stat] ?? 0;
  const best = save.gymRecords?.[stat] ?? 0;
  const raw = [0, 15, 25, 40][tier];
  const award =
    after && medal !== 'none'
      ? consumePostFinalStatPoints(save, petId, medal, prior)
      : consumeTrainingAllowance(save, petId, raw);
  const xp = after ? 0 : award.granted;
  const points = after ? award.granted : 0;
  const creatureXp = (pet.creatureXp ?? 0) + xp;
  const level = getCreatureLevelAndProgress(creatureXp).level;
  const before = save.companionBonds?.[petId]?.bondXp ?? 0;
  const bond = Math.max(0, Math.min(raw, getBondCeiling(level, pet.evolutionStage ?? 0) - before));
  const b = before + bond;
  const next: SaveDataV2 = {
    ...save,
    ownedPets: save.ownedPets.map((p) =>
      p.id !== petId
        ? p
        : points
          ? { ...p, trainedStats: { ...p.trainedStats, [stat]: prior + points } }
          : { ...p, creatureXp },
    ),
    trainingAllowance: award.nextAllowance,
    gymRecords: { ...save.gymRecords, [stat]: Math.max(best, score) },
    companionBonds: { ...save.companionBonds, [petId]: { bondXp: b, bondLevel: getBondLevel(b).level } },
    lastSavedAt: new Date().toISOString(),
  };
  return {
    next,
    score,
    medal,
    xp,
    points,
    bond,
    after,
    record: score > best,
    stat,
    capped: after && prior + points >= POST_FINAL_STAT_CAP_PER_STAT,
    full: after && totalTrained(pet.trainedStats)+points>=TRAINING_BUDGET,
    remaining: award.nextAllowance[petId].remaining,
  };
}

type Target = {
  x: number;
  y: number;
  w: number;
  h: number;
  v: number;
  lane: number;
  kind: string;
  hit: boolean;
  miss: boolean;
};
export const ground = 290;
export const lanes = [76, 172, 268];
export const zone = 196;
export const jumpX = 149;
export const wardX = 237;
export const symbols = ['☀', '☾', '★'];
export const tones = ['#ffc456', '#8de4ff', '#deafff'];

// All games run on an 800 x 344 court. Input and physics use the same coordinates on every device.
export class Round {
  t = 0;
  score = 0;
  combo = 0;
  misses = 0;
  holding = -1;
  heldFor = 0;
  recovery = 0;
  leap = 0;
  vy = 0;
  next = 0.42;
  count = 0;
  last = 0;
  feedback = '';
  feedbackLife = 0;
  lastLane = 1;
  jumpQueue = 0;
  targets: Target[] = [];
  impacts: { x: number; y: number; at: number; success: boolean }[] = [];
  get aimCenter(){
    const positions=this.id==='power'?[.78,.61,.85,.69,.81]:[.42,.75,.24,.63,.31,.79,.52];
    return positions[this.count%positions.length];
  }
  get aimWidth(){return .105-.05*this.intensity}
  get meter(){
    if(this.id==='power')return this.holding<0?0:Math.min(1,this.heldFor*(.77+.42*this.intensity));
    return .5-.5*Math.cos(this.t*(2.4+1.1*this.intensity));
  }
  private strikeMeter(){
    const error=this.meter-this.aimCenter;
    const success=Math.abs(error)<=this.aimWidth;
    const power=this.id==='power';
    this.mark({x:195+this.aimCenter*530,y:168,v:0,h:0,w:0,lane:0,hit:false,miss:false,kind:'hit'},
      success, power?(error>0?'Overcharged':'Hold longer'):'Off target');
    if(success && power && Math.abs(error)<this.aimWidth*.4){
      this.score++;this.feedback='Double break!';
    }
    if(success||power)this.count++;
    this.recovery=success?.22:.48;
  }
  get braceLimit() {
    const incoming = this.targets.find((o) => !o.hit && !o.miss);
    return incoming?.kind === 'heavy' ? 0.52 : 0.65;
  }
  shot: { x: number; y: number; vx: number; vy: number; hits: number } | null = null;
  angle = -0.28;
  cue: (cue: Cue, combo: number) => void = () => {};
  constructor(
    public id: Drill,
    public layout = 0,
  ) {
    if (id === 'link') this.lanterns();
  }
  get duration() {
    return drills[this.id].length;
  }
  get done() {
    return this.t >= this.duration || (this.id === 'pods' && this.misses >= 3);
  }
  get intensity() {
    return Math.min(1, this.t / this.duration);
  }
  get speed() {
    return 248 + 178 * this.intensity;
  }
  private lanterns() {
    const n = this.count++;
    for (let j = 0; j < 4; j++) {
      const x = 317 + j * 132;
      const row = (j * 2 + n + this.layout) % 5;
      const y = n === 0 ? 226 - (x - 125) * 0.206 : 67 + row * 49;
      this.targets.push({ x, y, v: 0, w: 23, h: 26, lane: row, kind: 'lamp', hit: false, miss: false });
    }
  }
  private spawn() {
    const n = this.count++,
      f = this.intensity;
    const lane = [1, 0, 2, 1, 2, 0, 1, 0, 1, 2, 0, 2, 1][(n + this.layout) % 13];
    const target: Target = {
      x: 825,
      y: ground,
      w: 38,
      h: 34,
      v: 0,
      lane,
      kind: 'low',
      hit: false,
      miss: false,
    };
    if (this.id === 'relay') {
      const kind = ['low', 'low', 'high', 'gap', 'low', 'gap', 'high', 'low', 'high', 'gap', 'low', 'high'][
        n % 12
      ];
      target.kind = kind;
      target.w = kind === 'gap' ? 91 : 39;
      target.h = kind === 'high' ? 101 : kind === 'gap' ? 0 : 34;
      this.next += 1.89 - 0.67 * f + (n % 3) * 0.09;
    } else if (this.id === 'guard') {
      target.lane = n === 0 ? 0 : [0, 1, 1, 0, 1, 0, 0, 1, 0][(n + this.layout) % 9];
      target.x = target.lane ? 837 : -37;
      target.v = (target.lane ? -1 : 1) * (230 + 190 * f);
      target.kind = n > 4 && n % 3 === 0 ? 'heavy' : 'soft';
      this.next += 2.11 - 0.92 * f;
    } else if (this.id === 'ward') {
      target.v = -(252 + 178 * f);
      target.w = n < 4 ? 48 : 80 + (n % 3) * 36;
      target.kind = 'wave';
      this.next += 2.36 - 0.94 * f;
    } else {
      target.kind = n > 0 && n % 14 === 0 ? 'star' : 'pod';
      target.v = -(825 - zone) / (2.3 - 0.95 * f);
      target.y = lanes[lane];
      this.next += 1.2 - 0.65 * f;
    }
    this.targets.push(target);
  }
  private mark(o: Target, success: boolean, why: string) {
    if (o.hit || o.miss) return;
    const x = this.id === 'relay' ? jumpX : this.id === 'ward' ? wardX : o.x;
    const y =
      this.id === 'relay'
        ? ground - this.leap - 28
        : this.id === 'ward'
          ? 164
          : this.id === 'guard'
            ? ground - 33
            : o.y;
    this.impacts.push({ x, y, success, at: this.t });
    o.hit = success;
    o.miss = !success;
    this.feedbackLife = 0.52;
    if (success) {
      this.combo++;
      this.last = o.kind === 'star' ? 5 : 1;
      this.score += this.last;
      this.feedback = this.combo >= 3 ? this.combo + ' streak' : '+' + this.last;
      this.cue('point', this.combo - 1);
    } else {
      this.misses++;
      this.combo = 0;
      this.feedback = why;
      this.cue('miss', 0);
    }
  }
  aim(x: number, y: number) {
    if (this.id === 'link')
      this.angle = Math.max(-1.12, Math.min(0.87, Math.atan2(y - 226, Math.max(18, x - 125))));
  }
  press(lane: number) {
    if (this.done || this.holding !== -1 || this.recovery > 0) return;
    this.holding = lane;
    this.heldFor = 0;
    this.lastLane = lane;
    if(this.id==='focus')this.strikeMeter();
    if (this.id === 'relay') {
      this.jumpQueue = 0.11;
    }
    if (this.id === 'guard' || this.id === 'ward') this.cue('guard', 0);
    if (this.id === 'pods') {
      this.cue('strike', 0);
      this.recovery = 0.22;
      const o = this.targets.find((t) => !t.hit && !t.miss && Math.abs(t.x - zone) <= 67);
      if (o) this.mark(o, lane === o.lane, 'Wrong lane');
    }
  }
  release(lane = this.holding, fire = true) {
    if (this.holding !== lane || lane < 0) return;
    if(fire && !this.done && this.id==='power')this.strikeMeter();
    if (fire && this.id === 'link' && lane === 1 && !this.shot && !this.done) {
      this.shot = { x: 125, y: 226, vx: 710 * Math.cos(this.angle), vy: 710 * Math.sin(this.angle), hits: 0 };
      this.cue('spark', 0);
    }
    if (this.id === 'guard') this.recovery = 0.16;
    this.holding = -1;
  }
  private light(dt: number) {
    if (this.holding === 0 || this.holding === 2)
      this.angle = Math.max(-1.12, Math.min(0.87, this.angle + (this.holding - 1) * dt * 1.35));
    if (this.count > 2)
      this.targets.forEach(
        (o, i) => (o.y = 67 + o.lane * 49 + Math.sin(this.t * (1.3 + this.intensity * 1.5) + i) * 23),
      );
    const s = this.shot;
    if (!s) return;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if ((s.y < 32 && s.vy < 0) || (s.y > ground - 5 && s.vy > 0)) {
      s.vy = -s.vy;
      this.cue('spark', 0);
    }
    for (const o of this.targets)
      if (!o.hit && Math.hypot(o.x - s.x, o.y - s.y) < o.w + 8) {
        s.hits++;
        this.mark(o, true, '');
      }
    if (s.x > 816 || this.targets.every((o) => o.hit)) {
      if (!s.hits) {
        this.combo = 0;
        this.cue('miss', 0);
        this.feedback = 'Adjust aim';
        this.feedbackLife = 0.45;
      }
      this.shot = null;
      if (this.targets.every((o) => o.hit)) {
        this.targets = [];
        this.lanterns();
      }
    }
  }
  // Split long frames so a fast-moving obstacle can't tunnel through the player.
  step(seconds: number) {
    this.impacts = this.impacts.filter((hit) => this.t - hit.at < 0.46);
    while (seconds > 0 && !this.done) {
      const dt = Math.min(seconds, 1 / 120);
      seconds -= dt;
      this.t += dt;
      this.heldFor += dt;
      this.recovery = Math.max(0, this.recovery - dt);
      this.feedbackLife -= dt;
      if(this.id==='focus'||this.id==='power'){
        if(this.id==='power'&&this.meter>=1)this.release();
        continue;
      }
      if (this.id === 'link') {
        this.light(dt);
        continue;
      }
      if (this.t >= this.next) this.spawn();
      if (this.id === 'relay') {
        if (this.jumpQueue > 0 && this.leap === 0) {
          this.vy = 512;
          this.jumpQueue = 0;
          this.cue('jump', 0);
        }
        this.jumpQueue = Math.max(0, this.jumpQueue - dt);
        const old = this.leap;
        this.vy -= dt * (this.holding === 0 && this.vy > 0 ? 824 : 1830);
        this.leap = Math.max(0, this.leap + this.vy * dt);
        if (!this.leap) {
          this.vy = 0;
          if (old) this.cue('land', 0);
        }
      }
      for (const o of this.targets) {
        o.x += dt * (this.id === 'relay' ? -this.speed : o.v);
        if (o.hit || o.miss) continue;
        if (this.id === 'relay') {
          const edge = o.w * 0.5 + (o.kind === 'gap' ? -3 : 11);
          if (Math.abs(o.x - jumpX) < edge && this.leap <= o.h) {
            this.mark(o, false, o.h > 60 ? 'Hold longer' : 'Stumble');
            this.recovery = 0.27;
          } else if (o.x < jumpX - edge) this.mark(o, true, '');
        } else if (this.id === 'guard') {
          if ((o.lane ? o.x - 400 : 400 - o.x) <= 59) {
            const max = this.braceLimit;
            this.mark(
              o,
              this.holding === o.lane && this.heldFor < max,
              this.holding === o.lane ? 'Too early' : o.lane ? 'Brace right' : 'Brace left',
            );
          }
        } else if (this.id === 'ward') {
          if (o.x + o.w < wardX) this.mark(o, true, '');
          else if (o.x <= wardX && this.holding !== o.lane) this.mark(o, false, 'Ward broken');
        } else if (o.x < zone - 67) this.mark(o, false, 'Miss');
      }
      this.targets = this.targets.filter((o) => o.x > -105 && o.x < 900);
    }
  }
}
