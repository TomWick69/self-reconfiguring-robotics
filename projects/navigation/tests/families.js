'use strict';
const L=require('../src/engine'),F=require('../src/families'),A=require('./family-audit'),assert=require('node:assert/strict');
function setup(key){return F.world(key,'open')}
function changes(task){
  return task.arcs[task.map.start].filter(e=>!e.act.D&&e.act.kind!=='turn');
}
function wall(m,x,y,z=0){m.walls[m.start+x+m.W*(y+z*m.H)]=1}
// Same end cells, different legality. A 180 degree sweep extends
// into y=2. No occupied square at either endpoint has that offset.
const hinged=setup('hinge');assert.equal(changes(F.compile(hinged)).length,2);
wall(hinged,0,2);
const t=F.compile(hinged);assert(t.poses[0][hinged.start]&&t.poses[1][hinged.start]);
assert.deepEqual(changes(t).map(e=>e.s),[2]);
// A track chassis can have the same footprint at two headings but
// different available directions. Never merge by occupied cells alone.
const track=F.compile(setup('track'));
const a=track.map.start,offsets=s=>track.arcs[s*track.N+a].filter(e=>e.act.D).map(e=>e.p-a);
assert.deepEqual(offsets(0),[1,1,-1,-1]);assert.deepEqual(offsets(3),[19,19,-19,-19]);
assert.deepEqual(track.m.modes[0].body.map(String).sort(),track.m.modes[3].body.map(String).sort());
// A central hexagon's leading flank can hit a wall absent at either endpoint.
const hex=setup('hex');wall(hex,1,-1);
const H=F.compile(hex);assert(H.poses[0][a]&&H.poses[0][a+1]);
assert(!H.arcs[a].some(e=>e.p===a+1));
const cube=setup('cube');wall(cube,-1,0,1);
const C=F.compile(cube);assert(C.poses[0][cube.start]&&C.poses[5][cube.start]);
assert(!changes(C).some(e=>e.s===5));
// Unsupported start, goal and free vertical translation are all illegal.
const plane=cube.W*cube.H;
for(const k of ['start','goal']){
  const m=setup('cube');m[k]+=plane;assert(!F.solve(F.compile(m),40).ok)
}
assert(!C.poses[0][cube.start+plane]);
assert(!C.arcs[cube.start].some(e=>e.p===cube.start+plane));
// A correctly priced ascent and descent are both mandatory, even at
// maximum battery. The rear skid must clear the ledge before lowering.
for(let seed=0;seed<6;seed++){
  const task=F.compile(F.world('cube','step',seed)),r=F.solve(task,40);
  assert(r.ok);A.replay(task,r,40);
  assert.deepEqual(r.plan.filter(x=>x.act.dz).map(x=>x.act.dz),[1,-1]);
  for(const {p} of r.plan){
    const [x,,z]=task.g.coords[p];assert.equal(z,+(x<=7+seed&&x+1>=7))
  }
  assert(!F.solve(task,14).ok);assert(F.solve(task,15).ok);
}
// A two-cell cliff cannot be mounted. A low ceiling over the source
// blocks the lift even when a raised target and the source both fit.
const cliff=F.world('cube','step');
for(let y=0;y<cliff.H;y++)cliff.walls[8+y*cliff.W+plane]=1;
assert(!F.solve(F.compile(cliff),1000).ok);
const roof=setup('cube');wall(roof,2,0);wall(roof,0,0,2);
const R=F.compile(roof),raised=roof.start+1+plane;
assert(R.poses[0][roof.start]&&R.poses[0][raised]);
assert(!R.arcs[roof.start].some(e=>e.p===raised));
assert(!R.arcs[raised].some(e=>e.p===roof.start));
// A floating shelf cannot serve as a foundation.
const shelf=setup('cube');wall(shelf,0,0,1);wall(shelf,1,0,1);
assert(!F.compile(shelf).poses[0][shelf.start+2*plane]);
// A parked module must use a longer free-space path around the blocker.
const dock=setup('dock');assert.equal(changes(F.compile(dock))[0].act.E,5);
wall(dock,2,1);assert.equal(changes(F.compile(dock))[0].act.E,7);
for(const k of Object.keys(F.names)){
  const task=F.compile(F.world(k,'slot',0));
  const r=F.solve(task,40);assert(r.ok&&r.plan.some(x=>!x.act.D&&x.act.kind!=='turn'));
  A.replay(task,r,40);
  assert.equal(F.solve(task,0).ok,false);
  assert.equal(F.solve(task,40,{limit:1}).reason,'search limit');
  assert(!F.solve(F.compile(F.world(k,'sealed',0)),500).ok);
  const m=setup(k);m.goal=m.start;
  assert(F.solve(F.compile(m),0).ok);
}
// Check the general zero-heuristic contract with simultaneous mode and
// anchor changes, one-way arcs, zero-cost cycles and two resource prices.
function generic(arcs,budget,goal){
  return L.labelSearch({N:3,start:{p:0,s:0},goal:{p:goal%3,s:Math.floor(goal/3)},budget,
    expand(p,s,offer){for(const [to,J,E] of arcs[3*s+p])offer(to%3,Math.floor(to/3),{J,E})}});
}
assert.throws(()=>generic([[[1,-1,0]],[]],3,1),/costs/);
const critical=[[[1,1,3],[1,3,1]],[[2,1,1]],[]];
assert.equal(generic(critical,2,2).plan[0].act.J,3);
for(let seed=1;seed<=60;seed++){
  const rand=L.rng(seed);
  const arcs=Array.from({length:9},(_,v)=>[[v,0,0],...Array.from({length:3},()=>[
    Math.floor(rand()*9),Math.floor(rand()*9),Math.floor(rand()*5)])]);
  for(const b of [0,2,6,10]){
    // Bellman-Ford over the explicit battery product, allowing zero energy.
    const d=Array(9*(b+1)).fill(Infinity);d[0]=0;
    for(let pass=1;pass<d.length;pass++){
      let changed=false;
      for(let i=0;i<d.length;i++)for(const [to,J,E] of arcs[i%9]){
        const target=9*(Math.floor(i/9)+E)+to;
        if(target<d.length&&d[i]+J<d[target]){d[target]=d[i]+J;changed=true}
      }
      if(!changed)break;
    }
    const exact=Math.min(...d.filter((_,i)=>i%9===8)),r=generic(arcs,b,8);
    assert.equal(r.reason==='solved'?r.plan.reduce((s,v)=>s+v.act.J,0):Infinity,exact);
  }
}
// A search may close a state for good only if its estimate is consistent: along every
// arrow it falls by no more than the price of the arrow. Being too low is not enough.
function closing(consistent){
  const arcs=[[[1,2,1],[2,1,1]],[[3,2,1]],[[1,0,1]],[]],h=[0,0,2,0];
  return L.labelSearch({N:4,modes:1,start:{p:0,s:0},goal:{p:3,s:0},budget:9,consistent,
    bound:(p,s,m)=>m==='J'?h[p]:0,
    expand(p,s,offer){for(const [to,J,E] of arcs[p])offer(to,s,{J,E})}}).plan.reduce((n,v)=>n+v.act.J,0);
}
assert.deepEqual([closing(false),closing(true)],[3,4]);
let arrows=0;
for(const k of [...Object.keys(F.names),...Object.keys(F.spines)])
  for(const [kind,seeds] of [['open',[0]],['slot',[0,3]],['fork',[0,3]],['clutter',[0,3,5]]])for(const seed of seeds){
    const task=F.compile(F.world(k,kind,seed));F.solve(task,40);
    if(!task.valid||!task.tables)continue;
    for(const m of ['J','E']){
      const h=task.tables[m];
      assert.equal(h[0][task.map.goal],0);
      for(let v=0;v<task.arcs.length;v++){
        const here=h[Math.floor(v/task.N)][v%task.N];
        for(const {p,s,act} of task.arcs[v]||[]){
          assert(here<=act[m]+h[s][p],`${k} ${kind} ${seed}: the estimate drops too fast`);arrows++;
        }
      }
    }
  }
assert(arrows>1e5);
console.log(arrows+' arrows with a consistent estimate');
console.log('Mechanism, grounding, climb, descent and 240 graph/budget checks passed.');
