import * as T from 'three';
import { type OwnedPet } from '../core/rules';
import { Round, ground, jumpX, zone, lanes, wardX, tones, symbols } from '../core/gym';
import { createPetModel } from './petModels';
import { applyForm } from './formDetails';

const midnight = '#18243f',
  gold = '#ffe195',
  jade = '#79f0ba',
  coral = '#ff8b75';
const panorama = new Image();
panorama.src = '/assets/hills.webp';

// A small transparent WebGL surface keeps the trainee sharp at any court size.
export function court(canvas: HTMLCanvasElement, actor: HTMLCanvasElement, pet: OwnedPet) {
  const g = canvas.getContext('2d')!;
  canvas.width = 1600;
  canvas.height = 688;
  g.scale(2, 2);
  const ctx = new T.WebGLRenderer({ canvas: actor, alpha: true, antialias: true });
  ctx.setSize(250, 250, false);
  const scene = new T.Scene();
  const rig = createPetModel(pet.species, pet.eyeColour, pet.variant, pet.eyeColour2, pet.evolutionStage);
  applyForm(rig, pet.evolutionStage, pet.gender);
  const cam = new T.OrthographicCamera(-1.42, 1.42, 1.42, -1.42, 0.1, 12);
  cam.position.set(0, 1.09, 5);
  cam.lookAt(0, 0.8, 0);
  const key = new T.DirectionalLight(0xffebc4, 2.5);
  key.position.set(3, 5, 4);
  scene.add(new T.HemisphereLight(0xffefd2, 0xa0abcc, 1.53), key, rig.group);
  rig.group.scale.setScalar(1 - (pet.evolutionStage ?? 0) * 0.071);
  const rect = (x: number, y: number, w: number, h: number, c: string, r = 0) => {
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  };
  function label(s: string, x: number, y: number, size = 20, c = gold) {
    g.font = '900 ' + size + 'px "Nunito Variable",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeStyle = midnight;
    g.strokeText(s, x, y);
    g.fillStyle = c;
    g.fillText(s, x, y);
  }
  function disk(x: number, y: number, r: number, color: string) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  function line(x: number, y: number, dx: number, dy: number, c: string, w = 2) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dx, y + dy);
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke();
  }
  function roof(x: number, y: number, w: number, color: string) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w * 0.44, y - w * 0.39);
    g.lineTo(x + w, y);
    g.closePath();
    g.fill();
  }
  function town(distance: number) {
    rect(0, 0, 800, 344, '#578cbc');
    if (panorama.naturalWidth) g.drawImage(panorama, -distance * 0.011 - 3, -39, 990, 396);
    for (let layer = 0; layer < 2; layer++) {
      const w = layer ? 97 : 62;
      for (let i = -1; i < 17; i++) {
        const x = i * w - ((distance * (layer ? 0.18 : 0.08)) % w);
        const ix = i + Math.floor((distance * (layer ? 0.18 : 0.08)) / w);
        const y = (layer ? 261 : 227) + Math.cos(ix * 1.79) * 29;
        rect(x, y, w + 1, 180, layer ? '#805760' : '#c48d7b');
        rect(x + 9, y - 24, 9, 32, '#844954');
        roof(x - 5, y, w + 12, layer ? '#903e3b' : '#c15542');
        line(x - 4, y, w + 10, 0, '#613443', 6);
        for (let dx = 14; dx < w - 10; dx += 22) rect(x + dx, y + 14, 9, 17, '#ffc886', 3);
      }
    }
    const haze = g.createLinearGradient(0, 120, 0, 300);
    haze.addColorStop(0, '#ffcca700');
    haze.addColorStop(1, '#ffcca749');
    g.fillStyle = haze;
    g.fillRect(0, 120, 800, 180);
  }
  function ledge(start: number, end: number, run: boolean) {
    if (end <= start) return;
    g.save();
    g.beginPath();
    g.rect(start, ground, end - start, 60);
    g.clip();
    rect(start, ground, end - start, 60, '#573347');
    for (let i = 0; i < 3; i++)
      for (let x = start - 12; x < end + 20; x += 37) {
        const u = x - (i % 2) * 15;
        rect(u, ground + 4 + 18 * i, 36, 17, run ? ['#c6553c', '#ab4034', '#8e3c40'][i] : '#73433e', 4);
        rect(u + 2, ground + 4 + 18 * i, 33, 4, run ? '#ff9650' : '#c38656', 3);
      }
    rect(start, ground, end - start, 5, gold);
    g.restore();
  }
  function impacts(r: Round) {
    g.save();
    for (const hit of r.impacts) {
      const u = Math.min(1, (r.t - hit.at) / 0.46);
      const radius = 12 + 56 * (1 - (1 - u) ** 3);
      const color = hit.success ? gold : coral;
      g.globalAlpha = 1 - u;
      g.beginPath();
      g.arc(hit.x, hit.y, radius * 0.68, 0, Math.PI * 2);
      g.strokeStyle = color;
      g.lineWidth = 1 + 5 * (1 - u);
      g.stroke();
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI * 0.2 + hit.at;
        const dx = Math.cos(a),
          dy = Math.sin(a);
        const reach = radius * (i % 2 ? 0.87 : 1.18);
        line(
          hit.x + dx * reach,
          hit.y + dy * reach + u * u * 14,
          -dx * 13 * (1 - u),
          -dy * 13 * (1 - u),
          i % 2 ? color : '#fff9d6',
          4,
        );
      }
    }
    g.restore();
  }
  function draw(r: Round, elapsed: number) {
    const sprint = r.id === 'relay',
      dist = 248 * r.t + (89 * r.t * r.t) / r.duration;
    town(sprint ? dist : 0);
    if (!sprint) {
      rect(0, 0, 800, 344, r.id === 'ward' || r.id === 'link' ? '#141939b8' : '#18233e7e');
      for (let x = 16; x <= 791; x += 192) {
        rect(x - 14, 0, 25, 300, '#23162d77');
        rect(x - 11, 0, 4, 300, '#ffab5655');
      }
      for (const x of [26, 774]) {
        line(x, 0, 0, 67, midnight);
        rect(x - 11, 46, 22, 36, '#f1a25d', 11);
        rect(x - 6, 47, 12, 34, gold, 6);
        for (const y of [45, 79]) rect(x - 9, y, 18, 5, '#502839');
      }
    }
    let px = 104,
      py = ground,
      yaw = 1.15;
    if (sprint) {
      px = jumpX;
      py = ground - r.leap;
      // A gap is a break in the running surface, from takeoff to landing.
      let start = (-dist % 36) - 90;
      for (const o of r.targets) {
        if (o.kind === 'gap') {
          ledge(start, o.x - o.w * 0.5, true);
          start = o.x + o.w * 0.5;
          for (const x of [o.x - o.w / 2, o.x + o.w / 2]) {
            line(x, ground, 0, -42, '#81494a', 4);
            rect(x, ground - 43, 13, 9, gold, 1);
          }
        } else {
          const x = o.x - o.w / 2;
          rect(x - 3, ground - o.h - 2, o.w + 6, o.h + 4, '#461f31', 4);
          for (let i = 0; i < (o.kind === 'high' ? 3 : 1); i++) {
            const y = ground - 34 * (i + 1);
            rect(x, y, 39, 34, '#ffc971', 2);
            rect(x + 4, y + 4, 31, 26, '#974930', 2);
            line(x + 5, y + 5, 29, 24, '#c97139', 5);
            line(x + 5, y + 29, 29, -24, '#f7ad56', 5);
          }
        }
        if (!o.hit && !o.miss) label(o.kind === 'high' ? '↑↑' : '✦', o.x, ground - o.h - 29, 23);
      }
      ledge(start, 850, true);
      if (r.recovery > 0) py += 6;
      if (r.leap > 9 || r.combo >= 3) {
        for (let i = 0; i < 4; i++) {
          const dx = (r.t * 280 + i * 49) % 107;
          line(px - 34 - dx, py - 22 - i * 8, -22, 0, '#fff7bbaf', 1.8);
        }
      }
    } else ledge(0, 800, false);
    if (r.id === 'pods') {
      px = 84;
      py = lanes[r.lastLane] + 32;
      rect(zone - 67, 16, 134, 274, '#e7ae414d', 12);
      for (const x of [zone - 67, zone + 67]) line(x, 18, 0, 270, gold, 3);
      for (const [i, y] of lanes.entries()) {
        line(50, y, 750, 0, '#fff5cc66', 3);
        label(String(i + 1), 27, y, 23);
        if (r.recovery > 0.06 && r.lastLane === i) line(px + 20, y, 130, -12, '#fff0ad', 9);
      }
      for (const o of r.targets) {
        if (o.hit || o.miss) continue;
        disk(o.x, o.y, 24, midnight);
        disk(o.x, o.y, 21, o.kind === 'star' ? gold : coral);
        rect(o.x - 7, o.y - 31, 18, 11, jade, 6);
        label(o.kind === 'star' ? '★' : '◆', o.x, o.y, 21, '#fff3d8');
      }
    }
    if (r.id === 'guard') {
      px = 400;
      yaw = r.lastLane ? 1.05 : -1.05;
      for (const dir of [-1, 1]) {
        const x = px + dir * 60;
        rect(dir === 1 ? x : x - 100, ground - 83, 100, 83, '#ffe28b5c', 6);
        line(x, ground, 0, -88, gold, 4);
      }
      // Interleaved wicker and the eggs the trainee protects.
      for (const x of [371, 426]) {
        g.beginPath();
        g.ellipse(x, 263, 13, 18, (x - 400) * 0.008, 0, Math.PI * 2);
        g.fillStyle = '#fff1c9';
        g.fill();
        disk(x + 4, 255, 3, '#bd9971');
      }
      for (let i = 0; i < 4; i++) {
        const w = 61 - i * 6;
        rect(400 - w, 262 + i * 7, w * 2, 9, i % 2 ? '#9f5334' : '#ffbc66', 5);
        for (let j = -w + 9; j < w - 12; j += 19) line(400 + j, 262 + i * 7, 6, 7, '#682e2066', 3);
      }
      for (const o of r.targets) {
        if (o.hit || o.miss) continue;
        const w = o.kind === 'heavy' ? 60 : 46;
        rect(o.x - w / 2, ground - w, w, w, midnight, 12);
        rect(o.x - w / 2 + 3, ground - w + 3, w - 6, w - 6, o.kind === 'heavy' ? coral : '#9fceab', 10);
        label(o.lane ? '→' : '←', o.x, ground - w / 2, 26);
      }
      if (r.holding !== -1 && r.heldFor < r.braceLimit) {
        const x = r.holding ? 460 : 340;
        rect(x - 6, ground - 102, 12, 102, jade, 6);
        rect(px - 32, ground - 96, 64 * (1 - r.heldFor / r.braceLimit), 6, jade, 3);
      }
    }
    if (r.id === 'ward') {
      px = 161;
      py = 242;
      line(wardX, 79, 0, 174, gold, 4);
      for (const o of r.targets) {
        if (o.hit || o.miss) continue;
        rect(o.x, 116, o.w, 94, tones[o.lane] + '99', 13);
        for (const edge of [o.x, o.x + o.w - 5]) rect(edge, 116, 5, 94, tones[o.lane], 3);
        label(symbols[o.lane], o.x + o.w / 2, 164, 32, tones[o.lane]);
      }
      disk(wardX, 164, 45, '#131a3b55');
      g.beginPath();
      g.arc(wardX, 164, 45, 0, Math.PI * 2);
      g.lineWidth = 5;
      g.strokeStyle = tones[r.holding] || gold;
      g.stroke();
      line(wardX, 112, 0, 104, tones[r.holding] || gold, 3);
      label(symbols[r.holding] || '?', wardX, 84, 34, tones[r.holding] || gold);
    }
    if (r.id === 'link') {
      px = 79;
      py = 268;
      line(70, 32, 690, 0, '#91dfff', 4);
      for (const o of r.targets) {
        line(o.x, 0, 0, o.y - 21, midnight);
        if (o.hit) {
          disk(o.x, o.y, 41, '#ffca5450');
          disk(o.x, o.y, 33, '#ffc94c66');
        }
        rect(o.x - 20, o.y - 26, 40, 52, o.hit ? '#fffabb' : '#ca3f43', 14);
        rect(o.x - 11, o.y - 26, 22, 52, o.hit ? '#ffffd1' : '#fa724d', 11);
        for (const s of [-1, 1]) rect(o.x - 14, o.y + s * 25 - 3, 28, 6, gold);
        label(o.hit ? '✦' : '◇', o.x, o.y, 24);
      }
      if (r.shot) {
        const { x, y, vx, vy } = r.shot;
        line(x, y, -vx * 0.09, -vy * 0.09, '#80e9ffc9', 6);
        disk(x, y, 12, '#8efffd');
        disk(x, y, 7, '#fff7b6');
      } else {
        for (let i = 0; i < 20; i++) {
          const t = i * 13;
          const y = 226 + Math.sin(r.angle) * t;
          if (y < 32 || y > ground) break;
          disk(125 + Math.cos(r.angle) * t, y, 3, '#fcf4c7');
        }
      }
    }
    if(r.id==='focus'||r.id==='power'){
      const power=r.id==='power', mid=195+r.aimCenter*530, width=530*r.aimWidth;
      const pos=195+r.meter*530;
      rect(159,76,602,182,'#14192dec',24);
      label(power?'CRYSTAL BREAK':'WEAK POINT',460,110,18,gold);
      rect(195,146,530,44,'#40516d',14);
      if(power)rect(195,148,530*r.meter,40,'#42c7c4',12);
      rect(mid-width,140,width*2,56,gold,9);
      rect(mid-(power?width*.4:3),140,power?width*.8:6,56,'#fff6c4',4);
      if(power){
        for(const side of [-1,1]){
          g.save();g.translate(460+side*132,106);g.rotate(side*.26);
          g.shadowBlur=12;g.shadowColor='#45eefe';
          for(const face of [-1,1]){
            g.fillStyle=face===1?'#5ccbe8':'#c6fff8';
            g.beginPath();g.moveTo(0,-19);g.lineTo(face*12,-4);g.lineTo(0,17);g.fill();
          }
          g.restore();
        }
      }else{
        disk(mid,168,17,'#a65035');disk(mid,168,11,'#ffe9a1');disk(mid,168,6,'#cb5032');
      }
      line(pos,127,0,82,'#151226',10);line(pos,127,0,82,'#fff',5);
      disk(pos,130,8,'#fff');
      label(r.recovery>0?'Resetting…':power?(r.holding<0?'Hold to charge':'Release on gold'):'Tap on gold',460,232,21,'#fff');
      if(r.recovery>0&&r.combo)line(px+40,ground-44,mid-px-40,168-ground+44,jade,5);
    }
    impacts(r);
    if (r.feedbackLife > 0)
      label(r.feedback, 400, 47 - (0.5 - r.feedbackLife) * 33, 25, r.combo ? jade : coral);
    if (r.id !== 'pods') {
      g.fillStyle = '#26142970';
      g.beginPath();
      g.ellipse(px, ground + 1, 37, 6, 0, 0, 2 * Math.PI);
      g.fill();
    }
    actor.style.left = px / 8 + '%';
    actor.style.top = (py - 37) / 3.44 + '%';
    rig.group.rotation.y = yaw;
    const braced = r.id === 'guard' && r.holding !== -1 && r.heldFor < r.braceLimit;
    const channel = r.id === 'ward' && r.holding !== -1;
    rig.group.rotation.z = braced
      ? r.holding === 0
        ? 0.21
        : -0.21
      : r.recovery > 0.02
        ? -0.26
        : sprint
          ? -0.00027 * r.vy
          : 0;
    rig.group.position.y = channel ? 0.14 + 0.09 * Math.sin(elapsed * 8) : braced ? -0.08 : 0;
    rig.updateAnimation(elapsed, sprint || r.recovery > 0 ? 3 : 0, false);
    ctx.render(scene, cam);
  }
  return {
    draw,
    dispose() {
      ctx.dispose();
      ctx.forceContextLoss();
    },
  };
}
