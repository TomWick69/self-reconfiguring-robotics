"""Vector figures for the paper on module shape, from the planner and results/crossings.csv.

python research/crossing-figures.py            every figure
python research/crossing-figures.py dip walls  only these

The 3D pictures come from research/crossing-renders.py.
"""
import json,math,subprocess,sys
import numpy as np
from figstyle import *

out=folder('crossing')

def simulator(code):
    """Run a line of JavaScript on the planner and hand back what it returns."""
    text="const K=require('./src/lattice'),X=require('./src/crossing');console.log(JSON.stringify((()=>{%s})()))"%code
    done=subprocess.run(['node','-e',text],cwd=ROOT,capture_output=True,text=True)
    assert not done.returncode,done.stderr
    return json.loads(done.stdout)

def turned(points,p,d,angle):
    """Rodrigues' rotation of many points about the line through p along d."""
    v=np.asarray(points)-p
    d=np.asarray(d)
    c,s=math.cos(angle),math.sin(angle)
    return p+v*c+np.cross(d,v)*s+np.outer(v@d,d)*(1-c)
def hull(points):
    """Outline of a flat set of points, counterclockwise."""
    pts=sorted({(round(x,6),round(y,6)) for x,y in points})
    def half(seq):
        chain=[]
        for q in seq:
            while len(chain)>1 and (chain[-1][0]-chain[-2][0])*(q[1]-chain[-2][1])-(chain[-1][1]-chain[-2][1])*(q[0]-chain[-2][0])<=1e-9:
                chain.pop()
            chain.append(q)
        return chain[:-1]
    return np.array(half(pts)+half(pts[::-1]))
def side(points):
    """Outline seen from the side: along the way and up."""
    return hull([(p[0],p[2]) for p in points])
def flat(ax,x,y):
    ax.set_xlim(*x)
    ax.set_ylim(*y)
    ax.set_aspect('equal')
    bare(ax)
def rock(ax,x,y,**more):
    """Solid ground, drawn as a pale block with a firm edge on top."""
    ax.fill_between(x,[y[0]]*2,[y[1]]*2,color='#e4eae9',lw=0,**more)
    ax.plot(x,[y[1]]*2,color=INK,lw=1,solid_capstyle='butt',**more)
STILL,MOVER,GHOST='#dde4e6','#ffb39a','#fff1ec'

def pivots():
    """How each solid rolls over its neighbors, one beat at a time."""
    rolls=[('triangle','edge'),('cube','edge'),('hexagon','edge'),('dodecahedron','flat')]
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.44),layout='constrained')
    for ax,(base,stance) in zip(axes,rolls):
        data=simulator("""
            const s=K.shape('%s','%s');
            const run=X.cross({shape:'%s',stance:'%s',course:X.course('open'),modules:12});
            return {beat:s.beat,bodies:s.bodies.map(b=>b.points),modules:run.modules,events:run.events.filter(e=>e.id===0)}"""%(base,stance,base,stance))
        left=data['events'][0]['from'][0]-1.05
        pose=lambda e,part:side(turned(np.asarray(data['bodies'][e['type']])+e['from'],np.asarray(e['p']),e['axis'],e['angle']*part))
        events=[]
        for e in data['events']:
            if max(pose(e,t)[:,0].max() for t in (.5,1))>left+5.75:
                break
            events.append(e)
        for m in data['modules'][1:]:
            shape=side(np.asarray(data['bodies'][m['type']])+m['at'])
            if shape[:,0].max()<left+5.75:
                outline(ax,shape,STILL,lw=.8,edge='white')
        for k,e in enumerate(events):
            outline(ax,pose(e,.5),GHOST,edge=UP,lw=.5,zorder=2)
            outline(ax,pose(e,0),GHOST if k else MOVER,edge=UP,lw=.8,zorder=3)
        outline(ax,pose(events[-1],1),MOVER,edge=UP,lw=.8,zorder=4)
        flat(ax,(left,left+5.8),(-.4,3.8))
        rock(ax,(left,left+5.8),(-.4,0))
        ax.set_title('%s, %d° a beat'%(base.capitalize(),round(math.degrees(data['beat']))),fontsize=8,pad=2)
    save(fig,out/'pivots')

LANDINGS="""
    const EPS=1e-6,s=K.shape('%s','%s'),found=[],step=K.layer(s);
    for(const [type,moves] of s.moves.entries()){
        const {points}=s.bodies[type],rest=-Math.min(...points.map(p=>p[2]));
        let z=s.floor+s.types[type][2]-rest;
        z-=Math.floor(z/step+EPS)*step;
        if(z>EPS) continue;
        const home=s.at([0,0,0,type]),foot=c=>rest+s.at(c)[2]-home[2]+Math.min(...s.bodies[c[3]].points.map(p=>p[2]));
        for(const m of moves){
            if(foot(m.support)<EPS||foot(m.stop)<EPS) continue;
            let low=0;
            for(let i=0;i<=720;i++) for(const p of points) low=Math.max(low,-K.turn(p,m.p,m.d,m.angle*i/720)[2]-rest);
            const at=c=>{const q=s.at(c);return [q[0]-home[0],q[1]-home[1],q[2]-home[2]]};
            found.push({low,from:foot(m.to),p:m.p,d:m.d,angle:m.angle,body:points,rest,
                hold:[m.support,m.stop].map(c=>s.bodies[c[3]].points.map(p=>p.map((x,k)=>x+at(c)[k])))});
        }
    }
    const least=Math.min(...found.map(f=>f.low));
    // Any pivot can run backward, so the way off the floor is also the way onto it.
    return found.filter(f=>f.low<least+1e-4&&Math.abs(f.d[2])<1e-6).sort((a,b)=>b.from-a.from)"""
def dip():
    """The first module on a new floor is held from above. Does it have to swing through the floor?"""
    shown=[('cube','flat','Cube on a face'),('hexagon','upright','Hexagon, upright'),('triangle','upright','Triangle, upright'),
        ('cube','edge','Cube on an edge'),('hexagon','edge','Hexagon on an edge')]
    fig,axes=plt.subplots(1,5,figsize=(WIDE,1.75),layout='constrained')
    for ax,(base,stance,title) in zip(axes,shown):
        m=simulator(LANDINGS%(base,stance))[0]
        # Look along the hinge.
        ahead=np.cross(m['d'],[0,0,1])
        view=lambda points:hull([(np.dot(p,ahead),p[2]+m['rest']) for p in points])
        pose=lambda part:view(turned(m['body'],np.asarray(m['p']),m['d'],m['angle']*part))
        poses=[pose(t) for t in np.linspace(1,0,241)]
        reach=np.concatenate(poses)[:,0]
        middle=(reach.min()+reach.max())/2
        x=(middle-1.95,middle+1.95)
        for h in m['hold']:
            outline(ax,view(h),STILL,edge='white',lw=.8)
        rock(ax,x,(-1.05,0),zorder=0)
        # The deepest point that the solid reaches at every place along the floor.
        along=np.linspace(*x,400)
        deep=np.zeros(400)
        for shape in poses:
            low=shape[:,0].argmin()
            under=np.roll(shape,-low,axis=0)
            under=under[:under[:,0].argmax()+1]
            inside=(along>=under[0,0])&(along<=under[-1,0])
            deep[inside]=np.minimum(deep[inside],np.interp(along[inside],*under.T))
        if deep.min()<-1e-3:
            ax.fill_between(along,deep,0,where=deep<0,color='#e4704d',lw=0,zorder=1)
        for shape in poses[40:-1:40]:
            outline(ax,shape,'none',edge=UP,lw=.5,alpha=.55,zorder=3)
        outline(ax,pose(1),GHOST,edge=UP,lw=.8,zorder=3)
        outline(ax,pose(0),MOVER,edge=UP,lw=.9,zorder=4)
        hinge=(np.dot(m['p'],ahead),m['p'][2]+m['rest'])
        ax.plot(*hinge,'o',ms=3.6,color=INK,mec='white',mew=.8,zorder=6)
        flat(ax,x,(-1.05,3.1))
        ax.set_title(title,fontsize=8,pad=2)
        ax.text(middle,-1.13,'dips %.2f'%m['low'] if m['low']>1e-4 else 'does not dip',ha='center',va='top',fontsize=8,color=INK)
    save(fig,out/'dip')

def strand():
    """The swarm as a window that slides along a chain of cells."""
    row=14
    data=simulator("""
        const run=X.cross({shape:'hexagon',stance:'edge',course:X.fitted('hexagon','edge','wall',{height:3}),modules:%d});
        const s=K.shape('hexagon','edge');
        return {body:s.bodies[0].points,strand:run.strands[0],boxes:run.course.boxes,modules:run.modules,events:run.events}"""%row)
    body=np.asarray(data['body'])
    cells=np.asarray(data['strand'])
    first=int(np.argmax(cells[:,0]>-7.6))
    fig,ax=plt.subplots(figsize=(WIDE,2.16),layout='constrained')
    x=(cells[first][0]-1.1,cells[first][0]+20.6)
    rock(ax,x,(-.55,0))
    wall=data['boxes'][-1]
    ax.fill_between([wall['low'][0],wall['high'][0]],0,wall['high'][2],color='#c3cbce',lw=0)
    for k,c in enumerate(cells):
        if c[0]<x[0]+.6 or c[0]>x[1]-.6:
            continue
        i=k-first
        held=1<=i<row
        tone=MOVER if i in (0,row) else STILL if held else 'white'
        outline(ax,side(body+c)*[1,1],tone,edge=UP if i in (0,row) else 'white' if held else FAINT,lw=.9,ls='-' if i<=row else (0,(2,1.6)),zorder=3 if i in (0,row) else 2)
        ax.text(c[0],c[2],i+1,ha='center',va='center',fontsize=7,color=INK if i<=row else MUTED,zorder=5)
    a,b=cells[first],cells[first+row]
    # The rolling module stays one row above the strand.
    way=[a+[-.2,0,1.0]]+[cells[first+i]+n for i,n in [(1,(-.2,0,1.75)),(3,(-.3,0,1.85))]]+[cells[first+7]+[-1.5,0,1.2],cells[first+9]+[0,0,1.85],cells[first+11]+[1.5,0,1.1],b+[.35,0,1.0]]
    way=np.asarray(way)[:,[0,2]]
    from matplotlib.path import Path as Curve
    from matplotlib.patches import FancyArrowPatch
    t=np.linspace(0,1,len(way)); fine=np.linspace(0,1,120)
    smooth=np.stack([np.interp(fine,t,way[:,k]) for k in (0,1)],1)
    kernel=np.hanning(27); kernel/=kernel.sum()
    padded=np.pad(smooth,((13,13),(0,0)),'edge')
    smooth=np.stack([np.convolve(padded[:,k],kernel,'valid') for k in (0,1)],1)
    ax.add_patch(FancyArrowPatch(path=Curve(smooth),arrowstyle='-|>',mutation_scale=9,color=UP,lw=1.3,zorder=6))
    ax.text(a[0]-.1,a[2]+1.75,'leaves',ha='center',fontsize=8)
    ax.text(b[0]+.75,b[2]+1.25,'locks on',ha='left',fontsize=8)
    flat(ax,x,(-.55,6.6))
    save(fig,out/'strand')

def traffic():
    """Every module's way through the swarm. The gaps between movers set the pace."""
    data=simulator("""
        const run=X.cross({shape:'hexagon',stance:'edge',course:X.fitted('hexagon','edge','wall',{height:4}),modules:24});
        return {modules:run.modules,time:run.metrics.time,quarter:run.beat/(Math.PI/2),
            events:run.events.map(e=>[e.id,e.t,e.d,e.from[0],e.to[0]])}""")
    ways=defaultdict(list)
    for i,m in enumerate(data['modules']):
        ways[i].append((0,m['at'][0]))
    for i,t,d,a,b in data['events']:
        ways[i]+=[(t*data['quarter'],a),((t+d)*data['quarter'],b)]
    fig,ax=plt.subplots(figsize=(WIDE,2.6),layout='constrained')
    chosen=5
    for i,way in ways.items():
        way.append((data['time'],way[-1][1]))
        ax.plot(*zip(*way),color=UP if i==chosen else '#9fb0b6',lw=1.7 if i==chosen else .7,zorder=4 if i==chosen else 2)
    ax.axhspan(0,1,color='#c3cbce',lw=0,zorder=1)
    ax.set_xlim(0,data['time'])
    ax.set_ylim(min(w[0][1] for w in ways.values())-2.5,max(w[-1][1] for w in ways.values())+1)
    ax.set_xlabel('Time in quarter turns')
    ax.set_ylabel('Position along the way')
    ax.text(1.5,1.6,'wall',va='bottom',fontsize=7.5,color=MUTED)
    start=lambda i:next(t for t,x in ways[i][1:] if x>ways[i][0][1]-1e-6)
    a,b=start(chosen),start(chosen+1)
    y=ways[chosen][0][1]-5.2
    ax.annotate('',(a,y),(b,y),arrowprops=dict(arrowstyle='<->',color=INK,lw=.9,shrinkA=0,shrinkB=0))
    for x,i in ((a,chosen),(b,chosen+1)):
        ax.plot([x,x],[y-.8,ways[i][0][1]],color=INK,lw=.5)
    ax.text(b+3,y,'the next module leaves %.2f quarter turns later'%(b-a),va='center',fontsize=8)
    ax.grid(False)
    save(fig,out/'traffic')

ICONS={'open':'Open floor','gap':'Gap\n4 wide','under':'Under a\nbar at 3','around':'Around\n6 wide','wall':'Wall\n4 high','ledge':'Ledge\n4 high','window':'Window\n4 wide','stairs':'Stairs\n4 high'}
def pictogram(ax,kind):
    """A side view of each obstacle, except for the detour, which is seen from above."""
    solid=dict(color='#8d9ca3',lw=0)
    if kind!='around':
        for x in {'gap':[(0,.32),(.68,1)],'ledge':[(0,.45)],'stairs':[(0,.28)]}.get(kind,[(0,1)]):
            ax.fill_between(x,0,.16,**solid)
    if kind=='wall':
        ax.fill_between([.43,.57],.16,.8,**solid)
    if kind=='ledge':
        ax.fill_between([.45,1],0,.72,**solid)
    if kind=='stairs':
        for i in range(3):
            ax.fill_between([.28+.24*i,.52+.24*i],0,.38+.2*i,**solid)
    if kind=='under':
        ax.fill_between([.4,.6],.5,1,**solid)
    if kind=='window':
        ax.fill_between([.43,.57],.16,.38,**solid)
        ax.fill_between([.43,.57],.74,1,**solid)
    if kind=='around':
        ax.fill_between([.43,.57],.3,.95,**solid)
        t=np.linspace(0,1,40)
        ax.plot(t,.62-.52*np.sin(np.pi*t)**1.5,color=INK,lw=.9)
    flat(ax,(-.05,1.05),(-.02,1.05))
def model(ax,body,loops,middle,size):
    """A small shaded solid that stands on a tile of floor, seen from the front left."""
    yaw,tilt=math.radians(-62),math.radians(24)
    right=np.array([-math.sin(yaw),math.cos(yaw),0])
    look=np.array([math.cos(yaw)*math.cos(tilt),math.sin(yaw)*math.cos(tilt),math.sin(tilt)])
    up=np.cross(look,right)
    flatten=lambda p:np.stack([np.asarray(p)@right,np.asarray(p)@up],1)*size+middle
    points=np.asarray(body)
    ground=points[:,2].min()
    tile=[(x,y,ground) for x,y in ((-1.05,-.95),(1.05,-.95),(1.05,.95),(-1.05,.95))]
    outline(ax,flatten(tile),'#e4eae9',lw=0,edge='none',clip_on=False)
    lamp=np.array([-.35,-.45,.82])/np.linalg.norm([-.35,-.45,.82])
    for loop in loops:
        face=points[loop]
        n=np.cross(face[1]-face[0],face[2]-face[0])
        n=n/np.linalg.norm(n)*(1 if np.dot(n,face.mean(0)-points.mean(0))>0 else -1)
        if n@look<=1e-6:
            continue
        light=.5+.5*max(0,n@lamp)
        outline(ax,flatten(face),tuple(np.array([.62,.7,.74])*(1-light)+np.array([.97,.98,.985])*light),edge='#5f747e',lw=.5,clip_on=False)
def matrix():
    """What every stance can cross, and how long 48 modules take."""
    solids=simulator("""return Object.entries(K.stances).flatMap(([base,list])=>Object.keys(list).map(stance=>{
        const s=K.shape(base,stance);
        return {base,stance,title:s.title,dip:Number.isFinite(K.dip(s))?K.dip(s):null,body:s.bodies[0].points,loops:s.bodies[0].faces.map(f=>f.loop)}}))""")
    rows=table('crossings',study='stances')
    time={(b,s,c):statistics.median(v) for (b,s,c),v in group(rows,('shape','stance','course'),'time').items() if len(v)==3}
    tips={k for k,v in group(rows,('shape','stance','course'),'margin').items() if min(v)<=0}
    some={(b,s,c):len(v) for (b,s,c),v in group(rows,('shape','stance','course'),'time').items()}
    kinds=list(ICONS)
    step,top=.292,.62
    space={}
    y=0
    last=None
    for m in solids:
        y+=step+(.12 if last not in (None,m['base']) else 0)
        space[m['base'],m['stance']]=y
        last=m['base']
    high=y+top+.12
    fig=plt.figure(figsize=(WIDE,high))
    ax=fig.add_axes([0,0,1,1])
    ax.set_xlim(0,WIDE)
    ax.set_ylim(high,0)
    bare(ax)
    left,wide=2.7,(WIDE-2.7)/len(kinds)
    for i,kind in enumerate(kinds):
        x=left+wide*(i+.5)
        pictogram(fig.add_axes([(x-.16)/WIDE,1-.34/high,.32/WIDE,.3/high]),kind)
        ax.text(x,.4,ICONS[kind],ha='center',va='top',fontsize=6.6,color=MUTED,linespacing=1.05)
    ax.text(2.56,.51,'Dip',ha='right',va='center',fontsize=7.5,color=MUTED)
    best={c:min(v for (b,s,k),v in time.items() if k==c) for c in kinds}
    # One hue, darker where the crossing is faster, in four steps.
    steps=['#cfe8e1','#9fd2c4','#5fb39d','#15806a']
    seen=None
    for m in solids:
        y=top+space[m['base'],m['stance']]-step/2
        if m['base']!=seen:
            ax.text(0,y,NAMES[m['base']].split()[-1].capitalize() if m['base'] in ('dodecahedron','octahedron') else m['base'].capitalize(),va='center',fontsize=8,weight='bold')
            seen=m['base']
        model(ax,m['body'],m['loops'],(.99,y),(.105,-.105))
        ax.text(1.21,y,m['title'],va='center',fontsize=7.5)
        ax.text(2.56,y,'none' if m['dip'] is None else '0' if m['dip']<1e-6 else '%.2f'%m['dip'],ha='right',va='center',fontsize=7.5)
        for i,kind in enumerate(kinds):
            key=(m['base'],m['stance'],kind)
            x=left+wide*i
            if key in time:
                ratio=time[key]/best[kind]
                k=3 if ratio<1.15 else 2 if ratio<1.5 else 1 if ratio<2 else 0
                if key in tips:
                    # Only an outline: the swarm gets across, but its weight leaves its footprint.
                    ax.add_patch(plt.Rectangle((x+.03,y-step/2+.03),wide-.06,step-.06,facecolor='white',edgecolor=steps[max(k,1)],lw=1.3))
                else:
                    ax.add_patch(plt.Rectangle((x+.012,y-step/2+.012),wide-.024,step-.024,color=steps[k],lw=0))
                ax.text(x+wide/2,y,'%d'%round(time[key]),ha='center',va='center',fontsize=7.5,color='white' if k==3 and key not in tips else INK)
            else:
                ax.text(x+wide/2,y,'%d of 3'%some[key] if key in some else '\u2013',ha='center',va='center',fontsize=7 if key in some else 8,color=MUTED if key in some else FAINT)
    save(fig,out/'matrix')

# The stances that the detailed studies follow: name, color and line.
LINES={('triangle','edge'):('Triangle on an edge','-'),('cube','edge'):('Cube on an edge','-'),
    ('cube','edge-along'):('Cube on an edge, turned','--'),('hexagon','edge'):('Hexagon on an edge','-'),
    ('dodecahedron','flat'):('Dodecahedron on a face','-'),('dodecahedron','blunt-turned'):('Dodecahedron on a blunt corner','--')}
SHORT={('triangle','edge'):'Triangle',('cube','edge'):'Cube',('cube','edge-along'):'Cube, turned',('hexagon','edge'):'Hexagon',
    ('dodecahedron','flat'):'Dodecahedron',('dodecahedron','blunt-turned'):'Dodec., corner'}
def pick(rows,who):
    return [r for r in rows if (r['shape'],r['stance'])==who]
def climbing():
    """Time and lift against the height of a wall and the width of a gap."""
    fig,axes=plt.subplots(2,2,figsize=(WIDE,4.15),sharey='row',layout='constrained')
    for col,(study,x,label) in enumerate([('walls','height','Wall height'),('gaps','gap','Gap width')]):
        rows=table('crossings',study=study)
        for row,(y,title) in enumerate([('time','Time in quarter turns'),('lift','Climb of an average module')]):
            ax=axes[row,col]
            named=[]
            for who,(name,line) in LINES.items():
                points=middle(pick(rows,who),x,y)
                dots(ax,points,HUES[who[0]],ls=line if line=='-' else (0,(3.2,1.6)),ms=4.2,mew=.9)
                named.append((SHORT[who],*points[-1]))
            ax.set_ylim(0,(520,30)[row])
            ax.set_xlim(-.2,8.6)
            ax.set_title(title if not col else ' ')
            if row:
                ax.set_xlabel(label)
            if col:
                ends(ax,named,(33,1.95)[row])
    save(fig,out/'climbing')

def detour():
    """Climb over the wall or walk around it? Both against the size of the wall."""
    over,around=table('crossings',study='walls'),table('crossings',study='around')
    both=[k for k in LINES if k!=('triangle','edge')]
    fig,axes=plt.subplots(1,len(both),figsize=(WIDE,2.25),sharey=True,layout='constrained')
    for ax,who in zip(axes,both):
        tone=HUES[who[0]]
        a,b=middle(pick(over,who),'height','time')[1:],middle(pick(around,who),'width','time')[1:]
        dots(ax,a,tone,ms=4,mew=.9)
        dots(ax,b,tone,ls=(0,(3.2,1.6)),mfc='white',mec=tone,ms=3.8,mew=1)
        ax.set_title(SHORT[who],fontsize=8)
        ax.set_xlim(0,13)
        ax.set_ylim(0,660)
        ax.set_xticks([0,4,8,12])
    axes[0].set_ylabel('Quarter turns')
    fig.legend([Line2D([],[],color=INK,marker='o',ms=4,mew=0),Line2D([],[],color=INK,ls=(0,(3.2,1.6)),marker='o',ms=3.8,mfc='white',mec=INK,mew=1)],
        ['Over the wall','Around the wall'],loc='outside upper left',ncols=2,handlelength=2.6,handletextpad=.6,columnspacing=1.8,borderaxespad=0)
    fig.supxlabel('Height of the wall when going over, width when going around',fontsize=8,color=MUTED)
    save(fig,out/'detour')

def clearance():
    """The smallest opening that lets a swarm through."""
    rows=table('crossings',study='clearance')
    names=LINES|{('cube','flat'):('Cube on a face','-'),('hexagon','upright'):('Hexagon, upright','-'),('triangle','upright'):('Triangle, upright','-')}
    size=lambda who,course:[statistics.median(v) for k,v in group(pick(rows,who),('course',),'opening').items() if k[0]==course]
    order=sorted(names,key=lambda who:(size(who,'under')[0],-len(size(who,'window'))),reverse=True)
    fig,ax=plt.subplots(figsize=(WIDE,2.35),layout='constrained')
    for y,who in enumerate(order):
        a,b=size(who,'under')[0],size(who,'window')
        tone=HUES[who[0]]
        if b:
            ax.plot([a,b[0]],[y,y],color=tone,lw=1.6,alpha=.45,zorder=2)
            ax.plot(b[0],y,'s',color='white',mec=tone,mew=1.4,ms=8.4,zorder=3)
        ax.plot(a,y,'o',color=tone,ms=5,mew=0,zorder=4)
        if not b:
            ax.text(a+.09,y,'no way through a window',va='center',fontsize=7.5,color=MUTED)
    ax.set_yticks(range(len(order)),[names[w][0]+(', turned' if w[1]=='blunt-turned' else '') for w in order],fontsize=8,color=INK)
    ax.set_xlim(.5,3.6)
    ax.set_ylim(-.6,len(order)-.4)
    ax.grid(axis='y',visible=False)
    ax.grid(axis='x',visible=True)
    ax.set_xlabel('Smallest opening, in cube edges')
    fig.legend([Line2D([],[],marker='o',ms=5,mew=0,lw=0,color=INK),Line2D([],[],marker='s',ms=7,lw=0,mfc='white',mec=INK,mew=1.3)],
        ['Under a bar','Through a square window'],loc='outside upper left',ncols=2,handletextpad=.3,columnspacing=1.4,borderaxespad=0)
    save(fig,out/'clearance')

def lanes():
    """Time against the size of the swarm, for one, two and four lanes over the wall."""
    rows=table('crossings',study='lanes')
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.1),sharey=True,layout='constrained')
    for ax,base in zip(axes,('triangle','cube','hexagon')):
        named=[]
        for count,strength in ((1,.42),(2,.7),(4,1)):
            points=middle([r for r in rows if r['shape']==base and r['lanes']==count],'modules','time')
            tone=matplotlib.colors.to_rgb(HUES[base])
            tone=tuple(1-(1-c)*strength for c in tone)
            dots(ax,points,tone,ms=4.6,mew=.9)
            named.append(('%d lane%s'%(count,'s'*(count>1)),*points[-1]))
        ax.set_xlim(0,150)
        ax.set_ylim(0,1290)
        ax.set_xticks([0,48,96,144])
        ax.set_title(base.capitalize()+' on an edge',fontsize=8)
        ends(ax,named,95,reach=.03)
    axes[0].set_ylabel('Quarter turns')
    axes[1].set_xlabel('Modules')
    save(fig,out/'lanes')

def balance():
    """How far inside its footprint the weight of the swarm stays, against the size of the swarm."""
    rows=table('crossings',study='balance')
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.35),sharey=True,layout='constrained')
    for ax,course,title in zip(axes,('wall','gap'),('Over a wall 4 high','Across a gap 4 wide')):
        named=[]
        for who,(name,line) in LINES.items():
            if who==('cube','edge-along'):
                continue
            points=[(r['modules'],r['margin']) for r in pick(rows,who) if r['course']==course and r['margin'] is not None and r['margin']>-1.2]
            dots(ax,points,HUES[who[0]],ls=line if line=='-' else (0,(3.2,1.6)),ms=4.2,mew=.9)
            named.append((SHORT[who],*points[-1]))
        ax.axhline(0,color=INK,lw=.9,zorder=1.5)
        ax.set_xlim(10,49.5)
        ax.set_ylim(-1.2,.8)
        ax.set_xticks(range(12,49,12))
        ax.set_title(title,fontsize=8)
        ax.set_xlabel('Modules')
        if ax is axes[1]:
            ends(ax,named,.13)
    axes[0].set_ylabel('Balance margin')
    axes[0].text(48.8,-.05,'below this line it tips over',ha='right',va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'balance')

figures={f.__name__:f for f in (pivots,dip,strand,traffic,matrix,climbing,detour,clearance,lanes,balance)}
if __name__=='__main__':
    for name in sys.argv[1:] or figures:
        figures[name]()
