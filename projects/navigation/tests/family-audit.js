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
// Reconstruct the path in coordinates, checking each docked footprint,
// sweep, intermediate redocking position and the complete action invoice.
function replay(task,result,budget){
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
      if(m.spine){
        const movers=u.body.flatMap((q,k)=>norm(minus(q,v.body[k]))?[k]:[]);
        const pair=m.key==='cradle';
        assert.deepEqual(movers,pair?[3,4]:[a.pod]);
        const checks=[];
        for(const k of movers){
          assert(k===3||k===4);
          const from=u.body[k],to=v.body[k],delta=minus(to,from);
          if(norm(delta)===1){
            assert.equal(m.key,'compass');assert.equal(Math.abs(delta[0]),1);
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
    e+=price[0];t+=price[1];assert(e<=budget);
    p=next.p;s=next.s;
  }
  assert.equal(p,map.goal);assert.equal(s,0);
  assert.deepEqual([result.E,result.T,result.J,result.D],[e,t,e+2*t,d]);
}
module.exports={oracle,checkBounds,replay};
