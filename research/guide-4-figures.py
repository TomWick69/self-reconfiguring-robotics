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
    """The same weight on longer and longer arms."""
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.75),width_ratios=(1.25,1)); fig.subplots_adjust(left=.01,right=.985,top=.86,bottom=.18,wspace=.14)
    ax=axes[0]; bare(ax); ax.set_xlim(-.75,3.4); ax.set_ylim(-.95,1.15); ax.set_aspect('equal'); ax.set_title('A pod on an arm')
    ax.add_patch(Rectangle((-.5,-.72),1,.72+.4,facecolor='#dfe4e6',edgecolor=FAINT,lw=.7)); ax.plot([0,2.0],[0,0],color=INK,lw=2.4,solid_capstyle='round',zorder=3)
    ax.add_patch(Circle((0,0),.11,facecolor='white',edgecolor=INK,lw=1.4,zorder=5))
    for x,al in ((1,.35),(2,1)):
        ax.add_patch(FancyBboxPatch((x-.33,-.33),.66,.66,boxstyle='round,pad=0,rounding_size=.1',facecolor='#f6b53c',edgecolor=INK,lw=.8,alpha=al,zorder=4)); 
    arrow(ax,(2,-.33),(2,-.9),INK); ax.text(2.42,-.62,'weight 2.9 N',fontsize=7.5,va='center')
    ax.annotate('',(2,.62),(0,.62),arrowprops=dict(arrowstyle='<->',color=MUTED,lw=.8)); ax.text(1,.68,'lever 0.2 m',ha='center',va='bottom',fontsize=7.5,color=MUTED)
    b=axes[1]; reach=[('beside the rail',2**.5),('in line',2),('swinging out',5**.5)]
    b.barh(range(3),[r for _,r in reach],height=.56,color=[GOLD]*3)
    for y,(n,r) in enumerate(reach): b.text(.06,y,n,va='center',fontsize=7.5,color=INK); b.text(max(r,1.8)+.05 if r<1.8 else r+.05,y,f'{r*2.943*.1:.2f} N m',va='center',fontsize=7.5)
    b.axvline(1.8,color='#c8283c',lw=1.2); b.text(1.8,-.56,'light arm holds 1.8',ha='center',va='bottom',fontsize=7.5,color='#a01e30')
    b.set_yticks([]); b.grid(False); b.set_xlim(0,3); b.set_ylim(2.5,-.5); b.set_xticks([0,1,2,3]); b.set_xlabel('Load on the hub, in module weights \N{MULTIPLICATION SIGN} cells')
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
    """Climbing, falling and battery power of the two gaits."""
    rows=[r for r in table('siphon-traces') if r['shape']=='hexagon']
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.75),sharey=True); fig.subplots_adjust(left=.045,right=.995,top=.86,bottom=.2,wspace=.05)
    for ax,mode,title in zip(axes,('in step','siphon'),('In step: all rise together','Siphon gait: half a beat apart')):
        r=[x for x in rows if x['mode']==mode]; t=[x['beat'] for x in r]
        ax.fill_between(t,[100*x['climbing'] for x in r],color=UP,alpha=.22,lw=0); ax.fill_between(t,[100*x['falling'] for x in r],color=DOWN,alpha=.22,lw=0)
        ax.plot(t,[100*x['climbing'] for x in r],color=UP,lw=1.1); ax.plot(t,[100*x['falling'] for x in r],color=DOWN,lw=1.1); ax.plot(t,[100*x['battery'] for x in r],color=INK,lw=2)
        ax.set_xlim(t[0],t[-1]); ax.set_ylim(0,None); ax.set_title(title); ax.set_xlabel('Beats'); ax.set_yticks([0,5,10,15])
    keys(axes[1],[('climbing',UP,'-'),('falling',DOWN,'-'),('battery',INK,'-')],loc='upper right',ncol=3,borderaxespad=0)
    save(fig,out/'power')
def length():
    """Battery work against the length of the swarm and against the losses of the line."""
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.85)); fig.subplots_adjust(left=.05,right=.985,top=.86,bottom=.2,wspace=.16)
    for mode,c in (('in step','#7f8691'),('siphon','#1f9277')):
        pts=[(r['modules'],r['work']) for r in table('siphon',study='size',shape='hexagon',stance='edge',lanes=2,mode=mode)]
        dots(a,pts,c); a.text(pts[-1][0]-12,pts[-1][1]+(-.6 if mode=='in step' else 2.6),f'{pts[-1][1]:.1f}',ha='right',fontsize=7.5)
        pts=[(r['share'],r['work']) for r in table('siphon',study='share',shape='hexagon',stance='edge',modules=128,mode=mode)]
        b.plot(*zip(*pts),color=c,lw=1.8)
    a.set_xlim(20,266); a.set_ylim(0,52); a.set_xticks([32,64,128,256]); a.set_yticks([0,20,40]); a.set_xlabel('Modules in two lanes'); a.set_title('Battery work per module')
    keys(a,[('in step','#7f8691','dot'),('siphon gait','#1f9277','dot')],loc='upper left',borderaxespad=.2)
    b.set_xlim(0,1); b.set_ylim(0,32); b.set_xticks([0,.2,.4,.6,.8,1]); b.set_xticklabels(['0','20%','40%','60%','80%','all']); b.set_yticks([0,10,20,30]); b.set_xlabel('Part of the falling work that arrives'); b.set_title('Two lanes of 64')
    b.plot([.8,.8],[6.02,24.6],'o',ms=5,color=INK,mec='white'); b.text(.78,7.3,'6.0',ha='right',fontsize=7.5); b.text(.8,26,'24.6',ha='center',fontsize=7.5)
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

if __name__=='__main__':
    for part in sys.argv[1:] or ('board','atlas','swarm','charts'):
        globals()[part]()
