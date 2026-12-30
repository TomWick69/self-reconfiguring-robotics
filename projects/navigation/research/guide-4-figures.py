"""Pictures and charts of study guide 4 on forces, balance and energy.

python research/guide-4-figures.py              everything
python research/guide-4-figures.py charts       only the charts, or: board, atlas, swarm
"""
import json,subprocess,sys
import numpy as np
from PIL import Image
from matplotlib.patches import Circle,FancyArrowPatch,FancyBboxPatch,Rectangle
from figstyle import *

out=folder('guide-4')
ORANGE,BLUE,GOLD,GREEN,VIOLET=UP,DOWN,HUES['cube'],HUES['hexagon'],HUES['dodecahedron']

def keep(image,name,size):
    """Pictures are drawn twice as large and shrunk, which smooths their outlines."""
    image.resize(size,Image.LANCZOS).save(out/(name+'.jpg'),quality=91,subsampling=0)
    print(name,flush=True)

def board():
    from plates import Board
    with Board() as b:
        b.lab('fork',0,weights=[5,4,2,1],physics={},cruise=True)
        b.show(vectors=True)
        keep(b.plate(0,.05,width=1320,height=940,yaw=.75,tilt=.62,wide=8.6,middle=[3.6,13.6]),'start',(660,470))
def atlas():
    from plates import Board
    with Board('Robot Atlas') as b:
        for name,course,part in (('stand','open',0),('fold','fork',.5),('line','fork',1-1e-6)):
            r=b.robot('cradle',course,0)
            assert r['ok'] and (course=='open' or r['modes'][:2]==[0,1])
            b.show(plumb=True,route=False)
            x,y=b.do('()=>{const [x,y]=task.g.coords[frames[0].p];return [x,y]}')
            keep(b.plate(0,part,width=1320,height=940,yaw=-.5,tilt=.8,wide=6.7,middle=[x,y+.35]),name,(660,470))
def swarm():
    from plates import Stage
    with Stage() as s:
        s.plan('wall','hexagon','edge',modules=80,lanes=2,height=4)
        beat=round(s.found['beats']/s.found['phases']/2)+.27
        for name,options in (('step',{}),('late',dict(siphon=True,delay=.5))):
            s.plan('wall','hexagon','edge',modules=80,lanes=2,height=4,**options)
            keep(s.plate(beat=beat*s.found['phases'],width=2640,height=1240,yaw=.62,tilt=.36,center=[.3,0,2.9],span=19),name,(1320,620))
        s.plan('wall','hexagon','edge',modules=160,lanes=4,siphon=True,delay=.25,height=4)
        beat=round(s.found['beats']/s.found['phases']/2)+.1
        keep(s.plate(beat=beat*s.found['phases'],width=4600,height=1700,yaw=-.7,tilt=.42,center=[.3,0,2.4],span=25),'hero',(2300,850))
        s.plan('open','hexagon','edge',modules=24)
        beat=round(s.found['beats']/s.found['phases']/2)
        for k in (0,.25,.5,.75):
            keep(s.plate(beat=(beat+k)*s.found['phases'],width=1240,height=700,yaw=-.35,tilt=.2,center=[0,0,.9],span=9),f'open-{int(100*k)}',(620,350))
def node(script):
    """Ask the simulator itself, so that no number in a chart is typed in by hand."""
    return json.loads(subprocess.run(['node','-e',script],cwd=ROOT,capture_output=True,text=True,check=True).stdout)
def charts():
    for f in (bill,car,floor,run,balance,margins,lever,roll,power,length,size):
        f()

def bill():
    """What the three ways of guide 3 cost, by kind of work."""
    d=node("""const L=require('./src/engine.js'),map=L.scenario('fork',0,12);
        console.log(JSON.stringify([1,5,25].map(w=>{const m=L.simulate(map,{...L.defaults,policy:'coupled',weights:[w,4,2,1]}).metrics;
        return [m.E/100,m.D*.84,m.steps*.12,m.attach*.08+m.detach*.06]})))""")
    fig,ax=plt.subplots(figsize=(WIDE,1.45))
    fig.subplots_adjust(left=.125,right=.93,top=.8,bottom=.06)
    parts=[('Driving','#1f9277'),('Moving cars around the body',GOLD),('Latches',VIOLET)]
    for y,(name,row) in enumerate(zip(('Wide gap','Medium gap','Narrow gap'),d)):
        assert abs(sum(row[1:])-row[0])<.006
        x=0
        for (_,color),v in zip(parts,row[1:]):
            if v>.01:
                ax.barh(y,v-.25,left=x+.125,height=.62,color=color)
                ax.text(x+v/2,y,f'{v:.1f}',ha='center',va='center',fontsize=7.5,color='white')
            x+=v
        ax.text(x+.6,y,f'{row[0]:.2f} EU',va='center',fontsize=8,color=INK)
        ax.text(-.8,y,name,ha='right',va='center',fontsize=8,color=INK)
    ax.set_xlim(0,62); ax.set_ylim(2.5,-.5); bare(ax)
    keys(fig,[(n,c,'dot') for n,c in parts],loc='upper left',bbox_to_anchor=(.115,1.02),ncol=3)
    save(fig,out/'bill')
def arrow(ax,a,b,color,lw=2.2,size=11):
    ax.add_patch(FancyArrowPatch(a,b,arrowstyle='-|>',mutation_scale=size,color=color,lw=lw,shrinkA=0,shrinkB=0,zorder=6))
def car():
    """The forces on one car, to scale along the floor."""
    fig,ax=plt.subplots(figsize=(3.1,1.95))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    ax.set_xlim(-2.5,2.9); ax.set_ylim(-1.05,2.35); ax.set_aspect('equal'); bare(ax)
    ax.add_patch(Rectangle((-2.5,-.62),5.4,.62,facecolor='#e9edee',lw=0))
    ax.add_patch(FancyBboxPatch((-.8,.28),1.6,1.0,boxstyle='round,pad=0,rounding_size=.16',facecolor='#ff7d52',edgecolor=INK,lw=.9))
    for x in (-.45,.45): ax.add_patch(Circle((x,.2),.2,facecolor=INK,zorder=4))
    k=1.25   # length of one newton
    arrow(ax,(0,1.1),(0,.42),INK)
    ax.text(0,1.36,'weight 2.94 N',fontsize=7,color=INK,va='bottom',ha='center')
    arrow(ax,(.85,.2),(.85+.65*k,.2),UP); ax.text(1.0,.42,'push of the\nwheels, up\nto 0.65 N',fontsize=7,color=INK,va='bottom',linespacing=1.1)
    arrow(ax,(-.85,.2),(-.85-.25,.2),DOWN); ax.text(-.98,.42,'rolling\nresistance\n0.07 N',fontsize=7,color=INK,ha='right',va='bottom',linespacing=1.1)
    ax.plot([.85,.85+1.47*k],[-.3,-.3],color=FAINT,lw=5,solid_capstyle='butt')
    ax.text(.75,-.3,'the floor can hold 1.47 N',fontsize=7,color=MUTED,ha='right',va='center')
    ax.text(-2.4,2.1,'One car of the rover, 300 grams',fontsize=8,weight='bold')
    save(fig,out/'car')
def floor():
    """Left: what the floor can hold. Right: work of one step on a slope."""
    d=node("""const D=require('./src/dynamics.js'),p=D.parameters('rover');
        const slope=[];for(let g=0;g<=20;g+=.5){const a=D.stroke({...p,grade:g},12,12);slope.push([g,a.blocked?null:a.batteryWork])}
        const grip=[.5,.2,.05].map(g=>D.stroke({...p,grip:g},1,1)).map(a=>[a.traction,a.motor,a.acceleration]);
        console.log(JSON.stringify({slope,grip,blocked:[20,20.1,20.2,20.5,21].map(g=>D.stroke({...p,grade:g},12,12).blocked)}))""")
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.75))
    fig.subplots_adjust(left=.06,right=.985,top=.86,bottom=.21,wspace=.2)
    for i,(name,(hold,motor,_)) in enumerate(zip(('Dry floor\ngrip 0.5','Wet tiles\ngrip 0.2','Ice\ngrip 0.05'),d['grip'])):
        a.bar(i,hold,width=.52,color='#1f9277' if hold>motor else BLUE)
        a.text(i,hold+.04,f'{hold:.2f} N',ha='center',fontsize=7.5)
    a.axhline(.65,color=UP,lw=1.3); a.text(2.42,.69,'motor 0.65 N',ha='right',fontsize=7.5)
    a.set_xticks(range(3)); a.set_xticklabels(['Dry floor (0.5)','Wet tiles (0.2)','Ice (0.05)']); a.set_yticks([0,.5,1,1.5]); a.set_xlim(-.5,2.45); a.set_ylim(0,1.72)
    a.set_title('What the floor can hold, per car')
    pts=[p for p in d['slope'] if p[1]]
    b.plot(*zip(*pts),color='#1f9277',lw=1.8)
    b.plot([20.08,20.08],[0,1.2],color=FAINT,lw=.8,ls=(0,(3,2))); b.text(19.7,.12,'steeper: stands still',ha='right',fontsize=7.5,color=MUTED)
    b.set_xlim(0,21); b.set_ylim(0,1.2); b.set_xticks([0,5,10,15,20]); b.set_xticklabels(['0','5%','10%','15%','20%']); b.set_yticks([0,.5,1])
    b.set_title('Joules for one step uphill, 12 cars'); b.set_xlabel('Slope')
    for x,y,t in ((0,pts[0][1],f'{pts[0][1]:.2f} J'),(10,dict(pts)[10],f'{dict(pts)[10]:.2f} J')):
        b.plot([x],[y],'o',ms=5,color='#1f9277',mec='white',clip_on=False); b.text(x+.3,y+.07,t,fontsize=7.5)
    save(fig,out/'floor')
def run():
    """Five steps with a stop after each, against one run over five cells."""
    d=node("""const D=require('./src/dynamics.js'),p=D.parameters('rover');
        const one=D.stroke(p,12,12),five=D.stroke(p,12,12,5);
        const curve=(s,shift)=>[0,s.ramp,s.ramp+s.cruise,s.duration].map(t=>[t+shift,D.vectors(s,t).velocity]);
        console.log(JSON.stringify({one,five,stops:[0,1,2,3,4].flatMap(i=>curve(one,i*one.duration)),run:curve(five,0),
            per:[1,2,3,5,10,20].map(c=>{const a=D.stroke(p,12,12,c);return [c,a.batteryWork/c,a.duration*12*p.idle/c]})}))""")
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.8),width_ratios=(1.35,1))
    fig.subplots_adjust(left=.055,right=.985,top=.86,bottom=.2,wspace=.17)
    a.plot(*zip(*d['stops']),color=BLUE,lw=1.6); a.plot(*zip(*d['run']),color=UP,lw=2.2)
    a.set_xlim(0,2.5); a.set_ylim(0,.52); a.set_yticks([0,.2,.4]); a.set_xlabel('Seconds'); a.set_title('Speed in meters per second')
    a.text(.7,.445,f"one run: {d['five']['batteryWork']:.2f} J",fontsize=7.5); a.text(1.55,.445,f"five stops: {5*d['one']['batteryWork']:.2f} J",fontsize=7.5)
    x=range(6)
    b.bar(x,[p[1] for p in d['per']],width=.6,color='#1f9277'); b.bar(x,[p[2] for p in d['per']],bottom=[p[1]+.008 for p in d['per']],width=.6,color=FAINT)
    b.set_xticks(x); b.set_xticklabels([str(p[0]) for p in d['per']]); b.set_xlabel('Cells in one go'); b.set_yticks([0,.4,.8]); b.set_ylim(0,1.02); b.set_title('Joules per cell')
    keys(b,[('electronics',FAINT,'dot'),('motors','#1f9277','dot')],loc='upper right',ncol=1,labelspacing=.3,borderaxespad=0)
    save(fig,out/'run')
def balance():
    """The cradle from above, with the area between its feet and the point under its center of mass."""
    d=node("""const S=require('./src/support.js'),fork=[[0,0,0],[-1,0,0],[1,0,0],[-1,1,0],[1,1,0]],out=[[0,0,0],[-1,0,0],[1,0,0],[-2,1,0],[2,1,0]];
        console.log(JSON.stringify([[fork,[],.35,1],[out,[3,4],.35,1],[out,[3,4],.45,1],[out,[3,4],.45,2]].map(a=>({body:a[0],moving:a[1],pad:a[2],...S.balance(...a)}))))""")
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.62))
    fig.subplots_adjust(left=0,right=1,top=.84,bottom=.12,wspace=.04)
    for ax,q,t in zip(axes,d,('Standing','Folding','Folding, wider feet','Wider feet, heavy pods')):
        bare(ax); ax.set_xlim(-2.6,2.6); ax.set_ylim(2.15,-.75); ax.set_aspect('equal')
        for i,(x,y,_) in enumerate(q['body']):
            lifted=i in q['moving']
            ax.add_patch(FancyBboxPatch((x-.45,y-.45),.9,.9,boxstyle='round,pad=0,rounding_size=.12',facecolor='#ffe1d6' if i<3 else '#fdebc4',edgecolor=FAINT,lw=.7,ls='--' if lifted else '-'))
            if not lifted:
                for u in (-1,1):
                    for v in (-1,1): ax.add_patch(Rectangle((x+u*q['pad']-.06,y+v*q['pad']-.06),.12,.12,facecolor=INK,zorder=4,lw=0))
        ok=q['margin']>0
        outline(ax,q['polygon'],(0.12,.57,.47,.16) if ok else (.9,.15,.2,.12),edge='#1f9277' if ok else '#c8283c',zorder=3)
        ax.plot(*q['center'][:2],'o',ms=5.5,color='#1f9277' if ok else '#c8283c',mec='white',mew=1,zorder=7)
        ax.set_title(t,fontsize=8,pad=3)
        ax.text(0,2.1,('stable, ' if ok else 'tips over, ')+f"{q['margin']:+.2f}".replace('-','\N{MINUS SIGN}'),ha='center',va='bottom',fontsize=7.5,color=MUTED)
    save(fig,out/'balance')
def margins():
    """Worst margin of the four designs while they rebuild themselves."""
    rows=table('spine-support')
    looks=[(.45,1,'wide feet',  '#00513f','o'),(.35,1,'narrow feet','#1f9277','o'),(.45,2,'wide feet, heavy pods',GOLD,'D'),(.35,2,'narrow feet, heavy pods','#7a5a00','D')]
    fig,ax=plt.subplots(figsize=(WIDE,1.72)); fig.subplots_adjust(left=.115,right=.985,top=.8,bottom=.2)
    names=['saddle','switchback','compass','cradle']
    ax.axvspan(-.3,0,color='#fbe9ea',lw=0,zorder=0); ax.axvline(0,color='#c8283c',lw=1,zorder=1)
    for y,k in enumerate(names):
        found={(r['halfWidth'],r['podMass']):r['worstTransfer'] for r in rows if r['key']==k}
        ax.plot([min(found.values()),max(found.values())],[y,y],color=GRID,lw=3,zorder=1)
        for w,m,_,c,s in looks: ax.plot(found[w,m],y+(-.13 if m==1 else .13),s,ms=6,color=c,mec='white',mew=1,zorder=3)
        ax.text(-.315,y,k.capitalize(),ha='right',va='center',fontsize=8)
    ax.set_yticks([]); ax.grid(False); ax.set_xlim(-.3,.5); ax.set_ylim(3.6,-.6); ax.set_xticks([-.2,0,.2,.4]); ax.set_xticklabels(['\N{MINUS SIGN}0.2','0','0.2','0.4'])
    ax.set_xlabel('Smallest distance from the rim, in cells'); ax.text(-.29,0,'tips over',fontsize=7.5,color='#a01e30',va='center')
    fig.legend([Line2D([],[],color=c,lw=0,marker=s,ms=6) for *_,c,s in looks],[l[2] for l in looks],loc='upper left',bbox_to_anchor=(.1,1.02),ncol=4,handletextpad=.3,columnspacing=1.4)
    save(fig,out/'margins')
def lever():
    """A pod goes around the end of the rail, and the load on its guide."""
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.95),width_ratios=(1,1.35)); fig.subplots_adjust(left=.01,right=.985,top=.87,bottom=.17,wspace=.1)
    ax=axes[0]; bare(ax); ax.set_xlim(-.6,2.95); ax.set_ylim(-.95,1.5); ax.set_aspect('equal'); ax.set_title('From above: around the end of the rail')
    box=lambda x,y,color,al=1: ax.add_patch(FancyBboxPatch((x-.36,y-.36),.72,.72,boxstyle='round,pad=0,rounding_size=.1',facecolor=color,edgecolor=INK,lw=.8,alpha=al,zorder=2))
    ax.plot([0,1],[0,0],color='#aab3b8',lw=7,zorder=1)
    for x,name in ((0,'middle'),(1,'end')): box(x,0,'#dfe4e6'); ax.text(x,-.44,name,ha='center',va='top',fontsize=7.5,color=MUTED)
    for x,y,al in ((1,1,.45),(2,1,.45),(2,0,1)): box(x,y,'#f6b53c',al)
    for p,q in (((1.37,1.2),(1.63,1.2)),((2.2,.63),(2.2,.37))): arrow(ax,p,q,MUTED)
    for (x,y),name,at,side in (((1,1),'1',(.93,.5),'right'),((2,1),'1.41',(1.66,.5),'left'),((2,0),'1',(1.5,-.17),'center')):
        ax.plot([1,x],[0,y],color=INK,lw=1.5,zorder=4); ax.plot(x,y,'o',ms=3.6,color=INK,zorder=5)
        ax.text(*at,name,ha=side,va='center',fontsize=8,zorder=6)
    ax.plot(1,0,'o',ms=6,color='white',mec=INK,mew=1.3,zorder=6)
    b=axes[1]; reach=[('beside the end',1),('at the corner',2**.5),('in front of the end',1)]
    for k,(weight,color) in enumerate(((1,GOLD),(2,'#e2c886'))):
        for y,(n,r) in enumerate(reach):
            b.barh(y+.38*k-.19,weight*r,height=.34,color=color); b.text(.07,y+.38*k-.19,f'{weight*r*2.943*.1:.2f} N m',va='center',fontsize=7,color=INK if k else 'white')
    for y,(n,_) in enumerate(reach): b.text(-.08,y,n,ha='right',va='center',fontsize=7.5)
    for x,name,color,side in ((1.8,'light arm holds 1.8','#c8283c','center'),(5,'heavy arm holds 5','#52647a','right')):
        b.axvline(x,color=color,lw=1.2,zorder=3); b.text(x+(.1 if side=='right' else 0),-.52,name,ha=side,va='bottom',fontsize=7.5,color=color)
    for y,name,color in ((-.19,'pod of one weight',GOLD),(.19,'pod of two weights','#e2c886')):
        b.barh(y,.18,left=2.4,height=.24,color=color); b.text(2.67,y,name,va='center',fontsize=7.5)
    b.set_yticks([]); b.grid(False); b.spines['left'].set_visible(False); b.set_xlim(-1.75,5.35); b.set_ylim(2.5,-.5); b.set_xticks([0,1,2,3,4,5]); b.set_xlabel('Load on the guide, in module weights \N{MULTIPLICATION SIGN} cells')
    save(fig,out/'lever')
def roll():
    """A hexagonal prism rolls over its neighbors: up in the first half of the turn, down in the second."""
    way=1.26; s=way/3**.5
    fig,ax=plt.subplots(figsize=(WIDE,1.9)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    bare(ax); ax.set_aspect('equal'); ax.set_xlim(-.75,7.6); ax.set_ylim(-.95,2.32)
    hexa=lambda x,y,t=0:[(x+s*np.cos(np.pi/6+t+k*np.pi/3),y+s*np.sin(np.pi/6+t+k*np.pi/3)) for k in range(6)]
    ax.add_patch(Rectangle((-.75,-s-.2),8.4,.2,facecolor='#e9edee',lw=0))
    for k in range(5): outline(ax,hexa(k*way,0),'#eceff0',FAINT)
    pivot=(2*way,s); a0=np.radians(150)
    for f,c,al in ((0,'#7f8691',.35),(.25,UP,.8),(.5,'#7f8691',.35),(.75,DOWN,.8),(1,'#7f8691',.35)):
        a=a0-f*np.radians(120); x,y=pivot[0]+s*np.cos(a),pivot[1]+s*np.sin(a)
        ax.add_patch(Polygon(hexa(x,y,-f*np.radians(120)),closed=True,facecolor=c,alpha=al*.28,lw=0,zorder=2)); ax.add_patch(Polygon(hexa(x,y,-f*np.radians(120)),closed=True,fill=False,edgecolor=c,lw=1,zorder=3))
        ax.plot(x,y,'o',ms=4.5,color=c,zorder=6)
    t=np.linspace(0,1,60); xs=pivot[0]+s*np.cos(a0-t*np.radians(120)); ys=pivot[1]+s*np.sin(a0-t*np.radians(120))
    ax.plot(xs[:31],ys[:31],color=UP,lw=2,zorder=5); ax.plot(xs[30:],ys[30:],color=DOWN,lw=2,zorder=5)
    ax.plot(*pivot,'o',ms=5,color='white',mec=INK,mew=1.2,zorder=7)
    X=5.55; low,top=1.5*s,2*s
    for y in (low,top): ax.plot([pivot[0]+.1,X+.1],[y,y],color=FAINT,lw=.7,ls=(0,(3,2)),zorder=1)
    ax.annotate('',(X,top),(X,low),arrowprops=dict(arrowstyle='<->',color=INK,lw=.9,shrinkA=0,shrinkB=0)); ax.text(X+.18,(low+top)/2,'rises 0.36 edges',va='center',fontsize=8)
    ax.text(X+.18,.62,'one roll carries it\n1.26 edges forward',va='center',fontsize=8,color=MUTED,linespacing=1.2)
    save(fig,out/'roll')
def power():
    """What rising modules draw, what sinking ones feed in and what the battery adds, for the two gaits."""
    rows=[r for r in table('siphon-traces') if r['shape']=='hexagon']
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.75),sharey=True); fig.subplots_adjust(left=.045,right=.995,top=.86,bottom=.2,wspace=.05)
    for ax,mode,title in zip(axes,('in step','siphon'),('In step: all rise together','Siphon gait: half a beat apart')):
        r=[x for x in rows if x['mode']==mode]; t=[x['beat'] for x in r]
        ax.fill_between(t,[100*x['climbing'] for x in r],color=UP,alpha=.22,lw=0); ax.fill_between(t,[100*x['returned'] for x in r],color=DOWN,alpha=.22,lw=0)
        ax.plot(t,[100*x['climbing'] for x in r],color=UP,lw=1.1); ax.plot(t,[100*x['returned'] for x in r],color=DOWN,lw=1.1); ax.plot(t,[100*x['battery'] for x in r],color=INK,lw=2)
        ax.set_xlim(t[0],t[-1]); ax.set_ylim(0,None); ax.set_title(title); ax.set_xlabel('Beats'); ax.set_yticks([0,5,10,15,20])
    keys(axes[1],[('climbing draws',UP,'-'),('falling feeds in',DOWN,'-'),('battery',INK,'-')],loc='upper right',ncol=3,borderaxespad=0)
    save(fig,out/'power')
def length():
    """Battery work against the length of the swarm and against the losses between a falling module and the line."""
    motor=.8**.5
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.85)); fig.subplots_adjust(left=.05,right=.985,top=.86,bottom=.2,wspace=.16)
    for mode,c in (('in step','#7f8691'),('siphon','#1f9277')):
        pts=[(r['modules'],r['work']) for r in table('siphon',study='size',shape='hexagon',stance='edge',lanes=2,mode=mode)]
        dots(a,pts,c); a.text(pts[-1][0]-12,pts[-1][1]+(-.6 if mode=='in step' else 2.6),f'{pts[-1][1]:.1f}',ha='right',fontsize=7.5)
        # The climbing motors stay the same, so the rest of the share is the way to the line.
        pts=[(r['share']/motor,r['work']) for r in table('siphon',study='share',shape='hexagon',stance='edge',modules=128,mode=mode)]
        b.plot(*zip(*pts),color=c,lw=1.8)
        now=table('siphon',study='buffer',shape='hexagon',stance='edge',modules=128,mode=mode,buffer=0)[0]['work']
        b.plot(motor,now,'o',ms=5,color=INK,mec='white'); b.text(motor-.02,now+(1.5 if mode=='in step' else -2.6),f'{now:.1f}',ha='center' if mode=='in step' else 'right',fontsize=7.5)
    a.set_xlim(20,266); a.set_ylim(0,58); a.set_xticks([48,128,256]); a.set_yticks([0,20,40]); a.set_xlabel('Modules in two lanes'); a.set_title('Battery work per module')
    keys(a,[('in step','#7f8691','dot'),('siphon gait','#1f9277','dot')],loc='upper left',borderaxespad=.2)
    b.set_xlim(0,1); b.set_ylim(0,35); b.set_xticks([0,.2,.4,.6,.8,1]); b.set_xticklabels(['0','20%','40%','60%','80%','all']); b.set_yticks([0,10,20,30]); b.set_xlabel('Part of the falling work that reaches the wire'); b.set_title('Two lanes of 64')
    save(fig,out/'length')
def size():
    """Joules per module for one crossing: gravity grows with the fourth power of the size, electronics do not."""
    r={x['mode']:x for x in table('siphon',study='size',shape='hexagon',stance='edge',lanes=2,modules=128)}
    L=np.geomspace(.04,.5,200); unit=1200*L**3*9.81*L
    fig,ax=plt.subplots(figsize=(WIDE,1.95)); fig.subplots_adjust(left=.07,right=.8,top=.88,bottom=.19)
    ax.loglog(100*L,unit*r['in step']['work'],color='#7f8691',lw=1.8); ax.loglog(100*L,unit*r['delay']['work'],color='#1f9277',lw=1.8)
    t=r['in step']['time']
    for w in (.1,1):
        ax.axhline(w*t,color=GOLD,lw=1.2,ls=(0,(4,2))); ax.text(53,w*t,f'electronics, {w:g} watt'+('s' if w<1 else ''),va='center',fontsize=7.5,clip_on=False)
        x=(w*t/(1200*9.81*r['in step']['work']))**.25; ax.plot(100*x,w*t,'o',ms=5,color='white',mec=INK,mew=1.1,zorder=5); ax.text(100*x*.97,w*t*1.35,f'{100*x:.0f} cm',ha='right',fontsize=7.5)
    ax.text(53,unit[-1]*r['in step']['work'],'lifting, in step',va='center',fontsize=7.5); ax.text(53,unit[-1]*r['delay']['work'],'lifting, siphon gait',va='center',fontsize=7.5)
    ax.set_xlim(4,50); ax.set_ylim(.2,2e4); ax.set_xticks([5,10,20,50]); ax.set_xticklabels(['5 cm','10 cm','20 cm','50 cm']); ax.set_yticks([1,100,10000]); ax.set_yticklabels(['1','100','10,000']); ax.minorticks_off()
    ax.set_xlabel('Size of a module (edge of a cube of the same volume)'); ax.set_title('Joules per module for one crossing')
    save(fig,out/'size')

# ---- Pictures for the longer explanations ----
def steps():
    for f in (slope,ramp,share,seesaw,brake,swing,taker,limit,waves,balancebook): f()
def frame(ax,x,y):
    bare(ax); ax.set_aspect('equal'); ax.set_xlim(*x); ax.set_ylim(*y)
def slope():
    """The weight on a slope, split into two parts."""
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.1),width_ratios=(1.15,1)); fig.subplots_adjust(left=.004,right=.985,top=.87,bottom=.2,wspace=.12)
    a=np.radians(16); c,s=np.cos(a),np.sin(a); frame(ax,(-.3,5.6),(-1.0,2.75)); ax.set_title('Weight on a slope, split into two parts')
    outline(ax,[(-.2,-.2*s/c),(5.5,5.5*s/c),(5.5,-.06)],'#e9edee',FAINT,lw=.7)
    at=lambda u,v:(u*c-v*s,u*s+v*c)
    m=(2.7,.62); outline(ax,[at(m[0]+x,m[1]+y) for x,y in ((-.6,-.4),(.6,-.4),(.6,.4),(-.6,.4))],'#ff7d52',INK)
    for x in (-.35,.35): ax.add_patch(Circle(at(m[0]+x,.17),.17,facecolor=INK,zorder=4))
    o=at(*m); L=1.75; arrow(ax,o,(o[0],o[1]-L),INK); d=(o[0]-L*s*c,o[1]-L*s*s); arrow(ax,o,d,DOWN); n=(o[0]+L*c*s,o[1]-L*c*c); arrow(ax,o,n,HUES['hexagon'])
    ax.plot([d[0],o[0],n[0]],[d[1],o[1]-L,n[1]],color=MUTED,lw=.8,ls=(0,(3,2)),zorder=5)
    ax.text(o[0]-.08,o[1]-L-.08,'weight G',fontsize=8,ha='center',va='top'); ax.text(d[0]-.42,d[1]+.1,'G sin α',fontsize=8,ha='right'); ax.text(n[0]+.12,n[1]+.12,'G cos α',fontsize=8)
    t=np.linspace(0,a,20); ax.plot(-.0+1.35*np.cos(t),1.35*np.sin(t),color=INK,lw=.8); ax.text(1.5,.14,'α',fontsize=8)
    ax.plot([0,5.5],[-.0,-.0],color=FAINT,lw=.7)
    g=np.linspace(0,25,101); r=np.arctan(g/100); W=12*2.943
    bx.plot(g,W*(np.sin(r)+.025*np.cos(r)),color='#1f9277',lw=1.8); bx.axhline(7.8,color=UP,lw=1.3); bx.text(.4,8.05,'motors 7.8 N',fontsize=7.5)
    k=next(x for x in np.linspace(19,21,2001) if W*(np.sin(np.arctan(x/100))+.025*np.cos(np.arctan(x/100)))>7.8); print('steepest',k); bx.plot(k,7.8,'o',ms=5,color='white',mec=INK,mew=1.1,zorder=5)
    bx.set_xlim(0,25); bx.set_ylim(0,10.5); bx.set_xticks([0,5,10,15,20],['0','5%','10%','15%','20%']); bx.set_yticks([0,5,10]); bx.set_xlabel('Slope'); bx.set_title('Force that pulls twelve cars back, in newtons'); save(fig,out/'slope')
def ramp():
    """Speed over time. The area below the line is the way."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.7),sharey=True); fig.subplots_adjust(left=.045,right=.995,top=.86,bottom=.22,wspace=.1)
    for ax,(title,d) in zip(axes,(('3 cm: a triangle',.03),('10 cm: hardly any cruising',.1),('30 cm: a long flat part',.3))):
        v=min(.4,(1.75*d)**.5); up=v/1.75; flat=max(0,d/v-up); T=2*up+flat
        ax.fill([0,up,up,0],[0,v,0,0],color=UP,alpha=.25,lw=0); ax.fill([up,up,up+flat,up+flat],[0,v,v,0],color='#8d99a0',alpha=.25,lw=0); ax.fill([up+flat,up+flat,T],[0,v,0],color=DOWN,alpha=.25,lw=0)
        ax.plot([0,up,up+flat,T],[0,v,v,0],color=INK,lw=1.6); ax.axhline(.4,color=FAINT,lw=.9,ls=(0,(3,2)),zorder=1); ax.set_title(title); ax.set_xlim(0,1.25); ax.set_ylim(0,.5); ax.set_xticks([0,.5,1]); ax.set_xlabel('Seconds'); ax.text(T+.02,.04,'%.2f s'%T,fontsize=7.5); print(d,v,T)
    axes[0].set_yticks([0,.2,.4]); save(fig,out/'ramp')
def share():
    """Where the energy of one step goes."""
    fig,ax=plt.subplots(figsize=(WIDE,1.15)); fig.subplots_adjust(left=.125,right=.93,top=.72,bottom=.03); bare(ax)
    rows=[('One step, then stop',[.288,.0479,.1307,.4594]),('One of 39 steps in a run',None)]
    d=node("const D=require('./src/dynamics.js'),p=D.parameters('rover');console.log(JSON.stringify([1,39].map(c=>{const s=D.stroke(p,12,12,c);return [.288/c,(s.work-.288)/c,(s.batteryWork-s.work)/c,s.duration*.96/c]})))"); print(d)
    parts=[('energy of motion',UP),('rolling',GREEN),('lost in the motors',GOLD),('electronics',FAINT)]
    for y,((name,_),vals) in enumerate(zip(rows,d)):
        x=0
        for (_,c),v in zip(parts,vals):
            ax.barh(y,v-.004,left=x+.002,height=.6,color=c)
            if v>.04: ax.text(x+v/2,y,f'{v:.2f}',ha='center',va='center',fontsize=7.5,color=INK if c in (FAINT,GOLD) else 'white')
            x+=v
        ax.text(x+.012,y,f'{x:.2f} J',va='center',fontsize=8); ax.text(-.012,y,('With a stop','In a long run')[y],ha='right',va='center',fontsize=8)
    ax.set_xlim(0,1.0); ax.set_ylim(1.5,-.5); keys(fig,[(n,c,'dot') for n,c in parts],loc='upper left',bbox_to_anchor=(.115,1.04),ncol=4); save(fig,out/'share')
def seesaw():
    """The center of mass as the place where a plank balances."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.55)); fig.subplots_adjust(left=.004,right=.996,top=.85,bottom=.02,wspace=.06)
    for ax,(title,loads) in zip(axes,(('Equal weights',[(0,1),(4,1)]),('One is three times as heavy',[(0,3),(4,1)]),('The Cradle from the side',[(0,3),(1,2)]))):
        k=4 if loads[-1][0]==1 else 1; frame(ax,(-.95,4.95),(-1.55,1.95)); ax.set_title(title,fontsize=8.5,pad=3)
        c=sum(x*w for x,w in loads)/sum(w for _,w in loads); ax.plot([-.6,4.6],[0,0],color=INK,lw=2.4,solid_capstyle='round',zorder=3)
        for x,w in loads:
            for j in range(w): ax.add_patch(FancyBboxPatch((x*k-.27,.09+.5*j),.54,.44,boxstyle='round,pad=0,rounding_size=.07',facecolor='#ff7d52' if k==1 or x==0 else '#f6b53c',edgecolor=INK,lw=.7,zorder=4))
        outline(ax,[(c*k,-.04),(c*k-.33,-.6),(c*k+.33,-.6)],'#1f9277','none',zorder=2); ax.text(c*k,-.72,('%.1f'%c).rstrip('0').rstrip('.')+' from the left',ha='center',va='top',fontsize=7.5); 
        for x,_ in loads: ax.text(x*k,-.1,'%d'%x,ha='center',va='top',fontsize=7.5,color=MUTED) if abs(x-c)*k>.5 else None
    save(fig,out/'seesaw')
def brake():
    """Braking pushes forward at the height of the center of mass."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.9)); fig.subplots_adjust(left=.004,right=.996,top=.87,bottom=.02,wspace=.06)
    for ax,(title,h,a,note) in zip(axes,(('At rest',1.0,0,'weight only'),('Braking gently',1.0,.55,'still inside the feet'),('Pods up, braking as hard',1.75,.55,'outside: it tips'))):
        frame(ax,(-1.7,2.5),(-.5,2.2)); ax.set_title(title,fontsize=8.5,pad=3); ax.plot([-1.6,2.4],[0,0],color=FAINT,lw=1)
        for x in (-1,0): ax.add_patch(FancyBboxPatch((x+.03,.1),.94,.94,boxstyle='round,pad=0,rounding_size=.1',facecolor='#ffe1d6',edgecolor=UP,lw=.8))
        if h>1.5:
            for x in (-1,0): ax.add_patch(FancyBboxPatch((x+.03,1.1),.94,.94,boxstyle='round,pad=0,rounding_size=.1',facecolor='#fdebc4',edgecolor=GOLD,lw=.8))
        ax.plot([-.8,.8],[0,0],color='#1f9277',lw=4,solid_capstyle='butt',zorder=4)
        y=h if h>1.5 else .57; y=1.07 if h>1.5 else .57
        G=.9; tip=y*a/1.0
        ax.plot(0,y,'o',ms=5.5,color=INK,mec='white',mew=.9,zorder=9)
        if a: arrow(ax,(0,y),(a*G*1.6,y),DOWN,lw=1.6,size=9)
        arrow(ax,(0,y),(0,y-.42),INK,lw=1.6,size=9); foot=y*a*1.6
        ax.plot([0,foot],[y,0],color=INK,lw=.9,ls=(0,(3,2)),zorder=8); ok=foot<.8; ax.plot(foot,0,'o',ms=6,color='#1f9277' if ok else '#c8283c',mec='white',mew=1,zorder=10); ax.text(.4,-.15,note,ha='center',va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'brake')
def swing():
    """Torque that a hinge has to hold during one hop on level ground."""
    fig,ax=plt.subplots(figsize=(WIDE,2.0)); fig.subplots_adjust(left=.075,right=.84,top=.87,bottom=.2); named=[]
    for name,r,al,c in (('Triangle',.7631,180,HUES['triangle']),('Hexagon',.72741,120,HUES['hexagon']),('Cube',.70711,90,HUES['cube'])):
        t=np.linspace(0,1,200); th=np.radians(-al/2+al*t); ax.plot(100*t,-r*np.sin(th),color=c,lw=1.8); named.append((name,100,-r*np.sin(np.radians(al/2)))); print(name,-r*np.sin(th[0]))
    ax.axhline(0,color=INK,lw=.8); ax.axhspan(0,1,color=UP,alpha=.05,lw=0); ax.axhspan(-1,0,color=DOWN,alpha=.05,lw=0); ax.text(22,.14,'motor lifts',ha='center',fontsize=7.5,color=MUTED); ax.text(78,-.22,'motor brakes',ha='center',fontsize=7.5,color=MUTED)
    ends(ax,named,.13); ax.set_xlim(0,100.8); ax.set_ylim(-.9,.9); ax.set_yticks([-.5,0,.5],['\N{MINUS SIGN}0.5','0','0.5']); ax.set_xticks([0,25,50,75,100],['start','a quarter','top','three quarters','landed']); ax.set_title('Lever between the hinge and the weight, in cube edges'); save(fig,out/'swing')
def taker():
    """The battery pays for the part of the climbing that the falling does not cover."""
    t=np.linspace(0,2,801); motor=.8**.5
    # power against gravity of one hexagonal prism: weight times rate of the lift
    def lift(s):
        u=s%1; th=np.radians(60)*np.cos(np.pi*u); return .72741*np.sin(th)*np.radians(60)*np.pi*np.sin(np.pi*u)
    a=lift(t); b=lift(t+.5); fig,axes=plt.subplots(1,2,figsize=(WIDE,1.95),sharey=True); fig.subplots_adjust(left=.045,right=.995,top=.77,bottom=.19,wspace=.05)
    for ax,parts,title in zip(axes,((a,a),(a,b)),('In step','Half a beat apart')):
        # Electric power: a motor draws more than it lifts, and a generator feeds in less than falls.
        u=sum(np.maximum(0,x) for x in parts)/2/motor; d=sum(np.maximum(0,-x) for x in parts)/2*motor; need=np.maximum(0,u-d)
        ax.plot(t,u,color=UP,lw=1.4); ax.plot(t,d,color=DOWN,lw=1.4); ax.fill_between(t,d,u,where=u>d,color=INK,alpha=.28,lw=0); w=np.trapezoid(need,t); ax.set_title('%s: the battery pays %.2f'%(title,w)); print(title,w,np.trapezoid(u,t)); ax.set_xlabel('Beats'); ax.set_xlim(0,2); ax.set_xticks([0,.5,1,1.5]); ax.set_yticks([0,.5,1,1.5]); ax.set_ylim(0,1.5)
    fig.legend([Line2D([],[],color=UP),Line2D([],[],color=DOWN),Rectangle((0,0),1,1,fc=INK,alpha=.28,ec='none')],['climbing draws','falling feeds in','battery'],loc='upper left',bbox_to_anchor=(.035,1.03),ncol=3); save(fig,out/'taker')
def limit():
    """The proof of the limit with six moments."""
    fig,axes=plt.subplots(2,2,figsize=(WIDE,2.85),height_ratios=(1,1)); fig.subplots_adjust(left=.05,right=.995,top=.9,bottom=.12,wspace=.1,hspace=.5)
    for col,(title,u,d) in enumerate((('Well timed',[3,2,2,2,1,0],[0,1,2,2,2,3]),('In step',[4,0,3,0,3,0],[0,4,0,3,0,3]))):
        a,b=axes[0,col],axes[1,col]; x=np.arange(1,7); pay=[max(0,p-.8*q) for p,q in zip(u,d)]; run=np.cumsum(np.array(u)-.8*np.array(d)); print(title,pay,sum(pay),run)
        a.bar(x-.18,u,width=.3,color=UP); a.bar(x+.18,d,width=.3,color=DOWN); a.set_title(title+': climbing and falling'); a.set_ylim(0,4.6); a.set_yticks([0,2,4]); a.set_xticks(x)
        b.plot([0,*x],[0,*np.cumsum(pay)],color=INK,lw=1.8,marker='o',ms=4,mec='white',mew=.9); b.plot([0,*x],[0,*run],color='#1f9277',lw=1.8,marker='o',ms=4,mec='white',mew=.9); k=int(np.argmax(run)); b.axhline(run[k],color=MUTED,lw=.9,ls=(0,(3,2)),zorder=1)
        b.set_ylim(-.3,11.5); b.set_yticks([0,5,10]); b.set_xticks([0,*x]); b.set_xlim(-.1,6.6); a.set_xlim(.4,6.6); b.set_xlabel('Moment')
    keys(axes[0,0],[('climbing',UP,'dot'),('falling',DOWN,'dot')],loc='upper right',ncol=2,borderaxespad=0); keys(axes[1,0],[('battery has paid',INK,'-'),('had to be paid by now',GREEN,'-')],loc='upper left',ncol=2,borderaxespad=0); save(fig,out/'limit')
def waves():
    """Equal waves that start one after the other cancel."""
    t=np.linspace(0,2,400); fig,axes=plt.subplots(1,3,figsize=(WIDE,1.7),sharey=True); fig.subplots_adjust(left=.005,right=.995,top=.86,bottom=.06,wspace=.05)
    for ax,k,title in zip(axes,(1,2,3),('One lane','Two lanes, half a round apart','Three lanes, a third apart')):
        ys=[.5*np.sin(2*np.pi*(t-i/k)) for i in range(k)]
        for y,c in zip(ys,('#8fb7ac','#b0a2e8','#dc93b8')): ax.plot(t,y,color=c,lw=1.3)
        ax.plot(t,sum(ys)/1,color=INK,lw=2.2); ax.set_title(title); ax.set_xlim(0,2); ax.set_ylim(-.78,.62); ax.set_yticks([0]); ax.set_yticklabels([]); ax.set_xticks([])
    keys(axes[0],[('sum of all lanes',INK,'-')],loc='lower left',borderaxespad=0); save(fig,out/'waves')
def balancebook():
    """The energy books of the swarm of the paper, per module."""
    fig,ax=plt.subplots(figsize=(WIDE,1.5)); fig.subplots_adjust(left=.2,right=.985,top=.8,bottom=.18)
    r={x['mode']:x for x in table('siphon',study='buffer',shape='hexagon',stance='edge',modules=128,buffer=0)}
    rows=[('No wire',r['alone']['work']),('Wire, in step',r['in step']['work']),('Wire, siphon gait',r['siphon']['work']),('Proven limit',r['siphon']['bound'])]
    for y,(n,v) in enumerate(rows):
        ax.barh(y,v,height=.58,color='#1f9277' if y==2 else ('#8d99a0' if y<2 else '#d5dbdf')); ax.text(v+.3,y,f'{v:.1f}',va='center',fontsize=8); ax.text(-.4,y,n,ha='right',va='center',fontsize=8)
    ax.set_ylim(3.5,-.5); ax.set_xlim(0,35); ax.set_yticks([]); ax.set_xticks([0,10,20,30]); ax.grid(False); ax.grid(True,axis='x'); ax.set_title('Battery work per module. One unit is the work of a lift by one cube edge',x=-.2,ha='left'); save(fig,out/'balancebook')

if __name__=='__main__':
    for part in sys.argv[1:] or ('board','atlas','swarm','charts','steps'):
        globals()[part]()
