import test from 'node:test';
import assert from 'node:assert/strict';
import {DecaidBridge} from '../skin/js/client.js';
import {analyzeShotDialIn} from '../skin/js/v120-insights.js';
import {computeShotMilestones} from '../skin/js/chart.js';

const samples = Array.from({length:801}, (_,i) => ({
  t:i/10, pressure:i===799?9:5, weight:i<137?0:.3+35.7*(i-137)/663, cupFlow:i<137?0:.54
}));
const shot={id:'s',profileId:'adaptive',duration:80,yield:36,requestedYield:36,dose:18.5,samples};
test('80 s shot uses observed first drop and pressure, not an arbitrary time limit',()=>{
  const a=analyzeShotDialIn(shot);
  assert.equal(a.code,'target');
  assert.equal(a.e.drop,13.7);
  assert.equal(a.e.peakAt,79.9);
  assert.equal(a.e.average.toFixed(2),'0.54');
  assert.equal(analyzeShotDialIn({...shot,simulatedGoal:true}).code,'simulation');
  assert.equal(analyzeShotDialIn({...shot,interrupted:true}).code,'stopped');
  assert.equal(analyzeShotDialIn({...shot,samples:[]}).code,'limited');
});
test('comparing cup rates needs a different complete shot with comparable dose and yield',()=>{
  const ref={...shot,id:'ref',duration:60,samples:samples.map(s=>({...s,t:s.t*.75}))};
  assert.equal(analyzeShotDialIn(shot,undefined,ref).code,'compared');
  for(const patch of [{dose:20},{yield:30},{profileId:'other'},{id:'s'},{interrupted:true}])
    assert.notEqual(analyzeShotDialIn(shot,undefined,{...ref,...patch}).code,'compared');
});
test('demo histories agree with their samples',()=>{
  for(const h of new DecaidBridge(()=>{}).state.history){
    assert.equal(h.samples.at(-1).t,h.duration);
    assert.equal(h.samples.at(-1).weight,h.yield);
  }
});
test('every bundled recipe retains its original duration and integrated cup mass',()=>{
  const b=new DecaidBridge(()=>{});
  assert.equal(b.profiles.length,94);
  for(const p of b.profiles){
    assert.ok(b.selectProfile(p.id));
    const a=b.state.ghostSamples;
    const duration=p.steps.reduce((s,v)=>s+v.duration,0);
    assert.ok(Math.abs(a.at(-1).t-duration)<.051,p.id);
    assert.ok(Math.abs(a.reduce((s,v)=>s+v.cupFlow/10,0)-a.at(-1).weight)<1e-6,p.id);
    if(['cleaning','calibrate','manual'].includes(p.raw.beverage_type)||p.id==='Steam_only')
      assert.equal(a.at(-1).weight,0);
  }
});
test('volume-count index identifies a recorded frame, not seconds',()=>{
  const result=computeShotMilestones([{t:0,stage:0},{t:4,stage:1},{t:6.7,stage:2}],{raw:{target_volume_count_start:2}});
  assert.equal(result.brewStartT,6.7);
});

for (const duration of [0,3601]) {
  test('invalid demo duration leaves the selected recipe intact: '+duration,()=>{
    const b=new DecaidBridge(()=>{});
    const current=b.getActiveProfile();
    const candidate={...current,id:'invalid',steps:[{...current.steps[0],duration}]};
    b.profiles.push(candidate);
    const before=[b.currentProfile,b.state.profileId,b.state.ghostSamples];
    assert.equal(b.selectProfile(candidate.id),false);
    assert.equal(b.currentProfile,before[0]);
    assert.equal(b.state.profileId,before[1]);
    assert.equal(b.state.ghostSamples,before[2]);
  });
}
