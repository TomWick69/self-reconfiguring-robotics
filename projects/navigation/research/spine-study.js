'use strict';
// Full factorial battery sweep and two deliberately simple stress tests.
const F=require('../src/families'),A=require('../tests/family-audit'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const out=process.env.MORPH_RESULTS||path.join(__dirname,'../results');
fs.mkdirSync(out,{recursive:true});
const cap=40, keys=[...Object.keys(F.spines),'bar'], counts={open:1,sealed:1,slot:6,fork:6,...Object.fromEntries(Object.keys(F.layouts).map(k=>[k,6])),clutter:120};
const data=[],checks={maps:0,bounds:0,optimality:0,replays:0},seen=new Set();
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function variant(t,change){
  return {...t,tables:null,arcs:t.arcs.map(row=>row.flatMap(a=>a.act.D?[a]:change(a)))}
}
function match(t,r,expected,b,replay=true){
  assert.equal(r.ok?r.J:Infinity,expected);checks.optimality++;
  if(replay&&r.ok){A.replay(t,r,b);checks.replays++}
}
for(const [kind,n] of Object.entries(counts)){
  for(let seed=0;seed<n;seed++){
    const layout=sha(F.world(keys[0],kind,seed).walls);
    assert(!seen.has(layout),kind+seed);seen.add(layout);checks.maps++;
    for(const key of keys){
      const map=F.world(key,kind,seed);assert.equal(sha(map.walls),layout);
      const t=F.compile(map);t.archive=true;assert(t.valid);
      const locked=variant(t,()=>[]),opt=A.oracle(t,cap),rigid=A.oracle(locked,cap);
      const jam=variant(t,a=>a.act.pod===4?[a]:[]);
      const pricey=variant(t,a=>[{...a,act:{...a.act,E:2*a.act.E,J:a.act.J+a.act.E}}]);
      const faults=F.solve(jam,cap),dear=F.solve(pricey,cap);
      match(jam,faults,A.oracle(jam,cap)[cap],cap);
      match(pricey,dear,A.oracle(pricey,cap)[cap],cap,false);
      assert(opt[cap]<=rigid[cap]&&opt[cap]<=(faults.ok?faults.J:Infinity)&&opt[cap]<=(dear.ok?dear.J:Infinity));
      for(let b=0;b<=cap;b++){
        const r=F.solve(t,b),l=F.solve(t,b,{fixed:true});
        match(t,r,opt[b],b);match(t,l,rigid[b],b);
        assert(opt[b]<=rigid[b]);
        const moves=r.plan.filter(x=>!x.act.D),up=moves.filter(x=>x.act.name.startsWith('Lift')).length;
        data.push([kind,seed,layout.slice(0,12),key,b,r.ok?r.J:'',l.ok?l.J:'',...['E','T','D'].map(k=>r.ok?r[k]:''),
          r.ok?moves.length:'',r.ok?up:'',r.expanded,l.expanded,b===cap&&faults.ok?faults.J:'',b===cap&&dear.ok?dear.J:''].join(','));
      }
      checks.bounds+=A.checkBounds(t);
    }
  }
  console.log(kind,checks.maps,'maps checked')
}
const csv='kind,seed,layout,key,budget,J,locked,E,T,drives,changes,lifts,expanded,fixedExpanded,jammed,doubleEnergy\n'+data.join('\n')+'\n';
const manifest={keys,counts,cap,checks,rows:data.length,node:process.version,sha256:{'spine-study.csv':sha(csv)}};
for(const name of ['src/dynamics.js','src/engine.js','src/challenges.js','src/families.js','src/spines.js','tests/family-audit.js','research/spine-study.js'])
  manifest.sha256[name]=sha(fs.readFileSync(path.resolve(__dirname,'..',name)));
fs.writeFileSync(path.join(out,'spine-study.csv'),csv);
fs.writeFileSync(path.join(out,'spine-study.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(checks)
