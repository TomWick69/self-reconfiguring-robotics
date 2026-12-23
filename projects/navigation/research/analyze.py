"""Recreate the numerical summaries and the charts of the joint planning paper from the logged runs."""
from pathlib import Path
import csv, itertools, json, statistics as st
import subprocess
import numpy as np
from matplotlib.colors import ListedColormap, LogNorm
from matplotlib.patches import Rectangle, FancyBboxPatch, FancyArrowPatch
import figstyle as F
from figstyle import plt, WIDE, INK, MUTED, GRID, FAINT, UP, AMOUNT, WALL, FLOOR
root=Path(__file__).resolve().parents[1]
out=root/'results'
fig=root/'research'/'figures'
fig.mkdir(exist_ok=True)
def load(name):
    with open(out/name,encoding='utf8') as f:
        for row in csv.DictReader(f):
            for k in ['ok','n','seed','D','E','T','R','J','calls','transfers','expanded','reshapeTime','checked','frames','vision','wd','blocks','steps']:
                if k in row:row[k]=int(row[k])
            for k in ('E','T','J','reshapeTime'):row[k]/=100
            row['planMs']=float(row['planMs'])
            yield row
allrows=list(load('missions.csv'))
stress=list(load('stress.csv'))
platforms=list(load('platforms.csv'))
def select(rows,**filters):return [x for x in rows if all(x[k]==v for k,v in filters.items())]
def val(rows,k):return np.array([x[k] for x in rows])
def stats(a):return '%.2f (%.2f)'%(np.mean(a),np.std(a,ddof=1) if len(a)>1 else 0)
def med(a):return '%.2f [%.2f, %.2f]'%(np.median(a),*np.percentile(a,[25,75]))
def split(rows,*cols):
    for g in sorted(set(tuple(x[c] for c in cols) for x in rows)):
        yield g,select(rows,**dict(zip(cols,g)))
def paired(rows,p,q):
    def idx(method):
        return {(r['n'],r.get('kind',r.get('blocks')),r['seed']):r for r in rows if r['policy']==method}
    x,y=idx(p),idx(q)
    assert x.keys()==y.keys()
    return [(x[i],y[i]) for i in x]
def compare(rows,a,b):
    pairs=paired(rows,a,b)
    ok=[(x,y) for x,y in pairs if x['ok'] and y['ok']]
    rat=np.array([100*(1-x['J']/y['J']) for x,y in ok])
    en=np.array([100*(1-x['E']/y['E']) for x,y in ok])
    return [a,b,len(ok),sum(rat>0),sum(rat==0),sum(rat<0),stats(rat),stats(en)]
def report():
    yield ['group','method','completed','total','limits','J','E','T','R','D','transfers','reshapeTime','calls (all)','expanded (all)','planMs median [IQR] (all)']
    for label,rows in [('static',static),('online',online),('motor',select(allrows,group='failure')),('gate',select(allrows,group='gate'))]+[('clutter '+str(r),select(stress,vision=r)) for r in [0,2,5]]:
        for (k,),sub in split(rows,'policy'):
            ok=select(sub,ok=1)
            yield [label,k,len(ok),len(sub),sum('limit' in x['reason'] for x in sub),*[stats(val(ok,m)) for m in ['J','E','T','R','D','transfers','reshapeTime']],stats(val(sub,'calls')),stats(val(sub,'expanded')),med(val(sub,'planMs'))]
    yield []
    yield ['group','method','baseline','both','cheaper','equal','costlier','mean % J saving (SD)','mean % E saving (SD)']
    for label,rows in [('static',static),('online',online)]+[('clutter '+str(r),select(stress,vision=r)) for r in [0,2,5]]:
        for b in ['reactive','fixed','greedy']:yield [label]+compare(rows,'joint',b)
    yield []
    yield ['Size','method','N','completed','expansions median [IQR]','ms median [IQR]','total expansions']
    for (n,policy),rows in split(static,'n','policy'):
        yield [n,policy,len(rows),sum(val(rows,'ok')),med(val(rows,'expanded')),med(val(rows,'planMs')),sum(val(rows,'expanded'))]
    yield []
    yield ['Family','method','successes','total','expansion median','ms median']
    for (k,policy),rows in split(static,'kind','policy'):
        yield [k,policy,sum(val(rows,'ok')),len(rows),med(val(rows,'expanded')),med(val(rows,'planMs'))]
    yield []
    for (k,),rows in split(select(allrows,group='pose'),'initial'):
        yield ['start pose',k,len(rows),sum(val(rows,'ok')),stats(val(rows,'J')),stats(val(rows,'transfers'))]
    for (k,),rows in split(select(static,policy='joint'),'profile'):
        yield ['profile',k,len(rows),sum(val(rows,'ok')),stats(val(select(rows,ok=1),'E'))]
    for label,rows in [('main',allrows),('clutter',stress)]:
        yield [label,len(rows),sum(val(rows,'checked')),sum(val(rows,'frames')),sum('limit' in x['reason'] for x in rows)]
    for k,rows in [('all',static)]+list(split(static,'kind')):
        pairs=paired(rows,'joint','point')
        for m in ('expanded','planMs'):
            x,y=np.array([(u[m],v[m]) for u,v in pairs]).T
            yield [k,m,med(x),med(y),sum(x<y),sum(x==y),sum(x>y),'aggregate saving',100*(1-sum(x)/sum(y))]
    # Resample whole map seeds. Repeated sizes and densities stay together.
    for v in [0,2,5]:
        pairs=paired(select(stress,vision=v),'joint','reactive')
        diffs=np.array([[x['ok']-y['ok'] for x,y in pairs if x['seed']==s] for s in range(101,121)])
        d=diffs.mean(axis=1)*100
        boot=np.random.default_rng(375).choice(d,(10000,len(d))).mean(axis=1)
        yield ['joint minus reactive completion pp',v,d.mean(),*np.percentile(boot,[2.5,97.5])]
    for (k,),rows in split(select(stress,policy='joint'),'blocks'):
        yield ['clutter',k,*[sum(val(select(rows,vision=v),'ok')) for v in [0,2,5]]]
static=select(allrows,group='static')
online=select(allrows,group='online')
with open(out/'summary.csv','w',newline='') as f:csv.writer(f,lineterminator='\n').writerows(report())
with open(out/'mechanics.csv','w',newline='') as f:
    writer=csv.writer(f,lineterminator='\n')
    writer.writerow(['model','family','completed','total','frames','primitives'])
    for (model,kind),sub in split(platforms,'library','kind'):
        writer.writerow([model,kind,sum(val(sub,'ok')),len(sub),sum(val(sub,'frames')),sum(val(sub,'checked'))])


# Charts. Colors stay with a planner or a gap on every page.
TEAL,GOLD,VIOLET,BERRY='#0b9a78','#b98a00','#5a3fd0','#a8326f'
PLANNER={'joint':('Joint',TEAL),'point':('Point',VIOLET),'greedy':('Greedy',GOLD),'reactive':('Reactive',BERRY),'fixed':('Fixed',MUTED)}
GAPS={'wide':('Wide gap',GOLD,59,316.24),'medium':('Two rows',TEAL,49,341.80),'narrow':('Single file',VIOLET,39,491.72)}
KINDS={'open':'Warehouse','hidden':'Blind alley','fork':'Three gaps','maze':'Offset gates','elbow':'Elbow','tunnel':'Tunnel'}
data=json.loads(subprocess.check_output(['node','research/looks.js'],cwd=root))
W,H=data['W'],data['H']
walls=np.array(data['walls']).reshape(H,W)
edges=(np.arange(W+1)-.5,np.arange(H+1)-.5)
def put(name,part='paper'):
    F.save(plt.gcf(),(F.folder('paper') if part else fig)/name)
def board(ax,ends=True):
    F.bare(ax)
    ax.set(xlim=(-.6,W-.4),ylim=(H-.4,-.6),aspect='equal')
    ax.add_patch(Rectangle((-.5,-.5),W,H,facecolor=FLOOR,edgecolor=FAINT,lw=.6,zorder=0))
    ax.pcolormesh(*edges,np.ma.masked_equal(walls,0),cmap=ListedColormap([WALL]),lw=0,rasterized=True,zorder=1)
    if ends:
        for q,c in ((data['start'],INK),(data['goal'],UP)):
            ax.add_patch(Rectangle((q%W-.5,q//W-.5),4,3,fill=False,edgecolor=c,lw=1,zorder=4))
def body(ax,x,y,rows,color,marked=(),size=.9,edge='none',alpha=1):
    for j,w in enumerate(rows):
        for i in range(w):
            ax.add_patch(FancyBboxPatch((x+i-size/2+.1,y+j-size/2+.1),size-.2,size-.2,boxstyle='round,pad=.1,rounding_size=.22',
                lw=.7 if edge!='none' else 0,edgecolor=edge,facecolor=UP if (i,j) in marked else color,alpha=alpha,zorder=3))
def bounds(ax,rows,metric,x,color,horizontal=False,**more):
    """Median and quartiles of a group."""
    lo,mid,hi=np.percentile(val(rows,metric),[25,50,75])
    ax.plot(*(([lo,hi],[x,x]) if horizontal else ([x,x],[lo,hi])),color=color,lw=1.6,alpha=.45,zorder=2)
    ax.plot(*((mid,x) if horizontal else (x,mid)),'o',color=color,ms=5.5,mec='white',mew=1,zorder=3,**more)
    return mid

# The three plans from above. Dots mark the places where the robot rebuilds itself.
_,axes=plt.subplots(1,3,figsize=(WIDE,1.62))
plt.subplots_adjust(left=.002,right=.998,top=.86,bottom=.13,wspace=.045)
for ax,(key,(name,color,drives,_)) in zip(axes,GAPS.items()):
    board(ax)
    plan=data['routes'][key]
    ax.plot([p%W for p,_ in plan],[p//W for p,_ in plan],color=color,lw=1.5,zorder=2)
    changes=[(p,sum(1 for a,b in zip(plan,plan[1:]) if a[0]==b[0]==p)) for p in dict.fromkeys(p for p,_ in plan)]
    for p,k in changes:
        if k:
            ax.plot(p%W,p//W,'o',ms=6.5,color='white',mec=color,mew=1.4,zorder=5)
            left,close=p%W<21,key=='medium'
            ax.text(p%W+(1.2 if left else -1.2)*close,p//W-2,f'{k} transfers',ha=('right' if left else 'left') if close else 'center',
                fontsize=7,color=INK,zorder=6)
    at,rows=next((p,r) for p,r in plan if p%W<=21 and p%W+r[0]>23)
    body(ax,at%W,at//W,rows,color)
    ax.set_title(name,fontsize=8,pad=4)
    ax.text(0,-.04,f'{drives} drives',transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)
put('fork',None)

# From a block to two rows of six.
_,axes=plt.subplots(1,5,figsize=(WIDE,.98))
plt.subplots_adjust(left=0,right=1,top=.8,bottom=.02,wspace=.08)
plan=[rows for p,rows in data['routes']['medium']][18:23]
for j,(ax,rows) in enumerate(zip(axes,plan)):
    F.bare(ax)
    ax.set(xlim=(-.6,5.7),ylim=(2.6,-.6),aspect='equal')
    before=plan[j-1] if j else rows
    new=[(w-1,y) for y,w in enumerate(rows) if y>=len(before) or w>before[y]] if j else []
    gone=[(w-1,y) for y,w in enumerate(before) if y>=len(rows) or w>rows[y]] if j else []
    body(ax,0,0,rows,TEAL,new)
    for x,y in gone:
        ax.add_patch(FancyBboxPatch((x-.35,y-.35),.7,.7,boxstyle='round,pad=.1,rounding_size=.22',fill=False,edgecolor=UP,lw=.9,ls=(0,(2,1.6))))
    ax.set_title(' + '.join(map(str,rows)),fontsize=8,pad=3)
put('steps',None)

# The two ways to move along the outside of the resting body.
_,axes=plt.subplots(1,2,figsize=(WIDE,1.45))
plt.subplots_adjust(left=0,right=1,top=.86,bottom=0,wspace=.12)
for ax,title,path,core in ((axes[0],'Slide',[(1,0),(2,0)],[4,4]),(axes[1],'Corner',[(2,0),(3,0),(3,1)],[3,3])):
    F.bare(ax)
    ax.set(xlim=(-1.1,7.2),ylim=(2.7,-.75),aspect='equal')
    body(ax,0,1,core,'#dfe5e8')
    x,y=path[0]
    body(ax,x,y,[1],UP)
    for (a,b) in path[1:]:
        body(ax,a,b,[1],'none',edge=UP)
    for (a,b),(c,d) in zip(path,path[1:]):
        ax.add_patch(FancyArrowPatch((a,b),(c,d),arrowstyle='-|>',mutation_scale=8,color=INK,lw=1.1,shrinkA=5,shrinkB=4,zorder=6))
    ax.text(x,y+1,'$u+d$',ha='center',va='center',fontsize=7.5,zorder=7)
    ax.text(x-.62,y-.02,'$u$',ha='right',va='center',fontsize=8)
    if title=='Slide':
        ax.text(2,1,'$u+d+t$',ha='center',va='center',fontsize=7,zorder=7)
        ax.text(2.62,0,'$u+t$',va='center',fontsize=8)
    else:
        ax.text(3.62,0,'$u+t$ must be free',va='center',fontsize=8)
        ax.text(3.62,1,'$u+d+t$',va='center',fontsize=8)
    ax.set_title(title,fontsize=8,pad=2)
put('corner',None)

# All bodies of twelve modules.
fig1,ax=plt.subplots(figsize=(WIDE,2.3))
plt.subplots_adjust(left=0,right=1,top=.99,bottom=.01)
F.bare(ax)
used={'4+4+4':GOLD,'6+6':TEAL,'12':VIOLET}
x=y=0;tall=0;right=121
for item in sorted(data['shapes'],key=lambda s:(len(s['rows']),-s['rows'][0])):
    rows=item['rows']
    if x+rows[0]>right:
        x=0;y+=tall+1.5;tall=0
    c=used.get('+'.join(map(str,rows)),'#c3ccd1')
    for j,w in enumerate(rows):
        for i in range(w):ax.add_patch(Rectangle((x+i,y+j),.88,.88,lw=0,facecolor=c))
    x+=rows[0]+1.7;tall=max(tall,len(rows))
ax.set(xlim=(-.3,right),ylim=(y+tall+.3,-.4),aspect='equal')
put('bodies')

# What a wide footprint sees of the map.
_,axes=plt.subplots(1,3,figsize=(WIDE,1.7))
plt.subplots_adjust(left=.002,right=.998,top=.86,bottom=.16,wspace=.045)
for ax,d,t in zip(axes,data['fields'],(1,2,3)):
    board(ax)
    d=np.array(d,float).reshape(H,W)
    ax.pcolormesh(*edges,np.ma.masked_less(d,0),cmap=AMOUNT.reversed(),vmin=0,vmax=62,lw=0,rasterized=True,zorder=.5)
    # Walk back from the start along falling distances.
    p=data['start'];path=[p]
    flat=d.ravel()
    while p!=data['goal']:
        p=next(q for q in (p+1,p-W,p+W,p-1) if 0<=q<W*H and flat[q]==flat[p]-1);path.append(p)
    ax.plot([q%W for q in path],[q//W for q in path],color=UP,lw=1.4,zorder=3)
    ax.set_title(['A single cell','A square of 2 × 2 cells','A square of 3 × 3 cells'][t-1],fontsize=8,pad=4)
    ax.text(0,-.045,f'{int(flat[data["start"]])} steps from start to goal',transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)
put('footprints')

# Where three searches look.
_,axes=plt.subplots(1,3,figsize=(WIDE,1.7))
plt.subplots_adjust(left=.002,right=.998,top=.86,bottom=.16,wspace=.045)
for ax,(key,name) in zip(axes,(('zero','No bound'),('point','Point bound'),('joint','Clearance bound'))):
    board(ax)
    found=data['looks'][key]
    c=np.array(found['count'],float).reshape(H,W)
    ax.pcolormesh(*edges,np.ma.masked_equal(c,0),cmap=AMOUNT,norm=LogNorm(1,77),lw=0,rasterized=True,zorder=.5)
    ax.set_title(name,fontsize=8,pad=4)
    ax.text(0,-.045,f"{found['expanded']:,} expansions",transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)
put('search')

# Score of the best plan that a battery allows.
_,ax=plt.subplots(figsize=(WIDE,1.45))
plt.subplots_adjust(left=.075,right=.985,top=.86,bottom=.27)
battery=[(b,j) for b,j in data['battery'] if j]
for score in sorted({j for _,j in battery}):
    span=[b for b,j in battery if j==score]
    color=GOLD if score<380 else TEAL
    end=max(span) if score<380 else 49.56
    ax.plot([min(span),end],[score,score],color=color,lw=2.4,solid_capstyle='butt')
    ax.plot(min(span),score,'o',ms=5.5,color=color,mec='white',mew=1)
    ax.text(min(span)+.03,score+2.4,('Wide gap' if score<380 else 'Two rows')+f', score {score:.2f}',fontsize=7.5)
ax.axvspan(48.5,48.7,color='#f1f3f5',lw=0,zorder=0)
ax.text(48.6,380,'no plan',ha='center',va='center',fontsize=7.5,color=MUTED)
ax.set(xlim=(48.5,50),ylim=(370,398),yticks=[375,385,395],xticks=[48.5,48.7,49,49.56,50],xticklabels=['48.5','48.70','49','49.56','50'],xlabel='Battery (EU)')
ax.set_title('Score of the best plan')
put('battery')

# Missions completed by planner and kind of map.
fig1,(a,b)=plt.subplots(1,2,figsize=(WIDE,2.3),gridspec_kw={'width_ratios':[1.08,1],'wspace':.42})
plt.subplots_adjust(left=.115,right=.985,top=.83,bottom=.17)
methods=['joint','greedy','reactive','fixed']
done=np.array([[sum(val(select(static,kind=k,policy=m),'ok')) for m in methods] for k in KINDS])
a.pcolormesh(np.arange(5)-.5,np.arange(7)-.5,done,cmap=AMOUNT,vmin=0,vmax=62,edgecolor='white',lw=1.6)
for i,row in enumerate(done):
    for j,v in enumerate(row):a.text(j,i,v,ha='center',va='center',fontsize=7.5,color='white' if v>30 else INK)
a.set(ylim=(5.5,-.5),xticks=range(4),xticklabels=[PLANNER[m][0] for m in methods],yticks=range(6),yticklabels=KINDS.values())
a.grid(False);a.xaxis.tick_top();a.spines['bottom'].set_visible(False);a.tick_params(axis='x',pad=1)
a.set_title('Missions completed out of 48',pad=17,x=-.27)
for i,k in enumerate(KINDS):
    for m,dy in (('point',-.17),('joint',.17)):bounds(b,select(static,kind=k,policy=m),'expanded',i+dy,PLANNER[m][1],True)
b.set(xscale='log',ylim=(5.5,-.5),yticks=range(6),yticklabels=[],xlabel='Expansions, median and quartiles',xlim=(30,1e5))
b.grid(axis='x');b.grid(axis='y',visible=False)
b.set_title('Work of the two exact searches',pad=17)
F.keys(b,[('Point bound',VIOLET,'dot'),('Clearance bound',TEAL,'dot')],loc='lower left',bbox_to_anchor=(-.04,.985),ncol=2,borderpad=0)
put('families')

# Growth with the number of modules.
fig1,axes=plt.subplots(1,2,figsize=(WIDE,2.05),gridspec_kw={'wspace':.5})
plt.subplots_adjust(left=.075,right=.9,top=.86,bottom=.2)
for ax,metric,title in zip(axes,['expanded','planMs'],['Expansions','Planning time in ms']):
    ax.set(yscale='log',xticks=[0,1,2,3],xticklabels=[6,8,12,16],xlabel='Modules',xlim=(-.35,3.3))
    marks=[]
    for m,dx in (('point',-.07),('joint',.07)):
        mids=[bounds(ax,select(static,policy=m,n=n),metric,i+dx,PLANNER[m][1]) for i,n in enumerate((6,8,12,16))]
        ax.plot([i+dx for i in range(4)],mids,color=PLANNER[m][1],lw=1.5,zorder=2)
        marks.append(({'point':'Point','joint':'Clearance'}[m],mids[-1]))
    for name,y in marks:ax.text(3.38,y,name,va='center',fontsize=7.5,clip_on=False)
    ax.set_title(title)
put('scaling',None)

# Random clutter, and the price of distance.
fig1,(a,b)=plt.subplots(1,2,figsize=(WIDE,2.1),gridspec_kw={'wspace':.62})
plt.subplots_adjust(left=.06,right=.875,top=.86,bottom=.2)
marks=[]
for m in ('joint','greedy','reactive','fixed'):
    y=[sum(val(select(stress,policy=m,vision=v),'ok')) for v in (0,5,2)]
    F.dots(a,list(zip(range(3),y)),PLANNER[m][1],zorder=4 if m=='joint' else 3)
    marks.append((PLANNER[m][0],2,y[-1]))
a.set(ylim=(0,125),xlim=(-.15,2.1),xticks=[0,1,2],xticklabels=['Full map','Radius 5','Radius 2'],yticks=[0,40,80,120])
F.ends(a,marks,9.5)
a.set_title('Clutter missions completed out of 120')
x=np.linspace(0,30,1201)
low=np.min([c+d*x for _,_,d,c in GAPS.values()],0)
for q in (2.556,14.992):b.plot([q,q],[0,425],color=FAINT,lw=.7,ls=(0,(3,2)),zorder=1)
for name,color,d,c in GAPS.values():b.plot(x,c+d*x-low,color=color,lw=1.8)
b.set(xlim=(0,30),ylim=(-12,425),xticks=[0,2.6,15,30],xticklabels=['0','2.6','15','30'],yticks=[0,200,400],xlabel='Weight of the distance')
F.ends(b,[(name,30,c+d*30-low[-1]) for name,_,d,c in GAPS.values()],30)
b.set_title('Points above the best plan')
put('clutter',None)

# Speed of a drive over eight cells.
_,ax=plt.subplots(figsize=(WIDE,1.55))
plt.subplots_adjust(left=.06,right=.985,top=.84,bottom=.26)
one,eight=(data['speed'][k] for k in ('1','8'))
def ramp(s,t0):return [t0,t0+s['ramp'],t0+s['ramp']+s['cruise'],t0+s['duration']],[0,s['peak'],s['peak'],0]
for i in range(8):
    ax.plot(*ramp(one,i*one['duration']),color=VIOLET,lw=1.3)
ax.plot(*ramp(eight,0),color=TEAL,lw=2)
work=lambda s,k:k*(s['batteryWork']+12*data['idle']*s['duration'])
ax.text(eight['duration']+.05,.435,f"One stroke: {eight['duration']:.2f} s, {work(eight,1):.2f} J",ha='right',fontsize=7.5)
ax.text(8*one['duration'],.435,f"A stop at every cell: {8*one['duration']:.2f} s, {work(one,8):.2f} J",ha='right',fontsize=7.5)
print('strokes',eight['duration'],work(eight,1),8*one['duration'],work(one,8))
ax.set(xlim=(0,3.9),ylim=(0,.48),yticks=[0,.2,.4],xticks=range(4),xlabel='Seconds')
ax.set_title('Speed in m/s')
put('speed')

# Coupled bound against clearance bound, case by case.
rows=[r for r in csv.DictReader(open(out/'optimization.csv'))]
_,ax=plt.subplots(figsize=(WIDE*.56,2.5))
plt.subplots_adjust(left=.17,right=.97,top=.9,bottom=.17)
for model,color,name in (('study',TEAL,'Study costs'),('SI',GOLD,'Floor dynamics')):
    sub=[r for r in rows if r['model']==model]
    ax.plot([int(r['jointExpanded']) for r in sub],[int(r['coupledExpanded']) for r in sub],'o',ms=3.4,color=color,mec='white',mew=.4,alpha=.9)
ax.plot([20,2e5],[20,2e5],color=FAINT,lw=.8,zorder=1)
ax.set(xscale='log',yscale='log',xlim=(20,2e5),ylim=(20,2e5),xlabel='Expansions with the clearance bound')
ax.set_title('Expansions with the coupled bound')
ax.grid(axis='x')
F.keys(ax,[('Study costs',TEAL,'dot'),('Floor dynamics',GOLD,'dot')],loc='upper left')
put('coupled')
