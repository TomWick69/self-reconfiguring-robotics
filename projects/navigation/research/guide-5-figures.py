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
    fig,axes=plt.subplots(2,3,figsize=(WIDE,3.3))
    fig.subplots_adjust(left=.055,right=.995,top=.925,bottom=.075,wspace=.24,hspace=.5)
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
    ax.set_yticks([0,50,100,150]); ax.tick_params(axis='x',labelsize=6.4); ax.set_title('4  Four designs, 164 maps')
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
    upright(ax,['in step','siphon','limit'],[24.6,6.0,5.7],[LEVEL,JOINT,PALE],['24.6','6.0','5.7'],top=29,width=.55)
    ax.set_yticks([0,10,20]); ax.set_title('6  Battery work per module')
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

parts=[survivors,spreadout,glance,scales,guess,dominated,dip,limit,pictures]
if __name__=='__main__':
    for f in parts:
        if not sys.argv[1:] or f.__name__ in sys.argv[1:]: f()
