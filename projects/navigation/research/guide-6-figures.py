"""Drawings and charts of study guide 6, unknown worlds.

    python3 research/guide-6-figures.py               draws everything
    python3 research/guide-6-figures.py flood rings   only these

The guide also uses pictures from research/figures/explorer.
"""
import math,sys
import numpy as np
from matplotlib.patches import Circle,FancyArrowPatch,FancyBboxPatch,Rectangle
from figstyle import *

out=folder('guide-6')
# Colors of tiles, as on the page
FREE,BLOCKED,OPEN,HIDDEN='#9fd8cf','#e88c8c','#f0c069','#d5d9df'
TEAL='#0b9a78'

def tile(ax,x,y,color,size=.9,text=None,edge='none',lw=0,tone=INK,fontsize=7.5,**more):
    ax.add_patch(FancyBboxPatch((x-size/2,y-size/2),size,size,boxstyle='round,pad=0,rounding_size=%g'%(.14*size),facecolor=color,edgecolor=edge,lw=lw,**more))
    if text is not None:
        ax.text(x,y,str(text),ha='center',va='center_baseline',fontsize=fontsize,color=tone,zorder=6)
def arrow(ax,a,b,color=INK,lw=1.1,curve=0,size=9,**more):
    ax.add_patch(FancyArrowPatch(a,b,arrowstyle='-|>',color=color,lw=lw,mutation_scale=size,shrinkA=0,shrinkB=0,connectionstyle='arc3,rad=%g'%curve,**more))

def flood():
    """A flood on a small map that stands still."""
    rows=['.........','..###....','....#..#.','.##.#..#.','....#..#.','..#....#.']
    H,W=len(rows),len(rows[0])
    start,goal=(1,3-1),(8,4)
    start=(0,3)
    dist={start:0}
    queue=[start]
    for x,y in queue:
        for dx,dy in ((1,0),(0,1),(-1,0),(0,-1)):
            q=(x+dx,y+dy)
            if 0<=q[0]<W and 0<=q[1]<H and rows[q[1]][q[0]]=='.' and q not in dist:
                dist[q]=dist[x,y]+1
                queue.append(q)
    way=[goal]
    while way[-1]!=start:
        x,y=way[-1]
        way.append(next(q for q in ((x-1,y),(x,y-1),(x,y+1),(x+1,y)) if dist.get(q)==dist[x,y]-1))
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.62))
    fig.subplots_adjust(left=.005,right=.995,top=.87,bottom=.01,wspace=.05)
    for ax,(k,title) in zip(axes,((3,'After 3 steps'),(8,'After 8 steps'),(dist[goal],'Goal reached after %d steps'%dist[goal]))):
        bare(ax); ax.set_xlim(-.55,W-.45); ax.set_ylim(H-.45,-.55); ax.set_aspect('equal')
        for y,row in enumerate(rows):
            for x,c in enumerate(row):
                d=dist.get((x,y),99)
                if c=='#':
                    tile(ax,x,y,WALL)
                elif d<=k:
                    tile(ax,x,y,'#5fbfa9' if d==k else FREE,text=d)
                else:
                    tile(ax,x,y,FLOOR)
        ax.add_patch(Rectangle((goal[0]-.47,goal[1]-.47),.94,.94,fill=False,edgecolor=UP,lw=1.5,zorder=7))
        ax.add_patch(Rectangle((start[0]-.47,start[1]-.47),.94,.94,fill=False,edgecolor=INK,lw=1.3,zorder=7))
        ax.set_title(title,fontsize=8,pad=4)
    axes[2].plot([x for x,_ in way],[y for _,y in way],color=UP,lw=5,alpha=.38,zorder=5,solid_capstyle='round')
    save(fig,out/'flood')

def corridor():
    """Place and time: a corridor with a door that opens now and then."""
    W,T=9,13
    door=4
    shut=lambda t:t%6<4
    free=lambda x,t:0<=x<W and not (x==door and shut(t))
    wet=[{0}]
    for t in range(T):
        # A step uses the old and the new tile during the whole tick
        wet.append({x+d for x in wet[-1] for d in (0,1,-1) if free(x,t) and free(x+d,t)})
    first=next(t for t,s in enumerate(wet) if W-1 in s)
    way=[(W-1,first)]
    while way[-1][1]:
        x,t=way[-1]
        # Going back in time, wait as late as possible: prefer places that are nearer to the start
        way.append(next((x+d,t-1) for d in (-1,0,1) if x+d in wet[t-1] and free(x+d,t-1) and free(x,t-1)))
    way.reverse()
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.72))
    fig.subplots_adjust(left=.055,right=.995,top=.9,bottom=.13,wspace=.1)
    for ax,title in zip(axes,('What the corridor does','Where the robot can be')):
        ax.grid(False)
        for t in range(T):
            for x in range(W):
                blocked=x==door and shut(t)
                color=BLOCKED if blocked else FLOOR
                if ax is axes[1] and x in wet[t] and not blocked:
                    color='#bfe6df'
                tile(ax,x,t,color)
        ax.set_xlim(-.55,W-.45); ax.set_ylim(-.55,T-.45)
        ax.set_xticks([0,door,W-1],['start','door','goal']); ax.set_yticks(range(0,T,2)); ax.set_title(title)
        for s in ax.spines.values(): s.set_visible(False)
    axes[0].set_ylabel('Tick')
    axes[1].plot([x for x,_ in way],[t for _,t in way],color=UP,lw=2.2,marker='o',ms=4.5,mec='white',mew=.9,zorder=5)
    save(fig,out/'corridor')
    print('arrives',first,way)

def bits():
    """Sixteen places in one number: a step to the right is a shift, and walls are cut away."""
    here= [0,1,1,0,0,0,1,0,0,0,0,1,0,0,0,0]
    free= [1,1,1,1,0,1,1,0,1,1,1,1,1,1,0,1]
    right=[0]+here[:-1]
    after=[a&b for a,b in zip(right,free)]
    both=[a|b for a,b in zip(here,after)]
    fig,ax=plt.subplots(figsize=(WIDE,1.62))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-8.6,16); ax.set_ylim(5.05,-.6)
    for j,(row,name,color) in enumerate(((here,'Where the robot can be',TEAL),(right,'All moved one place to the right','#7cc4b2'),(free,'Tiles that are free','#c9d6d8'),(after,'Both at once: AND',TEAL),(both,'With those who wait: OR',TEAL))):
        ax.text(-.9,j,name,ha='right',va='center',fontsize=7.8)
        for x,b in enumerate(row):
            tile(ax,x,j,color if b else FLOOR,.86,text=b,tone='white' if b and color==TEAL else (INK if b else FAINT))
    save(fig,out/'bits')

def suspects():
    """A tile with rhythm 5 and six suspects, look by look."""
    P=5
    does=lambda t:int(t%P==2)
    T=11
    fig,ax=plt.subplots(figsize=(WIDE,2.5))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-4.3,T+4.6); ax.set_ylim(8.1,-1.5)
    for t in range(T):
        ax.text(t,-1.05,str(t),ha='center',va='center',fontsize=7.5,color=MUTED)
        tile(ax,t,0,BLOCKED if does(t) else FREE)
    ax.text(-.9,-1.05,'Tick',ha='right',va='center',fontsize=7.5,color=MUTED); ax.text(-.9,0,'What it sees',ha='right',va='center',fontsize=7.8,weight='bold')
    for p in range(1,7):
        seen={}
        dead=None
        for t in range(T):
            b=t%p
            if b in seen and seen[b][0]!=does(t):
                dead=(t,seen[b][1])
                break
            seen.setdefault(b,(does(t),t))
        y=p+.6
        ax.text(-.9,y,'Rhythm %d'%p,ha='right',va='center',fontsize=7.8)
        for t in range(T if dead is None else dead[0]+1):
            tile(ax,t,y,'#eef4f3' if dead is None or t<dead[0] else '#ffffff',.86,text=t%p,tone=INK if dead is None or t<dead[0] else 'white')
        if dead:
            t,u=dead
            ax.plot(t,y,marker='x',ms=6.5,mew=1.6,color='#b3262f',zorder=8)
            for q in (t,u):
                ax.add_patch(Rectangle((q-.46,y-.46),.92,.92,fill=False,edgecolor='#b3262f',lw=1.1,zorder=7))
            ax.text(t+.75,y,'out: tick %d and tick %d have the same beat'%(u,t),fontsize=7.3,va='center',color=MUTED)
        else:
            ax.text(T-.2,y,'still fits',fontsize=7.8,va='center',weight='bold')
    save(fig,out/'suspects')

def pair():
    """Two rhythms that look alike for six ticks."""
    word=[0,1,0,0,1,0]
    f=lambda t:word[t%3]
    g=lambda t:[0,1,0,0,1][t%5]
    T=15
    fig,ax=plt.subplots(figsize=(WIDE,1.02))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-3.2,T+1.2); ax.set_ylim(2.35,-1.25)
    for t in range(T):
        ax.text(t,-.82,str(t),ha='center',va='center',fontsize=7.5,color=MUTED)
        tile(ax,t,0,BLOCKED if f(t) else FREE); tile(ax,t,1.05,BLOCKED if g(t) else FREE)
    first=next(t for t in range(T) if f(t)!=g(t))
    assert first==6
    ax.plot([first-.5]*2,[-.55,1.6],color=INK,lw=1.2)
    ax.text(-.9,0,'Rhythm 3',ha='right',va='center',fontsize=7.8); ax.text(-.9,1.05,'Rhythm 5',ha='right',va='center',fontsize=7.8)
    ax.text(2.5,2.02,'six ticks alike',ha='center',va='center',fontsize=7.5); ax.text(first-.3,2.02,'the seventh tells them apart',ha='left',va='center',fontsize=7.5)
    save(fig,out/'pair')

def rings():
    """Beats on a circle, with a link for every step of the other rhythm."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.05))
    fig.subplots_adjust(left=.01,right=.99,top=.86,bottom=.06,wspace=.05)
    for ax,(P,p) in zip(axes,((5,3),(8,3),(6,4))):
        d=math.gcd(P,p)
        bare(ax); ax.set_aspect('equal'); ax.set_xlim(-1.62,1.62); ax.set_ylim(-1.3,1.3)
        at=lambda b:(math.sin(2*math.pi*b/P),math.cos(2*math.pi*b/P))
        for t in range(P):
            (x,y),(u,v)=at(t),at((t+p)%P)
            long=math.hypot(u-x,v-y)
            r=.225
            a=(x+(u-x)*r/long,y+(v-y)*r/long); b=(u-(u-x)*r/long,v-(v-y)*r/long)
            known=t<P-d
            both=(t+2*p)%P==t
            ax.add_patch(FancyArrowPatch(a,b,arrowstyle='-|>',color=(TEAL if t%d==0 else '#5a3fd0') if known else FAINT,lw=1.6 if known else 1.1,
                ls='-' if known else (0,(2.5,2)),mutation_scale=8,shrinkA=0,shrinkB=0,connectionstyle='arc3,rad=%g'%(.18 if both else 0)))
        for t in range(P):
            x,y=at(t)
            ax.add_patch(Circle((x,y),.19,facecolor='#d3ebe4' if t%d==0 else '#e3ddf8',edgecolor='none',zorder=4))
            ax.text(x,y,str(t),ha='center',va='center_baseline',fontsize=8,zorder=5)
        ax.set_title('Rhythms %d and %d: %s'%(P,p,'one ring' if d==1 else 'two rings'),fontsize=8,pad=3)
    save(fig,out/'rings')

def body():
    """A body of four by two that drives through a door two tiles deep."""
    d,L,H=2,4,2
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.18))
    fig.subplots_adjust(left=.005,right=.995,top=.82,bottom=.02,wspace=.05)
    x0=5
    for ax,(front,title) in zip(axes,((x0-1,'Before: the front stands at the door'),(x0+2,'After 3 ticks: in the middle'),(x0+d+L-1,'After %d ticks: the tail is out'%(d+L)))):
        bare(ax); ax.set_aspect('equal'); ax.set_xlim(-.5,x0+d+L+.5); ax.set_ylim(-.55,3.55)
        for x in range(x0+d+L+1):
            for y in range(4):
                gap=x0<=x<x0+d
                if gap and y in (0,3):
                    tile(ax,x,y,WALL)
                else:
                    tile(ax,x,y,FREE if gap else FLOOR)
        for i in range(L):
            for y in (1,2):
                tile(ax,front-i,y,UP,.8,zorder=5)
        ax.set_title(title,fontsize=7.8,pad=4)
    save(fig,out/'body')

def hall():
    """Why sight limits speed: three moments in an empty hall."""
    R=5
    fig,ax=plt.subplots(figsize=(WIDE,1.72))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_aspect('equal'); ax.set_xlim(-7.4,24.6); ax.set_ylim(7.7,-.75)
    for j,(front,text) in enumerate(((4,'Tick 0'),(4,'Tick 24'),(4+R,'Tick 29'))):
        y=j*2.9
        ax.text(-1.1,y+.5,text,ha='right',va='center',fontsize=7.8,weight='bold')
        good={0:4,1:4+R,2:4+R}[j]
        view=front+R
        for x in range(24):
            for k in (0,1):
                tile(ax,x,y+k,'#ffffff' if x<=good else ('#f0f3f3' if x<=view else HIDDEN),edge='#c5cfd1' if x<=good else 'none',lw=.7,size=.88)
                if good<x<=view:
                    tile(ax,x,y+k,'#ffffff',.34,edge='#c5cfd1',lw=.5)
        for i in range(4):
            for k in (0,1):
                tile(ax,front-i,y+k,UP,.8,zorder=5)
    save(fig,out/'hall')

def lamp():
    """A turning wheel and a lamp that flashes in the same rhythm."""
    T=16
    fig,ax=plt.subplots(figsize=(WIDE,1.38))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-5.6,T+.4); ax.set_ylim(3.75,-1.15)
    danger=lambda t:t%4==3
    for t in range(T):
        ax.text(t,-.8,str(t),ha='center',va='center',fontsize=7.5,color=MUTED)
        tile(ax,t,0,BLOCKED if danger(t) else FREE)
        for j,(p,beats) in enumerate(((4,(0,1)),(5,(0,1)))):
            y=1.15*(j+1)+.15
            look=t%p in beats
            tile(ax,t,y,(BLOCKED if danger(t) else FREE) if look else '#eef0f2',edge=INK if look and danger(t) else 'none',lw=1.2 if look and danger(t) else 0)
    for y,text in ((0,'What the far bank does'),(1.3,'Seen from raft 1 (rhythm 4)'),(2.45,'Seen from raft 2 (rhythm 5)')):
        ax.text(-.8,y,text,ha='right',va='center',fontsize=7.8)
    ax.text(3,3.35,'Raft 1 never sees a red tile. Raft 2 sees one at tick 11.',fontsize=7.5,va='center')
    assert not any(danger(t) and t%4 in (0,1) for t in range(400)) and min(t for t in range(99) if danger(t) and t%5 in (0,1))==11
    save(fig,out/'lamp')

def sunday():
    """Two robots at the same lookout: one keeps leaving after five ticks, the other one stays."""
    B,rounds=24,5
    fig,ax=plt.subplots(figsize=(WIDE,1.42))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-8.2,2*B+2.2); ax.set_ylim(rounds+2.75,-1.35)
    for j,(title,looks) in enumerate((('It stays for 5 ticks and comes back every 48',lambda t:t%48<5),('It stays until it has learned something',lambda t:t<B))):
        x0=j*(B+2)
        ax.text(x0-.45,-.95,title,fontsize=7.8,weight='bold',va='center')
        for t in range(rounds*B):
            tile(ax,x0+t%B,t//B,TEAL if looks(t) else '#e9ecef',.86)
        seen={t%B for t in range(100*B) if looks(t)}
        for b in range(B): tile(ax,x0+b,rounds+.6,TEAL if b in seen else BLOCKED,.86)
        for b in (0,5,10,15,20,23): ax.text(x0+b,rounds+1.7,str(b),ha='center',va='center',fontsize=7,color=MUTED)
        assert len(seen)==(5,24)[j]
    for k in range(rounds): ax.text(-.95,k,'Ticks %d to %d'%(k*B,k*B+B-1),ha='right',va='center',fontsize=7,color=MUTED)
    ax.text(-.95,rounds+.6,'Seen in the end',ha='right',va='center',fontsize=7.4)
    ax.text(-.95,rounds+1.7,'Beat',ha='right',va='center',fontsize=7,color=MUTED)
    save(fig,out/'sunday')

def skis():
    """Wait or walk around: what the choice costs compared with somebody who knows the future."""
    D=10
    stay=np.linspace(0,30,601)
    best=np.minimum(stay,D)
    wait=np.where(stay<=D,stay,2*D)
    # Mean over a random limit x in (0,D) with density exp(x/D)/(D(e-1))
    e=math.e
    mean=np.where(stay<=D,e/(e-1)*stay,e/(e-1)*D)
    fig,ax=plt.subplots(figsize=(WIDE,1.95))
    fig.subplots_adjust(left=.055,right=.75,top=.88,bottom=.2)
    ax.plot(stay,best,color=LEVEL,lw=1.8); ax.plot(stay[stay<=D],wait[stay<=D],color='#b98a00',lw=1.8,ls=(0,(4,2))); ax.plot(stay[stay>D],wait[stay>D],color='#b98a00',lw=1.8)
    ax.plot(stay,mean,color=TEAL,lw=1.8)
    ax.set_xlim(0,30); ax.set_ylim(0,24); ax.set_xticks([0,5,10,15,20,25,30]); ax.set_yticks([0,5,10,15,20])
    ax.set_xlabel('Ticks that the person stays'); ax.set_title('Ticks lost, if the way around costs 10')
    ends(ax,[('Wait 10 ticks, then go around',30,20),('Random waiting time (mean)',30,e/(e-1)*D),('Whoever knows the future',30,D)],2.4,reach=.02)
    # Check the formula of the mean by numbers
    x=(np.arange(200000)+.5)/200000*D; w=np.exp(x/D)/(D*(e-1))
    for s in (3,7,25):
        cost=np.where(x<s,x+D,s)
        assert abs(np.sum(cost*w)*D/200000-(e/(e-1)*min(s,D)))<1e-3
    save(fig,out/'skis')

def nerve():
    """The rule of the robot as a line that crosses the price of the way around, and how its number is thrown."""
    D,r=10,.34
    e=math.e
    draw=lambda r:np.log(1+r*(e-1))
    nu=draw(r)
    assert round(float(nu),2)==.46
    nu=.46
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.35),width_ratios=[1.5,1])
    fig.subplots_adjust(left=.05,right=.985,top=.89,bottom=.18,wspace=.2)
    ax.axhspan(D,15,color='#fbf1e6',lw=0,zorder=0)
    ax.plot([0,15],[D,D],color=UP,lw=1.6)
    for v,color in ((nu,TEAL),(1,'#b98a00')):
        end=min(12,15*v)
        ax.plot([0,end],[0,end/v],color=color,lw=1.8)
        ax.plot([v*D]*2,[0,D],color=color,lw=.9,ls=(0,(3,2)))
        ax.plot(v*D,D,marker='o',ms=5.5,color=color,mec='white',mew=1.1,zorder=5)
    ax.set_xlim(0,12); ax.set_ylim(0,15); ax.set_xticks([0,2,4.6,8,10,12],['0','2','4.6','8','10','12']); ax.set_yticks([0,5,10,15])
    ax.text(4.35,12.6,'$\\nu$ = 0.46',ha='right',va='center',fontsize=7.5); ax.text(11.35,12.6,'$\\nu$ = 1',ha='right',va='center',fontsize=7.5)
    ax.text(.15,14.1,'It goes around',va='center',fontsize=7.5,weight='bold'); ax.text(.15,10.75,'way around, $D$ = 10',va='center',fontsize=7.5)
    ax.text(5.1,1.0,'It waits',va='center',fontsize=7.5,weight='bold')
    ax.set_xlabel('Ticks $w$ that the person has stood there'); ax.set_title('Ticks that the robot expects to wait, $w/\\nu$')
    x=np.linspace(0,1,201)
    bx.plot(x,draw(x),color=TEAL,lw=1.8)
    arrow(bx,(r,0),(r,nu-.015),color=UP,lw=1.2); arrow(bx,(r,nu),(.012,nu),color=UP,lw=1.2)
    bx.plot(r,nu,marker='o',ms=5.5,color=TEAL,mec='white',mew=1.1,zorder=5)
    bx.set_xlim(0,1); bx.set_ylim(0,1.04); bx.set_xticks([0,r,.5,1],['0','0.34','0.5','1']); bx.set_yticks([0,nu,1],['0','0.46','1'])
    bx.set_xlabel('Throw $r$, each value equally likely'); bx.set_title('The number $\\nu$ that comes out')
    save(fig,out/'nerve')

def drawers():
    """Whole ticks have drawers, and 4.17 has none. Below, the same tile in both plans."""
    guess,T=4.17,11
    whole=math.ceil(guess)
    fig,ax=plt.subplots(figsize=(WIDE,2.5))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-3.15,T+.75); ax.set_ylim(7.15,-1.6)
    # The line of ticks with the guess on it
    ax.plot([-.45,T-.3],[0,0],color=INK,lw=1)
    for t in range(T):
        ax.plot([t,t],[-.1,.1],color=INK,lw=1)
    ax.text(-.8,0,'The guess',ha='right',va='center',fontsize=7.8)
    ax.plot([guess]*2,[-.62,0],color=UP,lw=1.2)
    ax.add_patch(FancyBboxPatch((guess-.42,-1.36),.84,.74,boxstyle='round,pad=0,rounding_size=.12',facecolor=UP,lw=0,zorder=4))
    ax.text(guess,-.98,'4.17',ha='center',va='center_baseline',fontsize=8,color='white',weight='bold',zorder=6)
    ax.plot(guess,0,marker='o',ms=5,color=UP,mec='white',mew=.9,zorder=6)
    arrow(ax,(guess+.5,-.98),(whole,-.16),color=UP,lw=1.2,curve=-.35)
    ax.text(whole+.3,-.82,'rounded up to the next whole tick',va='center',fontsize=7.5)
    # One drawer for every whole tick
    for t in range(T):
        hit=t==whole
        ax.add_patch(FancyBboxPatch((t-.43,.62),.86,1.16,boxstyle='round,pad=0,rounding_size=.09',facecolor='#d3ebe4' if hit else '#eef1f2',edgecolor=TEAL if hit else FAINT,lw=1.2 if hit else .7))
        ax.text(t,1.0,str(t),ha='center',va='center_baseline',fontsize=8,weight='bold' if hit else 'normal')
        ax.plot([t-.15,t+.15],[1.47,1.47],color=TEAL if hit else MUTED,lw=1.5)
    ax.text(-.8,1.2,'The drawers',ha='right',va='center',fontsize=7.8)
    # What the plan makes of the tile
    for y,name,opens,note in ((3.35,'Plan with 4.17',99,'No drawer holds the tile, so it stays shut for all 420 ticks. The robot goes around at once.'),(5.75,'Plan with 5',whole,'The tile opens at tick 5. Waiting costs 5 ticks and the way around 10, so the robot waits.')):
        for t in range(T):
            tile(ax,t,y,FREE if t>=opens else BLOCKED,.86)
        ax.text(-.8,y,name,ha='right',va='center',fontsize=7.8,weight='bold')
        ax.text(-.43,y+.98,note,va='center',fontsize=7.5)
        for k in range(3): ax.plot(T-.32+.2*k,y,marker='o',ms=1.6,color=MUTED)
    save(fig,out/'drawers')

def ride():
    """What waits in front of a ride decides whether it is allowed."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.3))
    fig.subplots_adjust(left=.005,right=.995,top=.83,bottom=.02,wspace=.08)
    end,W,H=4,8,4
    for ax,(title,front) in zip(axes,(('Allowed: the tiles ahead are free','free'),('Not allowed: a press comes down','press'),('Allowed: the raft itself comes','raft'))):
        bare(ax); ax.set_aspect('equal'); ax.set_xlim(-.5,W+.5); ax.set_ylim(-.55,H-.45)
        for x in range(W+1):
            for y in range(H):
                on=x<=end and (y in (1,2))
                if front=='raft':
                    # Water all around a raft that is three tiles long
                    on=on and x>=end-2
                    color='#cbd5dd' if on else '#bcd3f2'
                    if x==end+1 and y in (1,2): color=OPEN
                else:
                    color='#cbd5dd' if on else FREE
                    if x>end and x<=end+2 and front=='press': color=BLOCKED
                tile(ax,x,y,color)
                if on and x<end-1: arrow(ax,(x-.25,y),(x+.28,y),color=MUTED,lw=1,size=7)
        for i in range(2):
            for y in (1,2):
                tile(ax,end-i,y,UP,.78,zorder=5)
                arrow(ax,(end-i-.2,y),(end-i+.24,y),color='white',lw=1.1,size=7,zorder=6)
        ax.add_patch(Rectangle((end-.45,.55),1.9,1.9,fill=False,edgecolor=INK,lw=1.2,ls=(0,(3,2)),zorder=7))
        ax.set_title(title,fontsize=7.8,pad=4)
    save(fig,out/'ride')

def together():
    """Two doors with the rhythms 3 and 4 are open together every twelve ticks."""
    T=26
    p,q=3,4
    both=[t for t in range(T) if t%p==0 and t%q==0]
    assert both==[0,12,24] and math.lcm(23,24)==552 and math.lcm(*range(1,25))==5354228880
    fig,ax=plt.subplots(figsize=(WIDE,1.15))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_xlim(-6.6,T+.2); ax.set_ylim(2.6,-1.35)
    for t in range(T):
        ax.text(t,-.85,str(t),ha='center',va='center',fontsize=7.5,color=INK if t in both else MUTED,weight='bold' if t in both else 'normal')
        tile(ax,t,0,FREE if t%p==0 else BLOCKED); tile(ax,t,1.1,FREE if t%q==0 else BLOCKED)
    for t in both:
        ax.add_patch(Rectangle((t-.53,-.55),1.06,2.2,fill=False,edgecolor=INK,lw=1.3,zorder=7))
        ax.text(t,2.12,'both open',ha='center',va='center',fontsize=7.5)
    ax.text(-.9,-.85,'Tick',ha='right',va='center',fontsize=7.5,color=MUTED)
    ax.text(-.9,0,'Door 1, rhythm %d'%p,ha='right',va='center',fontsize=7.8); ax.text(-.9,1.1,'Door 2, rhythm %d'%q,ha='right',va='center',fontsize=7.8)
    save(fig,out/'together')

groups={f.__name__:f for f in (flood,corridor,bits,suspects,pair,rings,body,hall,sunday,lamp,skis,nerve,drawers,ride,together)}
if __name__=='__main__':
    for name in sys.argv[1:] or groups:
        groups[name]()
