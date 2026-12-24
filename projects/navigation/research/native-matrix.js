'use strict';
// Complete Cartesian product of the original UI's sizes, price presets,
// motion libraries and two cost models, at fixed seed and objective.
const L=require('../src/engine'),audit=require('../tests/audit'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=process.env.MORPH_RESULTS||path.resolve(__dirname,'../results');
fs.mkdirSync(dir,{recursive:true});
const out=path.join(dir,'native-matrix.csv');
const witnesses=['n,library,profile,model,startRows,drives,transfers,score,energy,zeroScore,checked'];
// Pick the first one-transfer neighbor of home and require a return to
// compact after moving the anchor. This forces a legal transfer even when
// a larger benchmark has no reachable narrow route for this configuration.
function witness(n,library,profile,physics){
  const lib=L.catalog(n,library),s=lib.shapes[lib.home].edges[0].to;
  const map={W:13,H:9,walls:new Uint8Array(117),start:42,goal:44,door:[]};
  const o={...L.defaults,n,library,profile,physics,weights:[5,4,2,1]};
  function solve(policy){
    const opt={...o,policy},start={p:map.start,s};
    const r=L.search(map,map.walls,lib,opt,L.prepare(lib,opt,null),start,20000);
    assert.equal(r.reason,'solved');
    const m={D:0,J:0,E:0,T:0,R:0,transfers:0,steps:0,attach:0,detach:0};
    const frames=[{...start,...m,lock:null}];
    for(const step of r.plan){
      const a=step.act;
      for(const k of ['D','J','E','T','R','steps','attach','detach'])m[k]+=a[k]||0;
      if(!a.D)m.transfers++;
      frames.push({...step,...m,lock:null});
    }
    const check=audit(map,{frames,options:opt,ok:true,metrics:m});
    assert(m.D>0&&m.transfers>0);
    return {...m,...check};
  }
  const a=solve('coupled'),b=solve('zero');
  assert.equal(a.J,b.J);
  witnesses.push([n,library,profile,physics?'SI':'study',lib.shapes[s].rows.join('-'),a.D,a.transfers,a.J/100,a.E/100,b.J/100,a.checked].join(','));
}
let count=0,success=0;
for(let n=4;n<=16;n++){
  for(const library of ['full','short','horizontal'])for(const profile of Object.keys(L.profiles))
  for(const physics of [null,{}])for(const kind of ['fork','tunnel','elbow','sealed']){
    if(kind==='fork')witness(n,library,profile,physics);
    const map=L.scenario(kind,0,n),o={n,library,profile,physics,weights:[5,4,2,1]};
    const a=L.simulate(map,{...o,policy:'coupled'}),b=L.simulate(map,{...o,policy:'joint'});
    const check=audit(map,a);audit(map,b);
    assert(!a.reason.includes('limit')&&!b.reason.includes('limit'),JSON.stringify(o));
    assert.equal(a.ok,b.ok);
    if(a.ok){assert.equal(a.metrics.J,b.metrics.J);success++}
    const row={n,library,profile,model:physics?'SI':'study',kind,ok:+a.ok,
      cost:a.ok?a.metrics.J/100:'',energy:a.ok?a.metrics.E/100:'',transfers:a.ok?a.metrics.transfers:'',
      joint:b.metrics.expanded,coupled:a.metrics.expanded,...check};
    if(!count++)fs.writeFileSync(out,Object.keys(row).join(',')+'\n');
    fs.appendFileSync(out,Object.values(row).join(',')+'\n');
  }
  console.log(n,count,success);
}
assert.equal(witnesses.length,235);
fs.writeFileSync(path.join(dir,'native-witnesses.csv'),witnesses.join('\n')+'\n');
require('./stamp').stamp(__filename,['native-matrix','native-witnesses'],dir);
