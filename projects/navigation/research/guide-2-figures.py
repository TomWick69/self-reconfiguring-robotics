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
# Pictures for the longer explanations
def plain(ax,x,y):
    bare(ax); ax.set_aspect('equal'); ax.set_xlim(*x); ax.set_ylim(*y)
def grid(ax,w,h):
    for x in range(w+1): ax.plot([x,x],[0,h],color=GRID,lw=.6,zorder=0)
    for y in range(h+1): ax.plot([0,w],[y,y],color=GRID,lw=.6,zorder=0)
def arrow(ax,a,b,color=INK,**more):
    ax.add_patch(FancyArrowPatch(a,b,**(dict(arrowstyle='-|>',mutation_scale=9,color=color,lw=1.2,zorder=6,shrinkA=0,shrinkB=0)|more)))
def shift():
    """A drive adds the same pair of numbers to every cell."""
    fig,ax=plt.subplots(figsize=(WIDE,1.95)); fig.subplots_adjust(left=.03,right=.99,top=.99,bottom=.1)
    plain(ax,(-.3,16.2),(5.05,-.05)); grid(ax,16,5)
    body=[(1,1),(2,1),(3,1),(1,2),(2,2)]
    cells(ax,body,'#ffd9c9'); cells(ax,[(x+9,y+1) for x,y in body],UP)
    for x,y in body[2:3]:
        arrow(ax,(x+.5,y+.5),(x+9.5,y+1.5)); ax.text(x+.5,y-.2,'(3, 1)',ha='center',fontsize=8); ax.text(x+9.5,y+.72,'(12, 2)',ha='center',fontsize=8)
    ax.text(7.6,.95,'add (9, 1) to every cell',ha='center',fontsize=8)
    for x in range(16): ax.text(x+.5,5.18,x,ha='center',va='top',fontsize=7,color=MUTED,clip_on=False)
    for y in range(5): ax.text(-.18,y+.5,y,ha='right',va='center',fontsize=7,color=MUTED,clip_on=False)
    save(fig,out/'shift')
def yaw():
    """A long robot that can drive sideways and one that has to turn first."""
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.1)); fig.subplots_adjust(left=.004,right=.996,top=.88,bottom=.02,wspace=.06)
    walls=[(0,0,9,1),(0,4,3,2),(4,4,5,2)]
    for ax,title in zip(axes,('Drives in every direction','Has to turn first')):
        plain(ax,(0,9),(6,0)); grid(ax,9,6); ax.set_title(title,fontsize=8.5,pad=5)
        for x,y,w,h in walls: ax.add_patch(Rectangle((x,y),w,h,facecolor=WALL,lw=0,zorder=1))
    a,b=axes
    cells(a,[(3,y) for y in range(1,4)],'#ffd9c9',zorder=2); cells(a,[(6,y) for y in (1,2,3)],UP,zorder=2); arrow(a,(6,2.5),(4.05,2.5)); arrow(a,(3.5,3.2),(3.5,5.6))
    cells(b,[(5,2),(6,2),(7,2)],UP,zorder=2); r=math.sqrt(1.5**2+.5**2)
    t=np.linspace(0,2*np.pi,200); b.plot(6.5+r*np.cos(t),2.5+r*np.sin(t),'--',color=INK,lw=1,zorder=5); b.plot(6.5,2.5,'o',ms=4,color='white',zorder=6)
    arrow(b,(6.5,2.5),(6.5+1.5,2.5+.5),color='white',lw=1,mutation_scale=7)
    b.text(4.25,1.5,'needs this circle',fontsize=7.5,ha='right',va='center')
    b.plot([4.3,5.2],[1.5,1.6],color=FAINT,lw=.7,zorder=6)
    save(fig,out/'yaw')
def trip():
    """The first of the four moves, step by step, with its contacts."""
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.38)); fig.subplots_adjust(left=.004,right=.996,top=.86,bottom=.02,wspace=.1)
    rest=[(x,y) for x in range(4) for y in range(3) if (x,y)!=(3,2)]
    shown=[('Start',(3,2),[((3,2),(2,2)),((3,2),(3,1))],[],'2 contacts'),
        ('Around the corner',(4,1),[((4,1),(3,1))],[(4,2)],'2 steps, 1 undone'),
        ('Up along the side',(4,0),[((4,0),(3,0))],[],'1 step, 1 made, 1 undone'),
        ('In total',(4,0),[((4,0),(3,0))],[(4,1),(4,2),(3,2)],'3 steps, 3 contacts')]
    for ax,(title,at,links,swept,note) in zip(axes,shown):
        plain(ax,(-.1,5.1),(3.6,-.35)); grid(ax,5,3); ax.set_title(title,fontsize=8,pad=3)
        cells(ax,rest,UP); cells(ax,swept,PALE); cells(ax,[at],AMBER)
        for a,b in links: ax.plot([a[0]+.5,b[0]+.5],[a[1]+.5,b[1]+.5],color=INK,lw=1.3,marker='o',ms=3.5,zorder=7)
        ax.text(0,3.35,note,fontsize=7.5,color=MUTED,va='top')
    way(axes[1],[(3.5,2.5),(4.5,2.5),(4.5,1.6)]); way(axes[2],[(4.5,1.7),(4.5,.75)]); way(axes[3],[(3.5,2.5),(4.5,2.5),(4.5,.75)])
    axes[2].patches[-1].set_zorder(8)
    save(fig,out/'trip')
def circle():
    """Height and way of a hop, read from the circle of the center."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.75)); fig.subplots_adjust(left=.004,right=.996,top=.87,bottom=.01,wspace=.05)
    s=(2/(3*math.sqrt(3)))**(1/3)
    for ax,(title,r,angle,sides) in zip(axes,(('Cube on a face: 90°',math.sqrt(.5),90,4),('Hexagonal prism: 120°',s,120,6),('Triangular prism: 180°',.763,180,3))):
        plain(ax,(-1.6,1.6),(-.92,1.12)); ax.set_title(title,fontsize=8.5,pad=4)
        half=math.radians(angle/2)
        a,b=(-r*math.sin(half),r*math.cos(half)),(r*math.sin(half),r*math.cos(half))
        # corner nearest the hinge decides how the solid is turned
        for c,face,edge in ((a,'#ffd9c9',UP),(b,'#cfe0fd',DOWN)):
            to=math.atan2(-c[1],-c[0]); outline(ax,[(c[0]+r*math.cos(to+2*math.pi*k/sides),c[1]+r*math.sin(to+2*math.pi*k/sides)) for k in range(sides)],face,edge,lw=.9,zorder=2)
        t=np.linspace(math.pi/2+half,math.pi/2-half,80); ax.plot(r*np.cos(t),r*np.sin(t),color=INK,lw=1.3,zorder=5)
        ax.plot([a[0],0,b[0]],[a[1],0,b[1]],color=INK,lw=.8,zorder=5); ax.plot([a[0],b[0]],[a[1],b[1]],color=MUTED,lw=.8,ls=(0,(3,2)),zorder=5)
        ax.plot([0,0],[a[1],r],color='#b3261e',lw=1.6,zorder=6); ax.plot(0,0,'o',ms=5,color=INK,mec='white',mew=.9,zorder=7)
        for c in (a,b): ax.plot(*c,'o',ms=4,color=INK,zorder=7)
        ax.text(0,r+.07,'lift %.2f'%(r-a[1]),ha='center',fontsize=8,bbox=dict(facecolor='white',edgecolor='none',pad=.6),zorder=8)
        ax.text(0,-.68,'way %.2f'%(2*r*math.sin(half)),ha='center',va='top',fontsize=8,zorder=8)
    save(fig,out/'circle')
def point():
    """Turning a point: each of its two numbers is turned on its own."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.0)); fig.subplots_adjust(left=.004,right=.996,top=.88,bottom=.02,wspace=.05)
    a=math.radians(35); c,s=math.cos(a),math.sin(a); x,y=1.5,.75
    for ax,title in zip(axes,('Turn the way across','Turn the way up','Put both together')):
        plain(ax,(-.75,2.05),(-.32,1.75)); ax.set_title(title,fontsize=8.5,pad=4)
        ax.plot([-.7,2],[0,0],color=FAINT,lw=.8); ax.plot([0,0],[-.2,1.7],color=FAINT,lw=.8); ax.plot(0,0,'o',ms=4.5,color=INK,zorder=8)
    p,q,r=axes
    arrow(p,(0,0),(x,0),color=FAINT); arrow(p,(0,0),(x*c,x*s),color=UP); p.plot([x*c,x*c],[0,x*s],color=MUTED,lw=.8,ls=(0,(3,2)))
    p.text(x*c/2,-.08,'x cos α',ha='center',va='top',fontsize=8); p.text(x*c+.06,x*s/2,'x sin α',va='center',fontsize=8)
    t=np.linspace(0,a,30); p.plot(.42*np.cos(t),.42*np.sin(t),color=INK,lw=.8); p.text(.5,.13,'α',fontsize=8)
    arrow(q,(0,0),(0,y),color=FAINT); arrow(q,(0,0),(-y*s,y*c),color=DOWN); q.plot([0,-y*s],[y*c,y*c],color=MUTED,lw=.8,ls=(0,(3,2)))
    q.text(.08,y*c,'y cos α',va='center',fontsize=8); q.text(-y*s,y*c+.08,'−y sin α',ha='center',fontsize=8)
    r.plot(x,y,'o',ms=5,color=FAINT,zorder=7); r.text(x+.09,y-.12,'(x, y)',fontsize=8,color=MUTED)
    arrow(r,(0,0),(x*c,x*s),color=UP); arrow(r,(x*c,x*s),(x*c-y*s,x*s+y*c),color=DOWN); r.plot(x*c-y*s,x*s+y*c,'o',ms=5,color=INK,zorder=9); r.text(x*c-y*s-.1,x*s+y*c+.03,"(x', y')",ha='right',va='bottom',fontsize=8)
    save(fig,out/'point')
def law():
    """Crossing time grows in a straight line with the row."""
    rows=table('crossings',study='length',shape='hexagon',stance='edge')
    fig,ax=plt.subplots(figsize=(WIDE,2.35)); fig.subplots_adjust(left=.06,right=.83,top=.89,bottom=.18)
    named=[]
    for course,name,color in (('wall','Wall, 4 high',HUES['hexagon']),('gap','Gap, 4 wide',HUES['dodecahedron']),('open','Open floor',LEVEL)):
        p=sorted((r['modules'],r['time']) for r in rows if r['course']==course)
        dots(ax,p,color); named.append((name,*p[-1])); slope=(p[-1][1]-p[0][1])/72; print(course,p,slope,p[0][1]-24*slope)
        ax.plot([0,24],[p[0][1]-24*slope,p[0][1]],color=color,lw=1,ls=(0,(3,2)))
    ends(ax,named,55); ax.set_xlim(0,97); ax.set_ylim(0,860); ax.set_xticks([0,24,48,72,96]); ax.set_xlabel('Modules in the row'); ax.set_title('Quarter turns for the whole crossing')
    save(fig,out/'law')
def dips():
    """The dip, worked out with a right triangle."""
    a=(4/math.sqrt(3))**(1/3); s=(2/(3*math.sqrt(3)))**(1/3)
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.35)); fig.subplots_adjust(left=.004,right=.996,top=.89,bottom=.02,wspace=.04)
    for ax,(title,w,h) in zip(axes,(('Cube on a face',1,1),('Triangular prism, upright',math.sqrt(3)/2*a,a),('Hexagonal prism, upright',math.sqrt(3)*s,s))):
        plain(ax,(-1.0,1.95),(-1.05,1.75)); ax.set_title(title,fontsize=8.5,pad=4)
        ax.fill_between([-1,1.95],-1.05,0,color='#e4eae9',lw=0,zorder=0); ax.plot([-1,1.95],[0,0],color=INK,lw=1,zorder=1)
        ax.add_patch(Rectangle((-1,h),1,.38,facecolor='#dde4e6',edgecolor='white',lw=.8)); ax.text(-.5,h+.19,'holder',ha='center',va='center',fontsize=7.5,color=MUTED)
        ax.add_patch(Rectangle((0,0),w,h,facecolor='#ffd9c9',edgecolor=UP,lw=.9,zorder=2))
        r=math.hypot(w,h); t=np.linspace(-math.pi/2-.22,.1,120); x,y=r*np.cos(t),h+r*np.sin(t); ax.plot(x,y,color=INK,lw=1,ls=(0,(3,2)),zorder=4)
        m=y<0; ax.fill_between(x[m],y[m],0,color='#e4704d',lw=0,zorder=1,alpha=.85)
        ax.plot([0,w],[h,0],color=INK,lw=1,zorder=5); ax.plot(0,h,'o',ms=5,color=INK,mec='white',mew=.9,zorder=7); ax.plot(w,0,'o',ms=3.5,color=INK,zorder=7)
        ax.plot([-.06,-.06],[0,h],color=INK,lw=.7); ax.text(-.13,h/2,'%.2f'%h if h!=1 else '1',ha='right',va='center',fontsize=8)
        ax.text(w/2,.07,'%.2f'%w if w!=1 else '1',ha='center',fontsize=8,zorder=6); ax.text(w*.56,h*.56,'%.2f'%r,fontsize=8,zorder=6,ha='left',va='bottom')
        ax.annotate('dip %.2f'%(r-h),(0,h-r),xytext=(.62,h-r-.16 if h-r>-.6 else h-r-.06),fontsize=8,va='center',zorder=8)
        ax.plot([0,0],[h-r,0],color='#b3261e',lw=1.6,zorder=6)
    save(fig,out/'dips')
def apart():
    """Two solids are apart if a line fits between them. And why start and end are not enough."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.95)); fig.subplots_adjust(left=.004,right=.996,top=.87,bottom=.12,wspace=.08)
    def poly(x,y,r,n,t): return [(x+r*math.cos(t+2*math.pi*k/n),y+r*math.sin(t+2*math.pi*k/n)) for k in range(n)]
    for ax,title,note in zip(axes,('A line fits between','No line fits','Both ends are free'),('they are apart','they overlap','the way is not')):
        plain(ax,(-2,2),(-1.3,1.3)); ax.set_title(title,fontsize=8.5,pad=3); ax.text(0,-1.34,note,ha='center',va='top',fontsize=8,color=MUTED,clip_on=False)
    a,b,c=axes
    outline(a,poly(-.8,.1,.75,6,.3),'#dde4e6',INK,lw=.9); outline(a,poly(.85,-.05,.75,4,.95),'#ffb39a',INK,lw=.9); a.plot([-.13,.27],[-1.2,1.2],color='#0b9a78',lw=1.6)
    outline(b,poly(-.42,.05,.75,6,.3),'#dde4e6',INK,lw=.9); outline(b,poly(.42,-.02,.75,4,.95),'#ffb39a',INK,lw=.9,alpha=.85); b.plot([-.13,.27],[-1.2,1.2],color='#b3261e',lw=1.6,ls=(0,(3,2)))
    c.add_patch(Rectangle((-.12,.52),.3,.78,facecolor=WALL,lw=0)); c.add_patch(Rectangle((-1.95,-1.2),3.9,.5,facecolor='#dde4e6',lw=0))
    hinge=(0,-.7); r=.75*math.sqrt(2)
    for k,turn in enumerate((0,45,90)):
        t=math.radians(turn); base=[(-.75-.0,0),(0,0),(0,.75),(-.75,.75)]; q=[(hinge[0]+x*math.cos(t)+y*math.sin(t),hinge[1]-x*math.sin(t)+y*math.cos(t)) for x,y in base]
        outline(c,q,('#fff1ec','#ffb39a','#fff1ec')[k],UP,lw=.9,zorder=3+(k==1),alpha=1 if k!=1 else .85)
    print('top',hinge[1]+r); c.patches[0].set_y(.18); c.patches[0].set_height(1.12); c.plot(*hinge,'o',ms=4.5,color=INK,mec='white',mew=.8,zorder=9)
    save(fig,out/'apart')
def broken():
    """The four rules, each of them broken once."""
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.7)); fig.subplots_adjust(left=.004,right=.996,top=.86,bottom=.15,wspace=.08)
    for ax,title,note in zip(axes,('1  Collision','2  Not held','3  In two pieces','4  Askew'),('the corner hits the wall','its holder moves as well','the bridge walks away','no face meets a face')):
        plain(ax,(-.1,5.1),(3.55,-.35)); ax.set_title(title,fontsize=8.5,pad=3); ax.text(2.5,3.7,note,ha='center',va='top',fontsize=7.5,color=MUTED,clip_on=False)
    def square(ax,x,y,turn,color,**more):
        t=math.radians(turn); r=.46*math.sqrt(2); outline(ax,[(x+r*math.cos(t+math.pi/4+k*math.pi/2),y+r*math.sin(t+math.pi/4+k*math.pi/2)) for k in range(4)],color,'white',lw=.8,**more)
    rest='#c5ccd3'; a,b,c,d=axes
    row=[(k,2) for k in range(5)]
    cells(a,row,rest); a.add_patch(Rectangle((2.55,-.35),.9,1.03,facecolor='#8d9ca3',lw=0)); cells(a,[(1,1)],'#ffd9c9'); square(a,2,2-.655,45,UP,zorder=5); a.plot(2,2,'o',ms=4,color=INK,zorder=8)
    a.plot(2.62,1.345,'o',ms=0); a.patches[5].set_xy((2.38,-.35)); a.patches[5].set_height(1.42); a.plot(2.5,1.03,'x',ms=6,mew=1.8,color='#b3261e',zorder=9)
    cells(b,[(0,2),(1,2),(3,2),(4,2)],rest); square(b,2.5,2.3,18,AMBER,zorder=4); square(b,2.45,1.22,40,UP,zorder=5); arrow(b,(3.05,2.75),(3.05,3.35)); b.plot(2.4,1.82,'x',ms=6,mew=1.8,color='#b3261e',zorder=9)
    cells(c,[(0,1),(1,1),(0,2),(1,2)],rest); cells(c,[(3,1),(4,1),(3,2),(4,2)],rest); c.add_patch(Rectangle((2.04,2.04),.92,.92,facecolor='white',edgecolor=FAINT,lw=.9,ls='--')); square(c,2.5,.35,0,UP); arrow(c,(2.5,1.95),(2.5,.95)); c.plot(2.5,2.5,'x',ms=6,mew=1.8,color='#b3261e',zorder=9)
    cells(d,row,rest); square(d,2.5,1.36,20,UP,zorder=5); d.plot(2.5,2.0,'x',ms=6,mew=1.8,color='#b3261e',zorder=9)
    save(fig,out/'broken')
groups={f.__name__:f for f in (steps,hop,courses,shift,yaw,trip,circle,point,law,dips,apart,broken,rebuild,change,swarm)}
if __name__=='__main__':
    for name in sys.argv[1:] or groups: groups[name]()
