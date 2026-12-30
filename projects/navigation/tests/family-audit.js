'use strict';
const assert=require('node:assert/strict');

// Independent exact-energy dynamic program on the same enumerated graph.
// Costs in these adapters are strictly positive in energy. Unlike the
// planner, this has no heuristic, priority queue or dominance pruning.
function oracle(task,B){
  const {N,map,arcs}=task,M=arcs.length,dist=new Float64Array((B+1)*M).fill(Infinity);
  if(task.valid)dist[map.start]=0;
  const best=[];
  for(let e=0;e<=B;e++){
    for(let i=0;i<M;i++){
      const j=dist[e*M+i];if(!Number.isFinite(j))continue;
      for(const a of arcs[i]){
        const b=e+a.act.E;if(b>B)continue;
        assert(b>e);
        const target=b*M+a.s*N+a.p;
        if(j+a.act.J<dist[target])dist[target]=j+a.act.J;
      }
    }
    best.push(Math.min(best[e-1]??Infinity,dist[e*M+map.goal]));
  }
  return best;
}
// Independently propagate unconstrained prices over the reverse graph.
// Every stored heuristic value must be no larger than its true distance.
function checkBounds(task){
  const {N,map,arcs,tables}=task,prev=arcs.map(()=>[]);
  for(let i=0;i<arcs.length;i++)for(const a of arcs[i])prev[a.s*N+a.p].push([i,a.act]);
  let checked=0;
  for(const m of ['J','E']){
    const d=new Float64Array(arcs.length).fill(Infinity),q=[map.goal];
    if(!task.valid)continue;
    d[map.goal]=0;
    for(const k of q)for(const [i,act] of prev[k]){
      const v=d[k]+act[m];
      if(v<d[i]){d[i]=v;q.push(i)}
    }
    d.forEach((x,i)=>{
      if(Number.isFinite(x)){
        const h=tables[m][Math.floor(i/N)][i%N];assert(h>=0&&h<=x);checked++;
      }
    });
  }
  return checked;
}
// Quarter turns about the vertical line through the middle module.
function quarter([x,y,z],turns){
  for(let i=0;i<turns;i++)[x,y]=[-y,x];
  return [x+0,y+0,z];
}
// All cells that the squares of a body touch while it turns by 90 degrees, one half degree at a
// time. Two squares miss each other if and only if an edge direction of one of them separates them.
const turned=new Map();
function swept(body,sign){
  const key=body.join('/')+sign;
  if(turned.has(key))return turned.get(key);
  const cells=new Map();
  for(let k=0;k<=180;k++){
    const a=sign*k*Math.PI/360,c=Math.cos(a),s=Math.sin(a),r=(1+Math.abs(c)+Math.abs(s))/2-1e-9;
    for(const [x,y,z] of body){
      const u=c*x-s*y,v=s*x+c*y;
      for(let i=Math.floor(u-1);i<=u+2;i++)for(let j=Math.floor(v-1);j<=v+2;j++){
        const p=i-u,q=j-v;
        if([p,q,c*p+s*q,c*q-s*p].every(d=>Math.abs(d)<r))cells.set(String([i,j,z]),[i,j,z]);
      }
    }
  }
  turned.set(key,[...cells.values()]);
  return turned.get(key);
}
// Reconstruct the path in coordinates, checking each docked footprint,
// sweep, intermediate redocking position and the complete action invoice.
// The rules name what the planner had to respect besides the map: a jammed
// left pod, doubled transfer energy, support at rest, loads or skids.
function replay(task,result,budget,rules={}){
  const {map,m}=task,{W,H,D,walls}=map;
  const pos=p=>[p%W,Math.floor(p/W)%H,Math.floor(p/(W*H))];
  const plus=(p,v)=>pos(p).map((x,i)=>x+v[i]);
  const minus=(a,b)=>a.map((x,i)=>x-b[i]);
  const norm=v=>v.reduce((s,x)=>s+Math.abs(x),0);
  const neighbors=v=>m.axial?Math.max(Math.abs(v[0]),Math.abs(v[1]),Math.abs(v[0]+v[1]))===1&&v[2]===0:norm(v)===1;
  function clear([x,y,z]){
    assert(x>=0&&x<W&&y>=0&&y<H&&z>=0&&z<D&&walls[x+W*(y+H*z)]===0);
  }
  function connected(body){
    const reach=new Set([0]);
    for(const i of reach)body.forEach((v,j)=>{if(neighbors(minus(v,body[i])))reach.add(j)});
    assert.equal(reach.size,body.length);
  }
  // Derive terrain independently from the occupancy array, including
  // overhangs. Never use the planner's cached stance or height values.
  function foundation([x,y]){
    let h=0;for(;h<D&&walls[x+W*(y+h*H)]===1;h++);
    return h
  }
  function contacts(p,body){
    const pads=body.filter(v=>!v[2]).map(v=>foundation(plus(p,v)));
    assert.equal(Math.max(...pads),pos(p)[2]);
    assert(Math.min(...pads)>=pos(p)[2]-1);
    return pads
  }
  function pose(p,s){
    const body=m.modes[s].body;
    if(m.spine)assert.equal(pos(p)[2],0);
    assert.equal(new Set(body.map(String)).size,body.length);
    for(const v of body)clear(plus(p,v));connected(body);
    if(m.space)contacts(p,body)
  }
  let p=map.start,s=0,e=0,t=0,d=0;
  pose(p,s);
  const heading=m.spine&&m.modes[0].heading!==undefined;
  if(rules.stable||rules.dynamic||rules.skidLoads)resting(m,s,rules);
  for(const next of result.plan){
    const a=next.act,u=m.modes[s],v=m.modes[next.s];
    pose(next.p,next.s);
    let price;
    if(a.D){
      const diff=minus(pos(next.p),pos(p));assert(s===next.s);
      if(m.space){
        assert.equal(Math.abs(diff[0])+Math.abs(diff[1]),1);
        assert(Math.abs(diff[2])<=1);
        assert.equal(a.dz||0,diff[2]);
        const peak=Math.max(pos(p)[2],pos(next.p)[2]);
        for(const anchor of [p,next.p]){
          assert(contacts(anchor,u.body).every(h=>peak-h<=1));
          for(const q of u.body){
            const [x,y]=plus(anchor,q);clear([x,y,peak+q[2]])
          }
        }
      }else assert(neighbors(diff));
      if(m.key==='track')assert(diff[(s>>1)%2]!==0);
      if(heading){
        // Wheels roll along the rail only.
        const rail=minus(u.body[2],u.body[1]);assert(diff[0]*rail[1]===diff[1]*rail[0]);
      }
      if(m.axial)for(const off of u.body)for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
        const w=[x,y,0];if(neighbors(w)&&neighbors(minus(w,diff)))
          clear(plus(p,w.map((c,i)=>c+off[i])));
      }
      d++;price=(a.speed||a.name)==='sprint'?[3,1]:[1,3];
      if(diff[2]){price[0]+=diff[2]>0?2:1;price[1]+=2}
    }else{
      assert.equal(p,next.p);
      assert(u.actions.some(z=>z.to===next.s&&a.name===z.name));
      for(const q of a.sweep)clear(plus(p,q));
      if(m.spine&&a.kind==='turn'){
        assert(heading);
        const turns=[1,3].filter(h=>String(v.body)===String(u.body.map(q=>quarter(q,h))));
        assert.equal(turns.length,1);
        assert.equal(v.heading,(u.heading+turns[0])%4);
        for(const q of swept(u.body,turns[0]===1?1:-1))clear(plus(p,q));
        price=[2,2];
      }else if(m.spine){
        const movers=u.body.flatMap((q,k)=>norm(minus(q,v.body[k]))?[k]:[]);
        const pair=m.key==='cradle';
        assert.deepEqual(movers,pair?[3,4]:[a.pod]);
        if(rules.jam)assert.deepEqual(movers,[4]);
        const checks=[];
        for(const k of movers){
          assert(k===3||k===4);
          const from=u.body[k],to=v.body[k],delta=minus(to,from);
          if(norm(delta)===1){
            // The slide of Compass runs along the rail, whatever its heading.
            const rail=minus(u.body[2],u.body[1]);
            assert.equal(m.key,'compass');
            assert(delta[2]===0&&delta[0]*rail[1]===delta[1]*rail[0]);
            price=[1,2]
          }else{
            assert.equal(norm(delta),2);
            const pivot=u.body[k-2];
            assert(neighbors(minus(from,pivot))&&neighbors(minus(to,pivot)));
            const via=delta.map((_,i)=>from[i]+to[i]-pivot[i]);
            clear(plus(p,via));checks.push(via);
            assert(![...u.body,...v.body].map(String).includes(String(via)));
            price=pair?[4,3]:delta[2]>0?[3,4]:[2,3]
          }
        }
        assert.deepEqual(checks,a.sweep);
        if(rules.pricey)price[0]*=2;
      }else if(a.kind==='turn'){
        for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)
          if(!m.axial||Math.abs(x+y)<=2)clear(plus(p,[x,y,0]));
        price=[2,2];
      }else if(a.kind==='dock'){
        const core=u.body.slice(0,-1);
        connected(core);assert.deepEqual(a.path[0],u.body.at(-1));assert.deepEqual(a.path.at(-1),v.body.at(-1));
        a.path.forEach((q,i)=>{
          clear(plus(p,q));assert(!core.map(String).includes(String(q)));
          assert(q[0]>=-2&&q[0]<=4&&Math.abs(q[1])<=2);
          if(i)assert.equal(norm(minus(q,a.path[i-1])),1);
        });
        price=[a.path.length+1,a.path.length+1];
      }else if(m.key==='cube'){
        const from=u.body[2],to=v.body[2],core=u.body.slice(0,2);
        assert(core.every(q=>foundation(plus(p,q))===pos(p)[2]));
        connected(core);
        if(norm(minus(from,to))===1){assert(!a.sweep.length);price=[1,2]}
        else{
          const pivot=core.find(q=>neighbors(minus(q,from))&&neighbors(minus(q,to)));
          assert(pivot);
          const outer=from.map((x,i)=>x+to[i]-pivot[i]);
          assert.deepEqual(a.sweep,[outer]);clear(plus(p,outer));price=[2,3];
        }
      }else if(m.axial){
        for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)if(Math.abs(x+y)<=2)clear(plus(p,[x,y,0]));
        price=[2,3];
      }else price=m.key==='hinge'?[2,4]:[4,8];
    }
    assert.deepEqual([a.E,a.T],price);
    if(rules.stable||rules.dynamic||rules.skidLoads)
      loaded(m,s,next.s,a,minus(pos(next.p),pos(p)),rules,q=>foundation(plus(p,q)),q=>foundation(plus(next.p,q)),pos(p)[2],pos(next.p)[2]);
    e+=price[0];t+=price[1];assert(e<=budget);
    p=next.p;s=next.s;
  }
  assert.equal(p,map.goal);assert.equal(s,0);
  assert.deepEqual([result.E,result.T,result.J,result.D],[e,t,e+2*t,d]);
}

// ---- Loads -------------------------------------------------------------------------------------
// One weight unit is a core module, one length unit a pitch. The numbers below repeat the rule
// sheet of the page, not the planner: what an arm may carry and what a middle with two arms may.
const arms={light:[1.4,1.8],heavy:[3,5]};
const pull={cruise:r=>r.acceleration,sprint:r=>r.sprintAcceleration??2*r.acceleration};
const pads=(body,moving,pad)=>body.flatMap(([x,y,z],k)=>z||moving.includes(k)?[]:
  [[x-pad,y-pad],[x+pad,y-pad],[x+pad,y+pad],[x-pad,y+pad]]);
// Strictly inside the hull of the points: no line through two of them has all points on one side
// and p on it or beyond.
function inside([x,y],points){
  let lines=0;
  for(const [a,b] of points)for(const [c,d] of points){
    const l=Math.hypot(c-a,d-b);if(l<1e-9)continue;
    const side=(u,v)=>((c-a)*(v-b)-(d-b)*(u-a))/l;
    if(points.some(([u,v])=>side(u,v)<-1e-9))continue;
    lines++;if(!(side(x,y)>1e-9))return false;
  }
  return lines>0;
}
// Newton's laws for one instant. The planner's friction() is asked for the forces of the pads as a
// witness. Whether they obey the grip and hold the robot in all six directions is decided here.
function instant(body,moving,acceleration,spin,rules,friction){
  const {pad=.35,massRatio=1}=rules,feet=pads(body,moving,pad);
  const need=[0,0,0,0,0,0];
  body.forEach(([x,y,z],k)=>{
    const mass=k<3?1:massRatio,[a,b,c]=acceleration[k],f=[mass*a,mass*b,mass*(1+c)],h=z+.5;
    const all=[...f,y*f[2]-h*f[1],h*f[0]-x*f[2],x*f[1]-y*f[0]+mass*spin/6];
    all.forEach((v,i)=>need[i]+=v);
  });
  const [fx,fy,fz,mx,my,mz]=need;
  assert(fz>0,'The robot leaves the floor');
  const center=[-my/fz,mx/fz];
  assert(inside(center,feet),'The robot tips over');
  if(!friction)return;
  const {loads,push}=friction(feet,center,fz,[fx,fy],mz-center[0]*fy+center[1]*fx);
  const got=[0,0,0,0,0,0];
  feet.forEach(([x,y],k)=>{
    const n=loads[k],[u,v]=push[k];
    assert(n>=0&&Math.hypot(u,v)<=(rules.grip+1e-6)*n+1e-9,'A pad slips');
    [u,v,n,y*n,-x*n,x*v-y*u].forEach((w,i)=>got[i]+=w);
  });
  got.forEach((v,i)=>assert(Math.abs(v-need[i])<1e-6*(1+Math.abs(need[i])),'The pads do not hold the robot'));
}
/** Forces in the guides, each about the rail tip that carries it, and what is left for the middle. */
function guides(body,moving,acceleration,spin,rules){
  const [most,bend]=arms[rules.rating],middle=[0,0,0];
  for(const k of [3,4]){
    const [x,y,z]=body[k],rests=!moving.includes(k);
    if(rests&&z===0)continue;
    const mass=rules.massRatio??1,[a,b,c]=acceleration[k],[i,j]=body[k-2];
    // A pod on top of a resting tip stands on it. Only its sideways push is left for the guide.
    const f=[mass*a,mass*b,rests&&x===i&&y===j?0:mass*(1+c)],r=[x-i,y-j,z],own=mass*spin/6;
    const m=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]+own];
    assert(Math.hypot(...f)<=most+1e-6,'A guide carries too much');
    assert(Math.hypot(...m)<=bend+1e-6,'A guide bends too much');
    middle[0]+=m[0];middle[1]+=m[1];middle[2]+=x*f[1]-y*f[0]+own;
  }
  assert(Math.hypot(...middle)<=(rules.hubMoment??2*bend)+1e-6,'The middle bends too much');
}
function resting(m,s,rules){
  const body=m.modes[s].body;
  instant(body,[],body.map(()=>[0,0,0]),0,rules);
}
/** One action, sampled along every leg, with the start and the brake of each. */
function loaded(m,s,to,a,shift,rules,before,after,low,high){
  const u=m.modes[s].body,v=m.modes[to].body;
  const still=u.map(()=>[0,0,0]);
  const {friction}=require('../src/loads.mjs');
  const check=(body,moving,acceleration,spin=0)=>{
    instant(body,moving,acceleration,spin,rules,friction);
    if(m.spine)guides(body,moving,acceleration,spin,rules);
  };
  if(a.D){
    if(m.space){
      if(!rules.skidLoads)return;
      // The lowest foot under either footprint sets the lever. While the robot starts to sink,
      // its weight on the floor is smaller by the same fraction.
      const feet=u.filter(q=>!q[2]),floor=Math.min(...feet.map(before),...feet.map(after));
      const pullNow=pull[a.speed||a.name](rules),rise=Math.max(low,high)-floor;
      for(const sign of [-1,1])for(const fall of low===high?[0]:[-1,1]){
        const w=1+fall*pullNow,f=sign*pullNow;assert(w>0);
        assert(pullNow/w<=rules.grip+1e-6,'A skid slips');
        const mid=[0,1].map(i=>u.reduce((n,q)=>n+q[i],0)/u.length),
          height=u.reduce((n,q)=>n+q[2]+.5,0)/u.length+rise;
        assert(inside(mid.map((c,i)=>c-f*shift[i]*height/w),pads(u,[],rules.pad??.35)),'The robot tips over a step');
      }
      return;
    }
    if(!rules.dynamic)return;
    for(const sign of [-1,1])check(u,[],u.map(()=>shift.map(d=>sign*pull[a.name](rules)*d)));
    return;
  }
  if(a.kind==='turn'){
    if(!rules.dynamic)return;
    const g=rules.acceleration;
    for(const sign of [-1,1])check(u,[],u.map(([x,y])=>
      [-sign*g*y-g*Math.PI/2*x,sign*g*x-g*Math.PI/2*y,0]),sign*g);
    return;
  }
  // Every moving module goes from u over its corner to v, at most one corner per module.
  const moving=u.flatMap((q,k)=>String(q)===String(v[k])?[]:[k]),path=[u];
  if(a.sweep.length)path.push(u.map((q,k)=>moving.includes(k)?a.sweep[moving.indexOf(k)]:q));
  path.push(v);
  const weigh=m.spine?rules.dynamic:rules.skidLoads;
  for(let j=1;j<path.length;j++){
    const leg=path[j].map((q,k)=>q.map((c,i)=>c-path[j-1][k][i]));
    for(let t=0;t<=1;t+=1/16){
      const body=path[j-1].map((q,k)=>q.map((c,i)=>c+t*leg[k][i]));
      if(rules.stable)instant(body,moving,still,0,rules);
      // The planner looks at both ends of a leg. In between the needed grip is at most 1 % higher.
      if(weigh)for(const sign of [-1,1])
        instant(body,moving,leg.map(d=>d.map(c=>sign*rules.acceleration*c)),0,{...rules,grip:1.01*rules.grip},friction);
      if(weigh&&m.spine)for(const sign of [-1,1])
        guides(body,moving,leg.map(d=>d.map(c=>sign*rules.acceleration*c)),0,rules);
    }
  }
}
module.exports={oracle,checkBounds,replay,swept,instant,guides};
