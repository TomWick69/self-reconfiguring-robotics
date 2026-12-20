'use strict';
const L=require('../src/engine'),audit=require('../tests/audit'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const out=process.env.MORPH_RESULTS || path.resolve(__dirname,'../results');fs.mkdirSync(out,{recursive:true});
const start=performance.now(),file=path.join(out,'missions.csv');
let count=0;
function record(row){
  if(!count)fs.writeFileSync(file,Object.keys(row).join(',')+'\n');
  fs.appendFileSync(file,Object.values(row).join(',')+'\n');count++;
}
const strategies=['joint','fixed','greedy','reactive','point'];
const online=strategies.slice(0,4),profiles=['rover','cargo','latch'];
function trial(group,kind,n,seed,extra={},methods=strategies){
  const map=L.scenario(kind,seed,n),order=seed%methods.length;
  let reference=null;
  for(const policy of methods.slice(order).concat(methods.slice(0,order))){
    const run=L.simulate(map,{anchors:"fixed",traces:"first",sensing:"square",n,policy,...extra}),m=run.metrics,o=run.options;
    const check=audit(map,run);
    if(group==='static'&&['joint','point'].includes(policy)){
      assert(!run.reason.includes('limit'));
      const v=run.ok?m.J:Infinity;
      if(reference!==null)assert.equal(v,reference);
      reference=v;
    }
    record({group,kind,n,seed,policy,profile:o.profile,initial:o.initial,vision:o.vision,
      failure:o.failure,shutter:o.shutter,battery:o.battery,wd:o.weights[0],we:o.weights[1],
      wt:o.weights[2],wr:o.weights[3],size:run.size,ok:+run.ok,reason:run.reason,...m,
      planMs:m.planMs.toFixed(4),ms:m.ms.toFixed(4),...check});
  }
}
const kinds=['fork','tunnel','open','maze','elbow','hidden'];
for(const n of [6,8,12,16]){
  L.catalog(n);
  for(const policy of strategies)L.simulate(L.scenario('fork',0,n),{n,policy});
  for(const kind of kinds){
    for(let s=1;s<=12;s++)trial('static',kind,n,s,{profile:profiles[(s-1)%3]});
    console.log(n,kind,count,Math.round((performance.now()-start)/1000)+'s');
  }
}
for(const n of [6,8,12])for(const kind of ['fork','open','maze','hidden','tunnel']){
  for(let s=1;s<=8;s++)trial('online',kind,n,s,{vision:3},online);
  console.log('local',n,kind,count);
}
for(const n of [6,8,12])for(let s=1;s<=8;s++){
  for(const kind of ['fault','tunnel'])trial('failure',kind,n,s,{profile:'cargo',failure:4},online);
  trial('gate','door',n,s,{profile:'cargo',shutter:7},online);
  for(const initial of ['compact','upright','slim'])trial('pose','maze',n,s,{initial},['joint']);
}
for(let price=0;price<=30;price++)trial('sweep','fork',12,0,{weights:[price,4,2,1]},['joint']);
for(const battery of [48,48.69,48.70,49,49.55,49.56,50,60])
  trial('budget','fork',12,0,{battery},strategies);
for(const kind of kinds)trial('examples',kind,12,0,{},strategies);
const meta={runtime:process.version,cpu:os.cpus()[0].model,host:os.platform()+' '+os.arch(),count,
  seconds:(performance.now()-start)/1000,engineSHA256:crypto.createHash('sha256').update(fs.readFileSync(require.resolve('../src/engine'))).digest('hex')};
fs.writeFileSync(path.join(out,'environment.json'),JSON.stringify(meta,null,2)+'\n');
console.log(meta);

