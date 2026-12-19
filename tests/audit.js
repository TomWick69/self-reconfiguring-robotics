/* Replay checker. Uses coordinate pairs and explicit contacts, independent of
 * the grid stride, placement cache, perimeter generator and planner search. */
'use strict';
const assert=require('node:assert/strict'),L=require('../src/engine');
const near=([x,y],[a,b])=>Math.abs(x-a)+Math.abs(y-b)===1;
const same=([x,y],[a,b])=>x===a&&y===b;
const has=(body,p)=>body.some(q=>same(q,p));
function linked(body){
  const reached=new Set([0]);
  for(const i of reached)body.forEach((q,j)=>{if(near(q,body[i]))reached.add(j)});
  return reached.size===body.length;
}
function audit(map,run){
  const o=run.options,lib=L.catalog(o.n,o.library),p=L.profiles[o.profile],{W,H}=map;
  const asPair=v=>[v%W,Math.floor(v/W)];
  function body(f){
    const [x,y]=asPair(f.p);
    return lib.shapes[f.s].rows.flatMap((w,j)=>Array.from({length:w},(_,i)=>[x+i,y+j]));
  }
  let last,prior,energy=0,time=0,risk=0,drives=0,moves=0,contacts=0,checked=0;
  for(const f of run.frames){
    const b=body(f),[x,y]=asPair(f.p),a=f.act;
    const abs=v=>{const [dx,dy]=L.xy(v);return [x+dx,y+dy]};
    function free([i,j],gate=f.gate){
      assert(i>=0&&i<W&&j>=0&&j<H);
      assert(!map.walls[i+W*j]&&!(gate&&map.door.includes(i+W*j)));
    }
    assert(b.length===o.n&&new Set(b.map(String)).size===o.n&&linked(b));
    b.forEach(q=>free(q));
    if(f.lock!==null)assert(has(b,abs(f.lock)));
    if(a?.D){
      assert(last.s===f.s&&near(asPair(last.p),asPair(f.p)));
      drives++;energy+=p.drive*o.n+(last.lock===null?0:20);time+=p.time;
      risk+=Number(b.some((q,i)=>!linked(b.filter((_,j)=>i!==j))));
    }else if(a){
      assert(f.p===last.p&&a.fromCell!==last.lock);
      let cur=abs(a.fromCell);
      const core=prior.filter(q=>!same(q,cur));
      assert(core.length===o.n-1&&linked(core));
      let attach=0,detach=0,steps=0,turns=0;
      for(const t of a.trace){
        const u=abs(t.from),v=abs(t.to),s=abs(t.support);
        assert(same(u,cur)&&has(core,s)&&near(u,s)&&!has(core,v));
        free(v,last.gate);
        if(t.via===null){
          assert(near(u,v)&&has(core,[s[0]+v[0]-u[0],s[1]+v[1]-u[1]]));
          steps++;
        }else{
          const m=abs(t.via);
          assert(near(u,m)&&near(m,v)&&near(s,v)&&!same(u,v)&&!has(core,m));
          free(m,last.gate);steps+=2;turns++;
        }
        for(const z of core){if(near(u,z)&&!near(v,z))detach++;if(near(v,z)&&!near(u,z))attach++}
        cur=v;checked++;
      }
      assert(has(b,cur)&&core.every(q=>has(b,q))&&!has(core,cur));
      assert(a.steps===steps&&a.attach===attach&&a.detach===detach&&a.turns===turns);
      energy+=steps*p.step+attach*p.attach+detach*p.detach;
      time+=35*steps+15*(attach+detach);risk+=turns;contacts+=attach+detach;moves++;
    }else assert(f.p===map.start);
    const [wd,we,wt,wr]=o.weights;
    assert(f.E===energy&&f.T===time&&f.D===drives&&f.R===risk);
    assert(f.J===100*wd*drives+we*energy+wt*time+100*wr*risk);
    assert(energy<=Math.round(o.battery*100));
    last=f;prior=b;
  }
  assert.equal(run.ok,last.p===map.goal&&last.s===lib.home);
  assert.equal(run.metrics.transfers,moves);
  assert.equal(run.metrics.attach+run.metrics.detach,contacts);
  return {checked,frames:run.frames.length};
}
module.exports=audit;

