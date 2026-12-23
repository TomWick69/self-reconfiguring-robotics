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
