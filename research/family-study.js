'use strict';
const F=require('../src/families'),A=require('../tests/family-audit'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const out=process.env.MORPH_RESULTS||path.resolve(__dirname,'../results');
fs.mkdirSync(out,{recursive:true});
const rows=[],summary={},B=40;
for(const key of Object.keys(F.original)){
  const stats=summary[key]={maps:0,budgets:0,solved:0,checkedBounds:0,at40:0,fixed40:0,
    changes40:0,lowerCost40:0,projectedExpanded40:0,zeroExpanded40:0,arcs:0,states:0,scoreMismatches:0};
  for(const kind of ['open','sealed','slot','fork','clutter'])for(let seed=0;seed<(['open','sealed'].includes(kind)?1:6);seed++){
    const task=F.compile(F.world(key,kind,seed)),oracle=A.oracle(task,B);
    task.archive=true;
    stats.maps++;stats.arcs+=task.arcs.reduce((s,a)=>s+a.length,0);
    stats.states+=task.poses.reduce((s,a)=>s+a.reduce((x,y)=>x+y,0),0);
    for(let budget=0;budget<=B;budget++){
      const r=F.solve(task,budget),score=r.ok?r.J:Infinity;
      if(score!==oracle[budget])stats.scoreMismatches++;
      assert.equal(score,oracle[budget],[key,kind,seed,budget].join('/'));
      stats.budgets++;
      const switches=r.plan.filter(x=>!x.act.D&&x.act.kind!=='turn').length;
      if(r.ok){stats.solved++;A.replay(task,r,budget)}
      let fixed=null,zero=null;
      if(budget===B){
        zero=F.solve(task,B,{zero:true});
        assert.equal(zero.ok?zero.J:Infinity,oracle[B]);
        stats.projectedExpanded40+=r.expanded;stats.zeroExpanded40+=zero.expanded;
        fixed=F.solve(task,B,{fixed:true});
        if(fixed.ok){
          A.replay(task,fixed,B);assert(r.ok&&fixed.J>=r.J);
          stats.fixed40++;stats.lowerCost40+=+(fixed.J>r.J);
        }
        stats.at40+=+r.ok;stats.changes40+=+(switches>0);
      }
      rows.push({key,kind,seed,budget,ok:+r.ok,score:r.ok?r.J:'',oracle:Number.isFinite(oracle[budget])?oracle[budget]:'',
        E:r.ok?r.E:'',T:r.ok?r.T:'',drives:r.ok?r.D:'',changes:r.ok?switches:'',expanded:r.expanded,
        fixedOK:fixed?+fixed.ok:'',fixedScore:fixed?.ok?fixed.J:'',zeroExpanded:zero?.expanded??''});
    }
    stats.checkedBounds+=A.checkBounds(task);
  }
  assert(stats.at40>0&&stats.changes40>0);
  console.log(key,stats);
}
const manifest={summary,sha256:{}};
for(const file of ['src/dynamics.js','src/engine.js','src/challenges.js','src/families.js','src/spines.js','tests/family-audit.js','research/family-study.js'])
  manifest.sha256[file]=crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'..',file))).digest('hex');
fs.writeFileSync(path.join(out,'family-study.csv'),[Object.keys(rows[0]),...rows.map(Object.values)].map(r=>r.join(',')).join('\n')+'\n');
manifest.sha256['family-study.csv']=crypto.createHash('sha256').update(fs.readFileSync(path.join(out,'family-study.csv'))).digest('hex');
fs.writeFileSync(path.join(out,'family-study.json'),JSON.stringify(manifest,null,2)+'\n');
