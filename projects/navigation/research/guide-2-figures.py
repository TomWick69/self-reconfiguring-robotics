"""Pictures and charts for study guide 2 (motion).

python research/guide-2-figures.py             everything
python research/guide-2-figures.py courses     only this part
"""
import sys,math
from collections import defaultdict
import numpy as np
from matplotlib.patches import Rectangle,FancyArrowPatch
from PIL import Image
from figstyle import *
from plates import Board,Stage

out=folder('guide-2')

def keep(image,name,size):
    image.resize(size,Image.LANCZOS).save(out/(name+'.jpg'),quality=91,subsampling=0)
    print(name,flush=True)
def big(size):
    return dict(width=2*size[0],height=2*size[1])

# Drawings of cells, seen from above
AMBER,PALE='#e8a020','#fbe3b5'
def cells(ax,body,color,edge='white',**more):
    for x,y in body:
        ax.add_patch(Rectangle((x+.04,y+.04),.92,.92,facecolor=color,edgecolor=edge,lw=.8,**more))
def board(ax,w,h,title):
    bare(ax)
    ax.set_aspect('equal')
    ax.set_xlim(-.08,w+.08)
    ax.set_ylim(h+.08,-.08)
    for x in range(w+1): ax.plot([x,x],[0,h],color=GRID,lw=.6,zorder=0)
    for y in range(h+1): ax.plot([0,w],[y,y],color=GRID,lw=.6,zorder=0)
    ax.set_title(title,fontsize=8,pad=5)
def way(ax,points):
    ax.add_patch(FancyArrowPatch(path=None,posA=points[0],posB=points[-1],arrowstyle='-|>',mutation_scale=9,color=INK,lw=1.2,zorder=6)
        if len(points)==2 else FancyArrowPatch(points[-2],points[-1],arrowstyle='-|>',mutation_scale=9,color=INK,lw=1.2,zorder=6,shrinkA=0))
    if len(points)>2: ax.plot(*zip(*points[:-1]),color=INK,lw=1.2,zorder=6)
def steps():
    """The two ways in which a single module travels along the body."""
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.5))
    fig.subplots_adjust(left=.004,right=.996,top=.86,bottom=.13,wspace=.12)
    notes=['one cell step','two cell steps','needs the corner cell','no room, no move']
    for ax,title,note in zip(axes,('Slide','Turn a corner','Reserved cells','Blocked'),notes):
        board(ax,5,4,title)
        ax.text(0,-.05,note,transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)
    a,b,c,d=axes
    cells(a,[(1,2),(2,2),(3,2),(1,3),(2,3),(3,3)],UP); cells(a,[(1,1)],AMBER); cells(a,[(2,1)],PALE); way(a,[(1.5,1.5),(2.55,1.5)])
    cells(b,[(0,2),(1,2),(2,2),(0,3),(1,3),(2,3)],UP); cells(b,[(2,1)],AMBER); cells(b,[(3,1),(3,2)],PALE); way(b,[(2.5,1.5),(3.5,1.5),(3.5,2.6)])
    cells(c,[(0,2),(1,2),(2,2),(0,3),(1,3),(2,3)],UP); cells(c,[(0,1)],AMBER); cells(c,[(1,1),(2,1),(3,1),(3,2)],PALE); way(c,[(.5,1.5),(3.5,1.5),(3.5,2.6)])
    cells(d,[(0,2),(1,2),(2,2),(0,3),(1,3),(2,3)],UP); cells(d,[(2,1)],AMBER); cells(d,[(3,0),(3,1),(4,0),(4,1)],WALL); way(d,[(2.5,1.5),(3.1,1.5)])
    save(fig,out/'steps')
def hop():
    """A prism that rolls over its neighbors, and the height of its center."""
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,1.75),gridspec_kw={'width_ratios':[1.25,1]})
    fig.subplots_adjust(left=.004,right=.99,top=.87,bottom=.24,wspace=.16)
    bare(ax); ax.set_aspect('equal'); ax.set_xlim(-.1,5.1); ax.set_ylim(-.12,2.35); ax.set_title('A hexagonal prism rolls over its neighbors')
    r=1/math.sqrt(3)
    side=lambda x,y,t=0:[(x+r*math.cos(t+math.pi/6+k*math.pi/3),y+r*math.sin(t+math.pi/6+k*math.pi/3)) for k in range(6)]
    ax.plot([-.1,5.1],[0,0],color=INK,lw=1)
    for k in range(5): outline(ax,side(.5+k,r),'#e4e7eb',FAINT)
    # The mover rests in the dent between two neighbors and rolls over the one ahead.
    c0,pivot=(1,2.5*r),(1.5,2*r)
    a0,d=math.atan2(c0[1]-pivot[1],c0[0]-pivot[0]),math.dist(c0,pivot)
    for k,(turn,face) in enumerate(((0,'#ffd9c9'),(-math.pi/3,UP),(-2*math.pi/3,'#cfe0fd'))):
        x,y=pivot[0]+d*math.cos(a0+turn),pivot[1]+d*math.sin(a0+turn)
        outline(ax,side(x,y,turn),face,INK,zorder=3+(k==1))
    ax.plot(*pivot,'o',ms=4.5,color=INK,zorder=9)
    ax.annotate('shared edge',pivot,xytext=(2.65,1.25),fontsize=7.5,color=INK,va='center',arrowprops=dict(arrowstyle='-',color=FAINT,lw=.7),zorder=9)
    # height over four hops
    t=np.linspace(0,4,481)
    u=t%1
    angle=(1-np.cos(np.pi*u))*np.pi/3
    h=(np.sin(math.pi/6+angle)-.5)/.5*.36
    for k in range(4):
        m=(t>=k)&(t<=k+.5); bx.plot(t[m],h[m],color=UP); m=(t>=k+.5)&(t<k+1); bx.plot(t[m],h[m],color=DOWN)
    bx.set_title('Height of its center, in cube edges'); bx.set_xlabel('Beat'); bx.set_ylim(-.02,.42); bx.set_yticks([0,.36]); bx.set_xticks(range(5)); bx.set_xlim(0,4.02)
    save(fig,out/'hop')
MAIN=[('cube','flat','Cube on a face'),('hexagon','upright','Hexagonal prism, upright'),('triangle','upright','Triangular prism, upright'),
    ('cube','edge','Cube on an edge'),('triangle','edge','Triangular prism on an edge'),('hexagon','edge','Hexagonal prism on an edge'),
    ('dodecahedron','flat','Dodecahedron on a face'),('dodecahedron','blunt-turned','Dodecahedron on a blunt corner'),('octahedron','flat','Truncated octahedron')]
COURSES=[('open','Open\nfloor'),('around','Around\na wall'),('under','Under\na bar'),('gap','Gap'),('wall','Over\na wall'),('ledge','Ledge'),('window','Window'),('stairs','Stairs')]
def courses():
    """Which stance manages which course, out of three alignments."""
    done=defaultdict(int)
    for r in table('crossings',study='stances'): done[r['shape'],r['stance'],r['course']]+=int(r['ok'])
    fig,ax=plt.subplots(figsize=(WIDE,2.75))
    fig.subplots_adjust(left=.31,right=.995,top=.85,bottom=.02)
    bare(ax); ax.set_xlim(-.5,7.5); ax.set_ylim(len(MAIN)-.5,-.5)
    for y in range(len(MAIN)): ax.plot([-.5,7.5],[y,y],color=GRID,lw=.6,zorder=0)
    ax.axvspan(3.5,7.5,color='#f3f6f6',zorder=-1,lw=0)
    for y,(shape,stance,name) in enumerate(MAIN):
        ax.text(-.62,y,name,ha='right',va='center',fontsize=8)
        for x,(course,_) in enumerate(COURSES):
            n=done[shape,stance,course]
            if n==3: ax.plot(x,y,'o',ms=9.5,color='#1f9277',mec='white',mew=1)
            elif n: ax.plot(x,y,'o',ms=9.5,mfc='white',mec='#1f9277',mew=1.6)
            else: ax.plot([x-.09,x+.09],[y,y],color=FAINT,lw=1.4,solid_capstyle='round')
    for x,(_,name) in enumerate(COURSES): ax.text(x,-.62,name,ha='center',va='bottom',fontsize=7.5,color=INK,linespacing=1.1)
    save(fig,out/'courses')
    for m in MAIN: print(m[2],[done[m[0],m[1],c] for c,_ in COURSES])
def rebuild():
    size=(1000,560)
    with Board() as b:
        b.lab('fork',0,weights=[5,4,2,1]); b.show(envelope=True)
        for k,(i,part) in enumerate(((18,.45),(19,.5),(20,.5),(21,.45)),1):
            keep(b.plate(i,part,wide=14.5,middle=[18.2,8.6],yaw=-.32,tilt=.82,**big(size)),'rebuild-%d'%k,size)
        b.show(envelope=False)
        keep(b.plate(12,.5,wide=26,middle=[12,11.5],yaw=-.32,tilt=.8,**big((1320,520))),'drive',(1320,520))
def change():
    size=(1000,620)
    with Board('Robot Atlas') as b:
        for key,kind,seed in (('hinge','slot',0),('track','slot',0),('hex','slot',0),('dock','slot',0),('cube','slot',0),('cube','step',0),('saddle','slot',0),('switchback','clutter',112)):
            m=b.robot(key,kind,seed); s=m['modes']
            i=next((k for k in range(len(s)-1) if s[k]!=s[k+1]),3)
            if kind=='step': i=3
            at=b.do('i=>task.g.coords[frames[i].p]',i)
            print(key,kind,m['ok'],s,i,at)
            keep(b.plate(i,.5,wide=11,middle=[at[0]+1.2,at[1]+.8,.4],yaw=-.5,tilt=.55,**big(size)),'change-%s%s'%(key,'-step' if kind=='step' else ''),size)
def swarm():
    size=(1320,660)
    with Stage() as s:
        def shot(name,part,**camera): keep(s.plate(beat=round(part*s.found['beats'])+.36,**big(size),**camera),name,size)
        s.plan('wall','hexagon','edge',modules=64,lanes=2,height=4)
        shot('wall',.5,yaw=-.55,tilt=.32,center=[.5,0,2.6],span=21)
        s.plan('around','cube','flat',modules=48,width=5); shot('around',.5,yaw=-.42,tilt=.72,center=[.5,-1.9,.5],span=18)
        s.plan('window','cube','edge',modules=40,opening=3.5); shot('window',.5,yaw=-.7,tilt=.26,center=[.5,0,2.7],span=17)
        s.plan('gap','dodecahedron','flat',modules=40,gap=6); shot('gap',.52,yaw=-.5,tilt=.3,center=[2.5,0,-.4],span=18.5)
        s.plan('stairs','hexagon','edge',modules=40,height=4); shot('stairs',.5,yaw=-.5,tilt=.3,center=[3,0,2.7],span=18.5)
        s.plan('under','cube','flat',modules=36,opening=1.25); shot('under',.5,yaw=-.62,tilt=.24,center=[.5,0,1.7],span=16)
        s.plan('open','hexagon','edge',modules=36)
        size=(1320,440); keep(s.plate(beat=round(.5*s.found['beats'])+.36,**big(size),yaw=-.3,tilt=.24,center=[0,0,.7],span=17),'flow',size)
groups={f.__name__:f for f in (steps,hop,courses,rebuild,change,swarm)}
if __name__=='__main__':
    for name in sys.argv[1:] or groups: groups[name]()
