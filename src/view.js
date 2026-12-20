'use strict';
// The planner uses (column, row, elevation). Three.js uses (column, elevation, row).
// Coordinates denote cell centers. Axial hexagons use the same pitch as squares.
function createView(edit,stop){
 const T=Kit,PI=Math.PI,half=PI/2,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),up=V(0,1,0);
 const canvas=$('grid'),thumb=$('modelView');
 const makeRenderer=canvas=>{
   const r=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
   r.setPixelRatio(Math.min(devicePixelRatio,2));return r;
 };
 const renderer=makeRenderer(canvas),detail=makeRenderer(thumb);
 function world(){
   const s=new T.Scene();
   s.add(new T.HemisphereLight(0xfffcf9,0xe0e7f7,1.50));
   const sun=new T.DirectionalLight(0xfff9f3,1.84);sun.position.set(-6,12,5);s.add(sun);
   const rim=new T.DirectionalLight(0xe2f1ff,.97);rim.position.set(1,3,-6);s.add(rim);return s
 }
 const scene=world(),preview=world(),cam=new T.OrthographicCamera(),mini=cam.clone();
 const group=parent=>{const x=new T.Group();parent.add(x);return x};
 const terrain=group(scene),overlay=group(scene),body=group(scene),sample=group(preview),supports=group(scene);
 const colors={orange:0xff5a16,white:0xf3f3ef,black:0x202832,rubber:0x111722,steel:0x73808e,green:0x00ae79};
 const shared=new Map(),cached=(k,fn)=>{if(!shared.has(k))shared.set(k,fn());return shared.get(k)};
 const mat=(c,flat=false)=>cached('m'+c+flat,()=>flat?new T.MeshBasicMaterial({color:c}):new T.MeshPhongMaterial({color:c,shininess:28,specular:0x202327}));
 const box=(x,y,z,r=0)=>cached('b'+[x,y,z,r],()=>r?new T.RoundedBoxGeometry(x,y,z,1,r):new T.BoxGeometry(x,y,z));
 const cyl=(r,h,n=24)=>cached('c'+[r,h,n],()=>new T.CylinderGeometry(r,r,h,n));
 function mesh(parent,geom,m,x=0,y=0,z=0){
   const o=new T.Mesh(geom,typeof m==='number'?mat(m):m);o.position.set(x,y,z);parent.add(o);return o
 }
 function clear(parent){
   parent.traverse(x=>{
     if(x.isInstancedMesh)x.dispose();
     if(x.userData.local){x.geometry.dispose();x.material.map?.dispose();x.material.dispose()}
   });parent.clear()
 }
 const dot=new T.Object3D();
 function instances(parent,geo,material,points){
   if(!points.length)return;
   const inst=new T.InstancedMesh(geo,material,points.length);
   points.forEach(([x,y,z,w=1,h=1,d=1,angle=0,color],i)=>{
     dot.position.set(x,y,z);dot.scale.set(w,h,d);dot.rotation.set(0,angle,0);
     dot.updateMatrix();inst.setMatrixAt(i,dot.matrix);
     if(color!==undefined)inst.setColorAt(i,new T.Color(color))
   });parent.add(inst);return inst
 }
 function softPlane(parent,w,d,x,y,z,paint,width=256,height=256){
   const c=document.createElement('canvas');c.width=width;c.height=height;
   const g=c.getContext('2d');paint(g,width,height);
   const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
   const o=mesh(parent,new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}),x,y,z);
   o.userData.local=true;o.rotation.x=-half;return o
 }
 function shadow(parent,w,d,x,y,z,alpha=.55){
   return softPlane(parent,w*1.52,d*1.52,x,y,z,(g,s)=>{
     g.fillStyle='rgba(15,27,43,'+alpha+')';g.filter='blur(10px)';g.fillRect(s*.18,s*.18,s*.64,s*.64)
   },160,160)
 }
 // Merge the different molded pieces into one vertex-colored mesh per module.
 // Reuse the mesh geometry and lighting in the preview and the map.
 function housing(key,tint){
   return cached('unit'+key+tint,()=>{
     const parts=[],{white,steel,rubber,black}=colors;
     const put=(geo,c,x,y,z,rx=0,ry=0,rz=0)=>{
       const piece=geo.index?geo.toNonIndexed():geo.clone();
       piece.rotateX(rx);piece.rotateY(ry);piece.rotateZ(rz);piece.translate(x,y,z);
       const rgb=new T.Color(c),attr=piece.attributes.position.clone();
       for(let i=0;i<attr.count;i++)attr.setXYZ(i,rgb.r,rgb.g,rgb.b);
       piece.setAttribute('color',attr);parts.push(piece)
     };
     const cub=(x,y,z,w,h,d,c,r=0)=>put(box(w,h,d,r),c,x,y,z);
     const disk=(y,r,h,c,n)=>put(cyl(r,h,n),c,0,y,0);
     const hex=key==='hex',tracked=['cargo','track','lead'].includes(key),magnetic=key==='latch',cube=key==='cube';
     const top=cube?.89:tracked?.68:.65;
     if(key.startsWith('spine/')){
       const [,design,role]=key.split('/'),pod=role==='pod',hub=role==='hub';
       const trim=0xb9cad2,light=0x6effef;
       cub(0,.465,0,.898,.80,.898,rubber,.078);
       for(const d of [-1,1]){
         // Captive rollers and paired latch sockets on each side.
         for(const j of [-1,1]){
           put(cyl(.134,.17,20),black,j*.277,.138,d*.351,half);
           put(cyl(.082,.019,16),steel,j*.277,.138,d*.44,half);
           put(cyl(.042,.023,8),rubber,j*.277,.138,d*.45,half);
         }
         cub(0,.49,d*.43,.925,.465,.085,tint,.036);
         cub(d*.43,.49,0,.085,.465,.925,tint,.036);
         for(const [s,w,h,c] of [[.466,.57,.313,black],[.475,.448,.201,trim],[.484,.344,.126,rubber],[.491,.208,.041,light]]){
           cub(0,.49,d*s,w,h,.017,c,.008);
           cub(d*s,.49,0,.017,h,w,c,.008)
         }
       }
       cub(0,.765,0,.933,.05,.933,trim,.018);
       cub(0,.846,0,.946,.133,.946,tint,.052);
       for(const d of [-1,1])for(const j of [-1,1]){
         put(cyl(.041,.016,12),black,d*.356,.914,j*.356);
         put(cyl(.023,.018,6),trim,d*.356,.917,j*.356)
       }
       if(hub){
         disk(.921,.308,.033,black);disk(.948,.251,.033,white);
         disk(.967,.183,.026,steel);disk(.98,.13,.02,rubber);disk(.992,.064,.009,light);
       }else if(pod){
         const n={compass:4,cradle:8,saddle:6,switchback:3}[design];
         disk(.921,.31,.035,black,n);disk(.946,.248,.026,white,n);
         disk(.962,.165,.022,tint,n);disk(.978,.075,.017,black,12);
       }else{
         for(const d of [-1,1]){
           cub(0,.929,d*.21,.785,.041,.094,black,.014);
           cub(0,.951,d*.21,.706,.018,.038,trim);
         }
         for(let k=-2;k<=2;k++)cub(k*.107,.928,0,.054,.029,.215,black,.009)
       }
       const g=T.mergeGeometries(parts);parts.forEach(p=>p.dispose());return g
     }
     if(hex){
       disk(.19,.52,.32,rubber,6);disk(.35,.554,.22,tint,6);disk(.50,.54,.105,black,6);disk(.59,.536,.12,tint,6);
       for(let k=0;k<6;k++){
         const a=k*PI/3;
         put(box(.055,.12,.24,.018),steel,.466*Math.cos(a),.323,.466*Math.sin(a),0,-a)
       }
     }else if(cube){
       cub(0,.49,0,.919,.91,.919,black,.094);
       for(const y of [.238,.74])cub(0,y,0,.946,.393,.946,tint,.064);
       for(const k of [-1,1]){
         for(const [a,d,c] of [[.457,.574,black],[.479,.416,steel],[.484,.306,rubber],[.49,.142,0x6aefea]]){
           cub(k*a,.49,0,.018,d,d,c,.007);
           cub(0,.49,k*a,d,d,.018,c,.007)
         }
       }
       for(const j of [-1,1])for(const k of [-1,1])put(cyl(.023,.015,8),black,j*.346,.931,k*.343)
     }else{
       cub(0,.174,0,.856,.28,.86,rubber,.066);
       cub(0,.305,0,.955,.18,.937,black,.042);
       cub(0,.386,0,.942,.10,.921,white,.032);
       cub(0,(top+.406)/2,0,tracked?.83:.931,top-.406,tracked?.646:.918,tint,.062);
       for(const k of [-1,1]){
         if(tracked){
           cub(0,.227,.37*k,.935,.433,.20,rubber,.085);
           for(let j=-4;j<=4;j++)cub(j*.089,.44,.37*k,.047,.02,.19,steel);
           for(let j=-1;j<=1;j++){
             put(cyl(.119,.031,16),steel,j*.282,.20,k*.47,half);
             put(cyl(.067,.037,12),black,j*.282,.20,k*.47,half)
           }
         }else{
           cub(0,.30,.471*k,.43,.236,.056,black,.02);
           cub(0,.30,.498*k,.295,.106,.012,magnetic?0x64efd8:steel);
           for(const j of [-1,1])put(cyl(.155,.12,16),rubber,j*.276,.161,.397*k,half)
         }
         cub(.468*k,.298,0,.059,.201,.421,black,.017);
         cub(.498*k,.303,0,.012,.07,.266,0x87f5fe);
         if(!tracked)for(const j of [-1,1])put(cyl(.023,.015,8),black,j*.346,top,k*.343)
       }
     }
     if(tracked){
       cub(0,top+.015,0,.53,.044,.416,black,.02);
       for(let j=-2;j<=2;j++)cub(j*.086,top+.042,0,.036,.025,.323,steel);
       if(key==='lead')for(const k of [-1,1])put(box(.07,.02,.27),white,.255,top+.062,k*.094,0,k*.78)
     }else if(magnetic||cube){
       cub(0,top+.01,0,.556,.04,.556,black,.02);
       cub(0,top+.04,0,.416,.036,.416,steel,.01);
       cub(0,top+.06,0,.337,.04,.337,rubber,.015);
       cub(0,top+.085,0,.21,.02,.21,magnetic?0x61e9ea:white)
     }else{
       disk(top+.012,.296,.035,0xbe3908);
       disk(top+.036,.262,.054,white);
       disk(top+.079,.19,.063,black);
       disk(top+.112,.124,.018,steel);
       disk(top+.13,.095,.029,rubber);
       disk(top+.151,.047,.016,0x68eeed);
       if(!hex)cub(0,top+.006,.352,.255,.024,.044,white,.009);
       if(key==='hinge')for(const j of [-1,1])put(cyl(.075,.25,12),black,j*.42,.489,0,half);
       if(key==='dock'){
         for(const j of [-1,1])cub(j*.355,top+.008,0,.049,.018,.48,black);
         disk(top+.169,.028,.04,white)
       }
     }
     const geometry=T.mergeGeometries(parts);
     parts.forEach(g=>g.dispose());return geometry
   })
 }
 const plastic=new T.MeshPhongMaterial({vertexColors:true,shininess:36,specular:0x242426});
 let frame,map,hex=false,D=1,W,H,level,wallStamp,overlayStamp,modelKey,unitMeshes=[],wallMesh;
 let yaw=.53,elevation=.78,scale=1,center=V(),baseCenter=V(),following=false,selection=null;
 let miniYaw=.63,miniTilt=.55,miniKey='',miniCenter=V(),miniSpan=5;
 let cw=0,ch=0,baseSpan=1,dirty=0,previewDirty=true;
 const coords=p=>[p%W,Math.floor(p/W)%H,Math.floor(p/(W*H))];
 function point([x,y,z=0]){return V(x+(hex?y*.5:0),z,y*(hex?.866025403784:1))}
 const cell=p=>point(coords(p));
 const index=(x,y,z=0)=>x+y*W+z*W*H;
 // Resolve depth before blending the nearest wall surface. Otherwise a stack
 // of translucent voxels would still obscure the inside of a tunnel.
 const glass=new T.MeshPhongMaterial({transparent:true,opacity:.38,depthWrite:false});
 const zOnly=new T.MeshBasicMaterial({transparent:true,colorWrite:false,depthWrite:true});
 function wallInstances(geo,positions){
   if(!positions.length)return;
   if(!$('xray').checked)return instances(terrain,geo,mat(0xffffff),positions);
   const depth=instances(terrain,geo,zOnly,positions),color=instances(terrain,geo,glass,positions);
   depth.renderOrder=2;color.renderOrder=3;return color
 }
 $('xray').onchange=()=>{if(frame){buildTerrain();refresh()}};
 function buildTerrain(){
   clear(terrain);const w=W+(hex?(H-1)*.5+.15:0),d=hex?(H-1)*.8660254+1.2:H;
   const night=isDark();
   const {x,z}=baseCenter;
   const t=Math.max(.45,Math.min(1.3,w/37));
   if(!hex){
     const h=level??0;
     shadow(terrain,w*1.045,d*1.06,x+.45,h-t-.28,z+.56,.35);
     mesh(terrain,box(w+.33,t*.6,d+.33,.104),0x626e7b,x,h-t*.70,z);
     mesh(terrain,box(w+.47,t*.57,d+.47,.098),night?0x3c495b:0xd9dfe2,x,h-t*.315,z);
     mesh(terrain,box(w+.12,.082,d+.12,.025),night?0x586679:0xb6bfc7,x,h-.049,z);
   }
   const floors=[],walls=[],dims=[],plinth=[],blocks=[],inset=[],marks=[];
   const {visible,known,reveal,gate}=frame;
   const layer=level??0,hidden=new Set();
   const isWall=p=>reveal?map.walls[p]||(gate&&map.door?.includes(p)):known.has(p);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){
     const p=index(x,y,layer),v=cell(p);
     const unseen=visible&&!visible.has(p),val=unseen&&!reveal?(night?0x151c29:0x81929f):
       night?((x+y)%2?0x263448:0x29374b):((x+y)%2?0xe5e9ee:0xe3e7eb);
     if(unseen)hidden.add(p);
     if(hex)plinth.push([v.x,-.205,v.z]);
     floors.push([v.x,layer-.033,v.z,1,1,1,0,val]);
     if(!hex&&x%4===0&&y%4===0&&x&&y&&!unseen)marks.push([x-.5,layer+.006,y-.5]);
   }
   const wallHeight=D>1?.977:Math.min(1.84,1.07+W*.016);
   for(let p=0;p<map.walls.length;p++){
     if(!isWall(p))continue;
     const v=cell(p);
     if(level!==null&&v.y!==level)continue;
     walls.push([v.x,v.y+wallHeight*.5,v.z,1,1,1,0,night?(hidden.has(p)?0x43516a:0x6e819b):(hidden.has(p)?0x697481:0x48535f)]);
     blocks.push(p);
     if(v.y===layer)dims.push([v.x,v.z]);
     if(D>1&&level===null&&map.walls[p+W*H])continue;
     const overhead=frame.spine&&v.y===1&&!map.walls[p-W*H];
     inset.push([v.x,v.y+wallHeight,v.z,1,1,1,0,overhead?0x819ed6:night?(hidden.has(p)?0x526481:0x91a5bf):(hidden.has(p)?0x808b96:0x596675)]);
   }
   if(plinth.length)instances(terrain,cyl(.576,.372,6),mat(0xa5b1bf),plinth);
   instances(terrain,hex?cyl(.566,.064,6):box(.976,.064,.976),mat(0xffffff),floors);
   if(marks.length)instances(terrain,cyl(.056,.009,10),mat(0x9aa7b1,true),marks);
   if(dims.length&&!$('xray').checked&&gesture?.type!=='paint'){
     const mul=Math.min(52,2048/Math.max(w,d));
     softPlane(terrain,w,d,x,layer+.012,z,g=>{
       g.scale(mul,mul);g.translate(w/2-x,d/2-z);
       for(const [off,blur,alpha] of [[.58,.52,.23],[.09,.24,.27]]){
         g.filter='blur('+blur*mul+'px)';g.fillStyle='rgba(22,33,46,'+alpha+')';
         g.beginPath();for(const [a,b] of dims)g.rect(a-.50+off,b-.50+off*.47,1,1);g.fill()
       }
     },Math.round(w*mul),Math.round(d*mul));
   }
   wallMesh=wallInstances(hex?cyl(.564,wallHeight,6):box(.99,wallHeight,.99,.046),walls);
   if(wallMesh)wallMesh.userData.cells=blocks;
   wallInstances(hex?cyl(.517,.036,6):box(.911,.037,.911,.017),inset);
 }
 function trace(points,tint,dash=false,lift=.075,width=.13){
   const bars=[],dots=[],paint=mat(tint,true);
   if(D>1)points=points.flatMap((to,i)=>{
     const from=points[i-1];
     if(!from||from.y===to.y)return [to];
     const bend=(from.y<to.y?from:to).clone();bend.y=Math.max(from.y,to.y);
     return [bend,to]
   });
   for(let i=1;i<points.length;i++){
     const from=points[i-1],to=points[i];
     if(level!==null&&from.y!==level&&to.y!==level)continue;
     const mid=from.clone().lerp(to,.5);const dx=to.x-from.x,dz=to.z-from.z;
     if(to.y!==from.y){
       if(level===null)mesh(overlay,cyl(width*.58,Math.abs(to.y-from.y),10),paint,mid.x,mid.y+lift,mid.z)
     }else if(dx||dz){
       bars.push([mid.x,mid.y+lift,mid.z,Math.hypot(dx,dz)*(dash?.64:1.04),width*.35,width,-Math.atan2(dz,dx)]);
       if(!dash)dots.push([mid.x+dx*.5,mid.y+lift,mid.z])
     }
   }
   instances(overlay,box(1,1,1),paint,bars);
   instances(overlay,cyl(width*.5,width*.36,12),paint,dots)
 }
 function buildOverlay(){
   clear(overlay);
   const geo=hex?cyl(.53,.046,6):box(.928,.046,.928,.022);
   function cells(list,tint,top,lift){
     const active=list.filter(v=>level===null||v[2]===level).map(point);
     instances(overlay,geo,mat(tint,true),active.map(v=>[v.x,v.y+lift,v.z]));
     if(top)instances(overlay,geo,mat(top,true),active.map(v=>[v.x,v.y+lift+.006,v.z,.79,1,.79]));
     return active
   }
   // Mark projected footprints on terrain. An upper module needs no
   // second floating tile, except in a single-height cross-section.
   const footprint=list=>D===1||level!==null?list:list.filter(q=>q[2]===list[0][2])
     .map(([x,y,z])=>[x,y,frame.ground?.[x+W*y]??z]);
   if(frame.index>0)cells(footprint(frame.start),0xa0a9b2,0xe1e5e7,.031);
   cells(frame.sweep||[],0xffb83e,0xffdf9a,.047);
   cells(footprint(frame.goal),0x019b72,0x89ebc3,.064);
   if($('route').checked){
     trace(frame.route.map(cell),0xff5814,true,.116,W>=30?.20:.12);
     trace(frame.history.map(cell),isDark()?0x47cfbd:0x007c77,false,.126,W>=30?.16:.10);
   }
   trace((frame.transfer||[]).map(point),0xe38700,true,.14,.135);
   const extra=$('extraKey');
   extra.hidden=!frame.sweep?.length&&!frame.transfer?.length;
   extra.innerHTML='<i class="reserved"></i>'+(frame.sweep?.length?'Sweep':'Transfer')
 }
 function skin(part){
   if(part.design||frame.spine)return 'spine/'+(part.design||frame.key)+'/'+(part.id===0?'hub':part.id>=3?'pod':'rail');
   return frame.key==='track'&&part.id===0?'lead':frame.key
 }
 function moduleAt(parent,part,tint){
   const m=mesh(parent,housing(skin(part),tint),plastic);
   m.userData.moduleId=part.id;return m
 }
 const mean=vs=>vs.length?vs.reduce((v,q)=>v.add(q),V()).divideScalar(vs.length):baseCenter.clone();
 const getTint=p=>p.locked?0xff3274:p.moving?0xffb31a:(p.design||frame.spine)&&p.id>=3?
   ({cradle:0x098d81,compass:0x296cbc,saddle:0x7754bc,switchback:0xc24169})[p.design||frame.key]:colors.orange;
 const marker=mesh(scene,cyl(.61,.033,24),mat(0x0d8972,true));
 marker.visible=false;
 const hoverGroup=group(scene);
 const guide=mesh(scene,cyl(.078,1,12),0xffbe48);
 const links=[0,1].map(()=>mesh(scene,cyl(.096,1,16),0xffb32f));
 guide.visible=false;
 // The yellow shoe covers only its share of a split footprint. Render
 // the struts at their actual lengths instead of stretching the body.
 function drawSkids(){
   links.forEach((link,i)=>{
     const ends=frame.links?.[i];
     link.visible=!!ends&&level===null;
     if(!link.visible)return;
     const [a,b]=ends.map(q=>point(q).add(V(0,.5,0))),v=b.clone().sub(a);
     link.position.copy(a.lerp(b,.5));link.scale.y=v.length();
     link.quaternion.setFromUnitVectors(up,v.normalize())
   });
   guide.visible=!!frame.tether&&level===null;
   if(guide.visible){
     const a=point(frame.tether),b=point(frame.parts[2].at),d=b.clone().sub(a);
     guide.position.copy(a.lerp(b,.5));guide.scale.y=d.length();
     guide.quaternion.setFromUnitVectors(up,d.normalize())
   }
   let n=0;
   const add=(x,y,z,w,h,d,c)=>{
     const o=supports.children[n++]||mesh(supports,box(1,1,1),c);
     o.material=mat(c);o.visible=true;o.position.set(x,y,z);o.scale.set(w,h,d)
   };
   for(const {x,y,w,d,top,bottom} of frame.pads||[]){
     if(level!==null&&level!==bottom)continue;
     const h=top-bottom,shoe=Math.min(.105,h);
     add(x,bottom+shoe/2,y,w*.91,shoe,d*.91,0xffb329);
     add(x,bottom+(h+.05)/2,y,w*.52,h+.05,d*.52,0x515f70);
     add(x,top-h*.18,y,w*.68,h*.36+.018,d*.68,0xffae15)
   }
   for(;n<supports.children.length;n++)supports.children[n].visible=false
 }
 function robot(){
   const {parts,key}=frame;
   drawSkids();
   const signature=key+parts.map(p=>p.id).join(',');
   if(signature!==modelKey){
     modelKey=signature;clear(body);unitMeshes=parts.map(p=>{
       const m=moduleAt(body,p,getTint(p));
       m.userData.shadow=shadow(body,1.19,1.19,0,.034,0,.54);return m
     })
   }
   const all=parts.map(p=>point(p.at));
   if(!parts.length){clear(sample);miniKey='';previewDirty=true;miniSpan=V(3,3,3);marker.visible=false;return}
   for(const [i,p] of parts.entries()){
     const obj=unitMeshes[i],v=all[i];
     obj.geometry=housing(skin(p),getTint(p));obj.position.copy(v);
     obj.rotation.y=-(p.angle||0);obj.visible=level===null||Math.round(v.y)===level;
     const under=obj.userData.shadow;
     under.position.set(v.x+.044,(level??0)+.035,v.z+.027);
     under.visible=obj.visible;under.material.opacity=1/(1+(v.y-(level??0))*.65)
   }
   const avg=mean(all),sel=parts.find(p=>p.id===selection?.id);
   marker.visible=!!sel&&(level===null||Math.round(sel.at[2])===level);
   if(sel){
     marker.position.copy(point(sel.at));marker.position.y+=.048;
     $('pickedInfo').textContent=(sel.locked?'Motor offline':sel.moving?'Transferring':'On body')+' · '+format(sel.at);
   }
   if(following)center=sel?point(sel.at):avg;
   // No preview redraw is needed during rigid whole-body translations.
   const local=all.map(v=>v.clone().sub(avg));
   const stamp=key+JSON.stringify(parts.map((p,i)=>[...local[i].toArray().map(v=>v.toFixed(3)),p.angle,getTint(p)]));
   if(stamp===miniKey)return;
   miniKey=stamp;clear(sample);
   parts.forEach((p,i)=>{
     const obj=moduleAt(sample,p,getTint(p));obj.position.copy(local[i]);obj.rotation.y=-(p.angle||0)
   });
   const bounds=new T.Box3().setFromObject(sample);
   miniCenter=bounds.getCenter(V());const size=bounds.getSize(V());
   shadow(sample,size.x*1.14,size.z*1.14,miniCenter.x,bounds.min.y-.018,miniCenter.z,.41);
   miniSpan=size;previewDirty=true
 }
 function frameUpdate(f){
   const reset=!map||map!==f.map||f.key!==frame?.key;
   if(f.key!==frame?.key||(f.key==='cube'||f.spine)&&map!==f.map)$('xray').checked=f.spine||f.key==='cube'&&f.map.kind!=='step'&&f.map.kind!=='clutter';
   frame=f;map=f.map;W=map.W;H=map.H;D=map.D||1;hex=f.key==='hex';
   const oldLevel=level;
   level=D>1?f.level??null:null;
   if(reset){
     baseCenter=point([(W-1)/2,(H-1)/2,level??(D-1)*.5]);center=baseCenter.clone();
     scale=1;follow(false);dismiss();hoverGroup.clear();wallStamp=overlayStamp=undefined
   }
   if(oldLevel!==level&&!reset){
     const y=level??(D-1)*.5;
     center.y+=y-baseCenter.y;baseCenter.y=y
   }
   if(wallStamp!==f.terrain||reset){wallStamp=f.terrain;buildTerrain()}
   if(overlayStamp!==f.overlay||reset){overlayStamp=f.overlay;buildOverlay()}
   robot();refresh()
 }
 function orbit(camera,origin,angle,tilt,width,height){
   camera.position.copy(origin).addScaledVector(V(Math.sin(angle)*Math.cos(tilt),Math.sin(tilt),Math.cos(angle)*Math.cos(tilt)),350);
   camera.lookAt(origin);camera.near=.1;camera.far=850;
   camera.left=-width/2;camera.right=width/2;camera.top=height/2;camera.bottom=-height/2;
   camera.updateProjectionMatrix();camera.updateMatrixWorld()
 }
 function fitSpan(x,y,z,a,t,ratio){
   const s=Math.abs(Math.sin(a)),c=Math.abs(Math.cos(a));
   return Math.max(c*x+s*z,ratio*(Math.sin(t)*(s*x+c*z)+Math.cos(t)*y))
 }
 function cameraSetup(){
   const ratio=cw/ch;
   baseSpan=fitSpan(W,level===null?Math.max(D,1.8):1.8,H, yaw,elevation,ratio);
   if(hex){
     const corners=[[0,0],[W-1,0],[0,H-1],[W-1,H-1]].map(q=>point(q).sub(baseCenter));
     baseSpan=Math.max(...corners.map(v=>Math.max(2*Math.abs(v.x*Math.cos(yaw)-v.z*Math.sin(yaw))+1.8,
       (2*Math.abs(v.x*Math.sin(yaw)+v.z*Math.cos(yaw))*Math.sin(elevation)+2.7)*ratio)))
   }
   const span=baseSpan/(scale*Math.min(cw<600?.89:.866,1-Math.min(ch*.46,cw<600&&hex?187:105)/ch));
   orbit(cam,center,yaw,elevation,span,span/ratio);
   cam.setViewOffset(cw,ch,cw<600?0:-8,cw<600?-9:-7,cw,ch)
 }
 const observer=new ResizeObserver(()=>{previewDirty=true;refresh()});observer.observe(canvas);observer.observe(thumb);
 function refresh(){if(!dirty)dirty=requestAnimationFrame(render)}
 function render(){
   dirty=0;if(!frame||!canvas.clientWidth||!canvas.clientHeight)return;
   if(cw!==canvas.clientWidth||ch!==canvas.clientHeight){
     cw=canvas.clientWidth;ch=canvas.clientHeight;renderer.setSize(cw,ch,false)
   }
   cameraSetup();renderer.render(scene,cam);pins();axes();labels();
   if(previewDirty&&thumb.clientWidth&&thumb.clientHeight){
     const w=thumb.clientWidth,h=thumb.clientHeight;
     if(detail.domElement.width!==Math.floor(w*detail.getPixelRatio())||detail.domElement.height!==Math.floor(h*detail.getPixelRatio()))detail.setSize(w,h,false);
     const s=fitSpan(miniSpan.x,miniSpan.y,miniSpan.z,miniYaw,miniTilt,w/h)*1.13;
     orbit(mini,miniCenter,miniYaw,miniTilt,s,s*h/w);detail.render(preview,mini);previewDirty=false
   }
 }
 function project(v){
   const a=v.clone().project(cam);return [(a.x+1)*cw/2,(1-a.y)*ch/2]
 }
 function labels(){
   const layer=$('labels');
   if(!$('ids').checked){layer.replaceChildren();return}
   const seen=new Set(),nodes=[];
   for(const obj of unitMeshes.slice().sort((a,b)=>b.position.y-a.position.y)){
     if(!obj.visible)continue;
     const [x,y]=project(obj.position.clone().add(V(0,frame.spine||frame.key==='cube'?1.02:.85,0)));
     if([...seen].some(([u,v])=>Math.abs(u-x)<23&&Math.abs(v-y)<19))continue;
     seen.add([x,y]);
     const tag=document.createElement('span');tag.textContent=String(obj.userData.moduleId+1).padStart(2,'0');
     tag.style.left=x+'px';tag.style.top=y+'px';nodes.push(tag)
   }
   layer.replaceChildren(...nodes)
 }
 // Render the very same meshes to a high-resolution plate. The preview
 // renderer is reused, so exports never allocate extra WebGL contexts.
 function portrait(parts,yaw=.59,tilt=.59,spread=1,width=1440,design=null){
   const photo=world(),units=group(photo),camera=mini.clone(),height=Math.round(width*.65);
   for(const part of parts){
     const p=design?{...part,design}:part;
     const obj=moduleAt(units,p,getTint(p)),v=(design?V(p.at[0],p.at[2],p.at[1]):point(p.at)).multiplyScalar(spread);
     obj.position.copy(v);obj.rotation.y=-(p.angle||0)
   }
   const bounds=new T.Box3().setFromObject(units),mid=bounds.getCenter(V()),size=bounds.getSize(V());
   for(const obj of units.children){
     const v=obj.position;
     shadow(photo,1.15,1.15,v.x+.06,bounds.min.y-.012,v.z+.04,.36/(1+v.y-bounds.min.y))
   }
   const span=fitSpan(size.x,size.y,size.z,yaw,tilt,width/height)*1.14;
   orbit(camera,mid,yaw,tilt,span,span*height/width);
   const ratio=detail.getPixelRatio();
   try{
     detail.setPixelRatio(1);detail.setSize(width,height,false);
     detail.render(photo,camera);return thumb.toDataURL('image/png')
   }finally{
     clear(photo);detail.setPixelRatio(ratio);previewDirty=true;refresh()
   }
 }
 function mapPhoto(){renderer.render(scene,cam);return canvas.toDataURL('image/png')}
 function glb(parts,spread=1){
   const points=parts.map(p=>point(p.at)),mid=mean(points);
   mid.y=Math.min(...points.map(v=>v.y));
   return assemblyGLB(parts.map((p,i)=>({
     geometry:housing(skin(p),getTint(p)),name:'Module '+String(p.id+1).padStart(2,'0'),
     point:points[i].sub(mid).multiplyScalar(spread).toArray(),angle:p.angle||0
   })))
 }
 function pins(){
   for(const key of ['start','goal']){
     const el=$(key+'Pin'),vs=frame[key].filter(a=>level===null||a[2]===level).map(point);
     el.hidden=!vs.length||following||key==='start'&&frame.index>0||frame.index>0&&frame.end&&key==='goal';
     if(el.hidden)continue;
     const [x]=project(mean(vs)),y=Math.min(...vs.map(v=>project(v.add(V(0,key==='start'?1.04:.36,0)))[1]));
     el.style.left=x+'px';el.style.top=y+'px';
   }
 }
 let compass='';
 function axes(){
   const stamp=yaw+','+elevation;if(stamp===compass)return;compass=stamp;
   const g=$('axes').firstElementChild;
   const a=[['X',V(1,0,0),'#e4592a'],['Y',V(0,0,1),'#0d9d78'],['Z',V(0,1,0),'#5073cb']];
   g.innerHTML=a.map(([s,v,c])=>{
     v.transformDirection(cam.matrixWorldInverse);const x=23*v.x,y=-23*v.y;
     return '<g fill="'+c+'"><path d="M0 0L'+x+' '+y+'" stroke="'+c+'" stroke-width="1.8"/><circle cx="'+x+'" cy="'+y+'" r="7"/><text x="'+x+'" y="'+(y+3.1)+'" fill="white" font-size="9" font-weight="700" text-anchor="middle">'+s+'</text></g>'
   }).join('')
 }
 const ray=new T.Raycaster();
 function cast(e){
   const b=canvas.getBoundingClientRect();
   ray.setFromCamera(new T.Vector2(2*(e.clientX-b.left)/cw-1,1-2*(e.clientY-b.top)/ch),cam)
 }
 function surface(z){
   return ray.ray.intersectPlane(new T.Plane(up,-z),V())
 }
 function hit(e,inspect=false,planeZ){
   cast(e);
   if(inspect){
     const mod=ray.intersectObjects(unitMeshes.filter(m=>m.visible),false)[0];
     if(mod)return {id:mod.object.userData.moduleId}
   }
   if((inspect||mode==='erase')&&wallMesh){
     const wall=ray.intersectObject(wallMesh,false)[0];
     if(wall)return {p:wallMesh.userData.cells[wall.instanceId]}
   }
   const z=planeZ??level??(D>1?coords(map.start)[2]:0),pos=surface(z);
   if(!pos)return {};
   let y=pos.z/(hex?.866025403784:1),x=pos.x-(hex?.5*y:0);
   let i=Math.round(x),j=Math.round(y);
   if(hex){
     const k=Math.round(-x-y),a=Math.abs(i-x),b=Math.abs(j-y),c=Math.abs(x+y+k);
     if(a>b&&a>c)i=-j-k;else if(b>c)j=-i-k
   }
   if(i<0||i>=W||j<0||j>=H)return {};
   return {p:index(i,j,z)}
 }
 function format(q){return q.slice(0,D===1?2:3).map(x=>+x.toFixed(2)).join(', ')}
 function dismiss(){selection=null;$('pick').hidden=true;marker.visible=false;refresh()}
 function pick(e){
   const h=hit(e,true);dismiss();
   if(h.id===undefined&&h.p===undefined)return;
   stop();selection=h;$('pick').hidden=false;
   const mod=h.id!==undefined;
   $('track').hidden=!mod;
   $('picked').textContent=mod?'Module '+String(h.id+1).padStart(2,'0'):frame.visible&&!frame.reveal&&!frame.visible.has(h.p)?'Unobserved cell':
     map.walls[h.p]||frame.gate&&map.door?.includes(h.p)?'Wall':h.p===map.goal?'Goal anchor':h.p===map.start?'Start anchor':'Free cell';
   if(!mod)$('pickedInfo').textContent=(hex?'q, r':D>1?'x, y, z':'x, y')+' · '+format(coords(h.p));
   robot();refresh()
 }
 function follow(on){
   following=on;$('focus').classList.toggle('active',on);
   $('focus').setAttribute('aria-pressed',on);$('focus').title=on?'Release camera (R)':'Follow robot (R)'
 }
 function focus(){
   if(!frame)return;
   follow(true);robot();cameraSetup();
   const size=new T.Box3().setFromObject(body).getSize(V());
   scale=Math.min(20,Math.max(1.2,baseSpan/Math.max(5,fitSpan(size.x,size.y,size.z,yaw,elevation,cw/ch))* .7));
   refresh()
 }
 function fit(){if(!frame)return;follow(false);scale=1;center=baseCenter.clone();refresh()}
 function preset(k){
   [yaw,elevation]=({iso:[PI/4,Math.atan(1/Math.sqrt(2))],top:[0,half-.0001],side:[half,.11],front:[0,.11]})[k]||[.53,.78];
   $('view').value=k;fit()
 }
 function zoom(factor,at){
   if(!frame||!cw)return;
   const z=level??center.y;
   if(at)cast(at);
   const a=at?surface(z):null;
   scale=Math.max(.42,Math.min(32,scale*factor));cameraSetup();
   if(at&&a&&!following){cast(at);const b=surface(z);if(b)center.add(a.sub(b))}
   refresh()
 }
 function pan(dx,dy){
   const k=(cam.right-cam.left)/cw;follow(false);
   center.addScaledVector(V(1,0,0).applyQuaternion(cam.quaternion),-dx*k);
   center.addScaledVector(V(0,1,0).applyQuaternion(cam.quaternion),dy*k);refresh()
 }
 function hover(e){
   if(!map||!cw)return;
   const h=hit(e,false);hoverGroup.clear();
   $('cursor').textContent=h.p===undefined?'':format(coords(h.p));
   if(mode==='view'){
     const selectable=unitMeshes.some(o=>o.visible&&project(o.position).every((value,k)=>Math.abs(value-[e.offsetX,e.offsetY][k])<cw/(cam.right-cam.left)*2));
     const overRobot=selectable&&hit(e,true).id!==undefined;
     canvas.style.cursor=overRobot||onGoal(e)?'pointer':'grab';
   }else canvas.style.cursor='';
   if(h.p!==undefined&&!['view','pan'].includes(mode)){
     const v=cell(h.p),col=mode==='erase'?0xe74252:mode==='goal'?0x00ab74:0xff6427;
     mesh(hoverGroup,hex?cyl(.54,.068,6):box(.97,.068,.97),mat(col,true),v.x,v.y+(map.walls[h.p]?(D>1?1.04:Math.min(1.84,1.07+W*.016)+.07):.154),v.z)
   }
   if(hoverGroup.children.length||mode!=='view')refresh()
 }
 const pointers=new Map();let gesture=null;
 const dist=()=>{const [a,b]=pointers.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};
 function onGoal(e){
   const z=coords(map.goal)[2];
   if(level!==null&&level!==z)return false;
   const p=hit(e,false,z).p;
   return frame.goal.some(q=>index(...q)===p)
 }
 function anchorDrag(e){
   if(following)return null;
   const h=hit(e,true);
   const key=h.id!==undefined?(frame.index===0?'start':null):onGoal(e)?'goal':null;
   if(!key)return null;
   const start=coords(map[key]);
   cast(e);const from=surface(start[2]);
   return from?{key,start,from}:null
 }
 function moveAnchor(e){
   const {key,start,from}=gesture.anchor;
   cast(e);const to=surface(start[2]);if(!to)return;
   const dy=(to.z-from.z)/(hex?Math.sqrt(.75):1),dx=to.x-from.x-(hex?.5*dy:0);
   const x=start[0]+Math.round(dx),y=start[1]+Math.round(dy);
   if(x<0||x>=W||y<0||y>=H)return;
   const p=index(x,y,start[2]);
   if(p!==map[key]){gesture.last=p;edit(key,p,'paint')}
 }
 function paint(e){
   const {p}=hit(e);
   if(p===undefined||gesture.last===p)return;
   const [x,y,z]=coords(p);
   if(gesture.last!==undefined&&['wall','erase'].includes(mode)){
     const [a,b,c]=coords(gesture.last),n=Math.max(Math.abs(x-a),Math.abs(y-b));
     if(z===c)for(let j=1;j<n;j++)edit(mode,index(Math.round(a+(x-a)*j/n),Math.round(b+(y-b)*j/n),z),'paint')
   }
   gesture.last=p;edit(mode,p,'paint')
 }
 function finish(){
   const pending=gesture;
   gesture=null;canvas.classList.remove('grabbing');canvas.style.cursor='';
   if(pending?.type==='paint')edit(mode,pending.last,'commit');
   if(pending?.type==='move'&&pending.last!==undefined)edit(pending.anchor.key,pending.last,'commit')
 }
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
   if(!frame||!cw)return;
   canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);
   if(pointers.size>1){finish();return}
   const type=e.button||e.shiftKey||mode==='pan'?'pan':mode==='view'?'orbit':'paint';
   gesture={type,x:e.clientX,y:e.clientY,moved:false,anchor:type==='orbit'?anchorDrag(e):null};
   canvas.style.cursor='';
   if(type==='paint'){dismiss();stop();paint(e)}
   else canvas.classList.add('grabbing')
 };
 canvas.onpointermove=e=>{
   const prev=pointers.get(e.pointerId);
   if(!prev)return hover(e);
   const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
   if(pointers.size>1){
     const d=dist();pointers.set(e.pointerId,e);if(d>1){pan(dx*.5,dy*.5);zoom(dist()/d)}return
   }
   pointers.set(e.pointerId,e);
   if(!gesture)return;
   if(gesture.type==='paint'){paint(e);hover(e);return}
   if(!gesture.moved&&Math.hypot(gesture.x-e.clientX,gesture.y-e.clientY)<3)return;
   if(!gesture.moved&&gesture.anchor){gesture.type='move';dismiss();stop()}
   gesture.moved=true;
   if(gesture.type==='move')moveAnchor(e);
   else if(gesture.type==='pan')pan(dx,dy);
   else{
     yaw-=dx*.008;elevation=Math.max(.045,Math.min(half-.0001,elevation+dy*.008));
     $('view').value='free';refresh()
   }
 };
 canvas.onpointerup=e=>{
   if(gesture?.type==='orbit'&&!gesture.moved)pick(e);
   pointers.delete(e.pointerId);finish()
 };
 canvas.onpointercancel=e=>{pointers.delete(e.pointerId);finish()};
 canvas.onpointerleave=()=>{hoverGroup.clear();$('cursor').textContent='';refresh()};
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-Math.sign(e.deltaY)*Math.min(.3,Math.abs(e.deltaY)*.002)),e)},{passive:false});
 thumb.onpointerdown=e=>thumb.setPointerCapture(e.pointerId);
 thumb.onpointermove=e=>{
   if(!thumb.hasPointerCapture(e.pointerId))return;
   miniYaw-=e.movementX*.014;miniTilt=Math.max(.05,Math.min(1.55,miniTilt+e.movementY*.018));previewDirty=true;refresh()
 };
 $('dismiss').onclick=dismiss;$('track').onclick=focus;
 $('focus').onclick=()=>following?fit():focus();$('enlarge').onclick=()=>{dismiss();focus();canvas.scrollIntoView({block:'nearest'})};
 $('fit').onclick=fit;$('plus').onclick=()=>zoom(1.25);$('minus').onclick=()=>zoom(.8);
 $('view').onchange=e=>preset(e.target.value);$('axes').onclick=()=>preset('angled');
 function recolor(){if(frame){buildTerrain();buildOverlay();refresh()}}
 return {update:frameUpdate,dismiss,refresh,recolor,portrait,mapPhoto,glb,parts:()=>frame.parts,reset:()=>preset('angled'),project:q=>project(point(q))}
}
