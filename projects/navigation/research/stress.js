/* Secondary evaluation on clutter without designed gates. Same maps appear
   under both body sizes, three sensor settings and four policies. */
'use strict';
const L=require('../src/engine'),audit=require('../tests/audit'),fs=require('node:fs'),path=require('node:path');
function clutter(seed,blocks){
  const m=L.scenario('blank',seed),rnd=L.rng(seed),i=k=>Math.floor(rnd()*k);
  for(let a=0;a<blocks;a++){
    const x=8+i(30),y=i(26),w=1+i(4),h=1+i(6);
    for(let j=y;j<Math.min(m.H,y+h);j++)for(let k=x;k<x+w;k++)m.walls[j*m.W+k]=1;
  }
  return m;
}
if(require.main===module){
  const dir=process.env.MORPH_RESULTS || path.resolve(__dirname,'../results');
  fs.mkdirSync(dir,{recursive:true});
  const out=path.join(dir,'stress.csv');
  let count=0;
  for(const n of [8,12])for(const blocks of [12,24,36]){
    for(let seed=101;seed<=120;seed++){
      const map=clutter(seed,blocks);
      for(const vision of [0,2,5])for(const policy of ['fixed','reactive','greedy','joint']){
        const r=L.simulate(map,{anchors:"fixed",traces:"first",sensing:"square",n,vision,policy}),auditResult=audit(map,r);
        const data={n,blocks,seed,vision,policy,ok:+r.ok,reason:r.reason,...r.metrics,...auditResult};
        if(!count++)fs.writeFileSync(out,Object.keys(data).join(',')+'\n');
        fs.appendFileSync(out,Object.values(data).join(',')+'\n');
      }
    }
    console.log(n,blocks,count);
  }
}
module.exports=clutter;

