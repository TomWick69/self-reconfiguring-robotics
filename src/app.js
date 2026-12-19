'use strict';
const $=id=>document.getElementById(id),L=Lab,ctx=$('grid').getContext('2d');
const icons={chart:'M3 19h18M5 16V8M12 16V3M19 16v-5',reset:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  cursor:'M4 3l6 17 3-7 7-3z',wall:'M3 5h18v14H3zM3 12h18M12 5v7M8 12v7m8 0v-7',
  erase:'M3 13l10-10 8 8-9 9H9zM8 9l8 7M12 20h10',arrow:'M4 12h16M14 6l6 6-6 6',
  play:'M6 4l13 8-13 8z',pause:'M7 4h3v16H7zM14 4h3v16h-3z',next:'M4 5l11 7-11 7zM19 5v14',
  back:'M20 5L9 12l11 7zM5 5v14',dice:'M3 3h18v18H3zM7 7h1m4 5h1m4 5h1'};
function icon(k){return '<svg viewBox="0 0 24 24" height="17" width="17" fill="'+(['play','pause'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const tips={
 fork:'Keep 12 modules and the rover. In Study mode, set Distance to 1, 5, then 25 to switch between the wide detour, two-row crossing and single file.',
 tunnel:'Watch the last row peel away. Compare the clearance bound with the point bound and check the expansion counts.',
 hidden:'Only nearby cells are known. Turn on Truth to see the walls hidden from the robot. Choose Full map to compare.',
 maze:'Try a six-module robot and then a larger one. The staggered gates force changes in both route and shape.',
 elbow:'The second opening is vertical. Switch to the low-profile library to see how a shape restriction affects feasibility.',
 open:'Click the seed to generate a fresh warehouse layout. Drag a wall across the planned route to force a new search.',
 fault:'After four actions a motor fails. The pink module must ride in its current slot. Try setting Motor loss to 0.',
 door:'At action 7 the two smaller openings close. The planner sees the change immediately with a full map.',
 sealed:'Even single file cannot get through. Use Erase to open one cell across the wall, then run the mission.',
 blank:'Select Wall and drag to draw. Place the start and destination using their upper-left cells. Export to keep this setup.'
};
for(const [id,label] of Object.entries(L.cases))$('scenario').add(new Option(label,id));
for(const [id,x] of Object.entries(L.profiles))$('profile').add(new Option(x.name,id));
const labels=['Distance','Energy','Time','Risk'];
$('weights').innerHTML=labels.map((s,i)=>'<label>'+s+'<input aria-label="'+s+' weight" id="w'+i+'" type="range" min="0" max="'+(i?12:30)+'"><output id="v'+i+'"></output></label>').join('');
const fields=['n','profile','policy','vision','battery','failure','initial','shutter','library','limit'];
let map,o,run,lib,idx=0,frac=0,playing=false,prev=0,mode='view',drag=false,hover=-1,timer,worker,comp;
const unit=v=>(v/100).toFixed(2),number=v=>v.toLocaleString('en-US');
const names={coupled:'Coupled A*',joint:'Clearance A*',point:'Point bound',zero:'Uniform cost',fixed:'Fixed body',greedy:'Greedy',reactive:'Reactive'};
const energyUnit=()=>o.physics?'J':'EU';
let solving=false;
const inputs={mass:'Mass (kg)',pitch:'Pitch (m)',force:'Motor (N)',speed:'Speed (m/s)',grip:'Grip μ',rolling:'Rolling coeff.',accel:'Accel. (m/s²)',efficiency:'Efficiency',idle:'Idle (W)'};
for(const [key,title] of Object.entries(inputs)){
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='number';input.required=true;input.id='si-'+key;input.step='any';
  label.append(title,input);$('parameters').append(label);
  input.onchange=()=>{
    if(!input.reportValidity())return;
    const params={...o.physics,[key]:input.valueAsNumber};
    try{L.dynamics.parameters(o.profile,params)}catch(e){notice(e.message);showPhysics();return}
    o.physics=params;solve()
  }
}
function showPhysics(){
  $('physics').value=o.physics?'si':'study';$('energyUnit').textContent=energyUnit();
  $('tuning').hidden=!o.physics;
  if(o.physics){
    const p=L.dynamics.parameters(o.profile,o.physics);
    for(const k of Object.keys(inputs))$('si-'+k).value=p[k];
  }
}
$('physics').onchange=()=>{o.physics=$('physics').value==='si'?{}:null;showPhysics();solve()};
$('nominal').onclick=()=>{o.physics={};showPhysics();solve()};
const code=$('kernel').textContent+
  '\nonmessage=({data:d})=>{try{const r=Lab.simulate(d.map,d.o);postMessage(d.stats?{metrics:r.metrics,ok:r.ok,reason:r.reason}:r)}catch(e){postMessage({error:e.message})}}';
const workerUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
function showWeights(){
  o.weights.forEach((v,i)=>{$('v'+i).value=v;$('w'+i).max=Math.max(v,i?12:30);$('w'+i).value=v});
  $('objective').textContent='J = '+o.weights.map((v,i)=>v+'DETR'[i]).join(' + ');
}
function populate(){
  for(const k of fields)$(k).value=o[k];
  $('seed').textContent='Seed '+map.seed;
  $('scenario').value=map.kind;$('tip').textContent=map.custom?'This is an imported or edited map. Reset returns to the original preset. Export to save any further changes.':tips[map.kind];
  $('truthLabel').style.display=o.vision?'flex':'none';
  $('advanced').open=!!(o.failure||o.shutter||o.library!=='full');
  showWeights();showPhysics()
}
function preset(k,seed=0){
  o={...L.defaults,policy:'coupled',weights:k==='fork'?[5,4,2,1]:L.defaults.weights.slice()};
  if(k==='hidden')o.vision=3;
  if(k==='fault'||k==='door')o.profile='cargo';
  if(k==='fault')o.failure=4;if(k==='door')o.shutter=7;
  map=L.scenario(k,seed,o.n);$('truth').checked=false;populate();solve()
}
$('scenario').onchange=e=>preset(e.target.value);
$('regen').onclick=()=>{map=L.scenario(map.kind,(map.seed+1)%1000000,o.n);populate();solve()};
$('reset').onclick=()=>preset(map.kind);
function defer(){clearTimeout(timer);timer=setTimeout(solve,140)}
for(const k of fields)$(k).onchange=()=>{
  const e=$(k);if(!e.reportValidity())return;
  o[k]=typeof L.defaults[k]==='number'?Number(e.value):e.value;
  if(k==='profile')showPhysics();
  $('truthLabel').style.display=o.vision?'flex':'none';solve()
};
labels.forEach((_,i)=>$('w'+i).oninput=e=>{o.weights[i]=+e.target.value;showWeights();defer()});
$('defaultWeights').onclick=()=>{o.weights=L.defaults.weights.slice();showWeights();solve()};
$('route').onchange=$('truth').onchange=()=>draw();
$('solve').onclick=()=>solve();
function notice(msg=''){$('notice').textContent=msg;$('notice').hidden=!msg}
function setPlay(v){
  playing=v;prev=0;$('play').innerHTML=icon(v?'pause':'play');$('play').ariaLabel=v?'Pause':'Play';
}
function cancel(){
  clearTimeout(timer);
  if(solving){worker.terminate();worker=null;solving=false}
}
function solve(){
  cancel();setPlay(false);run=null;idx=frac=0;
  $('drivePanel').hidden=true;
  $('status').className='';$('status').textContent='Planning…';$('activity').textContent='';
  $('events').replaceChildren();$('scores').replaceChildren();$('summary').textContent='';
  $('position').textContent='0 / 0';$('timeline').value=0;
  function error(m){$('status').textContent='Check setup';$('status').className='fail';notice(m);draw()}
  try{
    L.validate(map,o);lib=L.catalog(o.n,o.library);$('size').textContent=lib.shapes.length+' shapes';
    draw();notice('Computing mission…');worker??=new Worker(workerUrl);solving=true;
    worker.onmessage=({data})=>{
      solving=false;
      if(data.error)return error(data.error);
      run=data;notice();$('timeline').max=run.frames.length-1;
      if(!run.ok&&run.frames.length===1)notice(run.reason+'. Try changing the map, battery or strategy.');
      report();seek(0)
    };
    worker.onerror=e=>{cancel();error('Could not start the solver. '+e.message)};
    worker.postMessage({map,o})
  }catch(e){error(e.message)}
}
function report(){
  const m=run.metrics;
  $('status').textContent=run.ok?'Route found':'Incomplete';
  $('status').className=run.ok?'':'fail';
  $('summary').textContent=number(m.expanded)+' expansions · '+m.planMs.toFixed(1)+' ms · '+m.calls+(m.calls===1?' search':' searches');
  $('hint').textContent='Jump to a change below. Totals include '+m.attach+' attachments, '+m.detach+' releases and '+unit(m.reshapeTime)+' s of reshaping.';
  for(const [i,f] of run.frames.entries()){
    const list=f.events.slice();
    if(f.act&&!f.act.D)list.unshift('Transfer to rows ['+lib.shapes[f.s].rows.join(', ')+'] · '+f.act.steps+' cell steps');
    if(!list.length)continue;
    const b=document.createElement('button'),t=document.createElement('b');t.textContent='Act '+i;b.append(t,list.join('   '));b.onclick=()=>{seek(i);$('grid').scrollIntoView({block:'center'})};$('events').append(b)
  }
  $('scores').innerHTML=[['Score',unit(m.J)],['Energy ('+energyUnit()+')',unit(m.E)],['Time (s)',unit(m.T)],['Drive cells',m.D],['Transfers',m.transfers]].map(([k,v])=>'<div><span>'+k+'</span><b>'+v+'</b></div>').join('');
  $('drivePanel').hidden=!o.physics;
  if(o.physics)powerTotals();
}
function describe(){
  if(!run)return;
  const f=run.frames[idx],s=lib.shapes[f.s],last=idx===run.frames.length-1;
  $('position').textContent=idx+' / '+(run.frames.length-1);
  $('timeline').value=idx;
  const action=last?(run.ok?'Arrived':run.reason):(!run.frames[idx+1].act.D?'Transferring one module':(playing?'Driving':'Ready'));
  $('activity').textContent=action+'   ·   '+s.w+' × '+s.h+' footprint   ·   '+unit(Math.round(o.battery*100)-f.E)+' '+energyUnit()+' left   ·   '+unit(f.T)+' s elapsed';
  const a=run.frames[idx+1]?.act;
  $('phase').disabled=!a||!!a.D;
  $('jump').disabled=!run.frames.slice(idx+2).some(t=>!t.act.D);
  $('actionName').textContent=!a?'Final state':(a.D?'Drive one cell':'Transfer to ['+lib.shapes[run.frames[idx+1].s].rows.join(', ')+']');
  const edges=s.cells.reduce((n,q)=>n+Number(s.cells.includes(q+1))+Number(s.cells.includes(q+L.S)),0);
  $('actionInfo').textContent='Rows ['+s.rows.join(', ')+'] · '+edges+' docked links. '+(s.fragile?'A single module can separate this body. ':'No single module separates this body. ')+
    (a?'Next action costs '+unit(a.E)+' '+energyUnit()+' and '+unit(a.T)+' s. ':'')+(a&&!a.D?a.steps+' cell steps, '+a.attach+' new links and '+a.detach+' releases.':'');
  if(o.physics)plotMotion(a,f);
}
function seek(i){if(!run)return;setPlay(false);frac=0;idx=Math.max(0,Math.min(run.frames.length-1,i));describe();draw()}
$('timeline').oninput=e=>seek(+e.target.value);
$('back').onclick=()=>seek(idx-1);$('next').onclick=()=>seek(idx+1);
$('play').onclick=()=>{if(!run||run.frames.length<2)return;if(idx===run.frames.length-1)seek(0);setPlay(!playing);describe()};
window.onkeydown=e=>{
  if($('modal').open||!['BODY','CANVAS'].includes(e.target.tagName))return;
  const k={ArrowRight:'next',ArrowLeft:'back',' ':'play'}[e.key];if(k){e.preventDefault();$(k).click()}
};
function clock(now){
  if(playing&&run){
    const elapsed=prev?Math.min(100,now-prev):0;prev=now;
    const a=run.frames[idx+1].act;
    frac+=elapsed*Number($('speed').value)/(a.motion?a.T*10:a.D?225:a.steps*215);
    if(frac>=1){idx++;frac=0;if(idx===run.frames.length-1)setPlay(false);describe()}
    draw()
  }
  requestAnimationFrame(clock)
}
requestAnimationFrame(clock);
function phase(a){return Math.min(1-1e-9,L.dynamics.progress(a,frac))}
function draw(){
  if(!map)return;
  graph();
  const {W,H}=map,w=$('grid').width,h=Math.round(w*H/W),c=w/W;
  if($('grid').height!==h)$('grid').height=h;
  ctx.setTransform(c,0,0,c,0,0);
  const f=run?.frames[idx],nxt=run?.frames[idx+1],vis=new Set(),known=new Set();
  if(run&&o.vision)for(let j=0;j<=idx;j++){
    for(const p of run.frames[j].seen)vis.add(p);
    for(const p of run.frames[j].found)known.add(p)
  }
  const reveal=!f||!o.vision||$('truth').checked||mode!=='view';
  function rect(x,y,w,h,col,r=0){
    ctx.fillStyle=col;if(r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}else ctx.fillRect(x,y,w,h)
  }
  function path(points,color,width,dash=[]){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.stroke();ctx.setLineDash([]);
  }
  const pos=p=>[p%W,Math.floor(p/W)],center=p=>pos(p).map(v=>v+.5);
  rect(0,0,W,H,'#132d3b');ctx.lineJoin='round';ctx.lineCap='round';
  for(let p=0;p<W*H;p++){
    const [x,y]=pos(p),unseen=f&&o.vision&&!vis.has(p);
    if(unseen&&!reveal)rect(x,y,1,1,'#0c1e29');
    const wall=reveal?map.walls[p]||(f?.gate&&map.door?.includes(p)):known.has(p);
    if(wall){
      rect(x+.014,y+.014,.972,.972,unseen?'#3a4e60':'#506a7b',.07);
      rect(x+.075,y+.07,.85,.8,unseen?'#40586b':'#5d7889',.06);
      path([[x+.16,y+.7],[x+.68,y+.18]],'#446072',.05)
    }else rect(x+.47,y+.47,.06,.06,'#3e5a65')
  }
  for(let i=0;i<=W;i++)path([[i,0],[i,H]],i%5?'#28424e66':'#35536099',.025);
  for(let j=0;j<=H;j++)path([[0,j],[W,j]],j%5?'#28424e66':'#35536099',.025);
  const label=(p,s,col,offset=-.6)=>{
    const [x,y]=pos(p);ctx.fillStyle=col;ctx.font='600 .64px "Segoe UI", Arial';ctx.textAlign='left';
    ctx.fillText(s,Math.min(W-4,x),y>1?y+offset:y+1.3);
  };
  const home=lib?.shapes[lib.home],initial=lib?.shapes[lib[o.initial==='compact'?'home':o.initial]];
  function outline(p,sh,col){
    if(!sh)return;const [x,y]=pos(p);
    const pts=[[x,y],[x+sh.w,y]];
    sh.rows.forEach((r,j)=>pts.push([x+r,y+j+1],[x+(sh.rows[j+1]||0),y+j+1]));
    pts.push([x,y]);path(pts,col,.1,[.29,.22]);
  }
  if(f&&$('route').checked){
    const hist=run.history.findLast(a=>a.tick<=idx);
    if(hist)path(hist.route.slice(idx-hist.tick).map(center),'#9fc8f8',.14,[.29,.37]);
    path(run.frames.slice(0,idx+1).map(t=>center(t.p)),'#49cca9',.135);
  }
  if(idx>0)outline(map.start,initial,'#55bda2');
  outline(map.goal,home,'#ffbe65');label(map.goal,'GOAL','#ffd28b');
  if(!idx)label(map.start,'START','#91f9d8');
  function tile(x,y,col,locked=false){
    rect(x+.035,y+.05,.93,.93,'#071e28',.18);rect(x+.057,y+.035,.886,.88,col,.15);
    rect(x+.24,y+.22,.52,.51,locked?'#6c3545':'#114952',.12);
    rect(x+.36,y+.34,.28,.27,col,.065);
    if(locked)path([[x+.19,y+.78],[x+.8,y+.17]],'#fffbdf',.09);
  }
  const sh=f?lib.shapes[f.s]:initial;
  if(sh){
    const [x,y]=pos(f?.p??map.start),a=nxt?.act,[xx,yy]=pos(nxt?.p??map.start);
    const u=phase(a),dx=a?.D?(xx-x)*u:0,dy=a?.D?(yy-y)*u:0;
    for(const q of sh.cells){
      if(a&&!a.D&&a.fromCell===q)continue;
      const [i,j]=L.xy(q),lock=f?.lock===q;tile(x+i+dx,y+j+dy,lock?'#ff8e98':'#61e6bf',lock)
    }
    if(a&&!a.D){
      const pts=[a.fromCell,...a.trace.flatMap(t=>t.via===null?[t.to]:[t.via,t.to])].map(L.xy);
      path(pts.map(([i,j])=>[x+i+.5,y+j+.5]),'#ffa569',.105,[.15,.2]);
      const k=u*(pts.length-1),j=Math.floor(k),v=k-j;
      tile(x+pts[j][0]*(1-v)+pts[j+1][0]*v,y+pts[j][1]*(1-v)+pts[j+1][1]*v,'#ffa269')
    }
  }
  if(hover>=0){const [x,y]=pos(hover);rect(x,y,1,1,'#ffffff33')}
}


const canvas=$('grid');
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
  mode=b.dataset.mode;if(mode!=='view')setPlay(false);
  document.querySelectorAll('[data-mode]').forEach(e=>e.classList.toggle('active',e===b));draw()
});
function pointer(e){
  const b=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-b.left)*map.W/b.width),y=Math.floor((e.clientY-b.top)*map.H/b.height);
  hover=x<0||y<0||x>=map.W||y>=map.H?-1:y*map.W+x;
  if(hover<0)return;
  $('cursor').textContent='x '+x+'   y '+y;
  if(drag&&mode!=='view'){
    map.custom=true;
    if(mode==='start'||mode==='goal')map[mode]=hover;else map.walls[hover]=+(mode==='wall');
  }
  draw();
}
canvas.onpointerdown=e=>{
  if(mode==='view')return;
  setPlay(false);canvas.setPointerCapture(e.pointerId);drag=true;run=null;cancel();notice();pointer(e)
};
canvas.onpointermove=pointer;
canvas.onpointerup=canvas.onpointercancel=()=>{if(drag){drag=false;solve()}};
canvas.onpointerleave=()=>{hover=-1;$('cursor').textContent=map.W+' × '+map.H;draw()};
function dialog(title,html){$('modalTitle').textContent=title;$('content').innerHTML=html;$('modal').showModal()}
$('modal').onclose=()=>comp?.terminate();$('close').onclick=()=>$('modal').close();
$('compare').onclick=()=>{
  setPlay(false);describe();
  dialog('Same mission, seven searches','<p>Every planner starts from the same grid, profile and battery. Select a strategy to replay it.</p><table><thead><tr><th>Planner</th><th>Outcome</th><th>Cost</th><th>'+energyUnit()+'</th><th>Time (s)</th><th>Moves¹</th><th>Expanded</th><th>ms</th></tr></thead><tbody id="rows"></tbody></table><p class="small" id="progress"></p><p class="small">¹ Single-module transfers. Physical totals are shown for completed runs. Milliseconds measure planning on this device. An incomplete run can reflect a policy, battery or search limit. Under partial sensing, plans are exact only for the current optimistic map under the joint searches.</p>');
  const queue=['coupled','joint','point','fixed','reactive','greedy','zero'];comp=new Worker(workerUrl);
  function next(){
    const k=queue.shift();$('progress').textContent=k?'Running '+names[k]+'…':'Comparison complete.';
    if(!k){comp.terminate();return}
    comp.onmessage=({data:d})=>{
      if(d.error){$('progress').textContent=d.error;return}
      const m=d.metrics,tr=$('rows').insertRow(),b=document.createElement('button');
      b.className='link';b.textContent=names[k];b.onclick=()=>{$('modal').close();o.policy=k;populate();solve()};
      tr.insertCell().appendChild(b);
      for(const v of [d.ok?'Done':d.reason.includes('limit')?'Limit':'Stopped',...(d.ok?[unit(m.J),unit(m.E),unit(m.T),m.transfers]:['—','—','—','—']),number(m.expanded),m.planMs.toFixed(1)])tr.insertCell().textContent=v;
      next()
    };comp.postMessage({map,o:{...o,policy:k},stats:true})
  }
  next()
};
$('guide').onclick=()=>dialog('How the model works',
'<p><b>Goal.</b> Place every module inside the gold outline in the compact shape. Position is the top-left module. The dotted path shows the current plan for that module. The solid line shows travel so far.</p>'+
'<p><b>Playback.</b> Play animates unit drive steps and perimeter transfers. Scrub or step to a docked state. The orange module follows the marked path. The meters under the map are episode totals. The line above them tracks the current frame. The SI model uses stop-to-stop motion and docking pauses. Study-mode playback is illustrative.</p>'+
'<p><b>Mechanics.</b> The body can translate in four directions. A single outer module may slide over two supports or round a corner with an ideal point tether. All other modules stay face-connected. A pink module has lost its motor. It can ride with the body but cannot transfer. Low-profile shapes never exceed the compact height. Short reach allows at most four cell steps per transfer.</p>'+
'<p><b>Floor dynamics.</b> Select this under Motion costs for a flat surface with wheel traction, acceleration limits and idle power. The same battery number is now interpreted in joules. These are synthetic parameters. The corner support remains idealized.</p>'+
'<p><b>Planning.</b> Coupled A* prices both horizontal and vertical clearances together and checks connected regions on hard searches. Clearance A* reproduces the paper. A stronger bound may take longer on small problems.</p>'+
'<p><b>Cost.</b> D counts whole-body steps. E is estimated energy in study units or joules. T is simulated seconds. R counts corner turns and drive steps in a shape with a cut vertex. The weights price these quantities. Battery is a separate hard limit. Keep Energy or Time positive.</p>'+
'<p><b>Sensing.</b> Local sensors see square neighborhoods around every module, even behind walls. Unknown cells are assumed free until sensed. Truth reveals the world to you only. Editing restarts the experiment. Use seed 0 for the reference map.</p>'+
'<p><b>Scope.</b> Joint A* optimizes over this finite shape and motion library for each known snapshot. No global guarantee applies with surprises. Profiles change actuation costs. Forces, real connector tolerances and torque require experimental validation.</p>');
$('save').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,map,options:o,episode:run},null,2)],{type:'application/json'}));
  a.download='morph-'+map.kind+'-'+map.seed+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
};
$('load').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    if(f.size>16000000)throw Error('Max file size is 16 MB.');
    const x=JSON.parse(await f.text()),m=x.map,p={...L.defaults,...x.options};
    if(x.version!==1||!m||!Array.isArray(m.walls)||!Object.hasOwn(L.cases,m.kind)||!Number.isInteger(m.seed)||
      ![0,1,2,3,5,8].includes(p.vision)||p.limit<1||p.failure>1500||p.shutter>1500)throw Error('Use a version 1 Morph Lab file.');
    L.validate(m,p);L.catalog(p.n,p.library);map=m;map.custom=true;o=p;populate();solve();
  }catch(err){notice('Import failed. '+err.message)}
  e.target.value=''
};
preset('fork');


// A second projection makes the stationary contact graph and the supported
// path of the moving module visible even on the largest boards.
function graph(){
  const g=$('detail').getContext('2d');
  g.resetTransform();g.clearRect(0,0,820,360);
  if(!run){
    $('actionName').textContent='';$('actionInfo').textContent='';$('phaseText').textContent='';
    $('phase').disabled=$('jump').disabled=true;return
  }
  const f=run.frames[idx],a=run.frames[idx+1]?.act,sh=lib.shapes[f.s],moving=a&&!a.D;
  const core=sh.cells.filter(v=>!moving||v!==a.fromCell);
  const pts=moving?[a.fromCell,...a.trace.flatMap(v=>v.via===null?[v.to]:[v.via,v.to])].map(L.xy):[];
  const coords=[...core.map(L.xy),...pts],xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x+1,h=Math.max(...ys)-y+1;
  const c=Math.min(730/w,308/h,112);g.translate(410-(x+(w-1)/2)*c,180-(y+(h-1)/2)*c);g.scale(c,c);
  function link(u,v,color,width){
    g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(...u);g.lineTo(...v);g.stroke();
  }
  function node([i,j],color){
    g.beginPath();g.arc(i,j,.30,0,Math.PI*2);g.fillStyle=color;g.fill();
    g.beginPath();g.arc(i,j,.10,0,Math.PI*2);g.fillStyle='white';g.fill();
  }
  for(const u of core)for(const d of [1,L.S])if(core.includes(u+d))link(L.xy(u),L.xy(u+d),'#517a7a',.105);
  let dot=null,active=[];
  $('phase').value=moving?frac:0;
  if(moving){
    const t=phase(a)*a.steps,k=Math.floor(t),r=t-k;
    dot=pts[k].map((v,i)=>v+(pts[k+1][i]-v)*r);
    let n=0,turn=false;
    for(const s of a.trace){
      turn=s.via!==null;n+=turn?2:1;
      if(k<n){
        active=[s.support];if(!turn)active.push(s.support+s.to-s.from);
        break;
      }
    }
    g.setLineDash([.1,.085]);
    for(let i=1;i<pts.length;i++)link(pts[i-1],pts[i],'#c4763b',.055);
    g.setLineDash([]);
    for(const v of active)link(L.xy(v),dot,'#c6571f',.07);
    $('phaseText').textContent=(turn?'Corner tether':'Slide rail')+' · step '+(k+1)+' / '+a.steps+' · drag to inspect';
  }else $('phaseText').textContent='Green edges show side contacts.';
  for(const v of core)node(L.xy(v),f.lock===v?'#ab2f54':active.includes(v)?'#22415c':'#008568');
  if(dot)node(dot,'#dd692d')
}
$('jump').onclick=()=>{
  if(!run)return;
  const j=run.frames.findIndex((t,i)=>i>idx+1&&!t.act.D);
  if(j>0)seek(j-1);
};
$('phase').oninput=e=>{
  if(!run)return;setPlay(false);frac=Math.min(.999999,+e.target.value);describe();draw()
};


function powerTotals(){
  const m=run.metrics,totals={Motors:0,Electronics:0,Connectors:0};
  for(const {act:a} of run.frames)if(a){
    totals.Motors+=a.propulsion;totals.Electronics+=a.idle;totals.Connectors+=a.latch;
  }
  const raw=Object.values(totals).reduce((s,x)=>s+x,0);
  $('breakdown').innerHTML=Object.entries(totals).map(([key,v])=>
    '<div><span>'+key+'</span><i style="width:'+(raw?100*v/raw:0)+'%"></i><b>'+v.toFixed(2)+' J</b></div>').join('');
  $('balance').textContent='Accounting includes '+Math.max(0,m.E/100-raw).toFixed(2)+' J of upward rounding across actions.';
}
function plotMotion(action,f){
  const model=L.dynamics.model(o,f.lock!==null);
  const s=action?.motion||model.drive;
  const ctx=$('speedPlot').getContext('2d');
  ctx.clearRect(0,0,820,260);
  ctx.fillStyle='#22415c';ctx.font='23px Segoe UI, Arial';
  $('driveState').textContent=s.blocked?'Stalled':action&&!action.D?'Transfer · one step':'Drive · one cell';
  const forces=s.available.toFixed(2)+' N available, '+s.resistance.toFixed(2)+' N rolling resistance.';
  if(s.blocked){
    ctx.fillText('Insufficient force to roll',55,131);
    $('driveInfo').textContent=forces;return
  }
  const span=682*s.ramp/s.duration;
  const pts=[[60,195],[60+span,65],[742-span,65],[742,195]];
  ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(x,y);
  ctx.fillStyle='#c0e7d9';ctx.fill();ctx.lineWidth=5;ctx.strokeStyle='#00755c';ctx.stroke();
  ctx.beginPath();ctx.moveTo(60,195);ctx.lineTo(742,195);ctx.lineWidth=2;ctx.strokeStyle='#63838a';ctx.stroke();
  ctx.fillStyle='#22415c';ctx.fillText(s.peak.toFixed(3)+' m/s peak',60,41);
  ctx.fillText('0 s',60,231);ctx.textAlign='right';
  ctx.fillText(s.duration.toFixed(3)+' s',742,231);
  ctx.fillText(s.cruise>1e-7?'Trapezoidal':'Triangular',742,41);ctx.textAlign='left';
  $('driveInfo').textContent=forces+' Acceleration '+s.acceleration.toFixed(2)+' m/s². Stops at each cell.';
}

