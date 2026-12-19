'use strict';
const F=(()=>{const module={exports:{}},require=()=>Lab;
/*FAMILIES*/
return module.exports})();

for(const [k,v] of Object.entries(F.names))$('model').add(new Option(v,k));
for(let i=0;i<6;i++)$('seed').add(new Option('Seed '+i,i));
for(let i=0;i<5;i++)$('layer').add(new Option('Layer '+i,i));
const rules={
 hinge:'A two-square center carries two wings. Each wing swings through 180° around its own corner. A wider patch of floor has to be clear before it can turn.',
 track:'Three pods move forward and backward along their current heading. They can turn in place with clearance and fold from a wide stance into a single line. The white chevron indicates heading.',
 hex:'One pod moves on an ideal radial guide. The whole assembly can turn in 60° steps. A drive reserves the two flanking hexagons for every translated tile.',
 dock:'Three fixed units form a connected bar. The fourth can temporarily release, drive around the bar within a local bay and redock. Its actual route determines the transfer price.',
 cube:'The base follows the highest terrain under its bottom cubes. Telescoping skids reach one layer down. To step up, it lifts before crossing. Once the rear clears the edge it lowers to the floor. Transfers require both fixed cubes to sit flush. Use Raised crossing to see the skids in action.'
};
const stepMap=new Option('Raised crossing','step');
$('scenario').add(stepMap);

let task,r,frames,i=0,timer=0,b,minimum,alt,fraction=0,revision=0;
function stop(){
  cancelAnimationFrame(timer);timer=0;
  $('play').innerHTML=icon('play');$('play').ariaLabel='Play'
}
function stopAction(){stop()}
function load(m){
  const key=$('model').value;
  stepMap.hidden=stepMap.disabled=key!=='cube';
  if(stepMap.disabled&&$('scenario').value==='step')$('scenario').value='slot';
  const kind=$('scenario').value;
  $('seed').disabled=kind==='open'||kind==='sealed';
  const map=m||F.world(key,kind,$('seed').disabled?0:+$('seed').value);
  F.settleHome(map);task=F.compile(map);
  $('layer').hidden=!task.m.space;$('layer').value='';
  $('title').textContent=task.m.name;$('rule').textContent=rules[key];
  $('tryIt').textContent=key==='cube'?'Try Raised crossing. Seed 0 has a single ledge. Seed 5 has a six-cell platform. The gold skids extend to the lower surface.':'Steering stays available. Try the hexagonal pods with budgets of 18 and 20.';
  revision++;solve()
}
function solve(){
  stop();b=+$('budget').value;$('cap').value=b;fill($('budget'));stage.dismiss();
  const fixed=$('locked').checked;
  r=F.solve(task,b,{fixed});alt=F.solve(task,b,{fixed:!fixed});
  frames=[{p:task.map.start,s:0},...r.plan];revision++;
  $('status').className=r.ok?'':'fail';$('status').textContent=r.ok?'Route found':'Incomplete';
  $('step').max=frames.length-1;ticks(frames);
  const n=r.plan.filter(x=>!x.act.D&&x.act.kind!=='turn').length;
  $('scores').innerHTML=['Score','Energy','Time','Drive cells','Changes'].map((v,j)=>'<div><span>'+v+'</span><b>'+(r.ok?[r.J,r.E,r.T,r.D,n][j]:'—')+'</b></div>').join('');
  $('info').textContent=(fixed?'Adaptive':'Locked')+' comparison · '+(alt.ok?'score '+alt.J:'no route')+'. Current search expanded '+r.expanded+' labels.';
  if(!r.ok){
    let lo=b+1,hi=41;
    while(lo<hi){const mid=(lo+hi)>>1;if(F.solve(task,mid,{fixed}).ok)hi=mid;else lo=mid+1}
    minimum=lo;
  }
  $('summary').textContent=r.expanded+' expansions · '+n+' shape changes';
  $('events').replaceChildren();
  for(const [j,f] of frames.entries()){
    const btn=document.createElement('button');
    btn.innerHTML='<b>Act '+j+'</b>'+(j?f.act.name:'Start')+' · '+task.m.modes[f.s].label;
    btn.onclick=()=>{stop();show(j);$('grid').scrollIntoView({block:'nearest'})};$('events').append(btn)
  }
  $('size').textContent=task.m.modes[0].body.length+' modules';
  show(0)
}
function cell(x,y,fill,stroke,hex=false,size=.95){
  const attr='fill="'+fill+'" stroke="'+stroke+'" stroke-width=".045"';
  if(hex)return '<polygon points="'+Array.from({length:6},(_,i)=>{
    const a=(i+.5)*Math.PI/3;return (x+size*Math.cos(a)/Math.sqrt(3))+','+(y+size*Math.sin(a)/Math.sqrt(3))
  }).join(' ')+'" '+attr+'/>';
  return '<rect x="'+(x-size/2)+'" y="'+(y-size/2)+'" width="'+size+'" height="'+size+'" rx=".105" '+attr+'/>';
}

const add=(a,b)=>a.map((x,k)=>x+b[k]),lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
function show(j){
  i=Math.max(0,Math.min(j,frames.length-1));fraction=0;
  const f=frames[i],next=frames[i+1],{map,m,g}=task,{W,H,D}=map,mode=m.modes[f.s],at=g.coords[f.p];
  position(i,frames.length-1);
  $('plane').textContent=m.space?'z = '+(layer()??at[2]):m.axial?'Axial grid':'Square grid';
  const project=([x,y])=>m.axial?[x+y*.5,y*.8660254]:[x,y];
  $('section').style.display=m.space?'block':'none';
  if(m.space){
    let s='';
    for(let y=0;y<H;y++)for(let k=0;k<D;k++){
      const block=map.walls[9+W*(y+H*k)];s+=cell(y,4-k,block?'#526c7d':'#e5eaee','white')
    }
    for(const q of mode.body)s+=cell(at[1]+q[1],4-at[2]-q[2],'#ff6422','white');
    $('section').setAttribute('viewBox','-1 -1 14 6');$('section').innerHTML=s;
  }
  $('shape').setAttribute('viewBox','-2.6 -2.3 7.4 5');
  $('shape').innerHTML=mode.body.map(v=>{
    const [x,y]=project(v);return cell(x+.38*v[2],y-.55*v[2],v[2]?'#d98444':'#384457','#e5f4ef',m.axial,.89)
  }).join('');
  $('form').textContent=mode.label+' · '+mode.body.length+' modules';
  $('state').className=r.ok?'':'warn';
  $('state').textContent=!task.valid?'Invalid start or goal':!r.ok?'No feasible route at this budget':next?'Next · '+next.act.name:'Goal reached in the starting shape';
  $('why').textContent=!r.ok?(minimum===41?'No route within the 0–40 range. Try another layout or unlock the shape.':'First feasible budget is '+minimum+'.'):
    next?'This action uses '+next.act.E+' energy and '+next.act.T+' time units. Anchor ('+at.join(', ')+').':'Completed '+i+' actions, including '+r.plan.filter(x=>!x.act.D&&x.act.kind!=='turn').length+' internal changes.';

  $('change').disabled=!frames.slice(i+2).some(t=>!t.act.D&&t.act.kind!=='turn');
  $('activity').textContent=$('state').textContent+' · '+$('why').textContent;
  if(!task.valid)$('why').textContent=m.space?'Move the anchors to clear terrain with a height difference of at most one cell.':'Start or goal overlaps a wall or grid edge.';
  notice(r.ok?'':$('why').textContent);
  redraw()
}
function layer(){
  if(!task.m.space||!$('layer').value)return null;
  return $('layer').value==='follow'?task.g.coords[frames[i].p][2]:+$('layer').value
}
// Interpolate in the local coordinates of each mechanical witness.
function samplePose(m,f,next,t){
  const mode=m.modes[f.s],a=next?.act,to=next&&m.modes[next.s],PI=Math.PI;
  function turn([x,y,z],ang){return [x*Math.cos(ang)-y*Math.sin(ang),x*Math.sin(ang)+y*Math.cos(ang),z]}
  function path(pts){
    const s=Math.max(0,Math.min(1,t))*(pts.length-1);
    const j=Math.min(pts.length-2,Math.floor(s));
    return lerp(pts[j],pts[j+1],s-j)
  }
  return mode.body.map((v,id)=>{
    let angle=m.key==='track'?(f.s>>1)*PI/2:0,at=v;
    if(m.key==='hinge'&&id>=2&&v[1]===0)angle=PI;
    const moving=!!a&&!a.D&&String(v)!==String(to.body[id]);
    if(a?.kind==='turn'){
      const delta=parseInt(a.name.slice(4))*PI*t/180;
      angle+=delta;
      if(m.axial){
        const [x,y]=turn([v[0]+v[1]*.5,v[1]*Math.sqrt(.75),0],delta);
        at=[x-y/Math.sqrt(3),y/Math.sqrt(.75),0]
      }else at=turn(v,delta)
    }else if(moving){
      const end=to.body[id];
      if(m.key==='dock')at=path(a.path);
      else if(m.key==='cube')at=path([v,...a.sweep,end]);
      else if(m.axial){
        const r=1+.30*Math.min(1,t*4,(1-t)*4);
        const theta=(Math.floor(f.s/3)+2-f.s%3+(f.s-next.s)*Math.max(0,Math.min(1,2*t-.5)))*PI/3;
        at=[r*(Math.cos(theta)-Math.sin(theta)/Math.sqrt(3)),r*Math.sin(theta)/Math.sqrt(.75),0]
      }else{
        const pivot=lerp(v,end,.5),delta=(m.key==='track'?(f.s%2?-1:1):(id===2?1:-1)*(v[1]?1:-1))*PI*t;
        at=add(pivot,turn(v.map((x,j)=>x-pivot[j]),delta));angle+=delta
      }
    }
    return {id,at,moving:moving&&a.kind!=='turn',angle}
  })
}
// A one-pitch climb has two phases. Interpolating all three coordinates
// together would cut through the riser and violate the swept-volume check.
function stridePoint(a,b,t){
  if(a[2]===b[2])return lerp(a,b,t);
  const peak=Math.max(a[2],b[2]),c=(b[2]>a[2]?a:b).slice();c[2]=peak;
  return t<.5?lerp(a,c,2*t):lerp(c,b,2*t-1)
}
// Split each sliding skid at terrain boundaries. Each contact patch reaches
// exactly the grounded column below it throughout the horizontal stroke.
function skids(parts,base,ground,W){
  const out=[];
  for(const {at:[x,y,z],moving} of parts){
    if(moving||Math.abs(z-base)>1e-7)continue;
    for(let u=Math.floor(x);u<=Math.ceil(x);u++)for(let v=Math.floor(y);v<=Math.ceil(y);v++){
      const w=1-Math.abs(x-u),d=1-Math.abs(y-v),bottom=ground[u+W*v];
      if(w>1e-6&&d>1e-6&&z>bottom+1e-6)out.push({x:(u+x)/2,y:(v+y)/2,w,d,bottom,top:z})
    }
  }
  return out
}
function redraw(){
  const {map,m,g}=task,f=frames[i],next=frames[i+1],a=next?.act,at=g.coords[f.p];
  const shift=a?.D?m.modes[f.s].shifts.find(x=>g.offset(f.p,x.d)===next.p):null;
  const sweep=(shift?.sweep||a?.path||a?.sweep||[]).map(v=>add(at,v));
  const home=p=>m.modes[0].body.map(v=>add(g.coords[p],v));
  const anchor=a?.D?stridePoint(at,g.coords[next.p],fraction):at;
  const parts=m.space&&!task.poses[f.s][f.p]?[]:samplePose(m,f,next,fraction).map(p=>({...p,at:add(anchor,p.at)}));
  const pads=m.space?skids(parts,anchor[2],task.ground,map.W):[];
  // The guide remains attached to the common edge during the two legs
  // of a corner transfer, even at the outer voxel.
  const tether=m.space&&a?.name==='Round edge'&&parts.length?
    add(anchor,lerp(m.modes[f.s].body[2],m.modes[next.s].body[2],.5)):null;
  if(m.space)$('plane').textContent=layer()===null?'Base z = '+Number(anchor[2].toFixed(2)):'Layer '+layer();
  dimensions(map);
  stage.update({map,parts,pads,tether,ground:task.ground,key:m.key,index:i,end:r.ok&&!next,start:home(map.start),goal:home(map.goal),sweep,
    history:frames.slice(0,i+1).map(t=>t.p),route:frames.slice(i).map(t=>t.p),level:layer(),reveal:true,
    terrain:[revision,layer()].join('/'),overlay:[revision,i,layer(),$('route').checked].join('/')})
}

function editMap(k,p,phase){
  const m=task.map;
  if(phase==='commit'){if(p!==undefined){F.settleHome(m);task=F.compile(m);solve()}return}
  if(k==='start'||k==='goal'){m[k]=p;F.settleHome(m)}
  else m.walls[p]=+(k==='wall');
  m.custom=true;revision++;
  frames=[{p:m.start,s:0}];i=0;fraction=0;redraw()
}
for(const k of ['scenario','seed','model'])$(k).onchange=()=>load();
$('reset').onclick=()=>{$('seed').value='0';$('budget').value=40;$('locked').checked=false;load()};
$('locked').onchange=solve;$('budget').oninput=solve;$('layer').onchange=()=>{stop();show(i)};
$('route').onchange=redraw;
$('step').oninput=e=>{stop();show(+e.target.value)};
$('prev').onclick=()=>{stop();show(i-1)};$('next').onclick=()=>{stop();show(i+1)};
$('change').onclick=()=>{stop();const j=frames.findIndex((f,k)=>k>i+1&&!f.act.D&&f.act.kind!=='turn');if(j>0)show(j-1)};
$('play').onclick=()=>{
  if(timer)return stop();if(i===frames.length-1)show(0);
  $('play').innerHTML=icon('pause');$('play').ariaLabel='Pause';
  // The first frame timestamp can predate the click. Use the animation
  // clock for both endpoints, including when resuming a paused transfer.
  let prev=null;
  function tick(now){
    const a=frames[i+1].act;
    const elapsed=prev===null?0:Math.max(0,Math.min(160,now-prev));
    prev=now;
    const duration=a.dz?(a.speed==='sprint'?850:1150):a.D?(a.T===1?300:510):Math.max(720,a.T*210);
    fraction+=elapsed*+$('speed').value/duration;
    if(fraction>=1){show(i+1);if(i===frames.length-1)return stop()}
    else redraw();
    timer=requestAnimationFrame(tick)
  }
  timer=requestAnimationFrame(tick)
};
$('export').onclick=()=>{
  const a=document.createElement('a');
  const data={version:2,key:task.m.key,kind:task.map.kind,seed:task.map.seed,budget:b,fixed:$('locked').checked,result:r,
    map:{...task.map,walls:Array.from(task.map.walls)}};
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='atlas-'+data.key+'-'+data.kind+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
};
$('load').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    if(f.size>16000000)throw Error('File exceeds 16 MB.');
    const d=JSON.parse(await f.text()),m=F.world(d.key,d.kind,d.seed);
    if(!Number.isInteger(d.budget)||d.budget<0||d.budget>40||typeof d.fixed!=='boolean')throw Error('Use a Robot Atlas mission.');
    const legacy=d.key==='cube'&&d.version!==2;
    if(d.map&&!(legacy&&!d.map.custom)){
      const {start,goal,walls}=d.map;
      if(!Array.isArray(walls))throw Error('Invalid walls');
      F.grid({...m,start,goal,walls});
      Object.assign(m,{start,goal,walls:Uint8Array.from(walls),custom:!!d.map.custom})
    }
    $('model').value=d.key;$('scenario').value=d.kind;$('seed').value=d.seed;$('locked').checked=d.fixed;$('budget').value=d.budget;load(m)
    if(legacy&&task.valid&&r.ok)notice('Legacy cube mission replanned with grounded anchors. Press Play to inspect.');
  }catch(err){notice('Import failed. '+err.message)}
  e.target.value=''
};
$('guide').onclick=()=>dialog('Robot Atlas',controls+'<p><b>Mechanism.</b> '+rules[task.m.key]+'</p><p>Lock internal shape to forbid folding or redocking. Compare modes on the same map and energy allowance. The color gold marks reserved cells. The continuous motion depicts the discrete model and does not predict real actuator dynamics.</p>');
$('compare').onclick=()=>{
  stop();
  dialog('Compare shape modes','<p>Same map and allowance of '+b+' energy units. Select a mode to replay it.</p><table><thead><tr><th>Mode</th><th>Outcome</th><th>Score</th><th>Energy</th><th>Time</th><th>Expanded</th></tr></thead><tbody id="rows"></tbody></table>');
  for(const fixed of [false,true]){
    const x=fixed===$('locked').checked?r:alt,tr=$('rows').insertRow(),btn=document.createElement('button');
    btn.className='link';btn.textContent=fixed?'Locked':'Adaptive';
    btn.onclick=()=>{$('modal').close();$('locked').checked=fixed;solve()};tr.insertCell().append(btn);
    for(const v of [x.ok?'Solved':'No route',...(x.ok?[x.J,x.E,x.T]:['—','—','—']),x.expanded])tr.insertCell().textContent=v
  }
};
load()
