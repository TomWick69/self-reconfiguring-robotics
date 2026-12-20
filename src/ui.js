'use strict';
const $=id=>document.getElementById(id);
const icons={chart:'M3 19h18M5 16V8M12 16V3M19 16v-5',reset:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  cursor:'M4 3l6 17 3-7 7-3z',wall:'M3 5h18v14H3zM3 12h18M12 5v7M8 12v7m8 0v-7',
  erase:'M3 13l10-10 8 8-9 9H9zM8 9l8 7M12 20h10',arrow:'M4 12h16M14 6l6 6-6 6',
  play:'M6 4l13 8-13 8z',pause:'M7 4h3v16H7zM14 4h3v16h-3z',next:'M4 5l11 7-11 7zM19 5v14',
  back:'M20 5L9 12l11 7zM5 5v14',dice:'M3 3h18v18H3zM7 7h1m4 5h1m4 5h1',cube:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',stack:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  settings:'M3 6h3m4 0h11M3 12h10m4 0h4M3 18h5m4 0h9M6 4h4v4H6zM13 10h4v4h-4zM8 16h4v4H8z',pulse:'M2 12h5l3-9 4 18 3-9h5',log:'M4 5h1M4 12h1M4 19h1M9 5h11M9 12h11M9 19h11',
  import:'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',export:'M4 14v6h16v-6M12 15V3m-5 5 5-5 5 5',
  moon:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2M12 21v2M1 12h2M21 12h2M4 4l1.5 1.5M18.5 18.5 20 20M20 4l-1.5 1.5M5.5 18.5 4 20',
  help:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.4 2.7c-1 .5-1.4 1-1.4 2.3m0 3h.01',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',shrink:'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
  focus:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 1v5m0 12v5M1 12h5m12 0h5M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  fit:'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4M8 9h8v6H8z',plus:'M4 12h16M12 4v16',minus:'M4 12h16',
  pan:'M7 11V6a1.6 1.6 0 0 1 3.2 0v5-7a1.6 1.6 0 1 1 3.2 0v7-5a1.6 1.6 0 1 1 3.2 0v5-3a1.6 1.6 0 1 1 3.2 0v6c0 6-3 8-7 8-3 0-5-1-7-4l-3-5a1.7 1.7 0 0 1 2-2l2.2 2z',
  start:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0M9.5 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
  flag:'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  route:'M8 6h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9M3 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M16 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  eye:'M2 12Q12 -3 22 12 12 27 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'};
function icon(k){return '<svg viewBox="0 0 24 24" height="17" width="17" fill="'+(['play','pause'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));

let mode='view';
const isDark=()=>document.documentElement.dataset.theme==='dark';
function themeButton(){
  $('theme').innerHTML=icon(isDark()?'sun':'moon');
  $('theme').setAttribute('aria-pressed',String(isDark()));
  $('theme').title='Switch to '+(isDark()?'light':'dark')+' mode';
  if(location.protocol==='file:'&&(isDark()||location.hash||$('theme').dataset.changed)){
    for(const a of document.querySelectorAll('nav a'))a.hash=document.documentElement.dataset.theme
  }
}
themeButton();
$('theme').onclick=()=>{
  const theme=isDark()?'light':'dark';
  document.documentElement.dataset.theme=theme;
  try{localStorage.setItem('morph-theme',theme)}catch{}
  if(location.hash==='#light'||location.hash==='#dark')history.replaceState(null,'','#'+theme);
  $('theme').dataset.changed=1;themeButton();stage.recolor();
  if(atlasPage)redraw();
  else {draw();describe()}
};
const atlasPage=document.body.classList.contains('atlas');
const progressBar=$(atlasPage?'step':'timeline');
const controls='<p><b>Explore.</b> Drag to orbit. Right-drag or Shift-drag to pan. Scroll or pinch to zoom. Drag the robot preview to turn it. Click a module to inspect and follow it.</p>'+
 '<p><b>Edit the map.</b> Use the toolbar to place walls, erase, or set the start and goal anchors. You can also drag the starting robot or goal in orbit mode. Release to replan. Select a layer to edit the cube map at a specific height. Press X to see through walls. Reset restores the scenario.</p>'+
 '<p><b>Shortcuts.</b> V selects orbit, P pans, W paints walls, E erases, S and G place anchors. R follows the robot, 0 fits the map, + and − zoom, F expands the view. Use Space to play and the arrow keys to step.</p>';
function dialog(title,html){$('modalTitle').textContent=title;$('content').innerHTML=html;$('modal').showModal()}
$('close').onclick=()=>$('modal').close();
function notice(msg=''){$('notice').textContent=msg;$('notice').hidden=!msg}
function fill(el){el.style.setProperty('--fill',100*el.value/Math.max(1,el.max)+'%')}
function position(i,max){
  $('position').textContent=i+' / '+max;progressBar.value=i;fill(progressBar);
  $(atlasPage?'prev':'back').disabled=!i;$('next').disabled=i>=max;$('play').disabled=progressBar.disabled=!max
}
function ticks(frames){
  $('ticks').innerHTML=frames.map((f,i)=>f.act&&!f.act.D?'<i style="left:'+((i-.5)*100/(frames.length-1))+'%"></i>':'').join('')
}
let activeMap,undoStack=[],redoStack=[],pendingEdit;
function snapshotMap(m){return {walls:m.walls.slice(),start:m.start,goal:m.goal,custom:!!m.custom}}
function editHistory(){
  $('edits').hidden=!undoStack.length&&!redoStack.length;
  $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length
}
function undoMap(from,to){
  if(!from.length||pendingEdit)return;
  stopAction();to.push(snapshotMap(activeMap));Object.assign(activeMap,from.pop());
  editHistory();restoreMap()
}
$('undo').onclick=()=>undoMap(undoStack,redoStack);
$('redo').onclick=()=>undoMap(redoStack,undoStack);
window.addEventListener('keydown',e=>{
  if(!e.ctrlKey&&!e.metaKey||$('modal').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  const k=e.key.toLowerCase();
  if(['y','z'].includes(k)){e.preventDefault();$(k==='y'||e.shiftKey?'redo':'undo').click()}
});
function dimensions(map){
  if(activeMap!==map){activeMap=map;undoStack=[];redoStack=[];pendingEdit=null;editHistory()}
  $('dimensions').textContent=map.W+' × '+map.H+(map.D>1?' × '+map.D:'')+' grid';
  $('modified').hidden=!map.custom;
}
function setMode(k){
  mode=k;stage.dismiss();
  $('grid').dataset.mode=k;
  if(!['view','pan'].includes(k))stopAction();
  document.querySelectorAll('[data-mode]:is(button)').forEach(e=>{
    e.classList.toggle('active',e.dataset.mode===k);e.setAttribute('aria-pressed',e.dataset.mode===k)
  });
  if(atlasPage&&task?.map.D>1&&!['view','pan'].includes(k)&&$('layer').value==='')$('layer').value=String(task.g.coords[task.map.start][2]);
  redraw()
}
document.querySelectorAll('button[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
$('expand').onclick=()=>{
  const on=document.body.classList.toggle('expanded');
  $('expand').innerHTML=icon(on?'shrink':'expand');
  $('expand').title=on?'Restore panels (F)':'Expand workspace (F)';
  $('expand').ariaLabel=$('expand').title
};
const tabs=[...document.querySelectorAll('[data-scroll]')],panes=$('panes');
function markTab(tab){for(const b of tabs)b.classList.toggle('active',tab===b)}
for(const b of tabs)b.onclick=()=>{
  markTab(b);
  const t=$(b.dataset.scroll);panes.scrollTop=t.offsetTop;
  if(innerWidth<=840)panes.parentElement.scrollIntoView({block:'start'})
};
panes.onscroll=()=>markTab(panes.scrollTop>0&&panes.scrollTop+panes.clientHeight>=panes.scrollHeight-2?tabs[2]:tabs.findLast(b=>panes.scrollTop>=$(b.dataset.scroll).offsetTop-8)||tabs[0]);
window.addEventListener('keydown',e=>{
  if($('modal').open||e.altKey||e.ctrlKey||e.metaKey||['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName))return;
  const k=e.key.toLowerCase();
  if(k===' '&&e.target.tagName==='BUTTON')return;
  if(k==='x'){$('xray').click();return}
  if(k==='escape'){stage.dismiss();setMode('view');if(document.body.classList.contains('expanded'))$('expand').click();return}
  const m={v:'view',p:'pan',w:'wall',e:'erase',s:'start',g:'goal'}[k];
  if(m){setMode(m);return}
  const cmd={arrowright:'next',arrowleft:atlasPage?'prev':'back',' ':'play',r:'focus',f:'expand','0':'fit','+':'plus','=':'plus','-':'minus'}[k];
  if(cmd){e.preventDefault();$(cmd).click()}
});
function openStage(){
  try{return createView((mode,p,phase)=>{
    if(phase==='paint'&&!pendingEdit)pendingEdit=snapshotMap(activeMap);
    if(phase==='commit'&&pendingEdit){
      undoStack.push(pendingEdit);if(undoStack.length>60)undoStack.shift();
      pendingEdit=null;redoStack=[];editHistory()
    }
    editMap(mode,p,phase)
  },()=>stopAction())}
  catch(error){
    dialog('Could not start the 3D view','<p>This simulator uses WebGL 2. Open it in a current browser with graphics acceleration enabled, then reload the page.</p>');
    throw error
  }
}
const stage=openStage();
$('ids').onchange=stage.refresh;
function savePhoto(name,url){
  const link=document.createElement('a');link.download=name+'.png';link.href=url;link.click()
}
$('mapPhoto').onclick=()=>savePhoto('morph-map',stage.mapPhoto());
$('studio').onclick=()=>{
  stopAction();
  const poses=atlasPage?task.m.modes.map((s,i)=>({name:s.label,parts:samplePose(task.m,{s:i},null,0)})):
    (lib?.shapes||[]).map(s=>({name:'Rows '+s.rows.join(' + '),parts:s.cells.map((q,id)=>({id,at:[...L.xy(q),0]})),edges:s.edges.length}));
  const parts=stage.parts();
  if(parts.length)poses.unshift({name:'Current frame',parts});
  if(!poses.length)return notice('Select a valid starting position first.');
  dialog('3D views','<div class="tools"><select id="posePick" aria-label="Robot pose"></select><select id="anglePick" aria-label="Photo angle"></select><label><input type="checkbox" id="separate"> Exploded</label><button id="savePhoto">Save PNG</button><button id="saveModel">Save GLB</button></div><img id="plate" alt="Selected robot pose"><div id="plateInfo"></div><p class="small">GLB exports the static modules with an illustrative pitch of 120 mm. The exploded option also changes their exported spacing.</p>');
  const angles={Perspective:[.59,.59],Plan:[0,1.5707],Front:[0,.001],Side:[1.5707,.001],Rear:[3.72,.42],Isometric:[Math.PI/4,Math.asin(1/Math.sqrt(3))]};
  poses.forEach((p,i)=>$('posePick').add(new Option(p.name,i)));
  for(const name in angles)$('anglePick').add(new Option(name,name));
  function update(){
    const {parts,edges}=poses[+$('posePick').value];
    $('plate').src=stage.portrait(parts,...angles[$('anglePick').value],$('separate').checked?1.42:1);
    const span=[0,1,2].map(k=>{const a=parts.map(p=>p.at[k]??0);return +(1+Math.max(...a)-Math.min(...a)).toFixed(2)});
    $('plateInfo').textContent=parts.length+' modules · '+(atlasPage&&task.m.axial?'Axial coordinates':span.join(' × ')+' pitches across module centers plus one pitch')+(edges==null?'':' · '+edges+' outgoing transfers before wall checks')+($('separate').checked?' · Spacing exaggerated for inspection':'')
  }
  $('anglePick').onchange=$('posePick').onchange=$('separate').onchange=update;
  $('savePhoto').onclick=()=>savePhoto('morph-'+(atlasPage?task.m.key:'lab')+'-'+$('posePick').value+'-'+$('anglePick').value,$('plate').src);
  $('saveModel').onclick=()=>{
    const link=document.createElement('a'),{parts}=poses[+$('posePick').value];
    link.download=(atlasPage?task.m.key:'lab')+'-pose-'+$('posePick').value+'.glb';
    link.href=URL.createObjectURL(stage.glb(parts,$('separate').checked?1.42:1));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000)
  };
  update()
};
