'use strict';
const L=require('../src/engine'),clutter=require('./stress'),fs=require('node:fs'),path=require('node:path');
const out=path.resolve(__dirname,'../examples');
fs.mkdirSync(out,{recursive:true});
for(const [file,map,opt] of [
  ['floor-dynamics',L.scenario('tunnel'),{policy:'coupled',physics:{}}],
  ['grip-loss',L.scenario('blank'),{policy:'coupled',physics:{grip:.026},failure:4,battery:500}],
  ['coupled-elbow',L.scenario('elbow'),{policy:'coupled'}],
  ['clutter-106',clutter(106,24),{vision:2}],
  ['battery-49',L.scenario('fork'),{battery:49}],
  ['sixteen-cargo',L.scenario('tunnel',0,16),{n:16,profile:'cargo'}],
  ['low-profile',L.scenario('elbow'),{library:'horizontal'}],
  ['short-reach',L.scenario('fork'),{library:'short',weights:[5,4,2,1]}],
  ['compact-magnet',L.scenario('maze',4,8),{n:8,profile:'latch'}]
]){
  const options={...L.defaults,...opt},r=L.simulate(map,options);
  if(!options.physics)delete options.physics;
  console.log(file,r.ok,r.reason,r.metrics.E/100);
  fs.writeFileSync(path.join(out,file+'.json'),JSON.stringify({version:1,map,options})+'\n');
}

