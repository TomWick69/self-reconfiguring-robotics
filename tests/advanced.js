'use strict';
const assert=require('node:assert/strict'),L=require('../src/engine'),audit=require('./audit');
const D=L.dynamics;
const close=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' vs '+b);
const p=D.parameters('rover',{rolling:0,force:10,accel:1,speed:2,pitch:0.25});
const triangle=D.stroke(p,1,1);
close(triangle.peak,.5);close(triangle.duration,1);close(triangle.cruise,0);
close(triangle.work,0.5*p.mass*.5**2);
const trap=D.stroke({...p,speed:0.25},1,1);
close(trap.cruise,.75);close(trap.duration,1.25);
for(const s of [triangle,trap]){
  close(D.position(s,s.duration/2),.5);
  let prev=-1;
  for(let k=0;k<=100;k++){
    const t=s.duration*k/100,v=D.position(s,t);
    assert(v>=prev&&v>=0&&v<=1);
    close(v+D.position(s,s.duration-t),1);prev=v;
  }
}
const grip=D.stroke({...p,grip:.04,rolling:.02},2,2);
close(grip.acceleration,.02*9.81);
assert(D.stroke({...p,grip:.04,rolling:.02},2,1).blocked);
const highDrag=D.stroke({...p,accel:.3,rolling:.2},1,1);
close(highDrag.work,highDrag.resistance*highDrag.pitch);
const simulate=(kind,o={})=>{
  const r=L.scenario(kind,0,o.n||12),result=L.simulate(r,{policy:'coupled',physics:{},...o});
  audit(r,result);return result
};
for(const physics of [{mass:0},{efficiency:1.1},{grip:-1},{idle:Infinity},{force:0},false,'study',{foo:1}])
  assert.throws(()=>simulate('blank',{physics}));
const stalled=simulate('blank',{physics:{rolling:.08,grip:.05}});
assert(!stalled.ok&&stalled.metrics.E===0&&stalled.reason.includes('traction'));
const towed=simulate('blank',{failure:4,battery:500,physics:{grip:.026}});
assert.equal(towed.metrics.D,4);assert(towed.metrics.failed&&!towed.ok);
const slow=simulate('blank',{physics:{force:.25}});
assert(slow.ok&&slow.metrics.T>simulate('blank').metrics.T);
const tunnel=simulate('tunnel');
assert(tunnel.ok&&tunnel.metrics.E===13387);
const transfer=tunnel.frames.find(f=>f.act?.trace)?.act;
assert(transfer);
for(const a of [transfer,tunnel.frames.find(f=>f.act?.D).act]){
  let prev=-1;
  for(let i=0;i<=200;i++){
    const x=D.progress(a,i/200);assert(x>=prev&&x<=1);prev=x;
  }
  close(prev,1);
}
const full=simulate('blank');
assert(simulate('blank',{battery:full.metrics.E/100}).ok);
assert(!simulate('blank',{battery:(full.metrics.E-1)/100}).ok);
assert(simulate('hidden',{vision:2}).metrics.calls>1);
const many=simulate('maze',{n:16,physics:null,profile:'cargo'});
assert(many.history[0].regions>0);
const zero=L.scenario('blank');zero.goal=zero.start;
assert(L.simulate(zero,{physics:{grip:0},battery:0,policy:'coupled'}).ok);
// Score equivalence on generated obstacle layouts, including restricted
// morphology sets and narrow battery margins. Timing is never asserted.
let pairs=0;
for(let seed=1;seed<=48;seed++){
  const n=4+seed%5,map=L.scenario(['open','maze','fork','elbow'][seed%4],seed,n);
  const o={n,profile:['rover','latch','cargo'][seed%3],library:['full','short','horizontal'][Math.floor(seed/3)%3],
    battery:[14,39,83,200,200][seed%5],physics:seed%2?{mass:.3+(seed%4)/10}:null};
  const a=L.simulate(map,{...o,policy:'coupled'}),b=L.simulate(map,{...o,policy:'zero'});
  audit(map,a);audit(map,b);assert(!a.reason.includes('limit')&&!b.reason.includes('limit'));
  assert.equal(a.ok,b.ok);if(a.ok)assert.equal(a.metrics.J,b.metrics.J);pairs++;
}
console.log('Motion, playback, stall, budget, regions and '+pairs+' uniform-cost comparisons passed.');
