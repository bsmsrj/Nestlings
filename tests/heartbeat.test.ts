import test from 'node:test';
import assert from 'node:assert/strict';
import {heartbeatPlan,gradeSync} from '../src/core/heartbeat';
import {wildTraits,resolveHeartbeat,STAT_ORDER} from '../src/core/rules';
import {createEmptySaveData,recordCatchInSave,migrateSaveData} from '../src/core/saveStore';

for(const speciesId of ['flicker','mossle','rustle'] as const){
  for(const royal of [false,true]){
    test(speciesId+' carries visible traits through sync, save and reload, Royal '+royal,()=>{
      const sp={speciesId,habitatId:'city' as const,encounterSeed:76829,royalOddsOverride:royal?1:0};
      const initial=wildTraits(sp);
      const plan=heartbeatPlan(speciesId,initial.element,royal,'common',0,false);
      assert.equal(plan.beats.length,royal?4:3);
      const save=createEmptySaveData();
      const attempt=(times:number[])=>resolveHeartbeat(sp,save.encyclopedia,plan,times);
      assert.equal(attempt(plan.beats.slice(1)).pet,null);
      assert.equal(attempt(plan.beats.map(b=>b+plan.windowMs+1)).pet,null);
      assert.equal(attempt(plan.beats.map(b=>b-plan.windowMs)).quality,'Good');
      const result=attempt(plan.beats);
      assert.equal(result.quality,'Perfect');
      const next=migrateSaveData(recordCatchInSave(save,speciesId,result.quality,result.pet));
      assert.equal(next.ownedPets[0].variant,royal?'Royal':'Normal');
      assert.equal(next.ownedPets[0].eyeColour,initial.eyeColour);
      assert.equal(next.ownedPets[0].element,initial.element);
      assert.equal(next.encyclopedia[speciesId].royalFound,royal);
    });
  }
}
test('Nature stays on five stats and malformed timing is rejected',()=>{
  assert.equal(STAT_ORDER.length,5);
  const p=heartbeatPlan('rustle','Spark',true,'legendary',2,false);
  assert.equal(gradeSync(p,p.beats.map(()=>NaN)).quality,'Fail');
  assert.equal(gradeSync(p,[...p.beats,1]).quality,'Fail');
});
