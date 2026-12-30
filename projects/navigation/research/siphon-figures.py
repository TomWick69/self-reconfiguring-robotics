"""Vector figures for the paper on the siphon gait, from the planner and results/siphon.csv.

python research/siphon-figures.py             every figure
python research/siphon-figures.py power delay only these

The 3D pictures come from research/siphon-renders.py.
"""
import json,math,subprocess,sys
import numpy as np
from matplotlib.colors import to_rgb
from matplotlib.ticker import FixedLocator,NullLocator
from figstyle import *

out=folder('siphon')
# The fastest plan, with every turn on the beat, is always the pale line and called in step. The siphon
# is the strong one, and a thin dashed line is the limit.
def pale(color,part=.55):
    return tuple(1-(1-c)*(1-part) for c in to_rgb(color))
SHAPES=[('hexagon','edge'),('cube','edge'),('triangle','edge')]
TITLES={('hexagon','edge'):'Hexagonal prisms on an edge',('cube','edge'):'Cubes on an edge',('triangle','edge'):'Triangular prisms on an edge',
    ('hexagon','flat'):'Hexagonal prisms on a face',('dodecahedron','flat'):'Dodecahedra on a face'}

def simulator(code):
    """Run a few lines of JavaScript on the planner and hand back what they return."""
    text="""const K=require('./src/lattice'),X=require('./src/crossing'),S=require('./src/siphon');
        console.log(JSON.stringify((()=>{%s})()))"""%code
    done=subprocess.run(['node','-e',text],cwd=ROOT,capture_output=True,text=True)
    assert not done.returncode,done.stderr
    return json.loads(done.stdout)
def pick(study,**only):
    return [r for r in table('siphon') if r['study']==study and all(r[k]==v for k,v in only.items())]
def line(rows,x,y='work'):
    return sorted((r[x],r[y]) for r in rows)
def band(ax,rows,x,color):
    """The middle 80% of many random draws."""
    rows=sorted(rows,key=lambda r:r[x])
    ax.fill_between([r[x] for r in rows],[r['low'] for r in rows],[r['high'] for r in rows],color=pale(color,.8),lw=0,zorder=1)
def limit(ax,points,**more):
    ax.plot(*zip(*points),**(dict(color=MUTED,lw=1,ls=(0,(4,2.5)))|more))

def idea():
    """One module rolls over a neighbor: up in the first half of the beat, down in the second."""
    data=simulator("""
        const s=K.shape('hexagon','edge'),run=X.cross({shape:'hexagon',stance:'edge',course:X.course('open'),modules:12});
        const e=run.events.filter(e=>e.id===0)[2];
        return {body:s.bodies[0].points,rest:run.modules.slice(1).map(m=>m.at),e,
            height:Array.from({length:121},(_,i)=>S.rise(e,i/120))}""")
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.75),layout='constrained',width_ratios=(1,1.75))
    e,body=data['e'],np.asarray(data['body'])
    def outline_of(points):
        c=points.mean(0)
        return sorted({(round(p[0],5),round(p[2],5)) for p in points},key=lambda q:math.atan2(q[1]-c[2],q[0]-c[0]))
    def pose(part):
        angle=e['angle']*(1-math.cos(math.pi*part))/2
        p,d,c,s=np.asarray(e['p']),np.asarray(e['axis']),math.cos(angle),math.sin(angle)
        v=body+e['from']-p
        return p+v*c+np.cross(d,v)*s+np.outer(v@d,d)*(1-c)
    x0=e['from'][0]
    for at in data['rest']:
        if x0-1.6<at[0]<x0+2.9:
            outline(a,outline_of(body+at),'#dde4e6',edge='white',lw=.8)
    for part,color in [(0,UP),(.32,UP),(.5,LEVEL),(.68,DOWN),(1,DOWN)]:
        outline(a,outline_of(pose(part)),pale(color,.75 if 0<part<1 else .5),edge=color,lw=.9,zorder=3)
    path=np.array([pose(t).mean(0) for t in np.linspace(0,1,60)])
    a.plot(path[:31,0],path[:31,2],color=UP,lw=1.8,zorder=5)
    a.plot(path[29:,0],path[29:,2],color=DOWN,lw=1.8,zorder=5)
    a.annotate('',path[-1][[0,2]],path[-4][[0,2]],arrowprops=dict(arrowstyle='-|>',color=DOWN,lw=1.6,shrinkA=0,shrinkB=0,mutation_scale=9),zorder=6)
    a.set_aspect('equal')
    a.set_xlim(x0-1.35,x0+2.65)
    low=min(p[2] for p in body)+min(at[2] for at in data['rest'])
    a.set_ylim(low-.12,path[:,2].max()+.98)
    bare(a)
    a.set_title('One beat',fontsize=8,pad=2)
    top=max(data['height'])
    lanes=[('Lane A',0,1.75),('Lane B',.5,0)]
    for name,late,base in lanes:
        for beat in range(-1,4):
            for half,color in ((0,UP),(1,DOWN)):
                i=np.arange(half*60,half*60+61)
                t=beat+late+i/120
                y=np.array(data['height'])[i]/top
                keep=(t>=-1e-9)&(t<=3+1e-9)
                b.fill_between(t[keep],base,base+y[keep],color=pale(color,.78),lw=0)
                b.plot(t[keep],base+y[keep],color=color,lw=1.7)
        b.text(-.07,base+.42,name,ha='right',va='center',fontsize=8)
    for t in np.arange(0,3.01,.5):
        b.plot([t,t],[-.12,2.85],color=GRID,lw=.6,zorder=0)
    b.set_xlim(-.02,3.02)
    b.set_ylim(-.12,2.95)
    b.set_yticks([])
    b.set_xticks(range(4))
    b.grid(False)
    b.set_xlabel('Beats')
    b.set_title('Height of a rolling module, lane B half a beat later',fontsize=8,pad=2)
    save(fig,out/'idea')

def power():
    """Power on the line in the middle of a crossing, for lanes that take turns and for pairs in single file."""
    rows=table('siphon-traces')
    fig,axes=plt.subplots(2,2,figsize=(WIDE,3.05),layout='constrained',sharex=True,sharey='row')
    for line_,shape,what in zip(axes,('hexagon','dodecahedron'),('Hexagonal prisms in two lanes','Dodecahedra in single file')):
        for ax,mode,name in zip(line_,('in step','siphon'),('in step','siphon gait')):
            r=[x for x in rows if x['shape']==shape and x['mode']==mode]
            t=[x['beat'] for x in r]
            # Both are electric: what rising motors draw, and what sinking modules feed in.
            ax.fill_between(t,0,[x['climbing']*100 for x in r],color=pale(UP,.62),lw=0)
            ax.fill_between(t,0,[-x['returned']*100 for x in r],color=pale(DOWN,.62),lw=0)
            ax.plot(t,[x['battery']*100 for x in r],color=INK,lw=1.5)
            ax.axhline(0,color=FAINT,lw=.6)
            ax.set_xlim(0,4)
            ax.set_xticks(range(5))
            ax.set_title(what+', '+name,fontsize=8,pad=3)
        line_[0].set_ylabel('Power per module')
    for ax in axes[1]:
        ax.set_xlabel('Beats')
    marks=[Polygon([(0,0)],facecolor=pale(UP,.62)),Polygon([(0,0)],facecolor=pale(DOWN,.62)),Line2D([],[],color=INK,lw=1.5)]
    fig.legend(marks,['Drawn by rising modules','Fed in by sinking modules','Drawn from the batteries'],loc='outside upper left',ncols=3,handletextpad=.6,columnspacing=2)
    save(fig,out/'power')

def delay():
    """Battery work against the delay between lanes."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.95),layout='constrained',sharey=True)
    for ax,(shape,stance) in zip(axes,SHAPES):
        for lanes,color,width in ((3,pale(HUES[shape]),1.4),(2,HUES[shape],1.7)):
            rows=pick('delay',shape=shape,stance=stance,lanes=lanes)
            ax.plot(*zip(*line(rows,'delay')),color=color,lw=width)
        limit(ax,line(rows,'delay','bound'))
        ax.set_xlim(0,4)
        ax.set_ylim(0,23.5)
        ax.set_xticks(range(5))
        ax.set_yticks(range(0,21,5))
        ax.set_title(shape.capitalize()+' on an edge',fontsize=8,pad=3)
    axes[1].set_xlabel('Delay from one lane to the next, in beats')
    axes[0].set_ylabel('Battery work per module')
    marks=[Line2D([],[],color=INK,lw=1.7),Line2D([],[],color=pale(INK),lw=1.4),Line2D([],[],color=MUTED,lw=1,ls=(0,(4,2.5)))]
    fig.legend(marks,['2 lanes','3 lanes','Least possible'],loc='outside upper left',ncols=3,handletextpad=.6,columnspacing=2)
    save(fig,out/'delay')

def lanes():
    """Two lanes that agree do what dozens of lanes do by chance."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.05),layout='constrained',sharey=True)
    for ax,(shape,stance) in zip(axes,SHAPES):
        color=HUES[shape]
        rows=pick('crowd',shape=shape)
        found={m:line([r for r in rows if r['mode']==m],'lanes') for m in ('in step','siphon','random')}
        band(ax,[r for r in rows if r['mode']=='random'],'lanes',color)
        ax.plot(*zip(*found['random']),color=pale(color,.45),lw=1.4,ls=(0,(1,1.4)),zorder=2)
        ax.plot(*zip(*found['in step']),color=pale(color),lw=1.7,zorder=2)
        dots(ax,[p for p in found['siphon'] if p[0] in (1,2,4,8,16,32,64)],color,ms=4.6,zorder=4)
        limit(ax,[(1,rows[0]['bound']),(64,rows[0]['bound'])],zorder=3)
        ax.set_xscale('log',base=2)
        ax.xaxis.set_minor_locator(NullLocator())
        ax.set_xticks([1,2,4,8,16,32,64],['1','2','4','8','16','32','64'])
        ax.set_xlim(.9,68)
        ax.set_ylim(0,31)
        ax.set_yticks(range(0,31,10))
        ax.set_title(shape.capitalize()+' on an edge',fontsize=8,pad=3)
    axes[1].set_xlabel('Number of lanes')
    axes[0].set_ylabel('Battery work per module')
    marks=[Line2D([],[],color=pale(INK),lw=1.7),(Polygon([(0,0)],facecolor=pale(INK,.8)),Line2D([],[],color=pale(INK,.45),lw=1.4,ls=(0,(1,1.4)))),
        Line2D([],[],color=INK,lw=1.6,marker='o',ms=4.6,mec='white',mew=1),Line2D([],[],color=MUTED,lw=1,ls=(0,(4,2.5)))]
    fig.legend(marks,['In step','Started at random','Evenly spaced','Least possible'],loc='outside upper left',ncols=4,handletextpad=.6,columnspacing=2)
    save(fig,out/'lanes')

def selftimed():
    """Lanes that listen to the line find their places and keep them when clocks disagree."""
    paths=simulator("""
        const run=X.cross({shape:'hexagon',stance:'edge',course:X.fitted('hexagon','edge','wall'),modules:256,lanes:4,keep:true});
        const own=S.listen(run,{starts:[0,.004,.015,.009]});
        return own.clocks[0].map((_,k)=>own.clocks.map(c=>c[k]-own.clocks[0][k]))""")
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.1),layout='constrained',width_ratios=(1.15,1,1))
    color=HUES['hexagon']
    a=axes[0]
    paths=np.array(paths)
    paths=paths-paths.min(1,keepdims=True)
    for path in paths.T:
        a.plot(path,color=color,lw=1.4)
    a.set_xlim(0,100)
    a.set_xticks([0,25,50,75,100])
    a.set_ylim(0,1)
    a.set_yticks([0,.25,.5,.75,1],['0','0.25','0.5','0.75','1'])
    a.set_xlabel('Beats since the start')
    a.set_title('Delay of four lanes, in beats',fontsize=8,pad=3)
    rows=[r for r in pick('self',shape='hexagon',lanes=4) if not r['noise']]
    for ax,x,title,name in ((axes[1],'clock','Clocks that disagree','Clock error up to'),(axes[2],'stops','Lanes that get held up','Hold-ups of every lane')):
        other='stops' if x=='clock' else 'clock'
        found={m:sorted((r for r in rows if r['mode']==m and not r[other]),key=lambda r:r[x]) for m in ('set','self')}
        for i,r in enumerate(found['set']):
            r['at']=found['self'][i]['at']=i
        for mode,shade in (('set',pale(color)),('self',color)):
            band(ax,found[mode],'at',shade)
            dots(ax,[(r['at'],r['work']) for r in found[mode]],shade,ms=4.6,zorder=3)
        limit(ax,[(0,rows[0]['bound']),(len(found['set'])-1,rows[0]['bound'])],zorder=2)
        ax.set_xticks(range(len(found['set'])),['%g%s'%(100*r[x],'%') if x=='clock' else '%d'%r[x] for r in found['set']])
        ax.set_xlim(-.25,len(found['set'])-.75)
        ax.set_ylim(0,21)
        ax.set_yticks(range(0,21,5))
        ax.set_xlabel(name)
        ax.set_title(title,fontsize=8,pad=3)
    axes[1].set_ylabel('Battery work per module')
    marks=[Line2D([],[],color=pale(color),lw=1.6,marker='o',ms=4.6,mec='white',mew=1),Line2D([],[],color=color,lw=1.6,marker='o',ms=4.6,mec='white',mew=1),
        Line2D([],[],color=MUTED,lw=1,ls=(0,(4,2.5)))]
    fig.legend(marks,['Fixed delay','Self-timed','Least possible'],loc='outside upper right',ncols=3,handletextpad=.6,columnspacing=2)
    save(fig,out/'selftimed')

def size():
    """Longer swarms gain more."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.05),layout='constrained',sharey=True)
    for ax,(shape,stance) in zip(axes,SHAPES):
        rows=pick('size',shape=shape,stance=stance,lanes=2)
        found={mode:[(x/2,y) for x,y in line([r for r in rows if r['mode']==mode],'modules')] for mode in ('in step','siphon')}
        low=[(x/2,y) for x,y in line([r for r in rows if r['mode']=='siphon'],'modules','bound')]
        ax.set_xlim(8,134)
        ax.set_ylim(0,58)
        dots(ax,found['in step'],pale(HUES[shape]))
        dots(ax,found['siphon'],HUES[shape])
        limit(ax,low,zorder=1)
        ends(ax,[('in step',*found['in step'][-1]),('siphon',*found['siphon'][-1])],4.5,reach=.03,pad=.015)
        ax.set_xticks([24,64,128])
        ax.set_yticks(range(0,51,10))
        ax.set_title(shape.capitalize()+' on an edge',fontsize=8,pad=3)
    axes[1].set_xlabel('Modules in each of two lanes')
    axes[0].set_ylabel('Battery work per module')
    save(fig,out/'size')

def courses():
    """Single file: the planner looks for a falling partner."""
    order=['open','gap','window','wall','ledge','stairs']
    names={'open':'Open floor','gap':'Gap, 4 wide','window':'Window, 4 wide','wall':'Wall, 4 high','ledge':'Ledge, 4 high','stairs':'Stairs, 4 high'}
    stances=[('hexagon','edge'),('hexagon','flat'),('dodecahedron','flat'),('cube','edge'),('triangle','edge')]
    heads=['Hexagon, edge','Hexagon, face','Dodec., face','Cube, edge','Triangle, edge']
    fig,axes=plt.subplots(1,5,figsize=(WIDE,1.95),layout='constrained',sharey=True,sharex=True)
    for ax,(shape,stance),head in zip(axes,stances,heads):
        for i,course in enumerate(order[::-1]):
            rows={r['mode']:r for r in pick('courses',shape=shape,stance=stance,course=course)}
            a,b=rows['in step']['work'],rows['siphon']['work']
            ax.plot([a,b],[i,i],color=pale(HUES[shape],.6),lw=2,zorder=2)
            ax.plot([rows['siphon']['bound']]*2,[i-.3,i+.3],color=MUTED,lw=1.1,zorder=1)
            ax.plot(a,i,'o',ms=5.6,color='white',mec=HUES[shape],mew=1.3,zorder=3)
            ax.plot(b,i,'o',ms=6.2,color=HUES[shape],mec='white',mew=1,zorder=4)
        ax.set_title(head,fontsize=8,pad=3)
        ax.set_xlim(0,27)
        ax.set_xticks([0,10,20])
        ax.set_ylim(-.6,5.6)
        ax.grid(True,axis='x')
        ax.grid(False,axis='y')
    axes[0].set_yticks(range(6),[names[c] for c in order[::-1]])
    axes[0].tick_params(axis='y',labelcolor=INK)
    axes[2].set_xlabel('Battery work per module')
    marks=[Line2D([],[],lw=0,marker='o',ms=5.6,color='white',mec=INK,mew=1.3),Line2D([],[],lw=0,marker='o',ms=6,color=INK),Line2D([],[],lw=0,marker='|',ms=8,color=MUTED,mew=1.1)]
    fig.legend(marks,['Planned for speed','Climbers paired with fallers','Least possible'],loc='outside upper left',ncols=3,handletextpad=.4,columnspacing=2)
    save(fig,out/'courses')

def landing():
    """A lower landing: the falling side pays more and more, but the first climb has to be paid."""
    data=simulator("""
        const pick=(list,k)=>Array.from({length:k+1},(_,i)=>list[Math.round((list.length-1)*i/k)]);
        return [0,6,12].map(depth=>{
            const run=X.cross({shape:'hexagon',stance:'edge',course:X.fitted('hexagon','edge','wall',{height:3,landing:-depth}),modules:96,lanes:2,keep:true});
            const late=S.stagger(run,S.tune(run)),flow=S.flows(late),n=run.modules.length;
            return {depth,stock:pick(flow.stock,600).map(x=>x/n),time:late.metrics.time}
        })""")
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,2.15),layout='constrained')
    color=HUES['hexagon']
    for d,shade in zip(data,(.62,.35,0)):
        y=np.array(d['stock'])
        x=np.linspace(0,100,len(y))
        a.plot(x,y,color=pale(color,shade),lw=1.6)
    a.axhline(0,color=FAINT,lw=.6)
    a.set_xlim(0,100)
    a.set_xticks([0,25,50,75,100],['0%','25%','50%','75%','100%'])
    a.set_ylim(-13.5,3.5)
    a.set_yticks([-12,-9,-6,-3,0,3])
    a.set_xlabel('Time')
    # The far floor lies a whole number of layers lower, so the depth is not a round number.
    ends(a,[('%.1f lower'%-d['stock'][-1] if d['depth'] else 'same level',100,d['stock'][-1]) for d in data],1.4,reach=.02)
    a.set_title('Mean height of a module',fontsize=8,pad=3)
    b.set_xlim(-.4,12.4)
    b.set_ylim(0,23.5)
    rows=pick('landing',shape='hexagon',modules=96)
    found={m:[(-x,y) for x,y in line([r for r in rows if r['mode']==m],'landing')][::-1] for m in ('in step','siphon')}
    low=[(-x,y) for x,y in line([r for r in rows if r['mode']=='siphon'],'landing','bound')][::-1]
    dots(b,found['in step'],pale(color))
    dots(b,found['siphon'],color)
    limit(b,low,zorder=1)
    ends(b,[('in step',*found['in step'][-1]),('siphon',*found['siphon'][-1])],2,reach=.02)
    b.set_xticks(range(0,13,3))
    b.set_yticks(range(0,21,5))
    b.set_xlabel('Depth of the far floor')
    b.set_title('Battery work per module',fontsize=8,pad=3)
    save(fig,out/'landing')

def hardware():
    """What the machine has to deliver: a good line, light motors and clocks that agree. Or else a store."""
    fig,axes=plt.subplots(1,4,figsize=(WIDE,2.0),layout='constrained',sharey=True)
    color=HUES['hexagon']
    none=pick('share',shape='hexagon',stance='edge',share=0,mode='in step')[0]['work']
    # The climbing motors stay the same, so the best line hands on what they can use of it.
    best=max(r['share'] for r in pick('share',shape='hexagon',stance='edge'))
    panels=[('share','share',best,'Falling work fed in',1,['0%','50%','100%']),('loss','loss',1,'Motor loss number',1,['0','0.5','1']),
        ('timing','slack',1,'Timing error in beats',.5,['0','0.25','0.5']),('buffer','buffer',1,'Store per module',.4,['0','0.2','0.4'])]
    for ax,(study,x,unit,title,most,ticks) in zip(axes,panels):
        rows=[r|{x:r[x]/unit} for r in pick(study,shape='hexagon',stance='edge')]
        found={mode:[p for p in line([r for r in rows if r['mode']==mode],x) if p[0]<=most+1e-9] for mode in ('alone','in step','siphon')}
        # On its own supply and without a store, a module saves nothing however good the line or the clocks.
        alone=found['alone'] or [(0,none),(most,none)]
        ax.plot(*zip(*alone),color=MUTED,lw=1.2,ls=(0,(1,1.6)))
        ax.plot(*zip(*found['in step']),color=pale(color),lw=1.7)
        ax.plot(*zip(*found['siphon']),color=color,lw=1.7)
        ax.set_title(title,fontsize=8,pad=3)
        ax.set_xlim(0,most)
        ax.set_xticks([0,most/2,most],ticks)
        for label,side in zip(ax.get_xticklabels(),('left','center','right')):
            label.set_ha(side)
        ax.set_ylim(0,47)
        ax.set_yticks(range(0,41,10))
    axes[0].set_ylabel('Battery work per module')
    marks=[Line2D([],[],color=MUTED,lw=1.2,ls=(0,(1,1.6))),Line2D([],[],color=pale(color),lw=1.7),Line2D([],[],color=color,lw=1.7)]
    fig.legend(marks,['Every module on its own supply','Shared line, in step','Shared line, siphon gait'],loc='outside upper left',ncols=3,handletextpad=.6,columnspacing=2)
    save(fig,out/'hardware')

# Estimate for real machines: density close to that of 3D M-Blocks, one second for a quarter turn.
DENSITY,GRAVITY,QUARTER=1200,9.81,1
def scale():
    """Energy of one crossing per module against the size of the module."""
    rows={r['mode']:r for r in pick('size',shape='hexagon',lanes=2,modules=128)}
    s=np.geomspace(.02,1,120)
    weight=DENSITY*GRAVITY*s**4
    fig,ax=plt.subplots(figsize=(WIDE*.8,1.85),layout='constrained')
    time=rows['in step']['time']*QUARTER
    ax.fill_between(s*100,.1*time,1*time,color='#e9edec',lw=0)
    ax.text(2.15,.35*time,'electronics, 0.1 to 1 watt per module',fontsize=7.5,color=MUTED,va='center')
    color=HUES['hexagon']
    ax.plot(s*100,rows['in step']['work']*weight,color=pale(color),lw=1.8)
    ax.plot(s*100,rows['siphon']['work']*weight,color=color,lw=1.8)
    known=.05
    ax.plot(known*100,rows['in step']['work']*DENSITY*GRAVITY*known**4,'o',ms=6,color=pale(color),mec='white',mew=1.2,zorder=4)
    ax.annotate('size of 3D M-Blocks',(known*100,rows['in step']['work']*DENSITY*GRAVITY*known**4),xytext=(-8,9),textcoords='offset points',ha='right',fontsize=7.5)
    ax.set_xscale('log')
    ax.set_yscale('log')
    ax.set_xlim(2,100)
    ax.set_ylim(1e-2,1e6)
    ends_=[('in step',rows['in step']['work']*weight[-1]),('siphon gait',rows['siphon']['work']*weight[-1])]
    for (text,y),shift in zip(ends_,(1.5,.62)):
        ax.text(104,y*shift,text,fontsize=7.5,va='center',clip_on=False)
    ax.xaxis.set_major_locator(FixedLocator([2,5,10,20,50,100]))
    ax.xaxis.set_minor_locator(NullLocator())
    ax.yaxis.set_minor_locator(NullLocator())
    ax.set_xticklabels(['2 cm','5 cm','10 cm','20 cm','50 cm','1 m'])
    ax.set_yticks([1e-2,1,1e2,1e4,1e6],['0.01 J','1 J','100 J','10 kJ','1 MJ'])
    ax.set_xlabel('Edge of a cube of the same volume')
    ax.set_title('Energy per module for one crossing (estimate)',fontsize=8,pad=4)
    even=[(P*time/(rows['in step']['work']*DENSITY*GRAVITY))**.25 for P in (.1,.5,1)]
    print('gravity equals electronics at',['%.1f cm'%(100*e) for e in even],'for 0.1, 0.5 and 1 W')
    small=DENSITY*GRAVITY*known**4
    print('at 5 cm: %.1f J in step, electronics of 0.1 W %.0f J'%(rows['in step']['work']*small,.1*time))
    for edge in (.18,.5):
        # A tenth of the weight is battery with 150 watt-hours per kilogram. Electronics take half a watt.
        charge=DENSITY*edge**3/10*150*3600
        for mode,r in rows.items():
            if mode in ('in step','siphon'):
                spent=r['work']*DENSITY*GRAVITY*edge**4+.5*r['time']*QUARTER
                print('%.0f cm, %s: %.1f kg, %.0f J per crossing, %.1f km on one charge'%(100*edge,mode,DENSITY*edge**3,spent,charge/spent*r['travel']*edge/1000))
    save(fig,out/'scale')

figures={f.__name__:f for f in (idea,power,delay,lanes,selftimed,size,courses,landing,hardware,scale)}
if __name__=='__main__':
    for name in sys.argv[1:] or figures:
        figures[name]()
