"""Pictures and charts of study guide 3, planning.

    python3 research/guide-3-figures.py            draws everything
    python3 research/guide-3-figures.py charts     leaves the 3D pictures as they are
"""
import json,subprocess,sys
import numpy as np
from matplotlib.colors import LogNorm,ListedColormap
from matplotlib.patches import Rectangle
from PIL import Image
from figstyle import *
from plates import Board,Stage

out=folder('guide-3')
data=ROOT/'tmp/guide-3.json'
data.parent.mkdir(exist_ok=True)
subprocess.run(['node',str(ROOT/'research/guide-3-looks.js'),str(data)],check=True)
d=json.loads(data.read_text())
WAYS=[('Wide gap',59,316.24,'#b98a00'),('Medium gap',49,341.80,'#0b9a78'),('Narrow gap',39,491.72,'#5a3fd0')]

def shoot(image,name,size):
    image.resize(size,Image.LANCZOS).save(out/(name+'.jpg'),quality=91)
    print('figures/guide-3/'+name+'.jpg',flush=True)

if sys.argv[1:]!=['charts']:
    with Board() as b:
        for name,weight,at in (('way-wide',1,30),('way-medium',5,27),('way-narrow',25,20)):
            b.lab('fork',0,weights=[weight,4,2,1])
            shoot(b.plate(at,width=1840,height=1140,wide=33,middle=[23.5,13],tilt=.95),name,(920,570))
        wide=dict(width=1840,height=1120,wide=52,middle=[23.5,13],tilt=.95)
        # A map that the robot has to discover
        case=json.loads((ROOT/'examples/clutter-106.json').read_text())
        for radius,shots in ((2,((0,'fog-start'),(60,'fog-middle'),(None,'fog-end'))),):
            b.do('x=>{o={...L.defaults,...(x.o||x.options),vision:x.radius};map=x.map;populate();solve()}',case|{'radius':radius})
            b.ready()
            last=b.do('run.frames.length-1')
            for at,name in shots:
                shoot(b.plate(last if at is None else at,**wide),name,(920,560))
        for kind,at in (('fault',31),('door',31)):
            b.lab(kind,0)
            shoot(b.plate(at,**wide),kind,(920,560))
        for kind,test in (('tide','x>13&&x<16'),('relay','x===23'),('freight','x>19&&x<22')):
            b.lab(kind,0)
            at=b.do('()=>run.frames.findIndex(f=>{const x=f.p%map.W;return '+test+'})')
            shoot(b.plate(at,**wide),'course-'+kind,(920,560))
    with Stage() as stage:
        stage.plan('wall','hexagon','edge',modules=32,route=True)
        middle=np.mean(stage.modules(),0) if stage.seek(.5) else None
        shoot(stage.plate(.5,width=3230,height=1240,span=26,tilt=.32,center=[float(middle[0]),float(middle[1]),1.6]),'swarm',(1615,620))

# How much worse each way is than the best one
fig,ax=plt.subplots(figsize=(WIDE,1.52))
fig.subplots_adjust(left=.06,right=.85,top=.85,bottom=.25)
w=np.linspace(0,25,1001)
low=np.min([b+a*w for _,a,b,_ in WAYS],0)
ax.set_xlim(0,25); ax.set_ylim(-14,362)
for x in (2.556,14.992): ax.plot([x,x],[0,362],color=FAINT,lw=.7,ls=(0,(3,2)),zorder=1)
for name,a,b,c in WAYS: ax.plot(w,b+a*w-low,color=c,lw=1.8,zorder=3)
ends(ax,[(n,25,b+25*a-low[-1]) for n,a,b,_ in WAYS],22)
for x in (2.556,14.992): ax.plot([x],[0],'o',ms=5,color='white',mec=INK,mew=1.1,zorder=5)
for x,t in ((1.28,'wide'),(8.8,'medium gap is best'),(20,'narrow gap is best')):
    ax.text(x,352,t,ha='center',va='top',fontsize=7.5)
ax.set_xticks([0,2.6,5,10,15,20,25],['0','2.6','5','10','15','20','25'])
ax.set_yticks([0,100,200,300]); ax.set_xlabel('Weight of the distance'); ax.set_title('Points above the best way')
save(fig,out/'ways')

def ground(ax,m):
    """A flat map with its walls, seen from above."""
    W,H=m['W'],m['H']
    bare(ax)
    ax.set_xlim(-.6,W-.4); ax.set_ylim(H-.4,-.6); ax.set_aspect('equal')
    ax.add_patch(Rectangle((-.5,-.5),W,H,facecolor=FLOOR,edgecolor=FAINT,lw=.6))
    fill(ax,m,np.array(m['walls'],float),ListedColormap([WALL]),zorder=3)
    return W,H
def fill(ax,m,values,cmap,zorder=2,**more):
    W,H=m['W'],m['H']
    ax.pcolormesh(np.arange(W+1)-.5,np.arange(H+1)-.5,np.ma.masked_equal(np.array(values,float).reshape(H,W),0),
        cmap=cmap,lw=0,rasterized=True,zorder=zorder,**more)
def ends_of(ax,m):
    for q,c in ((m['start'],INK),(m['goal'],UP)):
        ax.add_patch(Rectangle((q%m['W']-.5,q//m['W']-.5),4,3,fill=False,edgecolor=c,lw=1,zorder=5))
def looks(ax,m,r,title):
    ground(ax,m)
    fill(ax,m,r['count'],AMOUNT,norm=LogNorm(1,77))
    ends_of(ax,m)
    ax.set_title(title,fontsize=8,pad=4)
    ax.text(0,-.045,f"{r['looks']:,} looks",transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)

fig,axes=plt.subplots(1,3,figsize=(WIDE,1.55))
fig.subplots_adjust(left=.002,right=.998,top=.9,bottom=.09,wspace=.045)
for ax,(k,t) in zip(axes,(('zero','No guess'),('point','Guess for one car'),('coupled','Guess that knows the gaps'))):
    looks(ax,d['fork']['map'],d['fork'][k],t)
save(fig,out/'looks')

# Free rows below every cell, and the guess at the start put together from it
m=d['fork']['map']; W,H=m['W'],m['H']
walls=np.array(m['walls']).reshape(H,W)
free=np.zeros((H,W),int)
for y in range(H-1,-1,-1):
    free[y]=np.where(walls[y],0,1+(free[y+1] if y+1<H else 0))
fig=plt.figure(figsize=(WIDE,1.95))
ax=fig.add_axes((.0,.1,.5,.78))
ground(ax,m)
shades=['#a8326f','#dc93b8','#e4eef0']
fill(ax,m,np.minimum(free,3),ListedColormap(shades),vmin=1,vmax=3)
ends_of(ax,m)
ax.set_title('Free rows from each cell down',fontsize=8,pad=4)
fig.legend([Rectangle((0,0),1,1,fc=c,ec='none') for c in shades],['1 row','2 rows','3 rows or more'],
    loc='lower left',bbox_to_anchor=(-.005,-.01),ncols=3,handlelength=1,handletextpad=.5,columnspacing=1.6)
ax=fig.add_axes((.6,.2,.39,.63))
rows=[('3 rows',59*10.36,0),('2 rows',49*10.36,79.16),('1 row',39*10.36,265.68)]
for y,(name,drive,build) in enumerate(rows):
    ax.barh(y,drive,height=.5,color='#aab4ba')
    if build: ax.barh(y,build-4,left=drive+4,height=.5,color='#a8326f')
    ax.text(drive+build+12,y,f'{drive+build:.1f}',va='center',fontsize=7.5,fontweight='bold' if y==1 else 'normal')
ax.set_yticks(range(3),[r[0] for r in rows]); ax.invert_yaxis(); ax.set_xlim(0,790)
ax.set_xticks([0,200,400,600]); ax.grid(axis='x'); ax.grid(False,axis='y')
ax.set_title('Points to the goal at least, if the robot gets as low as',fontsize=8,x=-.16)
ax.legend([Rectangle((0,0),1,1,fc=c,ec='none') for c in ('#aab4ba','#a8326f')],['driving','rebuilding'],
    loc='upper left',bbox_to_anchor=(-.03,-.12),ncols=2,handlelength=1,handletextpad=.5,columnspacing=1.6)
save(fig,out/'heights')

fig,axes=plt.subplots(1,2,figsize=(WIDE,2.2))
fig.subplots_adjust(left=.002,right=.998,top=.92,bottom=.06,wspace=.04)
for ax,(k,t) in zip(axes,(('joint','One gap at a time'),('coupled','Both gaps together'))):
    looks(ax,d['elbow']['map'],d['elbow'][k],t)
    for x,y,s,ha,va in ((18.6,4.6,'2 rows','left','center'),(29.5,12.1,'2 columns','center','bottom')):
        ax.text(x,y,s,ha=ha,va=va,fontsize=7,zorder=6,bbox=dict(fc='white',ec='none',alpha=.85,pad=1.2))
save(fig,out/'elbow')

# The battery as a second limit
fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.05))
fig.subplots_adjust(left=.075,right=.985,top=.87,bottom=.2,wspace=.28)
points=[('Wide gap',49.56,375.24,WAYS[0][3]),('Medium gap',48.70,390.80,WAYS[1][3]),('Narrow gap',59.48,530.72,WAYS[2][3])]
ax.axvspan(49,62,color='#f1f3f4',zorder=0)
ax.axvline(49,color=INK,lw=1)
ax.text(49.3,556,'battery of 49 EU: out of reach',fontsize=7.5,va='top',color=MUTED)
for name,e,j,c in points:
    ax.plot([e],[j],'o',ms=7,color=c,mec='white',mew=1,zorder=4)
    ax.annotate(name,(e,j),xytext=(7,0) if e>49 else (-7,0),textcoords='offset points',va='center',ha='left' if e>49 else 'right',fontsize=7.5)
ax.set_xlim(43.5,62); ax.set_ylim(340,565); ax.set_yticks([350,400,450,500,550]); ax.set_xticks([45,50,55,60])
ax.set_xlabel('Energy, EU'); ax.set_title('Score of the three ways')
keep=[(8,130),(10,112),(13,100)]; drop=[(12,125),(14.5,108)]
xs=[8,8,10,10,13,13,17]; ys=[145,130,130,112,112,100,100]
bx.fill_between([8,10,13,17],[130,112,100,100],145,step='post',color='#e4eef0',zorder=0)
bx.plot(xs,ys,color=FAINT,lw=1)
bx.plot(*zip(*keep),'o',ms=7,color='#0b9a78',mec='white',mew=1,zorder=4)
bx.plot(*zip(*drop),'x',ms=6,color=LEVEL,mew=1.6,zorder=4)
for (x,y),t in zip(keep,('A','B','C')): bx.annotate(t,(x,y),xytext=(-8,-7),textcoords='offset points',ha='center',va='center',fontsize=8,fontweight='bold')
for (x,y),t in zip(drop,('D','E')): bx.annotate(t,(x,y),xytext=(9,0),textcoords='offset points',ha='center',va='center',fontsize=8,color=MUTED)
bx.set_xlim(6,17); bx.set_ylim(90,145); bx.set_xticks([8,10,12,14,16]); bx.set_yticks([100,120,140])
bx.set_xlabel('Energy spent, EU'); bx.set_title('Points paid by five candidates for one field')
save(fig,out/'battery')

# What it costs to see little
fig,ax=plt.subplots(figsize=(WIDE,1.95))
fig.subplots_adjust(left=.06,right=.985,top=.87,bottom=.21)
radii=list(range(1,9))+[0]
for x,k in enumerate(radii):
    r=d['clutter'][str(k)]
    ax.bar(x,r['E'],width=.56,color='#0b9a78' if r['ok'] else '#d5dbdf')
    ax.text(x,r['E']-6,f"{r['E']:.0f}"+('' if r['ok'] else '\ngave up'),ha='center',va='top',fontsize=7.5,linespacing=1.2,color='white' if r['ok'] else INK)
ax.axhline(200,color=INK,lw=.9,ls=(0,(4,3)))
ax.text(8.45,203,'battery',ha='right',va='bottom',fontsize=7.5)
ax.set_xticks(range(9),[str(k) if k else 'whole map' for k in radii]); ax.set_xlim(-.5,8.5); ax.set_ylim(0,232)
ax.set_yticks([0,50,100,150,200]); ax.set_xlabel('Cells that the sensors reach'); ax.set_title('Energy used, EU')
save(fig,out/'radius')

# Rivals
fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,1.6),width_ratios=(1.35,1))
fig.subplots_adjust(left=.125,right=.985,top=.85,bottom=.06,wspace=.42)
static=[r for r in table('missions') if r['group']=='static']
names=[('fixed','Fixed body'),('reactive','Reactive'),('greedy','Greedy'),('joint','Joint search')]
for y,(k,name) in enumerate(names):
    rows=[r for r in static if r['policy']==k]
    n=sum(r['ok'] for r in rows)
    assert len(rows)==288
    ax.barh(y,288,height=.52,color='#edf0f1'); ax.barh(y,n,height=.52,color='#0b9a78' if k=='joint' else '#8d99a0')
    ax.text(294,y,f'{n:.0f}',va='center',fontsize=7.5)
key=lambda r:(r['kind'],r['n'],r['seed'],r['profile'],r['initial'])
best={key(r):r for r in static if r['policy']=='joint' and r['ok']}
for y,(k,name) in enumerate(names[:3]):
    more=[100*(1-best[key(r)]['J']/r['J']) for r in static if r['policy']==k and r['ok']]
    v=statistics.mean(more); print(k,len(more),round(v,2))
    bx.barh(y,v,height=.52,color='#8d99a0'); bx.text(v+.7,y,f'{v:.1f}%',va='center',fontsize=7.5)
for a,t in ((ax,'Missions solved, of 288'),(bx,'Points saved by the joint search')):
    a.invert_yaxis(); a.set_xticks([]); a.grid(False); a.spines['bottom'].set_visible(False); a.set_title(t)
ax.set_yticks(range(4),[n for _,n in names]); ax.set_xlim(0,310)
bx.set_yticks(range(3),[n for _,n in names[:3]]); bx.set_xlim(0,42); bx.set_ylim(3.5,-.5)
for a in (ax,bx): a.tick_params(axis='y',labelcolor=INK)
save(fig,out/'rivals')

# ---- Pictures for the longer explanations ----
import heapq
from matplotlib.patches import FancyArrowPatch
def arrow(ax,a,b,color=INK,**more):
    ax.add_patch(FancyArrowPatch(a,b,**(dict(arrowstyle='-|>',mutation_scale=9,color=color,lw=1.2,zorder=6,shrinkA=0,shrinkB=0)|more)))
def box(ax,x,y,color,edge='white',**more):
    ax.add_patch(Rectangle((x+.03,y+.03),.94,.94,**(dict(facecolor=color,edgecolor=edge,lw=.7,zorder=3)|more)))
def tiles(ax,w,h,title=None,pad=4):
    bare(ax); ax.set_aspect('equal'); ax.set_xlim(-.06,w+.06); ax.set_ylim(h+.06,-.06)
    for x in range(w+1): ax.plot([x,x],[0,h],color=GRID,lw=.6,zorder=0)
    for y in range(h+1): ax.plot([0,w],[y,y],color=GRID,lw=.6,zorder=0)
    if title: ax.set_title(title,fontsize=8.5,pad=pad)

# One floor per shape, and lifts between them
def floors():
    m=d['fork']['map']; W,H=m['W'],m['H']; wall=np.array(m['walls']).reshape(H,W)
    fig,ax=plt.subplots(figsize=(WIDE,3.2)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0); bare(ax); ax.set_aspect('equal')
    def at(x,y,k): return (x+.62*(H-y),.52*(H-y)+k*17.5)
    route=d['fork']['coupled']['route']; rows=d['fork']['coupled']['rows']
    shown=[('4,4,4','3 rows of 4: drive'),('6,6','2 rows of 6: through the gap'),('12','1 row of 12: not needed')]
    for k,(name,label) in enumerate(shown):
        body=[int(v) for v in name.split(',')]
        corner=[at(0,0,k),at(W,0,k),at(W,H,k),at(0,H,k)]
        ax.add_patch(Polygon(corner,closed=True,facecolor='#f6f8f9',edgecolor=FAINT,lw=.8,zorder=10*k))
        ok=np.zeros((H,W),bool)
        for y in range(H):
            for x in range(W):
                ok[y,x]=all(y+j<H and x+n<=W and not wall[y+j,x:x+n].any() for j,n in enumerate(body))
        def strips(mask,color,z):
            for y in range(H):
                x=0
                while x<W:
                    if mask[y,x]:
                        e=x
                        while e<W and mask[y,e]: e+=1
                        ax.add_patch(Polygon([at(x,y,k),at(e,y,k),at(e,y+1,k),at(x,y+1,k)],closed=True,facecolor=color,edgecolor=color,lw=.2,zorder=z)); x=e
                    else: x+=1
        strips(ok,'#d9ebe6',10*k+1); strips(wall.astype(bool),'#aab4ba',10*k+2)
        ax.text(W+18,at(0,H/2,k)[1]+3,label,fontsize=8,va='center')
        print(name,ok.sum())
    def pieces(name): return [i for i,(p,s) in enumerate(route) if ','.join(map(str,rows[s]))==name]
    block,flat=pieces('4,4,4'),pieces('6,6')
    split=next(i for i,(a,b) in enumerate(zip(block,block[1:])) if b!=a+1)
    def line(ids,k,color):
        q=[at(route[i][0]%W+.5,route[i][0]//W+.5,k) for i in ids]; ax.plot(*zip(*q),color=color,lw=1.7,zorder=10*k+5); return q
    a=line(block[:split+1],0,UP); b=line(flat,1,UP); c=line(block[split+1:],0,UP)
    for p,q in ((a[-1],b[0]),(b[-1],c[0])): ax.plot([p[0],q[0]],[p[1],q[1]],color=INK,lw=1.1,ls=(0,(2,2)),zorder=18)
    for q,f in ((a[0],INK),(c[-1],UP)): ax.plot(*q,'o',ms=6,color=f,mec='white',mew=1,zorder=30)
    ax.set_xlim(-1,W+47); ax.set_ylim(-1.5,at(0,0,2)[1]+1); save(fig,out/'floors')
floors()

# How many places each shape has
def places():
    count=ask("""const E=require('./src/engine.js'),l=E.catalog(12),m=E.scenario('fork',0,12),W=m.W,H=m.H,w=m.walls;
        console.log(JSON.stringify(l.shapes.map(s=>{let k=0;const c=s.cells.map(E.xy);for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(c.every(([a,b])=>x+a<W&&y+b<H&&!w[(y+b)*W+x+a]))k++;return [s.rows.join(' + '),k]})))""")
    count.sort(key=lambda r:-r[1]); assert sum(r[1] for r in count)==62154
    fig,ax=plt.subplots(figsize=(WIDE,1.7)); fig.subplots_adjust(left=.06,right=.99,top=.86,bottom=.08)
    ax.bar(range(77),[r[1] for r in count],width=.72,color='#8fb7ac')
    for name,label in (('4 + 4 + 4','4 + 4 + 4'),('6 + 6','6 + 6'),('12','12')):
        i=next(i for i,r in enumerate(count) if r[0]==name); ax.bar(i,count[i][1],width=.72,color=UP)
        ax.annotate('%s: %d'%(label,count[i][1]),(i,count[i][1]),xytext=(i+(0 if i<60 else -3),1090-90*(name=='6 + 6')*0),ha='left' if i<60 else 'center',fontsize=7.5) if name!='6 + 6' else ax.annotate('6 + 6: %d'%count[i][1],(i,count[i][1]),xytext=(i+13,1090),ha='left',fontsize=7.5,arrowprops=dict(arrowstyle='-',color=FAINT,lw=.7))
    ax.set_xlim(-.8,76.8); ax.set_ylim(0,1190); ax.set_xticks([]); ax.set_yticks([0,500,1000]); ax.set_title('Places where each of the 77 shapes fits'); save(fig,out/'places')
places()

# A search by hand on seven fields
def net():
    fig,ax=plt.subplots(figsize=(WIDE,2.1)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0); bare(ax); ax.set_aspect('equal'); ax.set_xlim(-.7,10.2); ax.set_ylim(-1.98,1.72)
    at={'S':(0,0),'E':(1.6,-1.2),'A':(3.2,1.25),'B':(6.6,1.25),'C':(3.2,-.15),'D':(6.6,-.15),'G':(9.5,.4)}
    guess={'S':9,'E':9,'A':8,'B':4,'C':7,'D':3,'G':0}
    links=[('S','A',4),('A','B',5),('B','G',4),('S','C',3),('C','D',4),('D','G',3),('S','E',2)]
    best={('S','C'),('C','D'),('D','G')}
    for a,b,n in links:
        p,q=np.array(at[a]),np.array(at[b]); v=(q-p)/np.hypot(*(q-p)); good=(a,b) in best
        arrow(ax,p+.36*v,q-.38*v,color=UP if good else '#8d99a0',lw=1.8 if good else 1.1)
        x,y=(p+q)/2; ax.text(x,y,n,ha='center',va='center',fontsize=8.5,bbox=dict(fc='white',ec='none',pad=1.8),zorder=7)
    for k,(x,y) in at.items():
        ax.plot(x,y,'o',ms=21,color='#e4eef0' if k not in 'SG' else ('#ffd9c9' if k=='G' else '#dde4e6'),mec='white',zorder=5); ax.text(x,y,{'S':'Start','G':'Goal'}.get(k,k),ha='center',va='center',fontsize=8 if k in 'SG' else 9,fontweight='bold',zorder=8)
        ax.text(x,y-.47,'guess %d'%guess[k],ha='center',va='top',fontsize=7.5,color=MUTED,zorder=8)
    save(fig,out/'net')
net()

# The same small map, searched without and with a guess
def hand():
    w,h=11,7; wall={(5,y) for y in range(1,6)}; s,g=(1,3),(9,3)
    def search(use):
        guess=lambda p:(abs(p[0]-g[0])+abs(p[1]-g[1])) if use else 0
        heap=[(guess(s),guess(s),0,s)]; paid={s:0}; back={}; done=[]; n=0
        while heap:
            f,_,_,p=heapq.heappop(heap)
            if p in done: continue
            done.append(p)
            if p==g: break
            for v in ((1,0),(0,-1),(0,1),(-1,0)):
                q=(p[0]+v[0],p[1]+v[1])
                if not(0<=q[0]<w and 0<=q[1]<h) or q in wall or paid.get(q,99)<=paid[p]+1: continue
                paid[q]=paid[p]+1; back[q]=p; n+=1; heapq.heappush(heap,(paid[q]+guess(q),guess(q),n,q))
        way=[g]
        while way[-1]!=s: way.append(back[way[-1]])
        return done,paid,way,guess
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.25)); fig.subplots_adjust(left=.004,right=.996,top=.9,bottom=.06,wspace=.05)
    for ax,use,title in zip(axes,(0,1),('No guess','With a guess')):
        done,paid,way,guess=search(use); tiles(ax,w,h,'%s: %d looks'%(title,len(done)))
        for x,y in wall: box(ax,x,y,'#aab4ba')
        for p in done:
            box(ax,*p,'#d9ebe6' if p not in way else '#ffd9c9'); ax.text(p[0]+.5,p[1]+.52,paid[p]+guess(p),ha='center',va='center',fontsize=7.5,zorder=5)
        for p,t in ((s,INK),(g,UP)): ax.add_patch(Rectangle((p[0]+.03,p[1]+.03),.94,.94,fill=False,edgecolor=t,lw=1.4,zorder=6))
        print(title,len(done),paid[g])
    save(fig,out/'hand')
hand()

# Spare energy turned into speed
def sprint():
    fig,ax=plt.subplots(figsize=(WIDE,1.95)); fig.subplots_adjust(left=.06,right=.985,top=.87,bottom=.21)
    b=np.arange(14,50); D,Er,Tr=12,8,6
    score=[None if v<D+Er else 7*D-2*min(D,(v-D-Er)//2)+Er+2*Tr for v in b]
    ax.axvspan(14,20,color='#f1f3f4',zorder=0); ax.text(17,92,'no plan',ha='center',va='center',fontsize=7.5,color=MUTED)
    x=[v for v,s in zip(b,score) if s]; y=[s for s in score if s]
    ax.step(x+[50],y+[y[-1]],where='post',color='#0b9a78'); 
    for v,t,dy in ((20,'only cruising: 104',2),(40,'ten sprints: 84',2.5),(44,'all twelve: 80',2.5)):
        s=y[x.index(v)]; ax.plot(v,s,'o',ms=6,color='#0b9a78',mec='white',mew=1.2,zorder=5); ax.text(v+.4,s+dy,t,fontsize=7.5,va='bottom' if v!=20 else 'center')
    ax.set_xlim(14,50); ax.set_ylim(74,110); ax.set_yticks([80,90,100]); ax.set_xticks([15,20,25,30,35,40,45,50]); ax.set_xlabel('Energy in the battery'); ax.set_title('Points of the best plan'); save(fig,out/'sprint')
sprint()

# What one car sees
def rays():
    w,h=15,9; wall={(6,2),(6,3),(6,4),(10,5),(10,6),(3,7),(4,7)}; me=(3,4); r=5
    def clear(a,b):
        """The rule of the simulator: a straight line from middle to middle."""
        x,y=a; dx,dy=abs(b[0]-x),abs(b[1]-y); sx,sy=np.sign(b[0]-x),np.sign(b[1]-y); i=j=0
        while i<dx or j<dy:
            v=(2*i+1)*dy-(2*j+1)*dx
            if v==0 and (x+sx,y) in wall and (x,y+sy) in wall: return False
            if v<=0: x+=sx; i+=1
            if v>=0: y+=sy; j+=1
            if (x,y) in wall: return (x,y)==b
        return True
    fig,ax=plt.subplots(figsize=(WIDE,2.75)); fig.subplots_adjust(left=.0,right=1,top=.99,bottom=.01); tiles(ax,w,h)
    for x in range(w):
        for y in range(h):
            seen=abs(x-me[0])<=r and abs(y-me[1])<=r and clear(me,(x,y))
            if (x,y) in wall: box(ax,x,y,'#5b6f79' if seen else '#c9cfd6')
            elif not seen: box(ax,x,y,'#e6eaec')
    box(ax,*me,UP,zorder=5)
    for b in ((8,4),(8,2),(6,2),(4,7),(8,6)):
        ok=clear(me,b); end=np.array(b)+.5; a=np.array(me)+.5
        if not ok:
            t=next(t for t in np.linspace(0,1,2000) if tuple(np.floor(a+(end-a)*t).astype(int)) in wall); mid=a+(end-a)*t
            ax.plot([a[0],mid[0]],[a[1],mid[1]],color=INK,lw=1.1,zorder=7); ax.plot([mid[0],end[0]],[mid[1],end[1]],color=INK,lw=.8,ls=(0,(2,2)),zorder=7); ax.plot(*mid,'x',ms=6,mew=1.7,color='#b3261e',zorder=8)
        else: ax.plot([a[0],end[0]],[a[1],end[1]],color=INK,lw=1.1,zorder=7); ax.plot(*end,'o',ms=4,color=INK,zorder=8)
    save(fig,out/'rays')
rays()

# Hopeful or fearful
def hope():
    w,h=14,8; known=[(x,y) for x in range(5) for y in range(h)]; wall={(4,2),(4,3),(4,4)}
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.95)); fig.subplots_adjust(left=.004,right=.996,top=.88,bottom=.02,wspace=.05)
    for ax,title,fear in zip(axes,('Unknown places count as free','Unknown places count as walls'),(0,1)):
        tiles(ax,w,h,title)
        for x in range(w):
            for y in range(h):
                if (x,y) in wall: box(ax,x,y,'#5b6f79')
                elif (x,y) not in known: box(ax,x,y,'#8d99a0' if fear else '#e6eaec')
        box(ax,1,3,UP,zorder=5); ax.add_patch(Rectangle((12.03,3.03),.94,.94,fill=False,edgecolor=UP,lw=1.6,zorder=7))
        if fear: ax.plot(5,1.5,'x',ms=8,mew=2,color='#b3261e',zorder=8); ax.plot([1.5,1.5,4.75],[3,1.5,1.5],color=INK,lw=1.3,zorder=6)
        else: ax.plot([1.5,1.5,12.5],[3,1.5,1.5],color=INK,lw=1.3,zorder=6); arrow(ax,(12.5,1.5),(12.5,2.95))
    save(fig,out/'hope')
hope()

# The rules of the three courses, seen from above
def rules():
    fig,axes=plt.subplots(2,3,figsize=(WIDE,2.55)); fig.subplots_adjust(left=.004,right=.996,top=.92,bottom=.06,wspace=.07,hspace=.22)
    def body(ax,rows,x,y,color=UP):
        for j,n in enumerate(rows):
            for i in range(n): box(ax,x+i,y+j,color,zorder=4)
    for i,ax in enumerate(axes.flat):
        tiles(ax,11,5,(None if i>2 else ('Bridge','Lock','Belt')[i])); good=i<3
        ax.text(0,5.22,('two on each slat','both rings covered','six columns long','three on a slat','one ring is empty','too short')[i],fontsize=7.5,va='top',color=MUTED,clip_on=False)
        ax.text(11,5.2,'allowed' if good else 'forbidden',fontsize=7.5,va='top',ha='right',color='#0b7a60' if good else '#b3261e',clip_on=False,fontweight='bold')
    for ax in axes[:,0]:
        for x in range(3,8): ax.add_patch(Rectangle((x+.06,.0),.88,5,facecolor='#f3e3c0',edgecolor='#d9b871',lw=.7,zorder=1))
    body(axes[0,0],[6,6],2,1); body(axes[1,0],[4,4,4],3,1)
    for ax in axes[:,1]:
        ax.plot([2.5,2.5],[0,5],color='#7a4fd0',lw=1.6,zorder=2)
        for x in (2.5,7.5): ax.plot(x,1.5,'o',ms=9.5,mfc='none',mec='#7a4fd0',mew=1.8,zorder=8)
    body(axes[0,1],[6,4,2],2,1); body(axes[1,1],[4,4,4],2,1)
    for ax in axes[:,2]:
        ax.add_patch(Rectangle((0,.5),11,4,facecolor='#e4eef0',lw=0,zorder=1))
        for x in (.6,9.0): arrow(ax,(x,4.05),(x+1.3,4.05),color='#0b9a78')
    body(axes[0,2],[6,4,2],2,1); body(axes[1,2],[4,4,4],3,1)
    save(fig,out/'rules')
rules()

# How the work grows with the robot
def growth():
    rows=[r for r in table('missions') if r['group']=='static']
    fig,ax=plt.subplots(figsize=(WIDE,2.0)); fig.subplots_adjust(left=.075,right=.755,top=.88,bottom=.2); named=[]
    for k,name,c in (('point','Guess for one car',HUES['dodecahedron']),('joint','Guess that knows the gaps',HUES['hexagon'])):
        p=[(n,statistics.median(r['expanded'] for r in rows if r['policy']==k and r['n']==n)) for n in (6,8,12,16)]; print(k,p); dots(ax,p,c); named.append((name,*p[-1]))
    ax.set_yscale('log'); ax.minorticks_off(); ax.set_ylim(30,60000); ax.set_yticks([100,1000,10000],['100','1,000','10,000']); ax.set_xticks([6,8,12,16]); ax.set_xlim(5.5,16.3); ax.set_xlabel('Cars'); ax.set_title('Looks for a typical mission, on a scale of powers of ten')
    for name,x,y in named: ax.annotate(name,(x,y),xytext=(9,0),textcoords='offset points',fontsize=8,va='center',annotation_clip=False)
    save(fig,out/'growth')
growth()

# The timetable of a small swarm
def beats():
    run=ask("""const X=require('./src/crossing');const r=X.cross({shape:'cube',stance:'flat',course:X.course('open'),modules:8});
        console.log(JSON.stringify(r.events.map(e=>[e.id,e.t,e.d,e.from,e.to])))""")
    colors={0:UP,1:'#2f7bf6',2:'#0b9a78',3:'#a8326f',4:'#5a3fd0',5:'#b98a00'}
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.35),sharey=True); fig.subplots_adjust(left=.065,right=.995,top=.88,bottom=.17,wspace=.06)
    for ax,side,title in zip(axes,(-1,1),('Along the right side of the row','Along the left side')):
        for i,t,n,a,b in run:
            if t>21 or side not in (round(a[1]),round(b[1])): continue
            if (i,t)>(6,99): continue
            x0,x1=min(a[0],b[0])+9-.5,max(a[0],b[0])+9+.5
            ax.add_patch(Rectangle((t,x0),n,x1-x0,facecolor=colors.get(i,'#8d99a0'),alpha=.22,lw=0,zorder=2)); ax.plot([t,t+n],[a[0]+9,b[0]+9],color=colors.get(i,'#8d99a0'),lw=1.8,zorder=4)
        for i in range(6):
            first=next(e for e in run if e[0]==i)
            if round(first[4][1])==side: ax.text(first[1]-.25,first[3][0]+9,i+1,ha='right',va='center',fontsize=8,fontweight='bold')
        ax.set_title(title,fontsize=8.5); ax.set_xlim(-1,21); ax.set_ylim(-.8,13); ax.set_xlabel('Beat'); ax.set_xticks(range(0,21,4)); ax.set_yticks(range(0,13,2)); 
    axes[0].set_ylabel('Place along the way'); save(fig,out/'beats')
beats()
