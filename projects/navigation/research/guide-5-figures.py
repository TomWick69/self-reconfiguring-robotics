"""Pictures and graphs of study guide 5, from the recorded results.

python research/guide-5-figures.py            all of them
python research/guide-5-figures.py survivors  only this one
"""
import json,math,statistics,sys
import numpy as np
from matplotlib.patches import Arc,Rectangle
from PIL import Image
from figstyle import *

out=folder('guide-5')
JOINT,OTHER,THIRD,FOURTH='#0b9a78','#b98a00','#5a3fd0','#a8326f'
PALE='#dde4e6'
def rows(name):
    with (ROOT/'results'/(name+'.csv')).open() as f:
        return list(csv.DictReader(f))
def missions():
    """Planner results on the 288 known maps, one dictionary of planners for every mission."""
    found=defaultdict(dict)
    for r in rows('missions'):
        if r['group']=='static':
            found[tuple(r[k] for k in ('kind','n','seed','profile','initial'))][r['policy']]=r
    return list(found.values())
def solved(r):
    return r['ok']=='1'
def score(r):
    return int(r['J'])/100
def upright(ax,names,values,colors,texts=None,top=None,width=.58):
    ax.bar(range(len(values)),values,width,color=colors,zorder=3)
    top=top or max(values)*1.16
    ax.set_ylim(0,top)
    for i,v in enumerate(values):
        ax.text(i,v+top*.02,(texts or [f'{v:g}' for v in values])[i],ha='center',va='bottom',fontsize=7.5)
    ax.set_xticks(range(len(values)),names)
    ax.set_xlim(-.6,len(values)-.4)

def legend(ax,items,columns):
    marks=[Line2D([],[],color=c,lw=0,marker='o',ms=5) for _,c,_ in items]
    ax.legend(marks,[t for t,_,_ in items],loc='upper left',ncols=columns,bbox_to_anchor=(-.07,1.05),borderpad=0,columnspacing=.7,handletextpad=0,fontsize=7)

def survivors():
    """The better planner looks worse if everyone is judged by the missions it solved itself."""
    all_=missions()
    a=[score(m['joint']) for m in all_ if solved(m['joint'])]
    b=[score(m['reactive']) for m in all_ if solved(m['reactive'])]
    both=[(score(m['joint']),score(m['reactive'])) for m in all_ if solved(m['joint']) and solved(m['reactive'])]
    only=[score(m['joint']) for m in all_ if solved(m['joint']) and not solved(m['reactive'])]
    save_=statistics.mean(100*(y-x)/y for x,y in both)
    print('solved',len(a),len(b),'own means',round(statistics.mean(a),1),round(statistics.mean(b),1),'shared',len(both),
        *(round(statistics.mean(v),1) for v in zip(*both)),'saving',round(save_,2),'only joint',len(only),round(statistics.mean(only),1))
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.95))
    fig.subplots_adjust(left=.055,right=.995,top=.85,bottom=.13,wspace=.26)
    names=['Plans both','Waits first']
    upright(axes[0],names,[len(a),len(b)],[JOINT,OTHER],top=330)
    axes[0].set_title('Solved, of 288 maps')
    upright(axes[1],names,[statistics.mean(a),statistics.mean(b)],[JOINT,OTHER],[f'{statistics.mean(v):.0f}' for v in (a,b)],top=520)
    axes[1].set_title('Mean score, own successes')
    s=[statistics.mean(v) for v in zip(*both)]
    upright(axes[2],names,s,[JOINT,OTHER],[f'{v:.1f}' for v in s],top=520)
    axes[2].set_title('Mean score, shared 152 maps')
    save(fig,out/'survivors')

def spreadout():
    """Planning times of 288 missions. A few slow ones pull the mean far away from the middle."""
    t=np.array(sorted(float(r['planMs']) for r in rows('missions') if r['group']=='static' and r['policy']=='joint'))
    q1,q2,q3=np.quantile(t,[.25,.5,.75])
    print('planning ms',len(t),q1,q2,q3,'mean',t.mean(),'max',t.max(),'above a tenth of a second',(t>100).sum())
    fig,(a,b)=plt.subplots(2,1,figsize=(WIDE,2.35))
    fig.subplots_adjust(left=.02,right=.98,top=.9,bottom=.15,hspace=.75)
    rng=np.random.default_rng(1)
    y=rng.uniform(-.55,.55,len(t))
    for ax,log in ((a,False),(b,True)):
        ax.grid(axis='x'); ax.grid(False,axis='y')
        ax.set_yticks([]); ax.set_ylim(-1.75,1.75)
        ax.scatter(t,y,s=8,color=JOINT,alpha=.45,lw=0,zorder=3)
        if log:
            ax.set_xscale('log'); ax.set_xlim(.4,3000)
            ax.set_xticks([1,10,100,1000],['1 ms','10 ms','100 ms','1,000 ms'])
            ax.minorticks_off()
            ax.add_patch(Rectangle((q1,-.78),q3-q1,1.56,facecolor=JOINT,alpha=.16,lw=0,zorder=2))
            ax.text(math.sqrt(q1*q3),.95,'middle half',ha='center',va='bottom',fontsize=7.5)
            for x,name in ((q2,'median'),(t.mean(),'mean')):
                ax.plot([x,x],[-.78,.78],color=INK,lw=1.4,zorder=4)
            ax.text(t.mean()*1.12,.95,f'mean {t.mean():.0f} ms',ha='left',va='bottom',fontsize=7.5)
            ax.text(q2,-.84,f'median {q2:.1f} ms',ha='center',va='top',fontsize=7.5)
            ax.set_title('The same 288 times on a logarithmic scale: every mark is ten times the one before')
        else:
            ax.set_xlim(-25,2350); ax.set_xticks([0,500,1000,1500,2000],['0 ms','500 ms','1,000 ms','1,500 ms','2,000 ms'])
            ax.set_ylim(-.9,.9)
            ax.set_title('Planning time of 288 missions on an ordinary scale')
        ax.spines['bottom'].set_color(FAINT)
    save(fig,out/'spreadout')

def glance():
    """The main answer of every study."""
    fig=plt.figure(figsize=(WIDE,4.75))
    grid=fig.add_gridspec(2,3,left=.055,right=.995,top=.947,bottom=.36,wspace=.24,hspace=.5)
    axes=[[fig.add_subplot(grid[i,j]) for j in range(3)] for i in range(2)]
    wide=fig.add_axes((.21,.055,.77,.2))
    m=rows('missions'); ax=axes[0][0]
    def share(group,policy):
        r=[x for x in m if x['group']==group and x['policy']==policy]
        return 100*sum(map(solved,r))/len(r),sum(map(solved,r)),len(r)
    for k,(group,name) in enumerate((('static','known maps'),('online','with sensors'))):
        for j,(policy,c) in enumerate((('joint',JOINT),('reactive',OTHER),('fixed',LEVEL))):
            v,n,total=share(group,policy)
            ax.bar(k+(j-1)*.27,v,.24,color=c,zorder=3)
            ax.text(k+(j-1)*.27,v+2,str(n),ha='center',va='bottom',fontsize=7)
            print(group,policy,n,total)
    ax.set_xticks([0,1],['288 known maps','120 with sensors']); ax.set_ylim(0,132); ax.set_yticks([0,50,100],['0','50','100%'])
    legend(ax,[('plans both',JOINT,'dot'),('waits',OTHER,'dot'),('stays rigid',LEVEL,'dot')],3)
    ax.set_title('1  Route and shape together')
    ax=axes[0][1]; d=defaultdict(list)
    for r in rows('stress'):
        d[(r.get('vision'),r['policy'])].append(solved(r))
    print({k:(sum(v),len(v)) for k,v in d.items()})
    for policy,c,name in (('joint',JOINT,'plans both'),('fixed',LEVEL,'stays rigid')):
        x=[('0','full map'),('5','5 cells'),('2','2 cells')]
        v=[sum(d[(k,policy)]) for k,_ in x]
        dots(ax,list(enumerate(v)),c)
        ax.text(2.1,v[-1],name,va='center',fontsize=7.5)
    ax.set_xticks([0,1,2],['full map','sees 5','sees 2 cells']); ax.set_xlim(-.25,3.05); ax.set_ylim(0,120); ax.set_yticks([0,60,120])
    ax.set_title('2  Solved of 120 cluttered maps')
    f=json.load(open(ROOT/'results/family-study.json'))['summary']; ax=axes[0][2]
    names=['hinge','track','hex','dock','cube']
    x=np.arange(5)
    ax.bar(x-.17,[f[k]['at40'] for k in names],.3,color=JOINT,zorder=3); ax.bar(x+.17,[f[k]['fixed40'] for k in names],.3,color=LEVEL,zorder=3)
    for i,k in enumerate(names):
        ax.text(i-.17,f[k]['at40']+.3,f[k]['at40'],ha='center',va='bottom',fontsize=7); ax.text(i+.17,f[k]['fixed40']+.3,f[k]['fixed40'],ha='center',va='bottom',fontsize=7)
    ax.set_xticks(x,names); ax.set_ylim(0,26); ax.set_yticks([0,10,20])
    legend(ax,[('may change',JOINT,'dot'),('stays rigid',LEVEL,'dot')],2)
    ax.set_title('3  Five mechanisms, 20 maps')
    ax=axes[1][0]; s={r['key']:r for r in rows('spine-summary')}
    order=['cradle','compass','saddle','switchback','bar']
    upright(ax,['Cradle','Compass','Saddle','Switchb.','bar'],[int(s[k]['solved']) for k in order],[JOINT]*4+[LEVEL],top=175,width=.62)
    ax.set_yticks([0,50,100,150]); ax.tick_params(axis='x',labelsize=5.7); ax.set_title('4  Four designs, 164 maps')
    ax=axes[1][1]; c=[r for r in rows('crossings') if r['study']=='stances' and r['course'] in ('wall','ledge','window','stairs')]
    with_=[r for r in c if float(r['dip'] or 0)>0]; none=[r for r in c if not float(r['dip'] or 0)>0]
    v=[(sum(map(solved,g)),len(g)) for g in (none,with_)]
    print('climbing courses, without and with a dip',v,sorted({r['course'] for r in rows('crossings') if r['study']=='stances'}))
    ax.bar([0,1],[100*n/t for n,t in v],.5,color=[JOINT,OTHER],zorder=3)
    for i,(n,t) in enumerate(v):
        ax.text(i,100*n/t+2,f'{n} of {t}',ha='center',va='bottom',fontsize=7.5)
    ax.set_xticks([0,1],['no dip','with a dip']); ax.set_xlim(-.6,1.6); ax.set_ylim(0,100); ax.set_yticks([0,50,100],['0','50','100%'])
    ax.set_title('5  Climbing over things')
    ax=axes[1][2]
    s={r['mode']:r for r in rows('siphon') if r['study']=='buffer' and r['shape']=='hexagon' and r['stance']=='edge' and float(r['buffer'])==0}
    v=[float(s['in step']['work']),float(s['siphon']['work']),float(s['siphon']['bound'])]
    upright(ax,['in step','siphon','limit'],v,[LEVEL,JOINT,PALE],['%.1f'%x for x in v],top=32,width=.55)
    ax.set_yticks([0,10,20]); ax.set_title('6  Battery work per module')
    e=defaultdict(lambda:[0,0,0])
    for r in rows('explorer'):
        if r['study']=='worlds' and 100<=int(r['seed'])<200:
            e[r['robot']][0]+=solved(r); e[r['robot']][1]+=r['why']=='hit'; e[r['robot']][2]+=1
    print({k:tuple(v) for k,v in e.items()})
    ax=wide; names=[('learn','learns the rhythm'),('stiff','learns, one shape'),('guess','trusts its first guess'),('react','reacts to what it sees')]
    names=[(k,n) for k,n in names if k in e]
    for y,(k,n) in enumerate(names):
        ok,hit,all_=e[k]; ax.barh(y,ok-.6,.56,color=JOINT,zorder=3)
        if hit: ax.barh(y,hit-.6,.56,left=ok+.6,color='#d8434e',zorder=3); ax.text(ok+hit/2,y,str(hit),color='white',ha='center',va='center',fontsize=7.5,zorder=4)
        ax.text(ok/2,y,str(ok),color='white',ha='center',va='center',fontsize=7.5,zorder=4)
    ax.set_yticks(range(len(names)),[n for _,n in names]); ax.tick_params(axis='y',labelcolor=INK,labelsize=7.5); ax.set_ylim(len(names)-.5,-.5); ax.set_xlim(0,262); ax.set_xticks([0,50,100,150,200,260]); ax.grid(False); ax.grid(True,axis='x')
    ax.set_title('7  260 unknown worlds that move',x=0,ha='left')
    ax.legend([Line2D([],[],color=c,lw=0,marker='o',ms=5) for c in (JOINT,'#d8434e')],['arrived','hit'],loc='lower right',bbox_to_anchor=(1.0,1.0),ncols=2,borderpad=0,columnspacing=.9,handletextpad=0,fontsize=7)
    save(fig,out/'glance')

def scales():
    """Why bars start at zero, and what a cut axis does."""
    fig,(a,b,c)=plt.subplots(1,3,figsize=(WIDE,1.75),width_ratios=(1,1,1.45))
    fig.subplots_adjust(left=.06,right=.995,top=.84,bottom=.15,wspace=.3)
    v=[343.2,346.0]
    upright(a,['Plans both','Waits first'],v,[JOINT,OTHER],['343.2','346.0'],top=430)
    a.set_title('Honest: from zero')
    b.bar([0,1],[x-342 for x in v],.58,bottom=342,color=[JOINT,OTHER],zorder=3)
    b.set_ylim(342,347.2); b.set_yticks([342,344,346]); b.set_xticks([0,1],['Plans both','Waits first']); b.set_xlim(-.6,1.6)
    for i,x in enumerate(v): b.text(i,x+.12,f'{x:.1f}',ha='center',va='bottom',fontsize=7.5)
    b.set_title('Misleading: cut off at 342')
    looks=[('no guess',56489),('guess for one car',12137),('guess that knows the gaps',90)]
    c.set_xscale('log'); c.set_xlim(20,250000); c.set_ylim(-.6,2.7); c.invert_yaxis()
    c.grid(axis='x'); c.grid(False,axis='y')
    for i,(n,x) in enumerate(looks):
        c.plot([x],[i+.12],'o',ms=6.5,color=JOINT,zorder=3)
        c.text(22,i-.22,n,va='center',fontsize=7.5); c.text(x*1.35 if x<50000 else x/1.35,i+.12,f'{x:,}',va='center',ha='left' if x<50000 else 'right',fontsize=7.5,color=MUTED)
    c.set_yticks([]); c.set_xticks([100,1000,10000,100000],['100','1,000','10,000','100,000']); c.minorticks_off()
    c.set_title('Looks of three searches, logarithmic')
    save(fig,out/'scales')

def guess():
    """Why the best way cannot stay hidden behind a guess that is never too high."""
    fig,ax=plt.subplots(figsize=(WIDE,1.55))
    fig.subplots_adjust(left=.235,right=.985,top=.86,bottom=.12)
    bars=[('Way found first',611.2,0,0,OTHER),('A better way, half looked at',300,200,86.8,JOINT)]
    for i,(name,paid,low,rest,c) in enumerate(bars):
        ax.barh(i,paid,.5,color=c,zorder=3)
        if low:
            ax.barh(i,low,.5,left=paid,color=c,alpha=.4,zorder=3,lw=0)
            ax.barh(i,rest,.5,left=paid+low,facecolor='white',edgecolor=c,lw=1,ls=(0,(2,2)),zorder=3)
            ax.text(paid/2,i,'paid so far: 300',ha='center',va='center',color='white',fontsize=7.5,zorder=5)
            ax.text(paid+low/2,i,'guess: 200',ha='center',va='center',fontsize=7.5,zorder=5)
            ax.annotate('true rest: 286.8',(paid+low+rest,i+.25),(paid+low+rest+8,i+.02),fontsize=7.5,va='center')
        else:
            ax.text(paid/2,i,'paid at the goal: 611.2',ha='center',va='center',color='white',fontsize=7.5,zorder=5)
    ax.plot([500,500],[-.42,1.32],color=INK,lw=1,ls=(0,(3,2)),zorder=6)
    ax.text(500,-.47,'500 is below 611.2, so this one has its turn first',ha='center',va='bottom',fontsize=7.5)
    ax.set_ylim(1.45,-.8); ax.set_xlim(0,720); ax.set_yticks([0,1],[b[0] for b in bars]); ax.tick_params(axis='y',labelcolor=INK,labelsize=8)
    ax.grid(False); ax.set_xticks([])
    ax.spines['bottom'].set_visible(False)
    save(fig,out/'guess')

def dominated():
    """Candidates that stand on the same place in the same shape."""
    fig,ax=plt.subplots(figsize=(WIDE*.47,2.2))
    fig.subplots_adjust(left=.14,right=.97,top=.95,bottom=.18)
    keep=[(100,40),(120,31),(150,24)]; drop=[(135,38),(160,33),(168,27)]
    for x,y in keep:
        ax.add_patch(Rectangle((x,y),200-x,60-y,facecolor=JOINT,alpha=.1,lw=0,zorder=1))
    ax.scatter(*zip(*keep),s=46,color=JOINT,zorder=4,edgecolor='white',lw=1)
    ax.scatter(*zip(*drop),s=40,facecolor='white',edgecolor=FOURTH,lw=1.3,zorder=4)
    for (x,y),n in zip(keep+drop,'ABCDEF'):
        ax.text(x+2.6,y+.9,n,fontsize=8,va='bottom')
    ax.set_xlim(88,186); ax.set_ylim(18,48); ax.set_xlabel('Score so far'); ax.set_ylabel('Energy used so far')
    ax.set_xticks([100,120,140,160,180]); ax.set_yticks([20,30,40])
    save(fig,out/'dominated')

def dip():
    """The first module that lands on an empty floor, as squares seen from the side."""
    r=math.sqrt(2); h=r/2
    square=np.array([(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]); diamond=np.array([(0,-h),(h,0),(0,h),(-h,0)])
    def turned(points,at,pivot,angle):
        p=points+np.array(at)-np.array(pivot); c,s=math.cos(angle),math.sin(angle)
        return np.array(pivot)+p@np.array([[c,s],[-s,c]])
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.15))
    fig.subplots_adjust(left=.0,right=1,top=.9,bottom=.0,wspace=.04)
    cases=[('On a face: the corner cuts into the floor',square,(-.5,1.5),(0,1),[.375,.62],math.pi,(.5,1.5),1.41421),
        ('On an edge: it just touches down',diamond,(-h,r),(0,r),[],math.pi/2,(h,r),r)]
    for ax,(title,body,start,pivot,parts,turn,holder,reach) in zip(axes,cases):
        bare(ax); ax.set_aspect('equal')
        ax.add_patch(Rectangle((-3.2,-.75),6.4,.75,facecolor='#e8ebee',lw=0,zorder=0)); ax.plot([-3.2,3.2],[0,0],color=LEVEL,lw=1.2,zorder=1)
        outline(ax,body+np.array(holder),PALE,edge=LEVEL)
        outline(ax,turned(body,start,pivot,0),'#ffd9cb',edge=UP)
        for q in parts:
            outline(ax,turned(body,start,pivot,turn*q),'none',edge=UP,ls=(0,(3,2)),zorder=3)
        outline(ax,turned(body,start,pivot,turn),UP,edge=UP,zorder=2,alpha=.88)
        a=[np.array(pivot)+reach*np.array([math.cos(t),math.sin(t)]) for t in (np.linspace(math.radians(135),math.radians(315),80) if turn>3 else np.linspace(math.pi,1.5*math.pi,60))]
        ax.plot(*zip(*a),color=INK,lw=1,zorder=5)
        ax.plot(*pivot,'o',ms=6,color=INK,mec='white',mew=1,zorder=7)
        ax.text(pivot[0]+(.1 if turn>3 else 0),pivot[1]+(.12 if turn>3 else .3),'hinge',ha='left' if turn>3 else 'center',fontsize=7.5,zorder=8)
        ax.text(holder[0],holder[1],'holder',ha='center',va='center',fontsize=7.5)
        ax.text(start[0],start[1],'start',ha='center',va='center',fontsize=7.5)
        end=turned(body,start,pivot,turn).mean(0); ax.text(end[0],end[1],'landed',ha='center',va='center',fontsize=7.5,color='white',zorder=8)
        if turn>3:
            ax.annotate('',(0,1-r),(0,0),arrowprops=dict(arrowstyle='<->',color=INK,lw=.9,shrinkA=0,shrinkB=0,mutation_scale=7),zorder=8)
            ax.text(.1,-.24,'dip 0.41',fontsize=7.5,va='center',zorder=8)
        ax.set_xlim(-2.9,2.6); ax.set_ylim(-.72,2.35)
        ax.set_title(title,loc='left')
    save(fig,out/'dip')

def limit():
    """The books of one power line. The curves are drawn by hand to show the idea."""
    t=np.linspace(0,6,601)
    up=np.interp(t,[0,1.2,2,3.2,4,5,6],[0,9,10,19,20,28,30]); down=.8*np.interp(t,[0,1.2,2,3.2,4,5,6],[0,0,6,8,16,19,30])
    fig,ax=plt.subplots(figsize=(WIDE*.47,2.2))
    fig.subplots_adjust(left=.12,right=.97,top=.95,bottom=.16)
    ax.fill_between(t,down,up,color=JOINT,alpha=.12,lw=0)
    ax.plot(t,up,color=UP,lw=2); ax.plot(t,down,color=DOWN,lw=2)
    k=int(np.argmax(up-down)); print('largest gap of the drawing',t[k],up[k]-down[k],'end',up[-1]-down[-1])
    ax.annotate('',(t[k],up[k]),(t[k],down[k]),arrowprops=dict(arrowstyle='<->',color=INK,lw=1.1,shrinkA=0,shrinkB=0,mutation_scale=8))
    ax.text(t[k]+.1,25.3,'largest\ngap',fontsize=7.5,va='center',linespacing=1.05)
    ax.text(4.0,24.2,'needed for climbing',fontsize=7.5,ha='right'); ax.text(3.65,8.0,'given back',fontsize=7.5)
    ax.set_xlim(0,6); ax.set_ylim(0,32); ax.set_xticks([]); ax.set_xlabel('Time'); ax.set_ylabel('Work so far'); ax.set_yticks([0,10,20,30],['']*4)
    save(fig,out/'limit')

def pictures():
    from plates import Board,Stage
    def keep(image,name,width):
        image.resize((width,round(width*image.height/image.width)),Image.LANCZOS).save(out/(name+'.jpg'),quality=91)
        print(name)
    with Board() as board:
        for seed in (1,2,3):
            m=board.lab('maze',seed); print('maze',seed,m['ok'],m['J'],m['steps'])
            keep(board.plate(round(m['steps']*.5),width=1500,height=1000,wide=53,middle=[23.5,13]),f'map-{seed}',760)
    with Stage() as stage:
        found=stage.plan('wall','hexagon','edge',modules=48,lanes=1); print(found)
        stage.seek(.5); at=stage.modules(); middle=[(min(p[0] for p in at)+max(p[0] for p in at))/2,at[0][1],1.6]
        keep(stage.plate(.5,width=2400,height=820,center=middle,span=24,yaw=-.5,tilt=.3),'replay',1615)

# ---- Pictures for the longer explanations ----
def dice():
    """A small generator by hand, and the real one."""
    fig,(a,b,c)=plt.subplots(1,3,figsize=(WIDE,2.25),width_ratios=(1.05,1,1)); fig.subplots_adjust(left=.0,right=.99,top=.88,bottom=.1,wspace=.16)
    bare(a); a.set_aspect('equal'); order=[7]
    while len(order)<16: order.append((5*order[-1]+3)%16)
    assert sorted(order)==list(range(16)) and (5*order[-1]+3)%16==7
    print('small generator',order)
    for i,n in enumerate(order):
        w=math.pi/2-2*math.pi*i/16; x,y=math.cos(w),math.sin(w)
        a.plot(x,y,'o',ms=13,color=UP if i==0 else '#d7ebe5',mec='none',zorder=3); a.text(x,y,str(n),ha='center',va='center_baseline',fontsize=7.5,color='white' if i==0 else INK,zorder=4)
        u=w-2*math.pi/16*.32; v=w-2*math.pi/16*.68
        a.annotate('',(math.cos(v),math.sin(v)),(math.cos(u),math.sin(u)),arrowprops=dict(arrowstyle='->',color=MUTED,lw=.7,shrinkA=0,shrinkB=0,mutation_scale=6))
    a.text(0,.12,'times 5, plus 3,',ha='center',fontsize=7.5); a.text(0,-.12,'rest after 16',ha='center',fontsize=7.5)
    a.set_xlim(-1.35,1.35); a.set_ylim(-1.18,1.18); a.set_title('A toy generator, start at 7')
    r=ask("const L=require('./src/engine.js'),r=L.rng(1);console.log(JSON.stringify(Array.from({length:1200},r)))"); print('first three',r[:3])
    b.scatter(r[:600:2],r[1:600:2],s=5,color=JOINT,lw=0); b.set_aspect('equal'); b.set_xlim(0,1); b.set_ylim(0,1); b.set_xticks([0,.5,1]); b.set_yticks([0,.5,1]); b.set_title('The real one: 300 pairs')
    n,_=np.histogram(r[:1000],bins=10,range=(0,1)); print('in ten boxes',n)
    c.bar(np.arange(10)+.5,n,.8,color=JOINT,zorder=3); c.axhline(100,color=INK,lw=.9,ls=(0,(3,2)),zorder=4); c.set_ylim(0,140); c.set_yticks([0,50,100]); c.set_xticks([0,5,10],['0','0.5','1']); c.set_title('1,000 numbers in ten boxes')
    save(fig,out/'dice')

def clutter():
    """Scattered blocks of rising density, and how much of the floor they really cover."""
    data=ask("const S=require('./src/families.js');console.log(JSON.stringify(Array.from({length:120},(_,s)=>{const w=S.world('bar','clutter',s);return Array.from(w.walls.slice(0,19*13))})))")
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.6),width_ratios=(1,1,1,1.35)); fig.subplots_adjust(left=.004,right=.985,top=.85,bottom=.2,wspace=.1)
    share=[np.reshape(d,(13,19))[:,6:13].mean() for d in data]
    for ax,s in zip(axes,(60,62,65)):
        g=np.reshape(data[s],(13,19)); bare(ax); ax.set_aspect('equal')
        ax.add_patch(Rectangle((0,0),19,13,facecolor=FLOOR,lw=0)); ax.add_patch(Rectangle((6,0),7,13,facecolor='#e3efec',lw=0))
        for y,x in zip(*np.nonzero(g)): ax.add_patch(Rectangle((x+.05,y+.05),.9,.9,facecolor='#66757e',lw=0))
        ax.set_xlim(0,19); ax.set_ylim(0,13); ax.set_title('Chance %.3g%%'%(100*(.1+.035*(s%6)))); print('map',s,round(100*share[s],1))
    ax=axes[3]
    for a in range(6):
        v=[100*share[s] for s in range(a,120,6)]; p=10+3.5*a
        ax.plot([p]*len(v),v,'o',ms=3.2,color=JOINT,alpha=.45,mec='none'); ax.plot([p-1,p+1],[np.mean(v)]*2,color=INK,lw=1.6,zorder=4); print(p,round(np.mean(v),1),round(min(v),1),round(max(v),1))
    ax.plot([8,29],[8,29],color=MUTED,lw=.8,ls=(0,(3,2)),zorder=1); ax.set_xlim(8,29.5); ax.set_ylim(0,42); ax.set_yticks([0,20,40]); ax.set_xticks([10,17,24]); ax.set_xticklabels(['10%','17%','24%']); ax.set_xlabel('Chance for each cell'); ax.set_title('Blocked in percent')
    save(fig,out/'clutter')

def kinds():
    """The six kinds of maps one by one."""
    names=dict(fork='Three routes',open='Warehouse',hidden='Blind alley',elbow='Right-angle maze',maze='Offset gates',tunnel='Needle passage')
    n=defaultdict(lambda:[0,0])
    for m in missions():
        for i,p in enumerate(('joint','reactive')): n[m[p]['kind']][i]+=solved(m[p])
    print(dict(n)); fig,ax=plt.subplots(figsize=(WIDE,1.95)); fig.subplots_adjust(left=.19,right=.97,top=.8,bottom=.17)
    for y,k in enumerate(names):
        a,b=n[k]; ax.plot([b,a],[y,y],color=FAINT,lw=2.4,solid_capstyle='butt',zorder=1); same=a==b
        ax.plot(b,y,'o',ms=10 if same else 7,color=OTHER,zorder=3,mec='white',mew=.8); ax.plot(a,y,'o',ms=5.5 if same else 7,color=JOINT,zorder=4,mec='white',mew=.8)
        ax.text(a+1.3,y,str(a),va='center',fontsize=7.5)
        if not same: ax.text(b+1.3,y-.02,str(b),va='center',fontsize=7.5,bbox=dict(fc='white',ec='none',pad=.6),zorder=2)
    ax.set_yticks(range(6),list(names.values())); ax.tick_params(axis='y',labelcolor=INK,labelsize=8); ax.set_ylim(5.6,-.6); ax.set_xlim(-1,51); ax.set_xticks([0,12,24,36,48]); ax.grid(False); ax.grid(True,axis='x'); ax.set_xlabel('Solved, of 48 maps of each kind')
    fig.legend([Line2D([],[],color=c,lw=0,marker='o',ms=5.5) for c in (JOINT,OTHER)],['plans both','waits first'],loc='upper left',bbox_to_anchor=(.175,1.02),ncols=2,handletextpad=.2); save(fig,out/'kinds')

def pairs():
    """The 152 shared missions, sorted by what planning ahead has saved."""
    v=sorted((100*(score(m['reactive'])-score(m['joint']))/score(m['reactive']) for m in missions() if solved(m['joint']) and solved(m['reactive'])),reverse=True)
    more=[x for x in v if x>1e-9]; print('pairs',len(v),len(more),round(sum(v)/len(v),2),round(sum(more)/len(more),2),round(more[0],1),round(more[-1],2))
    fig,ax=plt.subplots(figsize=(WIDE,1.75)); fig.subplots_adjust(left=.05,right=.99,top=.87,bottom=.21)
    ax.bar(range(1,len(more)+1),more,.72,color=JOINT,zorder=3); ax.plot(range(len(more)+1,len(v)+1),[0]*(len(v)-len(more)),'|',ms=5,color=MUTED,mew=.8,zorder=4,clip_on=False)
    ax.axhline(sum(v)/len(v),color=UP,lw=1.1,ls=(0,(4,2)),zorder=2); ax.text(152,sum(v)/len(v)+.35,'mean of all: %.2f%%'%(sum(v)/len(v)),ha='right',fontsize=7.5)
    ax.text(len(more)+4,7,'18 missions where planning ahead saves something',fontsize=7.5,va='center'); ax.text(86,3.6,'134 missions with exactly the same score',fontsize=7.5,ha='center',va='center')
    ax.set_xlim(0,153); ax.set_ylim(0,13); ax.set_yticks([0,5,10],['0','5%','10%']); ax.set_xticks([1,18,50,100,152]); ax.set_xlabel('Missions, sorted'); ax.set_title('Points saved by planning both together, for each mission'); save(fig,out/'pairs')

def coins():
    """What luck does to a count out of twenty, and how it fades."""
    n,p=20,.7; q=[math.comb(n,k)*p**k*(1-p)**(n-k) for k in range(n+1)]; print('14 of 20',round(q[14],3),'12 to 16',round(sum(q[12:17]),3),'10 to 18',round(sum(q[10:19]),3))
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,2.0)); fig.subplots_adjust(left=.055,right=.99,top=.87,bottom=.2,wspace=.17)
    a.bar(range(n+1),[100*x for x in q],.74,color=[JOINT if 12<=k<=16 else '#9fd0c3' if 10<=k<=18 else PALE for k in range(n+1)],zorder=3)
    a.set_xlim(5,20.7); a.set_xticks([6,8,10,12,14,16,18,20]); a.set_ylim(0,23); a.set_yticks([0,10,20],['0','10%','20%']); a.set_xlabel('Solved, of 20 maps'); a.set_title('A planner that solves 70% in the long run')
    x=np.arange(5,501); s=2*np.sqrt(.21/x); b.fill_between(x,100*np.minimum(1,.7+s),100*(.7-s),color=JOINT,alpha=.18,lw=0); b.plot([5,500],[70,70],color=JOINT,lw=1.6)
    b.set_xscale('log'); b.minorticks_off(); b.set_xticks([5,20,80,320],['5','20','80','320']); b.set_xlim(5,500); b.set_ylim(20,102); b.set_yticks([25,50,75,100],['25%','50%','75%','100%']); b.set_xlabel('Number of maps'); b.set_title('Where 19 of 20 results lie')
    for k in (20,80,320):
        w=200*math.sqrt(.21/k); b.plot([k,k],[70-w,70+w],color=INK,lw=1); b.text(k*1.07,70-w-1,'\N{PLUS-MINUS SIGN}%.0f'%w,fontsize=7.5,va='top'); print(k,w)
    save(fig,out/'coins')

def leads():
    """Lead of the joint planner on every seed of the cluttered maps, in missions out of six."""
    d=defaultdict(lambda:defaultdict(int))
    for r in rows('stress'):
        if r['vision']=='0': d[int(r['seed'])][r['policy']]+=solved(r)
    return [d[s]['joint']-d[s]['reactive'] for s in sorted(d)]
def redraw():
    """An interval by drawing the twenty seeds again and again."""
    x=np.array(leads()); print('leads',x,x.sum(),100*x.sum()/120); draw=np.random.default_rng(375).choice(x,(10000,len(x))).sum(1)/1.2
    lo,hi=np.quantile(draw,[.025,.975]); print('interval',lo,hi,'zero or less',(draw<=0).sum())
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.95),width_ratios=(1,1.15)); fig.subplots_adjust(left=.045,right=.99,top=.87,bottom=.2,wspace=.17)
    a.bar(range(1,21),x,.7,color=JOINT,zorder=3); a.set_xticks([1,5,10,15,20]); a.set_yticks([0,1,2,3]); a.set_ylim(0,3.4); a.set_xlim(.2,20.8); a.set_xlabel('Seed'); a.set_title('Missions more, out of 6 for each seed')
    v,k=np.unique(np.round(draw*1.2).astype(int),return_counts=True)
    b.bar(v/1.2,k/100,.62,color=[JOINT if lo-.01<=q/1.2<=hi+.01 else PALE for q in v],zorder=3); b.set_ylim(0,14.5); b.set_yticks([0,5,10],['0','5%','10%']); b.set_xlim(0,25); b.set_xticks([0,5,10,15,20,25]); b.set_xlabel('Lead in percentage points'); b.set_title('10,000 new drawings of 20 seeds'); b.text(13.8,12.4,'19 of 20 drawings\nlie from %.1f to %.1f'%(lo,hi),fontsize=7.5,va='center'); save(fig,out/'redraw')

def tricks():
    """Three ways to mislead with true numbers."""
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.15),width_ratios=(1,1.05,1.2)); fig.subplots_adjust(left=.045,right=.99,top=.87,bottom=.18,wspace=.25)
    x=sorted(leads(),reverse=True); v=[100*sum(x[:5])/30,100*sum(x)/120,100*sum(x[-5:])/30]; print('cherries',v)
    upright(axes[0],['best five\nseeds','all 20','worst five\nseeds'],v,[OTHER,JOINT,OTHER],[f'{q:.0f}' for q in v],top=32); axes[0].set_yticks([0,10,20,30]); axes[0].set_title('1  Picking the seeds')
    a=axes[1]; bare(a); a.set_aspect('equal',anchor='N'); a.set_title('2  Circles that lie',loc='left'); r=[1,152/278]; print('areas',r[1]**2,1/r[1]**2)
    for row,(name,k) in enumerate((('width',1),('area',.5))):
        y=-2.35*row
        for j,(n,c) in enumerate(((278,JOINT),(152,OTHER))):
            q=(n/278)**k; a.add_patch(plt.Circle((2.2*j,y),q,color=c,lw=0)); a.text(2.2*j,y,str(n),color='white',ha='center',va='center',fontsize=7.5)
        a.text(3.45,y,'by '+name+':\n'+('wrong' if k==1 else 'right'),fontsize=7.5,va='center')
    a.set_xlim(-1.15,5.3); a.set_ylim(-3.5,1.15)
    b=axes[2]; s=[r for r in rows('spine-study') if r['J'] and r['locked'] in ('0','false','') ]
    need=defaultdict(dict)
    for r in rows('spine-study'):
        if r['J'] and r['locked'] not in ('1','true'): need[r['key']].setdefault((r['kind'],r['seed']),int(r['budget']))
    for key,c,name in (('bar',LEVEL,'rigid bar'),('switchback',JOINT,'Switchback')):
        got=sorted(need[key].values()); y=[sum(g<=e for g in got) for e in range(10,41)]; b.plot(range(10,41),y,color=c,lw=1.8,drawstyle='steps-post'); print(key,y[-1],dict(zip(range(10,41),y)))
    b.axvspan(30,40,color=OTHER,alpha=.13,lw=0); b.text(35,20,'shown\nalone?',ha='center',fontsize=7.5); b.set_xlim(10,40); b.set_ylim(0,164); b.set_yticks([0,80,160]); b.set_xticks([10,20,30,40]); b.set_xlabel('Battery'); b.text(14.4,122,'rigid bar',fontsize=7.5,ha='center'); b.text(23.5,60,'Switchback',fontsize=7.5); b.set_title('3  Showing only a part'); save(fig,out/'tricks')

def slow():
    """The method that tries everything, filled in by hand on a map with four places."""
    edges={('S','A'):(1,4),('S','B'):(2,2),('A','G'):(1,5),('A','B'):(1,1),('B','G'):(2,1)}; T=[{} for _ in range(5)]; T[0]['S']=0
    for e in range(5):
        for v,j in list(T[e].items()):
            for (a,b),(c,p) in edges.items():
                if a==v and e+c<5: T[e+c][b]=min(T[e+c].get(b,99),j+p)
    print(T); fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,2.0),width_ratios=(1.2,1)); fig.subplots_adjust(left=0,right=.99,top=.88,bottom=.02,wspace=.04); bare(a); a.set_aspect('equal',anchor='N')
    at=dict(S=(0,0),A=(2.1,1),B=(2.1,-1),G=(4.2,0))
    for (p,q),(c,w) in edges.items():
        (x,y),(u,v)=at[p],at[q]; a.annotate('',(u,v),(x,y),arrowprops=dict(arrowstyle='-|>',color=INK,lw=1,shrinkA=11,shrinkB=11,mutation_scale=9)); mx,my=(x+u)/2,(y+v)/2
        if (p,q)==('A','B'): a.text(mx+.12,my,'1 energy\n1 point',fontsize=7,va='center')
        else: a.text(mx,my+(.3 if my>0 else -.3),f'{c} energy, {w} point'+('s' if w>1 else ''),fontsize=7,ha='right' if mx<2 else 'left',va='center')
    for k,(x,y) in at.items(): a.plot(x,y,'o',ms=17,color=UP if k=='S' else JOINT if k=='G' else '#d7ebe5',mec='none',zorder=4); a.text(x,y,k,ha='center',va='center_baseline',fontsize=9,fontweight='bold',color='white' if k in 'SG' else INK,zorder=5)
    a.set_xlim(-.9,5.6); a.set_ylim(-1.45,1.45); a.set_title('A map with four places',loc='left'); bare(b); b.set_title('Fewest points for each energy')
    for j,k in enumerate('SABG'): b.text(1.55+j,-.38,k,ha='center',va='center',fontweight='bold',fontsize=8.5)
    for e in range(5):
        b.text(.85,e+.5,f'energy {e}',ha='right',va='center',fontsize=7.5)
        for j,k in enumerate('SABG'):
            v=T[e].get(k); b.add_patch(Rectangle((1.07+j,e+.05),.96,.9,facecolor=JOINT if v is not None and k=='G' else '#d7ebe5' if v is not None else '#f3f5f6',lw=0))
            if v is not None: b.text(1.55+j,e+.5,str(v),ha='center',va='center',fontsize=8,color='white' if k=='G' else INK)
    b.set_xlim(-.6,5.2); b.set_ylim(5.1,-.8); save(fig,out/'slow')

def damage():
    """Nine ways in which the tests spoil a finished plan."""
    r=.62; hexa=lambda x,y,turn=0:[(x+r*math.cos(math.radians(60*i+turn)),y+r*math.sin(math.radians(60*i+turn))) for i in range(6)]
    fig,axes=plt.subplots(3,3,figsize=(WIDE,4.05)); fig.subplots_adjust(left=.004,right=.996,top=.95,bottom=.005,wspace=.05,hspace=.24)
    titles=['1  A move is missing','2  One move comes a beat late','3  A turn stops at nine tenths','4  A turn goes the wrong way','5  The hinge sits a little too high','6  A module is pushed down','7  The wall grows a little','8  One percent more climbing','9  The clock runs fast']
    h=r*math.sqrt(3); base=[(k*1.5*r*2/2*1.0,0) for k in range(5)]
    row=[(k*h,0) for k in range(5)]; H=lambda x,y,turn=30:hexa(x,y,turn)
    up=lambda k:((k+.5)*h,1.5*r)
    for k,(ax,title) in enumerate(zip(axes.flat,titles)):
        bare(ax); ax.set_aspect('equal'); ax.set_title(title,loc='left',fontsize=8,pad=2); ax.set_xlim(-1.0,5.4); ax.set_ylim(-.85,2.15)
        if k<7:
            for x,y in row[:4 if k==6 else 5]:
                low=-.0
                if k==5 and x==row[2][0]: outline(ax,H(x,y),'none',MUTED,ls=(0,(2,2)),lw=.8); y-=.22; outline(ax,H(x,y),'#fbd7da','#c8283c',zorder=3); continue
                outline(ax,H(x,y),PALE,LEVEL)
        a,b=up(1),up(2); pivot=(2*h,r)
        def arc(target,color=INK,sign=1):
            ax.annotate('',target,a,arrowprops=dict(arrowstyle='-|>',color=color,lw=1.1,connectionstyle='arc3,rad=%.2f'%(-.55*sign),shrinkA=2,shrinkB=2,mutation_scale=8),zorder=8)
        if k==0: outline(ax,H(*a),'none',MUTED,ls=(0,(2,2))); outline(ax,H(*b),'#ff9b7a',UP); ax.text(a[0],a[1],'?',ha='center',va='center',fontsize=9)
        if k==1:
            outline(ax,H(*a),'#ffd9cb',UP); outline(ax,H(*b),'none',MUTED,ls=(0,(2,2))); arc(b); ax.text(4.0,1.75,'beat 7\ninstead of 6',fontsize=7,va='center')
        if k==2:
            t=math.radians(-108); v=np.array(H(*a))-pivot; R=np.array([[math.cos(t),-math.sin(t)],[math.sin(t),math.cos(t)]]); outline(ax,H(*b),'none',MUTED,ls=(0,(2,2))); outline(ax,(v@R.T)+pivot,'#ff9b7a',UP,zorder=4)
        if k==3:
            outline(ax,H(*a),'#ffd9cb',UP); t=math.radians(70); v=np.array(H(*a))-pivot; R=np.array([[math.cos(t),-math.sin(t)],[math.sin(t),math.cos(t)]]); outline(ax,(v@R.T)+pivot,'#fbd7da','#c8283c',zorder=4,alpha=.9)
        if k==4:
            outline(ax,H(*a),'#ffd9cb',UP); outline(ax,H(*b),'none',MUTED,ls=(0,(2,2))); ax.plot(*pivot,'o',ms=4,color=MUTED,zorder=8); ax.plot(pivot[0],pivot[1]+.24,'o',ms=5,color='#c8283c',mec='white',mew=.7,zorder=9)
        if k==5: ax.text(3.1,1.2,'cuts into its\nneighbors',fontsize=7,va='center')
        if k==6:
            ax.add_patch(Rectangle((4.05,-.62),.75,1.5,facecolor=WALL,lw=0)); ax.add_patch(Rectangle((4.05,.88),.75,.22,facecolor='#c8283c',lw=0)); outline(ax,H(4.42,.88+r*math.cos(math.radians(30))),'#ff9b7a',UP,zorder=5,alpha=.85)
        if k==7:
            for i,(v,c) in enumerate(((1.0,LEVEL),(1.13,'#c8283c'))): ax.add_patch(Rectangle((.8+1.9*i,-.6),1.1,2.0*v,facecolor=c,lw=0)); ax.text(1.35+1.9*i,-.6+2.0*v+.08,('true sum','claimed')[i],ha='center',fontsize=7)
        if k==8:
            ax.add_patch(plt.Circle((2.2,.6),1.05,facecolor='#f3f5f6',edgecolor=INK,lw=1)); 
            for w,c,l in ((90,INK,.8),(50,'#c8283c',.8)): ax.plot([2.2,2.2+l*math.cos(math.radians(w))],[.6,.6+l*math.sin(math.radians(w))],color=c,lw=1.6)
            ax.text(3.45,.6,'each beat\n10% shorter',fontsize=7,va='center')
    save(fig,out/'damage')

def calm():
    """Lanes that start almost together and drift apart by the rule of the siphon paper. Pure waves, no measured data."""
    n=4; x=np.array([0,.02,.05,.07]); T=20; dt=.02; hist=[]; rip=[]
    for i in range(int(T/dt)):
        # power of lane i: cos(2 pi x). What it measures is the mean of its own rate times the sum.
        c=np.array([np.mean([math.sin(2*math.pi*(b-a)) for b in x]) for a in x]); amp=abs(np.exp(2j*math.pi*x).sum())/n
        hist.append(x-x[0]); rip.append(amp**2); x=x+dt*(1-np.minimum(.1,np.maximum(0,.4*c)))
    hist=np.array(hist); t=np.arange(len(rip))*dt; print('ripple',rip[0],[round(rip[int(k/dt)],3) for k in (2,4,6,10,19)],'rises',(np.diff(rip)>1e-9).sum(),'delays',np.sort((hist[-1]%1)))
    fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,1.9)); fig.subplots_adjust(left=.05,right=.99,top=.87,bottom=.2,wspace=.15)
    a.plot(t,rip,color=JOINT,lw=1.8); a.fill_between(t,rip,color=JOINT,alpha=.12,lw=0); a.set_ylim(0,1.08); a.set_yticks([0,.5,1]); a.set_xlim(0,T); a.set_xticks([0,5,10,15,20]); a.set_xlabel('Beats'); a.set_title('Restlessness V on the wire, 1 at most')
    for j in range(n): b.plot(t,hist[:,j]%1 if j else hist[:,j],lw=0,marker='.',ms=1.8,color=(JOINT,OTHER,THIRD,FOURTH)[j])
    b.set_ylim(-.03,1.03); b.set_yticks([0,.25,.5,.75,1],['0','0.25','0.5','0.75','1']); b.set_xlim(0,T); b.set_xticks([0,5,10,15,20]); b.set_xlabel('Beats'); b.set_title('Delay behind the first lane, in rounds'); save(fig,out/'calm')

parts=[survivors,spreadout,glance,scales,guess,dominated,dip,limit,dice,clutter,kinds,pairs,coins,redraw,tricks,slow,damage,calm,pictures]
if __name__=='__main__':
    for f in parts:
        if not sys.argv[1:] or f.__name__ in sys.argv[1:]: f()
