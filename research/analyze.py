"""Recreate numerical summaries and plots from the two logged CSVs."""
from pathlib import Path
import csv, itertools, json, statistics as st
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle, FancyBboxPatch
import subprocess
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
with open(out/'summary.csv','w',newline='') as f:csv.writer(f).writerows(report())
with open(out/'mechanics.csv','w',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['model','family','completed','total','frames','primitives'])
    for (model,kind),sub in split(platforms,'library','kind'):
        writer.writerow([model,kind,sum(val(sub,'ok')),len(sub),sum(val(sub,'frames')),sum(val(sub,'checked'))])

ink='#173747';teal='#007961';amber='#bd551c';blue='#2766a6';light='#d6e2e4'
plt.rcParams.update({'font.size':9,'axes.spines.top':False,'axes.spines.right':False,
  'axes.labelcolor':ink,'axes.edgecolor':'#acc1c4','xtick.color':ink,'ytick.color':ink,'text.color':ink,
  'axes.titleweight':'bold','pdf.fonttype':42,'font.family':'DejaVu Sans'})
def finish(name):
    plt.savefig(fig/(name+'.pdf'),bbox_inches='tight',pad_inches=.06)
    plt.close()
js="""const L=require('./src/engine'),m=L.scenario(),lib=L.catalog(12);
console.log(JSON.stringify([m,[1,5,25].map(w=>L.simulate(m,{weights:[w,4,2,1]}).frames.map(f=>[f.p,lib.shapes[f.s].rows]))]))"""
m,plans=json.loads(subprocess.check_output(['node','-e',js],cwd=root))
def robot(ax,x,y,rows,color,mark=None):
    for j,w in enumerate(rows):
        for i in range(w):
            col=amber if mark==(i,j) else color
            ax.add_patch(FancyBboxPatch((x+i+.045,y+j+.045),.91,.91,boxstyle='round,pad=0,rounding_size=0.13',lw=0,facecolor=col))
            ax.add_patch(Rectangle((x+i+.32,y+j+.32),.36,.36,lw=0,facecolor='white',alpha=.65))
def scene(ax):
    ax.set(xlim=(0,48),ylim=(27,0),aspect='equal')
    ax.axis('off');ax.add_patch(Rectangle((0,0),48,27,facecolor='#f1f5f4'))
    for p,v in enumerate(m['walls']):
        if v:ax.add_patch(Rectangle((p%48,p//48),1,1,facecolor='#607480',edgecolor='white',lw=.18))
    ax.add_patch(Rectangle((41,12),4,3,facecolor='none',edgecolor=ink,linestyle='--',lw=1))
    ax.text(2,10.7,'Start',size=8);ax.text(41,10.7,'Goal',size=8)
fig1,axes=plt.subplots(1,3,figsize=(9.4,2.3))
for a,plan,c,title,d in zip(axes,plans,[blue,teal,amber],['Wide detour','Two rows','Single file'],[59,49,39]):
    scene(a)
    a.plot([p%48+.5 for p,_ in plan],[p//48+.5 for p,_ in plan],lw=1.7,c=c,zorder=1.1)
    pos,rows=next((p,rows) for p,rows in plan if p%48==20)
    robot(a,pos%48,pos//48,rows,c)
    a.set_title(title+'  /  '+str(d)+' steps',size=10,pad=6)
fig1.subplots_adjust(wspace=.06)
finish('fork')
f,axes=plt.subplots(1,5,figsize=(8.5,1.75))
for j,(a,(p,rows)) in enumerate(zip(axes,plans[1][18:23])):
    a.set(xlim=(-.2,6.2),ylim=(3.5,-.4),aspect='equal');a.axis('off')
    mark=None if j==0 else next((w-1,y) for y,w in enumerate(rows) if w>plans[1][17+j][1][y])
    robot(a,0,0,rows,teal,mark);a.set_title('['+', '.join(map(str,rows))+']',size=10)
finish('steps')
f,axes=plt.subplots(1,2,figsize=(8.5,2.8),gridspec_kw={'wspace':.34})
for ax,metric,title in zip(axes,['expanded','planMs'],['Search expansions','Planner time (ms)']):
    for method,c,title2 in [('point',blue,'Point'),('joint',teal,'Clearance')]:
        qs=np.array([np.percentile(val(sub,metric),[25,50,75]) for _,sub in split(select(static,policy=method),'n')])
        x=np.array([6,8,12,16]);ax.plot(x,qs[:,1],'-o',ms=4,c=c,label=title2)
        ax.fill_between(x,np.maximum(.01,qs[:,0]),qs[:,2],alpha=.11,color=c,lw=0)
    ax.set(yscale='log',xticks=x,xlabel='Modules');ax.set_title(title,loc='left',size=10)
    ax.grid(axis='y',color=light,lw=.6);ax.legend(frameon=False,fontsize=8,loc='upper left')
finish('scaling')
f,(a,b)=plt.subplots(1,2,figsize=(8.5,2.6),gridspec_kw={'wspace':.35})
for j,(method,color,label) in enumerate([('joint',teal,'Joint'),('greedy',blue,'Greedy'),('reactive',amber,'Reactive'),('fixed',ink,'Fixed')]):
    x=np.arange(3)+.185*(j-1.5)
    a.bar(x,[100*np.mean(val(select(stress,policy=method,vision=v),'ok')) for v in [0,2,5]],width=.17,color=color,label=label)
a.set(ylim=(0,101),xticks=[0,1,2],xticklabels=['Full','Radius 2','Radius 5'],ylabel='Completed (%)')
a.legend(frameon=False,ncol=2,fontsize=8,loc='lower center',bbox_to_anchor=(.5,-.42))
a.set_title('Random clutter',loc='left',size=10)
for i,(q,col,label) in enumerate([(1,blue,'Wide'),(5,teal,'Two rows'),(25,amber,'Single file')]):
    r=select(allrows,group='sweep',wd=q)[0]
    b.plot([0,30],[r['J']-q*r['D'],r['J']+(30-q)*r['D']],color=col,lw=1,ls='--')
    lo,hi=[(0,2.556),(2.556,14.992),(14.992,30)][i]
    b.plot([lo,hi],[r['J']+(x-q)*r['D'] for x in (lo,hi)],lw=3,c=col,label=label)
b.set(xlabel='Distance weight',ylabel='Mission cost',xlim=(0,30))
b.set_title('Three-route example',loc='left',size=10);b.legend(frameon=False,fontsize=8,loc='upper left')
finish('clutter')


# The first three-step transfer, in local cell coordinates.
f,axes=plt.subplots(1,4,figsize=(8.5,1.95))
for i,(ax,(x,y),label) in enumerate(zip(axes,[(3,2),(4,2),(4,1),(4,0)],
                                     ['Release','Outer corner','Side contact','Slide and dock'])):
    ax.set(xlim=(-.3,5.3),ylim=(3.25,-.25),aspect='equal')
    ax.axis('off');ax.set_title(label,size=10,pad=3)
    for j in range(3):
        for k in range(5):
            ax.add_patch(Rectangle((k,j),1,1,lw=.55,ec='#ccdad9',fc='#f3f8f6'))
    robot(ax,0,0,[4,4,3],teal)
    ax.plot([3.5,4.5,4.5],[2.5,2.5,.5],color=amber,lw=1,ls='--',zorder=1.2)
    if i==1:ax.plot([3.5,4.5],[1.5,2.5],color=ink,lw=2)
    robot(ax,x,y,[1],amber);ax.text(2.5,3.75,f'({x}, {y})',ha='center',size=9)
finish('corner')

