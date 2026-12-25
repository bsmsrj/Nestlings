import type {CatchDifficultyClass, SpeciesId, ElementId} from './rules';

export function heartbeatPlan(species:SpeciesId, element:ElementId, royal:boolean,
  difficulty:CatchDifficultyClass, alert:number, sneak:boolean) {
  const rank = {common:0,uncommon:1,rare:2,legendary:3}[difficulty];
  const gaps = {
    flicker:[660,480,820,560,750,510],
    mossle:[890,910,760,880,720,920],
    rustle:[530,810,510,630,750,480]
  }[species];
  const tempo = {Dust:1, Ember:.97, Moss:1.06, Tide:1.03, Spark:.93}[element];
  const beats = [0];
  for (const gap of gaps.slice(0,2+rank+Number(royal))) {
    beats.push(beats.at(-1)!+Math.round(gap*tempo));
  }
  const windowMs = Math.max(105,(royal?155:210)-12*rank-15*alert+(sneak?12:0));
  return {beats,windowMs};
}
export type Pattern = ReturnType<typeof heartbeatPlan>;

export function gradeSync(plan:Pattern, taps:number[]) {
  const errors = plan.beats.map((beat,i)=>Math.abs(beat-taps[i]));
  const worst = Math.max(...errors);
  if(taps.length!==plan.beats.length || !Number.isFinite(worst) || worst>plan.windowMs)
    return {quality:'Fail' as const,timingError:1};
  return {quality:worst<=60?'Perfect' as const:'Good' as const,timingError:worst/plan.windowMs};
}
