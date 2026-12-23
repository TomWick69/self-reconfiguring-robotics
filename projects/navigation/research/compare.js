'use strict';
// Paired current-engine runs. Alternate order, warm the shared catalogue,
// include all aborts and do not treat sensor-dependent suffixes as fixed.
const L=require('../src/engine'),audit=require('../tests/audit'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const out=process.env.MORPH_RESULTS||path.resolve(__dirname,'../results');
fs.mkdirSync(out,{recursive:true});
const rows=[];
function trial(kind,seed,n,profile,physics){
  const map=L.scenario(kind,seed,n),opt={n,profile,physics};
  const runs={};
  for(const policy of (rows.length%2?['coupled','joint']:['joint','coupled'])){
    const r=L.simulate(map,{...opt,policy});audit(map,r);
    assert(!r.reason.includes('limit'));
    runs[policy]=r;
  }
  const {joint:a,coupled:b}=runs;
  assert.equal(a.ok,b.ok);if(a.ok)assert.equal(a.metrics.J,b.metrics.J);
  rows.push({kind,seed,n,profile,model:physics?'SI':'study',ok:+a.ok,score:a.ok?a.metrics.J/100:'',
    jointExpanded:a.metrics.expanded,coupledExpanded:b.metrics.expanded,
    regions:b.history[0]?.regions||0,jointMs:a.metrics.planMs.toFixed(4),coupledMs:b.metrics.planMs.toFixed(4)});
}
const kinds=['fork','tunnel','open','maze','elbow','hidden'];
for(const n of [6,8,12,16]){
  L.catalog(n);
  for(const policy of ['joint','coupled'])L.simulate(L.scenario('tunnel',0,n),{policy,n});
  for(const kind of kinds)for(let s=1;s<=12;s++)trial(kind,s,n,['rover','cargo','latch'][(s-1)%3],null);
  console.log('Checked',rows.length,'static pairs');
}
for(const n of [6,8,12])for(const kind of kinds)for(let s=0;s<3;s++)
  trial(kind,s,n,['rover','cargo','latch'][s],{});
for(const model of ['study','SI']){
  const subset=rows.filter(r=>r.model===model),sums={};
  for(const k of ['jointExpanded','coupledExpanded','jointMs','coupledMs','ok'])
    sums[k]=+subset.reduce((a,r)=>a+Number(r[k]),0).toFixed(3);
  console.log(model,subset.length,sums);
}
fs.writeFileSync(path.join(out,'optimization.csv'),[Object.keys(rows[0]),...rows.map(Object.values)].map(a=>a.join(',')).join('\n')+'\n');
