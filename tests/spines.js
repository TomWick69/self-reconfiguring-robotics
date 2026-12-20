'use strict';
const assert=require('node:assert/strict'),F=require('../src/families'),S=require('../src/support'),A=require('./family-audit');
const fs=require('node:fs'),path=require('node:path');
const abs=v=>v.reduce((a,b)=>a+Math.abs(b),0);
const diff=(a,b)=>a.map((v,i)=>v-b[i]);
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,[a,b].join(' vs '));
const designs=Object.keys(F.spines);
let corners=0,edges=0;
for(const [k,key] of designs.entries()){
  const m=F.model(key);
  assert.equal(m.modes.length,[2,9,4,9][k]);
  assert.equal(new Set(m.modes.map(s=>s.body.map(String).sort().join('/'))).size,m.modes.length);
  const margins=S.transitions(m);
  near(Math.min(...margins.values()),[-.05,.15,.35,.15][k]);
  for(const [i,s] of m.modes.entries()){
    const b=s.body;assert.equal(new Set(b.map(String)).size,5);
    assert(b.every((v,j)=>!j||b.slice(0,j).some(u=>abs(diff(u,v))===1)));
    assert(S.balance(b).margin>0);
    for(const e of s.actions){
      const t=m.modes[e.to],rev=t.actions.find(a=>a.to===i);
      assert(rev);assert.deepEqual(rev.sweep,e.sweep);edges++;
      for(const q of e.sweep){
        // Block just one via voxel. Both stable endpoints must still fit.
        const map=F.world(key,'open'),p=map.start;
        map.walls[p+q[0]+map.W*(q[1]+map.H*q[2])]=1;
        const g=F.compile(map);
        assert(g.poses[i][p]&&g.poses[e.to][p]);
        for(const [u,v] of [[i,e.to],[e.to,i]])assert(!g.arcs[p+g.N*u].some(x=>x.s===v));
        corners++
      }
    }
  }
  const raised=F.world(key,'open');raised.start+=raised.W*raised.H;
  assert(!F.compile(raised).valid);
  for(const kind of ['slot','fork','elbow','pockets','warehouse','clutter']){
    const map=F.world(key,kind,0),t=F.compile(map),opt=A.oracle(t,40);
    assert.equal(F.solve(t,40).ok,Number.isFinite(opt[40]));
    const r=F.solve(t,40,{zero:true});assert.equal(r.ok?r.J:Infinity,opt[40]);
    if(r.ok)A.replay(t,r,40);
    if(kind==='slot'){
      assert.equal(r.J,[84,120,104,96][k]);
      assert.equal(F.solve(S.screen(t),40).ok,key!=='cradle');
      assert(F.solve(S.screen(t,.45),40).ok);
      assert(!F.solve(t,40,{fixed:true}).ok)
    }
  }
}
assert.equal(edges,70);
const study=fs.readFileSync(path.resolve(__dirname,'../results/spine-study.csv'),'utf8').trim().split('\n').slice(1);
assert.equal(study.length,33620);
for(const row of study){
  const [,,,key,b,j,,e,t,d]=row.split(',');
  if(j){
    assert(+e<=+b&&+j===+e+2*t&&+d>=12);
    if(+b===12)assert.equal(+j,84)
  }
}
console.log('Verified',edges,'directed transfers,',corners,'single-via obstacles and',study.length,'budget records.');
