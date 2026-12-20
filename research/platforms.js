/* Hold cost parameters fixed to isolate kinematic restrictions. */
'use strict';
const L=require('../src/engine'),audit=require('../tests/audit'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.MORPH_RESULTS||path.resolve(__dirname,'../results');fs.mkdirSync(dir,{recursive:true});
const file=path.join(dir,'platforms.csv');
let count=0;
for(const n of [6,8,12,16])for(const kind of ['fork','tunnel','elbow'])for(let seed=0;seed<=5;seed++){
  const map=L.scenario(kind,seed,n);
  for(const library of ['full','horizontal','short']){
    const lib=L.catalog(n,library),r=L.simulate(map,{anchors:"fixed",traces:"first",n,library,weights:[5,4,2,1]});
    const row={n,kind,seed,library,shapes:lib.shapes.length,arcs:lib.shapes.reduce((a,s)=>a+s.edges.filter(e=>!e.alternate).length,0),
      ok:+r.ok,reason:r.reason,...r.metrics,...audit(map,r)};
    if(!count++)fs.writeFileSync(file,Object.keys(row).join(',')+'\n');
    fs.appendFileSync(file,Object.values(row).join(',')+'\n');
  }
}
console.log('Completed',count,'platform trials.');

