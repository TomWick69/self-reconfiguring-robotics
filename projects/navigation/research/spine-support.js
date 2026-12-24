'use strict';
const F=require('../src/families'),S=require('../src/support'),A=require('../tests/family-audit');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=process.env.MORPH_RESULTS||path.join(__dirname,'../results');
const meta=JSON.parse(fs.readFileSync(path.join(out,'spine-study.json')));
const rows=['key,halfWidth,podMass,worstRest,worstTransfer,blocked,arcs,solved,checked'];
const cases=[[.35,1],[.45,1],[.35,2],[.45,2]];
for(const key of Object.keys(F.spines)){
  const m=F.model(key);
  const stats=cases.map(([pad,r])=>{
    const rest=Math.min(...m.modes.map(s=>S.balance(s.body,[],pad,r).margin));
    assert(rest>0);
    const vals=[...S.transitions(m,pad,r).values()];
    return [key,pad,r,rest.toFixed(4),Math.min(...vals).toFixed(4),vals.filter(x=>x<=1e-9).length,vals.length,0,0]
  });
  for(const [kind,n] of Object.entries(meta.counts))for(let seed=0;seed<n;seed++){
    const t=F.compile(F.world(key,kind,seed));
    for(const row of stats){
      const v=S.screen(t,row[1],row[2]),r=F.solve(v,40);
      assert.equal(r.ok?r.J:Infinity,A.oracle(v,40)[40]);
      row[7]+=+r.ok;row[8]++
    }
  }
  for(const row of stats){rows.push(row.join(','));console.log(row.join(','))}
}
fs.writeFileSync(path.join(out,'spine-support.csv'),rows.join('\n')+'\n');
require('./stamp').stamp(__filename,['spine-support'],out);
