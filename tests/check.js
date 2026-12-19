'use strict';
const L=require('../src/engine'),assert=require('node:assert/strict'),audit=require('./audit');
const numbers=[5,7,11,15,22,30,42,56,77,101,135,176,231];
let arcs=0,primitives=0;
for(let n=4;n<=16;n++){
  const lib=L.catalog(n);
  assert.equal(lib.shapes.length,numbers[n-4]);
  for(const a of lib.shapes){
    assert(L.connected(a.cells));
    for(const e of a.edges){
      const b=lib.shapes[e.to],rows=a.rows,core=a.cells.filter(v=>v!==e.fromCell);
      assert(L.connected(core)&&core.every(v=>b.cells.includes(v)));
      assert.equal(core.length,n-1);assert(b.cells.includes(e.toCell));
      assert(b.edges.some(j=>j.to===a.id));
      let cur=e.fromCell;
      const man=(v,w)=>L.xy(v).reduce((s,x,i)=>s+Math.abs(x-L.xy(w)[i]),0);
      for(const z of e.trace){
        assert(cur===z.from&&core.includes(z.support)&&man(z.support,cur)===1);
        assert(!core.includes(z.to));
        if(z.via===null)assert(man(cur,z.to)===1&&core.includes(z.support+z.to-cur));
        else assert(!core.includes(z.via)&&man(cur,z.via)===1&&man(z.via,z.to)===1&&man(z.to,z.support)===1);
        primitives++;cur=z.to;
      }
      assert.equal(cur,e.toCell);arcs++;
    }
  }
}
// Independent Bellman dynamic programming on exact energy layers. It uses
// the compiled action language but no queue, dominance or planning heuristic.
function oracle(map,n,o,lib){
  const B=Math.round(o.battery*100),{W,H,walls}=map,N=W*H,goal=map.goal+N*lib.home;
  const layers=Array.from({length:B+1},()=>new Map()),pc=L.profiles[o.profile];
  const [d,e,t,r]=o.weights;
  const free=(x,y)=>x>=0&&x<W&&y>=0&&y<H&&!walls[x+y*W];
  const fit=(x,y,s)=>s.rows.every((w,j)=>Array.from({length:w},(_,i)=>free(x+i,y+j)).every(Boolean));
  const adj=new Map();
  let best=Infinity;
  layers[0].set(map.start+N*lib.home,0);
  for(const [energy,layer] of layers.entries())for(const [id,J] of layer){
    if(id===goal)best=Math.min(best,J);
    if(J>=best)continue;
    if(!adj.has(id)){
      const p=id%N,x=p%W,y=Math.floor(p/W),a=lib.shapes[Math.floor(id/N)],links=[];
      for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1]])if(fit(x+i,y+j,a))
        links.push([id+i+W*j,pc.drive*n,100*d+t*pc.time+100*r*a.fragile]);
      for(const z of a.edges)if(z.trace.every(u=>[u.via,u.to].every(v=>{
        if(v===null)return true;const [dx,dy]=L.xy(v);return free(x+dx,y+dy)
      })))links.push([z.to*N+p,z.steps*pc.step+z.attach*pc.attach+z.detach*pc.detach,
        (35*z.steps+15*(z.attach+z.detach))*t+100*r*z.turns]);
      adj.set(id,links);
    }
    for(const [to,c,cost] of adj.get(id)){
      const l=layers[energy+c],v=J+c*e+cost;
      if(l&&v<(l.get(to)??Infinity))l.set(to,v);
    }
  }
  return best;
}
let successes=0,changed=0;
for(let seed=1;seed<=120;seed++){
  const rand=L.rng(seed),W=seed<=90?10:15,H=6,n=4+(seed%3),lib=L.catalog(n),map={W,H,start:W,goal:W+W-3,walls:[]};
  for(let p=0;p<W*H;p++)map.walls[p]=seed<=90?+(p%W>=3&&p%W<7&&rand()<.24):+(p%W===7&&Math.floor(p/W)!==seed%5);
  const o={...L.defaults,n,battery:seed<=90?2+Math.floor(6*rand()):20,profile:['rover','cargo','latch'][Math.floor(rand()*3)],
    weights:[Math.floor(8*rand()),1,2,Math.floor(3*rand())]};
  const best=oracle(map,n,o,lib);
  for(const policy of ['joint','point','zero','coupled']){
    const run=L.simulate(map,{...o,policy});audit(map,run);
    assert.equal(run.ok?run.metrics.J:Infinity,best,'oracle disagreement seed '+seed);
    if(policy==='joint'&&run.ok){successes++;if(run.metrics.transfers)changed++}
  }
}
const m=L.scenario(),s=(o,map=m)=>{const r=L.simulate(map,o);audit(map,r);return r};
assert.deepEqual([1,5,25].map(w=>s({weights:[w,4,2,1]}).metrics.D),[59,49,39]);
assert.equal(s({battery:48.69}).ok,false);assert.equal(s({battery:48.7}).metrics.E,4870);
assert.equal(s({battery:49.56}).metrics.D,59);
assert.equal(s({limit:1}).reason,'search limit');
assert(s({vision:2},L.scenario('hidden')).metrics.calls>1);
assert(s({shutter:7,profile:'cargo'},L.scenario('door')).metrics.calls>1);
assert(s({failure:4,profile:'cargo'},L.scenario('fault')).metrics.failed);
assert(!s({},L.scenario('sealed')).ok);
assert.equal(s({battery:0},{...m,goal:m.start}).metrics.J,0);
assert.throws(()=>s({},{...m,start:47}),/overlaps/);
assert.throws(()=>s({weights:[1,0,0,1]}),/weights/);
assert.equal(s({library:'horizontal'},L.scenario('tunnel')).ok,true);
assert.equal(s({library:'short',weights:[5,4,2,1]}).metrics.D,59);
assert(!s({library:'short'},L.scenario('tunnel')).ok);
assert(L.catalog(12,'short').shapes.every(a=>a.edges.every(e=>e.steps<=4)));
assert.throws(()=>s({library:'horizontal',initial:'upright'}),/library/);
console.log(JSON.stringify({arcs,primitives,oracleCases:120,successes,changed,checks:'passed'},null,2));

