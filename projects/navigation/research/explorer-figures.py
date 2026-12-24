"""Vector figures for the paper on crossing unknown worlds, from the planner and results/explorer*.csv.

python research/explorer-figures.py               every figure
python research/explorer-figures.py strike watch  only these

The 3D pictures come from research/explorer-renders.py.
"""
import json,math,subprocess,sys
import numpy as np
from matplotlib.patches import FancyBboxPatch,Rectangle
from figstyle import *

out=folder('explorer')
# Colors of tiles, as on the page, and of robots. Both sets are checked for color-blind readers.
TILE={'free':'#9fd8cf','blocked':'#e88c8c','open':'#f0c069','proven':'#ffffff','hidden':'#d5d9df','carries':'#9dbbf2'}
ROBOTS={'learn':('Learns the rhythm','#0b9a78'),'stiff':('Learns, one shape','#0b9a78'),'guess':('Trusts its first guess','#a8326f'),
    'react':('Reacts to what it sees','#b98a00'),'avoid':('Avoids what ever moved','#5a3fd0'),'know':('Knows everything',LEVEL)}
WORLDS={'hammers':'Hammers','presses':'Presses','carousel':'Revolving doors','tide':'Tide','ferries':'Ferries','lighthouse':'Lighthouse',
    'belts':'Belts','crumble':'Crumbling floor','crevasses':'Crevasses','crowd':'Crowd','maze':'Shifting walls','keeper':'Goalkeeper','medley':'All in a row'}
RHYTHMIC=['hammers','presses','carousel','tide','ferries','lighthouse','belts','medley']

def simulator(code):
    """Run JavaScript on the planner and hand back what it returns."""
    text="""const X=require('./src/worlds'),E=require('./src/explorer'),{Memory}=require('./src/memory'),{library}=require('./src/body'),W=X.W;
        const looksOf=(run,c)=>{const l=[];run.log.forEach((row,t)=>{for(const e of row)if(e>>3===c)l.push([t,e&7])});return l};
        console.log(JSON.stringify((()=>{%s})()))"""%code
    done=subprocess.run(['node','-e',text],cwd=ROOT,capture_output=True,text=True)
    assert not done.returncode,done.stderr
    return json.loads(done.stdout)
def tile(ax,x,y,kind,size=.86,h=None,**more):
    """A small rounded square around a point."""
    h=h or size
    ax.add_patch(FancyBboxPatch((x-size/2,y-h/2),size,h,boxstyle='round,pad=0,rounding_size=%g'%(.16*min(size,h)),
        facecolor=TILE.get(kind,kind),edgecolor=more.pop('edge','none'),lw=more.pop('lw',0),**more))
NAMES_OF=['free','blocked']+['carries']*4

def strike():
    """One tile of a press: which rhythms are struck out, and when."""
    d=simulator("""
        const w=X.create('medley',5,8),run=E.explore(w,{luck:5}),c=11+13*W,m=new Memory(24,0),out=new Array(25).fill(-1);
        m.first[c]=0; let sure=-1;
        for(const [t,q] of looksOf(run,c)){ m.clock(t); m.note(c,t,q);
            for(let p=1;p<=24;p++) if(out[p]<0&&(m.dead[c]>>>(p-1))&1) out[p]=t;
            if(sure<0&&m.settled(c,t+1)) sure=t }
        return {looks:looksOf(run,c).slice(0,40),out,sure}""")
    looks,gone,sure=d['looks'],d['out'],d['sure']
    fig=plt.figure(figsize=(WIDE,2.95))
    grid=fig.add_gridspec(2,2,width_ratios=[1.32,1],height_ratios=[1,1.05],left=.055,right=.99,top=.92,bottom=.12,wspace=.16,hspace=.62)
    ax=fig.add_subplot(grid[:,0])
    for p in range(1,25):
        t=gone[p] if gone[p]>=0 else sure+3
        fine=gone[p]<0
        ax.plot([0,t],[p,p],color='#0b9a78' if fine else FAINT,lw=2.4 if fine else 1.5,zorder=2)
        if not fine:
            ax.plot(t,p,marker='x',ms=4,mew=1.1,color=INK,zorder=3)
    for t,q in looks[:sure+1]:
        tile(ax,t,26.4,NAMES_OF[q],h=1.5)
    ax.text(sure+4,26.4,'what it sees',va='center',fontsize=7.5)
    ax.text(sure+4,20,'20 fits',va='center',fontsize=7.5,weight='bold',color=INK)
    ax.plot([sure,sure],[.2,25.4],color=INK,lw=.7,ls=(0,(3,2)))
    ax.text(sure+.6,3,'certain\nfor good',va='center',fontsize=7.5)
    ax.set_xlim(-.8,sure+11.5); ax.set_ylim(27.6,.2)
    ax.set_yticks([1,4,8,12,16,20,24]); ax.set_xticks([0,5,10,15,20,25,30])
    ax.grid(False)
    ax.set_xlabel('Tick'); ax.set_title('24 suspects. A cross marks the look that strikes one out.')
    # The same looks in rows of one round each
    for k,(p,text) in enumerate(((12,'Rows of 12: columns with two answers'),(20,'Rows of 20: every column agrees'))):
        ax=fig.add_subplot(grid[k,1])
        rows={}
        for t,q in looks[:sure+1]:
            tile(ax,t%p,t//p,NAMES_OF[q],h=.8)
            rows.setdefault(t%p,set()).add(q)
        last=sure//p
        for b,kinds in rows.items():
            if len(kinds)>1:
                ax.plot(b,last+.95,marker='D',ms=2.8,color=INK)
        ax.set_xlim(-.6,20-.4); ax.set_ylim(last+1.3,-.6)
        bare(ax)
        ax.set_title(text,fontsize=8,pad=4)
    fig.text(.612,.045,'Free',fontsize=7.5,va='center'); fig.text(.70,.045,'Blocked',fontsize=7.5,va='center')
    for x,c in ((.600,'free'),(.688,'blocked')):
        fig.patches.append(Rectangle((x-.006,.03),.012,.027,transform=fig.transFigure,facecolor=TILE[c],lw=0))
    save(fig,out/'strike')

def watch():
    """How long a tile has to be watched, measured and by the formula."""
    fig,ax=plt.subplots(figsize=(WIDE,2.05))
    fig.subplots_adjust(left=.055,right=.88,top=.88,bottom=.19)
    ax.set_xlim(.4,24.6); ax.set_ylim(0,50)
    for bound,color in ((24,'#0b9a78'),(12,'#5a3fd0')):
        rows=table('explorer-rhythms',bound=bound)
        xs=[r['period'] for r in rows]
        ax.plot(xs,[r['law'] for r in rows],color=color,lw=1.5,zorder=2)
        ax.plot(xs,[r['worst'] for r in rows],ls='',marker='o',ms=4.6,color=color,mec='white',mew=.9,zorder=4)
        ax.plot(xs,[r['mean'] for r in rows],ls='',marker='o',ms=3.6,color='white',mec=color,mew=1,zorder=3)
        assert all(r['worst']==r['law'] for r in rows)
        top=rows[-1]
        if bound==24:
            ends(ax,[('Formula',24,top['law']),('Mean',24,top['mean'])],4)
        ax.text(*((12.5,22) if bound==12 else (18.2,46)),'Bound %d'%bound,fontsize=7.5,va='center',weight='bold')
    ax.set_xticks([1,4,8,12,16,20,24]); ax.set_xlabel('True rhythm of the tile, in ticks')
    ax.set_title('Ticks of watching until everything is certain')
    keys(ax,[('Hardest timetable, built from the proof',INK,'dot')],loc='lower right',bbox_to_anchor=(1.01,.0))
    save(fig,out/'watch')

def retreat():
    """A door in a wall. What the robot knows when it starts, and where it can still turn back."""
    d=simulator("""
        const D=3,V=9,y0=10,x0=22,L=4,H=2;
        const make=()=>{ const w=X.create('belts',0,8); w.things.length=0;
            for(let x=x0;x<x0+D;x++) for(let y=0;y<X.H;y++) if(y<y0||y>=y0+H) w.ground[x+W*y]=X.WALL;
            w.things.push({type:'press',x:x0,y:y0,w:D,h:H,period:24,beat:Array.from({length:24},(_,k)=>+(k>=V)),phase:0}); return w };
        const w=make(),run=E.explore(make(),{}),lib=library(8),table=X.timetable(make());
        const first=run.steps.find(s=>s.kind==='drive'&&s.to.p%W+lib.list[s.to.s].w-1>=x0&&s.from.p%W+lib.list[s.from.s].w-1<x0);
        const t0=first.t,m=new Memory(24,0); for(const c of w.given){m.first[c]=0;m.proven[c]=0}
        run.log.forEach((row,t)=>{ if(t>=t0) return; m.clock(t); for(const e of row){const c=e>>3; if(m.first[c]<0)m.first[c]=t; m.note(c,t,e&7)} });
        const xs=Array.from({length:24},(_,i)=>i+13),T=26,cell=(x,k)=>{ // both rows of the door
            let out=2; for(let y=y0;y<y0+H;y++){ const c=x+W*y; const s=m.proven[c]>=0?2:m.first[c]<0?-2:(q=>q<0?-1:q===0?1:0)(m.tell(c,t0+k)); out=Math.min(out,s)} return out };
        const map=Array.from({length:T},(_,k)=>xs.map(x=>cell(x,k)));
        // States: left column of a body four long and two wide
        const ok=(x,k)=>{for(let i=0;i<L;i++) if(cell(x+i,k)<1) return false; return true},rest=x=>{for(let i=0;i<L;i++) if(cell(x+i,0)<2) return false; return true};
        const back=Array.from({length:T+1},()=>new Set()); for(const x of xs) if(rest(x)) for(let k=0;k<=T;k++) back[k].add(x);
        for(let k=T-1;k>=0;k--) for(const x of xs) for(const d of [0,-1,1]) if(ok(x,k)&&ok(x+d,k)&&back[k+1].has(x+d)) back[k].add(x);
        const way=[]; for(const s of run.steps) if(s.t>=t0&&s.t<t0+T) way.push([s.t-t0,s.from.p%W,lib.list[s.from.s].w,lib.list[s.from.s].h]);
        return {t0,xs,map,back:back.map(b=>[...b]),way,x0,D,L,ticks:run.ticks,ok:run.ok}""")
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.75),width_ratios=[1,1])
    fig.subplots_adjust(left=.055,right=.995,top=.9,bottom=.21,wspace=.1)
    xs,T=d['xs'],len(d['map'])
    names={2:'proven',1:'free',0:'blocked',-1:'open',-2:'hidden'}
    for ax in axes:
        for k,row in enumerate(d['map']):
            for x,v in zip(xs,row):
                ax.add_patch(Rectangle((x-.5,k),1,1,facecolor=TILE[names[v]],lw=0))
        for x in (d['x0']-.5,d['x0']+d['D']-.5): ax.plot([x,x],[0,T],color=INK,lw=.6,ls=(0,(2,2)))
        ax.set_xlim(xs[0]-.5,xs[-1]+.5); ax.set_ylim(0,T); ax.grid(False)
        ax.set_xticks([d['x0']-5,d['x0']+(d['D']-1)/2,d['x0']+d['D']+4],['before the door','door','behind the door'])
        for s in ax.spines.values(): s.set_visible(False)
    axes[0].set_ylabel('Ticks from now'); axes[0].set_title('What it knows when it starts to move')
    axes[1].set_title('From where a certain way leads to safety'); axes[1].set_yticklabels([])
    for x,(kind,text) in zip((.06,.205,.35,.475,.62),(('proven','Proven'),('free','Free'),('blocked','Blocked'),('hidden','Never seen'),(UP,'Body on its way'))):
        fig.patches.append(Rectangle((x,.035),.013,.036,transform=fig.transFigure,facecolor=TILE.get(kind,kind),edgecolor=FAINT,lw=.6))
        fig.text(x+.02,.053,text,fontsize=7.5,va='center')
    fig.patches.append(Rectangle((.8,.035),.013,.036,transform=fig.transFigure,facecolor=INK,lw=0))
    fig.text(.82,.053,'Front of a safe body',fontsize=7.5,va='center')
    # The way of the robot: its body at the start of every tick
    for t,x,w,h in d['way']:
        axes[0].add_patch(Rectangle((x-.5,t+.12),w,.76,facecolor=UP,lw=0))
    # Front columns of all states with a certain way to safe ground
    L=d['L']
    for k in range(T):
        for x in d['back'][k]:
            axes[1].add_patch(Rectangle((x+L-1-.34,k+.16),.68,.68,facecolor=INK,lw=0))
    save(fig,out/'retreat')

def sight():
    """How fast an empty hall can be crossed, for how far the robot sees."""
    d=simulator("""
        const w=X.create('belts',0,8); w.things.length=0;
        const run=E.explore(w,{sight:7,bound:16}),lib=library(8),m=new Memory(16,0); for(const c of w.given){m.first[c]=0;m.proven[c]=0}
        const front=s=>s.p%W+lib.list[s.s].w-1,out=[];
        for(const s of run.steps) for(let u=0;u<s.d;u++){ const t=s.t+u; m.clock(t);
            for(const e of run.log[t]){const c=e>>3; if(m.first[c]<0)m.first[c]=t; m.note(c,t,e&7)}
            // Columns in the rows of the robot
            const y=Math.floor(s.from.p/W)+1; let seen=0,good=0;
            for(let x=0;x<W;x++){ if(m.first[x+W*y]>=0&&w.ground[x+W*y]!==X.WALL) seen=x; if(m.proven[x+W*y]>=0) good=x }
            out.push([t,front(s.from),good,seen]) }
        return out.filter(([t,f])=>f<=X.RIGHT)""")
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.35),width_ratios=[1.25,1])
    fig.subplots_adjust(left=.055,right=.985,top=.9,bottom=.17,wspace=.2)
    t=[r[0] for r in d]
    ax.fill_between(t,[r[2] for r in d],[r[3] for r in d],color='#d3ebe4',lw=0,step='post')
    ax.step(t,[r[3] for r in d],where='post',color='#7cc4b2',lw=1.3)
    ax.step(t,[r[2] for r in d],where='post',color='#0b9a78',lw=1.6)
    ax.plot(t,[r[1] for r in d],color=UP,lw=2)
    ax.set_xlim(0,t[-1]); ax.set_ylim(0,45)
    ax.set_xlabel('Tick'); ax.set_title('Column in the hall. It sees 7 tiles far and expects 16 ticks.')
    ax.text(24,18.2,'seen',fontsize=7.5,color=INK,va='center')
    for text,at,to in (('proven',(34.4,17.2),(39,13.6)),('front of the robot',(30,14.2),(31,8.2))):
        ax.annotate(text,at,to,fontsize=7.5,va='center',color=INK,arrowprops=dict(arrowstyle='-',color=MUTED,lw=.7,shrinkB=1))
    # Time for the 28 columns of the hall, measured and by the law
    span=28
    rows=[r for r in table('explorer',study='hall') if r['sight']<=24]
    for bound,color in ((24,'#a8326f'),(16,'#5a3fd0'),(8,'#b98a00')):
        far=np.arange(3,25)
        least=[max(span,span//R*(bound+1)+span%R) for R in far]
        bx.plot(far,least,color=color,lw=1.5,zorder=2,label='%d ticks'%bound)
        pts=[(r['sight'],r['leave']-r['enter']) for r in rows if r['bound']==bound]
        assert all(y>=max(span,span//x*(bound+1)+span%x) for x,y in pts)
        bx.plot(*zip(*pts),ls='',marker='o',ms=4.6,color=color,mec='white',mew=.9,zorder=3)
    bx.set_yscale('log'); bx.set_ylim(22,330); bx.set_xlim(2.4,24.6)
    bx.set_yticks([28,50,100,200],['28','50','100','200']); bx.minorticks_off()
    bx.set_xticks([3,6,9,12,15,18,21,24]); bx.set_xlabel('Sight in tiles'); bx.set_title('Ticks for 28 columns. Lines show the law.')
    bx.legend(loc='upper right',title='It expects',title_fontsize=7.5,alignment='left',borderaxespad=.1)
    save(fig,out/'sight')

def outcomes():
    """How all trips ended."""
    rows=table('explorer',study='worlds')
    ends_of=[('Arrived','#0b9a78',lambda r:r['ok']),('Hit','#d8434e',lambda r:r['why'] in ('hit','fell')),('Found no way','#b9c2c8',lambda r:r['why']=='no way'),('Out of time','#e3e8ea',lambda r:r['why']=='time')]
    order=['learn','stiff','guess','react','avoid','know']
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.92),sharey=True)
    fig.subplots_adjust(left=.215,right=.99,top=.87,bottom=.2,wspace=.07)
    for ax,(title,names) in zip(axes,(('Eight worlds with a rhythm',RHYTHMIC),('Five worlds without one',[w for w in WORLDS if w not in RHYTHMIC]))):
        for j,robot in enumerate(order):
            mine=[r for r in rows if r['robot']==robot and r['world'] in names]
            left=0
            for name,color,test in ends_of:
                n=sum(bool(test(r)) for r in mine)
                if n:
                    ax.barh(j,n,left=left,height=.66,color=color,edgecolor='white',lw=1.2)
                    if n>=.055*len(mine):
                        ax.text(left+n/2,j,'%d'%n,ha='center',va='center',fontsize=7.5,color='white' if name in ('Arrived','Hit') else INK)
                left+=n
        ax.set_xlim(0,left); ax.set_ylim(5.5,-.5); ax.grid(False); ax.set_xticks([])
        ax.set_title('%s, %d trips'%(title,left)); ax.spines['bottom'].set_visible(False)
        ax.set_yticks(range(6),[ROBOTS[r][0] for r in order]); ax.tick_params(axis='y',labelcolor=INK)
    keys(fig,[(n,c,'dot') for n,c,_ in ends_of],loc='lower center',ncol=4,bbox_to_anchor=(.6,-.01))
    save(fig,out/'outcomes')

def price():
    """What it costs not to know the world."""
    rows=table('explorer',study='worlds')
    know={(r['world'],r['seed']):r['ticks'] for r in rows if r['robot']=='know'}
    ratio=lambda robot,w:sorted(r['ticks']/know[w,r['seed']] for r in rows if r['robot']==robot and r['world']==w and r['ok'])
    order=sorted(WORLDS,key=lambda w:statistics.median(ratio('learn',w)))
    fig,ax=plt.subplots(figsize=(WIDE,2.5))
    fig.subplots_adjust(left=.13,right=.985,top=.9,bottom=.16)
    for j,w in enumerate(order):
        for robot,dy,fill in (('stiff',.17,'white'),('learn',-.17,'#0b9a78')):
            v=ratio(robot,w)
            if not v:
                continue
            ax.plot([v[0],v[-1]],[j+dy]*2,color='#0b9a78',lw=1,alpha=.45,zorder=2)
            ax.plot(statistics.median(v),j+dy,marker='o',ms=5.4,color=fill,mec='#0b9a78' if robot=='stiff' else 'white',mew=1.1,zorder=3)
            if robot=='stiff' and len(v)<20:
                ax.text(v[-1]*1.05,j+dy,'%d of 20 arrive'%len(v),fontsize=6.6,color=MUTED,va='center')
    ax.set_yticks(range(len(order)),[WORLDS[w] for w in order]); ax.tick_params(axis='y',labelcolor=INK)
    ax.set_ylim(len(order)-.4,-.6); ax.set_xscale('log'); ax.set_xlim(.97,62); ax.grid(axis='y',visible=False); ax.grid(axis='x',visible=True)
    ax.set_xticks([1,2,5,10,20,40],['1','2','5','10','20','40']); ax.minorticks_off(); ax.set_xlabel('Times as long as the robot that knows everything')
    ax.set_title('The price of not knowing')
    ax.plot([],[],ls='',marker='o',ms=5.4,color='#0b9a78',mec='white',label='Changes its shape'); ax.plot([],[],ls='',marker='o',ms=5.4,color='white',mec='#0b9a78',mew=1.1,label='Keeps one shape')
    ax.legend(loc='upper right',handletextpad=.3)
    save(fig,out/'price')

def loop():
    """What the robot does in every tick."""
    fig,ax=plt.subplots(figsize=(WIDE,2.12))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    ax.set_xlim(0,100); ax.set_ylim(0,32.8); bare(ax)
    def box(x,y,w,h,title,text,color='#e9f3f0'):
        ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle='round,pad=0,rounding_size=1.2',facecolor=color,edgecolor='none'))
        ax.text(x+w/2,y+h-2.6,title,ha='center',va='center',fontsize=8.5,weight='bold')
        ax.text(x+w/2,y+(h-4.4)/2,text,ha='center',va='center',fontsize=7.3,color=MUTED,linespacing=1.35)
    def arrow(a,b):
        ax.annotate('',b,a,arrowprops=dict(arrowstyle='-|>',color=INK,lw=1,shrinkA=0,shrinkB=0,mutation_scale=9))
    top,low=20.3,5
    box(1,top,17.5,11.5,'Look','Every module sees\nthe tiles around it')
    box(23.5,top,19,11.5,'Strike out','Rhythms that no longer\nfit are gone for good')
    box(47.5,top,22,11.5,'Hope','Plan through place, shape\nand time, as if the longest\nrhythm that fits were true')
    box(74.5,top,24.5,11.5,'Doubt','Is the next step certain?\nIs there a certain way to\nsafe ground afterwards?')
    box(74.5,low,24.5,9.6,'Go','Take the step. It is\nsafe in any case.','#d3ebe4')
    box(44.5,low,24,9.6,'Watch or look elsewhere','Stay until there is news, or\ngo where the tiles are in view','#fbf1e6')
    box(14.5,low,24,9.6,'Give up','Nothing new can be seen\nfrom any place with a way back','#eef0f2')
    for a,b in ((18.5,23.5),(42.5,47.5),(69.5,74.5)):
        arrow((a+.4,top+5.7),(b-.4,top+5.7))
    arrow((86.7,top-.3),(86.7,low+10)); ax.text(88.2,17.6,'yes',fontsize=7.5,va='center')
    arrow((77,top-.3),(66,low+10)); ax.text(69.6,17.9,'no',fontsize=7.5,va='center',ha='right')
    arrow((44.1,low+4.8),(38.9,low+4.8))
    # Back to the start for the next tick
    ax.plot([86.7,86.7,6],[low-.3,1.7,1.7],color=INK,lw=1,solid_joinstyle='round')
    ax.plot([56.5,56.5],[low-.3,1.7],color=INK,lw=1)
    arrow((6,1.7),(6,top-.3)); ax.text(7.2,10,'next\ntick',fontsize=7.5,va='center')
    save(fig,out/'loop')

def shapes():
    """Every shape that eight modules can take."""
    d=simulator("const l=library(8); return {list:l.list.map(s=>[s.w,s.h,s.cells]),compact:l.compact}")
    fig,ax=plt.subplots(figsize=(WIDE,.8))
    fig.subplots_adjust(left=0,right=1,top=1,bottom=0)
    x=0
    for i,(w,h,cells) in enumerate(d['list']):
        for u,v in cells:
            ax.add_patch(FancyBboxPatch((x+u+.06,v+.06),.88,.88,boxstyle='round,pad=0,rounding_size=.16',facecolor=UP if i==d['compact'] else '#0b9a78',lw=0))
        ax.text(x+w/2,-1.5,'%d'%w,ha='center',va='center',fontsize=7,color=MUTED)
        ax.text(x+w/2,-3.5,'%d'%h,ha='center',va='center',fontsize=7,color=MUTED)
        x+=w+1.2
    ax.text(-1,-1.5,'long',ha='right',va='center',fontsize=7,color=MUTED)
    ax.text(-1,-3.5,'wide',ha='right',va='center',fontsize=7,color=MUTED)
    ax.set_xlim(-5.4,x-.8); ax.set_ylim(-4.6,8.2); ax.set_aspect('equal'); bare(ax)
    save(fig,out/'shapes')

def trip():
    """The trip through four kinds of danger in a row: where the robot is, and what it is doing."""
    d=simulator("""
        const lib=library(8),make=()=>X.create('medley',5,8),span=s=>[s.p%W,s.p%W+lib.list[s.s].w];
        const of=o=>{ const run=E.explore(make(),{luck:5,...o}); return {why:run.why,ticks:run.ticks,
            way:run.steps.map(s=>[s.t,s.d,...span(s.from),...span(s.to),s.kind,s.why])} };
        return {learn:of({}),know:of({mind:'know'}),guess:of({mind:'guess'}),react:of({mind:'react'}),
            things:make().things.map(m=>m.type==='hammer'?['hammer',m.x-1.1,m.x+1.1]:[m.type,m.x-.5+(m.type==='ferry'?0:0),m.x+(m.type==='ferry'?6:m.w)-.5])}""")
    fig,ax=plt.subplots(figsize=(WIDE,2.6))
    fig.subplots_adjust(left=.055,right=.885,top=.905,bottom=.225)
    end=d['learn']['ticks']
    bands={}
    for kind,a,b in d['things']:
        lo,hi=bands.get(kind,(99,0)); bands[kind]=(min(lo,a),max(hi,b))
    for kind,(a,b) in bands.items():
        ax.axhspan(a,b,color='#eceff1',lw=0,zorder=0)
        ax.text(end+4,(a+b)/2,{'press':'presses','ferry':'river','belt':'belt','hammer':'hammer'}[kind],fontsize=7.5,va='center')
    look={'watch':('#f0c069','Watches'),'wait':('#8b949c','Waits for its moment'),'drive':('#0b9a78','Drives where it is always free'),'cross':(UP,'Crosses what moves'),'look':('#5a3fd0','Goes to look from elsewhere')}
    alias={'back':'look','yield':'wait'}
    used=set()
    runs=[]
    for t,dur,a,b,a2,b2,kind,why in d['learn']['way']:
        why=alias.get(why,why); used.add(why)
        if not runs or runs[-1][0]!=why:
            runs.append((why,[t],[a-.5],[b-.5]))
        runs[-1][1].append(t+dur); runs[-1][2].append(a2-.5); runs[-1][3].append(b2-.5)
    for why,ts,lo,hi in runs:
        ax.fill_between(ts,lo,hi,color=look[why][0],lw=0,zorder=2)
    way=d['know']['way']
    ax.plot([w[0] for w in way]+[d['know']['ticks']],[(w[2]+w[3]-1)/2 for w in way]+[(way[-1][4]+way[-1][5]-1)/2],color=INK,lw=1.1,ls=(0,(4,2)),zorder=3)
    ax.annotate('Knows everything: %d ticks'%d['know']['ticks'],(d['know']['ticks'],41),(d['know']['ticks']+9,42.6),fontsize=7.5,va='center',arrowprops=dict(arrowstyle='-',color=MUTED,lw=.7,shrinkB=1))
    ax.set_xlim(0,end); ax.set_ylim(0,45); ax.set_yticks([0,10,20,30,40]); ax.grid(False)
    ax.set_xticks([0,50,100,150,200,250]); ax.set_xlabel('Tick',labelpad=1); ax.set_title('Columns under the robot')
    handles=[Rectangle((0,0),1,1,facecolor=look[k][0]) for k in look if k in used]
    fig.legend(handles,[look[k][1] for k in look if k in used],loc='lower center',ncol=5,handlelength=.9,handleheight=.9,handletextpad=.5,columnspacing=1.3,bbox_to_anchor=(.5,-.01))
    save(fig,out/'trip')

def doors():
    """How long a door has to be open, and how far the robot has to see."""
    rows=table('explorer-doors')
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.3),width_ratios=[1.15,1])
    fig.subplots_adjust(left=.055,right=.99,top=.9,bottom=.18,wspace=.17)
    # The shortest opening that lets a robot through that knows everything
    for n,color in ((12,'#00513f'),(8,'#1f9277'),(6,'#7cc4b2')):
        mine=[r for r in rows if r['robot']=='know' and r['n']==n and r['depth']==3]
        need,law=[],[]
        for wide in range(1,9):
            row=[r for r in mine if r['wide']==wide]
            good=[r['open'] for r in row if r['ok']]
            fits=row[0]['law']
            law.append(fits)
            need.append(min(good) if good else None)
            assert all((r['open']>=fits)==bool(r['ok']) for r in row)
        ax.plot(range(1,9),law,color=color,lw=1.6,zorder=2,label='%d modules'%n)
        ax.plot(range(1,9),[v if v else np.nan for v in need],ls='',marker='o',ms=5.2,color=color,mec='white',mew=1,zorder=3)
    ax.set_xlim(.5,8.5); ax.set_ylim(0,16); ax.set_xticks(range(1,9)); ax.set_yticks([0,4,8,12,16])
    ax.set_xlabel('Width of the gap'); ax.set_title('Ticks that a door 3 deep has to stay open'); ax.legend(loc='upper right')
    # The least sight from which on it always gets through
    for wide,color in ((1,'#00513f'),(2,'#1f9277'),(3,'#7cc4b2')):
        need,law=[],[]
        for depth in range(1,7):
            row={r['sight']:r for r in rows if r['robot']=='learn' and r['n']==8 and r['open']==16 and r['wide']==wide and r['depth']==depth and r['sight']>=3}
            failed=[s for s,r in row.items() if not r['ok']]
            need.append(max(failed,default=2)+1)
            law.append(row[8]['law'])
            assert need[-1]<=law[-1]
        bx.plot(range(1,7),law,color=color,lw=1.6,zorder=2,label='Gap %d wide'%wide)
        bx.plot([d+(.09 if wide==2 and d==1 else 0) for d in range(1,7)],need,ls='',marker='o',ms=5.2,color=color,mec='white',mew=1,zorder=3 if wide==3 else 4)
    bx.set_xlim(.7,6.3); bx.set_ylim(0,16); bx.set_xticks(range(1,7)); bx.set_yticks([0,4,8,12,16])
    bx.set_xlabel('Depth of the door'); bx.set_title('Tiles that 8 modules have to see'); bx.legend(loc='lower right')
    save(fig,out/'doors')

def blind():
    """Beats of all suspects that can be seen from a place that is open only now and then."""
    rafts=[(16,range(5,11)),(18,range(3,10))]
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.2),sharey=True)
    fig.subplots_adjust(left=.055,right=.995,top=.9,bottom=.25,wspace=.06)
    for ax,used,title in zip(axes,(rafts[:1],rafts),('A raft with rhythm 16, out on 6 beats','And a second one with rhythm 18, out on 7')):
        missing=[]
        for s in range(1,25):
            for b in range(s):
                seen=any((b-a)%math.gcd(p,s)==0 for p,beats in used for a in beats)
                # The same by brute force, over more ticks than the whole pattern needs
                assert seen==any(t%s==b and any(t%p in beats for p,beats in used) for t in range(16*18*24))
                tile(ax,s,b,'#7cc4b2' if seen else INK,.8)
                if not seen and s not in missing:
                    missing.append(s)
        ax.set_xlim(.3,24.7); ax.set_ylim(-.7,24); ax.grid(False)
        ax.set_xticks([1,4,8,12,16,20,24]); ax.set_yticks([0,8,16,23]); ax.set_title(title); ax.set_xlabel('Suspect',labelpad=1)
        for spine in ax.spines.values(): spine.set_visible(False)
    axes[0].set_ylabel('Beat')
    for x,c,text in ((.33,'#7cc4b2','can be seen'),(.53,INK,'can never be seen')):
        fig.patches.append(Rectangle((x,.03),.012,.036,transform=fig.transFigure,facecolor=c,lw=0))
        fig.text(x+.02,.048,text,fontsize=7.5,va='center')
    save(fig,out/'blind')

ENDS=[('Arrived','#0b9a78',lambda r:r['ok']),('Hit','#d8434e',lambda r:r['why'] in ('hit','fell')),('No way or no time','#c9d0d4',lambda r:not r['ok'] and r['why'] in ('no way','time'))]
def shares(ax,rows,by,values,labels):
    """One stacked bar for every value of a setting."""
    for j,v in enumerate(values):
        mine=[r for r in rows if r[by]==v]
        low=0
        for name,color,test in ENDS:
            part=100*sum(bool(test(r)) for r in mine)/len(mine)
            if part:
                ax.bar(j,part,bottom=low,width=.72,color=color,edgecolor='white',lw=1)
                if part>=9 and name!='No way or no time':
                    ax.text(j,low+part/2,'%.0f'%part,ha='center',va='center',fontsize=7,color='white')
            low+=part
    ax.set_xticks(range(len(values)),labels); ax.set_xlim(-.55,len(values)-.45); ax.set_ylim(0,100.5)
    ax.set_yticks([0,25,50,75,100]); ax.grid(False)

def broken():
    """What happens if the robot trusts too early, or expects rhythms that are too short."""
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.35),width_ratios=[8,10],sharey=True)
    fig.subplots_adjust(left=.055,right=.995,top=.9,bottom=.27,wspace=.06)
    base=[r for r in table('explorer',study='worlds',robot='learn') if r['world'] in RHYTHMIC and r['seed']<110]
    early=table('explorer',study='trust')+base
    shares(ax,early,'watch',[1,2,4,8,12,16,20,24],['1','2','4','8','12','16','20','24'])
    ax.set_xlabel('Ticks after which it trusts a quiet tile',labelpad=2); ax.set_title('Percent of trips, if it trusts early')
    bound=table('explorer',study='bound')+base
    shares(bx,bound,'bound',[4,8,12,16,18,20,22,24,28,32],['4','8','12','16','18','20','22','24','28','32'])
    bx.set_xlabel('Longest rhythm that it expects, in ticks',labelpad=2); bx.set_title('Percent of trips, if its bound is wrong')
    keys(fig,[(n,c,'dot') for n,c,_ in ENDS],loc='lower center',ncol=3,bbox_to_anchor=(.5,-.02))
    save(fig,out/'broken')

def others():
    """People who are in the way, and a goalkeeper."""
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.1))
    fig.subplots_adjust(left=.055,right=.93,top=.89,bottom=.2,wspace=.42)
    crowd=table('explorer',study='crowd')
    for robot,dash in (('learn','-'),('know','-')):
        xs=sorted({r['density'] for r in crowd})
        ys=[statistics.median(r['ticks'] if r['ok'] else 1500 for r in crowd if r['robot']==robot and r['density']==x) for x in xs]
        dots(ax,[(100*x,y) for x,y in zip(xs,ys)],ROBOTS[robot][1],ls=dash,label=ROBOTS[robot][0])
        print(robot,list(zip(xs,ys)),[sum(r['ok'] for r in crowd if r['robot']==robot and r['density']==x) for x in xs])
    ax.set_xlabel('Tiles taken by people, in percent'); ax.set_title('Crowd: median ticks to the goal'); ax.set_ylim(0); ax.legend(loc='upper left')
    keeper=table('explorer',study='keeper')
    for robot in ('learn','know'):
        xs=sorted({r['every'] for r in keeper})
        ys=[sum(r['ok'] for r in keeper if r['robot']==robot and r['every']==x)*5 for x in xs]
        dots(bx,list(zip(xs,ys)),ROBOTS[robot][1],label=ROBOTS[robot][0])
        print(robot,list(zip(xs,ys)))
    bx.set_xlabel('Ticks that the guard needs for one step'); bx.set_title('Goalkeeper: percent that arrive'); bx.set_ylim(0,104); bx.legend(loc='lower right')
    save(fig,out/'others')

def view():
    """How far the robot has to see: in all worlds with a rhythm, and at a single river."""
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.35),width_ratios=[1,1.12])
    fig.subplots_adjust(left=.055,right=.995,top=.9,bottom=.18,wspace=.2)
    base=[r for r in table('explorer',study='worlds') if r['world'] in RHYTHMIC and r['seed']<110]
    rows=table('explorer',study='sight')+[r for r in base if r['robot'] in ('learn','limit')]
    xs=sorted({r['sight'] for r in rows})
    part=lambda robot,x:100*statistics.mean(bool(r['ok']) for r in rows if r['robot']==robot and r['sight']==x)
    for robot,color,label in (('limit',LEVEL,'Limit of every careful robot'),('learn','#0b9a78','Learns the rhythm')):
        dots(ax,[(x,part(robot,x)) for x in xs],color,label=label)
        print(robot,[(x,part(robot,x)) for x in xs])
    ax.set_ylim(0,104); ax.set_xticks(xs); ax.set_xlabel('Sight in tiles'); ax.set_title('Percent that arrive'); ax.legend(loc='lower right')
    river=table('explorer',study='river')
    wide,far=sorted({r['river'] for r in river}),sorted({r['sight'] for r in river})
    for i,w in enumerate(wide):
        for j,v in enumerate(far):
            good={robot:sum(r['ok'] for r in river if r['robot']==robot and r['river']==w and r['sight']==v) for robot in ('learn','limit')}
            assert good['learn']<=good['limit']<=6
            tile(bx,i,j,AMOUNT(good['learn']/6) if good['learn'] else '#eceff1',.9)
            tone='white' if good['learn']>=3 else INK
            bx.text(i,j,'%d'%good['learn'],ha='center',va='center',fontsize=7.5,color=tone)
            if good['limit']!=good['learn']:
                bx.text(i+.3,j,'(%d)'%good['limit'],ha='center',va='center',fontsize=6,color=tone)
    bx.set_xlim(-.6,len(wide)-.4); bx.set_ylim(-.6,len(far)-.4); bx.grid(False); bx.spines['bottom'].set_visible(False)
    bx.set_xticks(range(len(wide)),['%d'%w for w in wide]); bx.set_yticks(range(len(far)),['%d'%v for v in far])
    bx.set_xlabel('Width of the river'); bx.set_ylabel('Sight in tiles'); bx.set_title('Rafts on one river: how many of 6 arrive')
    save(fig,out/'view')

def size():
    """What more modules cost: arrivals and time to think."""
    every=table('explorer',study='size')
    rows=[r for r in every if r['robot']=='learn']
    ns=sorted({r['n'] for r in rows})
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.1))
    fig.subplots_adjust(left=.055,right=.985,top=.89,bottom=.2,wspace=.2)
    for robot,color,label in (('limit',LEVEL,'Limit of every careful robot'),('learn','#0b9a78','Learns the rhythm')):
        count={int(n):sum(r['ok'] for r in every if r['robot']==robot and r['n']==n) for n in ns}
        dots(ax,[(n,100*count[n]/sum(r['robot']==robot and r['n']==n for r in every)) for n in ns],color,label=label)
        print(robot,count)
    ax.set_ylim(0,104); ax.set_xticks(ns); ax.set_xlabel('Modules'); ax.set_title('Percent that arrive'); ax.legend(loc='lower left')
    for key,color,label in (('slowest','#a8326f','Slowest tick of a trip'),('ms','#0b9a78','Mean of all ticks')):
        half=[(n,statistics.median(r[key] for r in rows if r['n']==n)) for n in ns]
        dots(bx,half,color,label=label)
        print(key,half,'most',max(r[key] for r in rows))
    bx.set_yscale('log'); bx.set_ylim(1,2600); bx.yaxis.set_major_formatter(lambda v,_:'%g'%v); bx.set_xticks(ns); bx.minorticks_off(); bx.set_xlabel('Modules'); bx.set_title('Milliseconds of thinking'); bx.legend(loc='upper left')
    save(fig,out/'size')

groups={f.__name__:f for f in (strike,watch,retreat,sight,outcomes,price,loop,shapes,trip,doors,blind,broken,others,view,size)}
if __name__=='__main__':
    for name in sys.argv[1:] or groups:
        groups[name]()
