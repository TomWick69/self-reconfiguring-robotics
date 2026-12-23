"""Rebuild the paper's numerical summaries and vector plots from the study CSV."""
import csv, hashlib, json, itertools, subprocess, statistics as st
from matplotlib.colors import ListedColormap
from matplotlib.patches import Rectangle
import numpy as np
import figstyle
from figstyle import *
base=Path(__file__).resolve().parents[1]
out=base/'research/figures/spines'
out.mkdir(exist_ok=True,parents=True)
meta=json.loads((base/'results/spine-study.json').read_text())
path=base/'results/spine-study.csv'
assert hashlib.sha256(path.read_bytes()).hexdigest()==meta['sha256'][path.name]
keys=meta['keys']
db=defaultdict(dict)
with path.open() as f:
    for row in csv.DictReader(f):
        k=row['key']
        b=int(row['budget'])
        db[k,b][row['kind'],int(row['seed'])]={f:int(v) if v else None for f,v in list(row.items())[5:]}
maps=list(db[keys[0],40])
assert len(maps)==164
def get(k,m,b=40,v='J'):return db[k,b][m][v]
def ok(k,m,b=40,v='J'):return get(k,m,b,v)!=None
def count(k,ms=maps,b=40,v='J'):return sum(ok(k,m,b,v) for m in ms)
clutter=[m for m in maps if m[0]=='clutter']
common=[m for m in maps if all(ok(k,m) for k in keys)]
print('All five solved',len(common))
summary=[]
for k in keys:
    good=[m for m in maps if ok(k,m)]
    fixed=[m for m in good if ok(k,m,v='locked')]
    better=[m for m in fixed if get(k,m)<get(k,m,v='locked')]
    delta=[get(k,m,v='locked')-get(k,m) for m in better]
    first=[next(b for b in range(41) if ok(k,m,b)) for m in good]
    wins=[m for m in good if all(j==k or not ok(j,m) or get(j,m)>get(k,m) for j in keys)]
    summary.append(dict(key=k,solved=len(good),locked=len(fixed),rescued=len(good)-len(fixed),cheaper=len(better),saved=sum(delta),
        jammed=count(k,v='jammed'),double=count(k,v='doubleEnergy'),changes=sum(get(k,m,v='changes')>0 for m in good),lifts=sum(get(k,m,v='lifts')>0 for m in good),
        median_min=st.median(first),common_J=round(st.mean(get(k,m) for m in common),2),strict_wins=len(wins),
        expansions=sum(get(k,m,v='expanded') for m in maps),solved_sweep=sum(count(k,b=b) for b in range(41))))
    print(summary[-1])
    print('wins',wins[:6], 'budgets',[count(k,b=b) for b in [12,16,20,24,28,32,36,40]], 'clutter densities',[count(k,[m for m in clutter if m[1]%6==a]) for a in range(6)])
with (base/'results/spine-summary.csv').open('w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=list(summary[0]),lineterminator='\n');w.writeheader();w.writerows(summary)
for kind in meta['counts']:
    ms=[m for m in maps if m[0]==kind]
    print(kind,[(count(k,ms),count(k,ms,v='locked')) for k in keys])
for a,b in itertools.combinations(keys,2):
    one=lambda x,y:sum(ok(x,m) and not ok(y,m) for m in maps)
    both=[m for m in maps if ok(a,m) and ok(b,m)]
    ds=[get(a,m)-get(b,m) for m in both]
    print(a,b,one(a,b),one(b,a),len(both),sum(d<0 for d in ds),sum(d==0 for d in ds),sum(d>0 for d in ds),round(st.mean(ds),2))
for m in [('slot',0),('fork',0),('elbow',2),('pockets',0),('pockets',1),('clutter',3),('warehouse',5)]:
    print(m,[[get(k,m,v=v) for v in ['J','E','T','drives','changes','locked','jammed','doubleEnergy']] for k in keys])
# The colors of the pods in the pictures. The bar has none and stays gray.
colors=['#008870','#1d4fb8','#a47af7','#dc4a80','#5b6f79']
names=[k.title() if k!='bar' else 'Rigid bar' for k in keys]
def save(fig,name):
    figstyle.save(fig,out/name)
def ask(script):
    return json.loads(subprocess.check_output(['node','-e',script],cwd=base))

# Completed maps for every battery allowance
fig,ax=plt.subplots(figsize=(WIDE,2.5))
fig.subplots_adjust(left=.055,right=.8,top=.9,bottom=.17)
ax.set(xlim=(10,40),ylim=(0,164),yticks=[0,40,80,120,160],xlabel='Energy allowance')
ax.set_title('Maps completed, out of 164')
for k,c in zip(keys,colors):
    ax.step(range(41),[count(k,b=b) for b in range(41)],where='post',color=c,lw=1.7)
ends(ax,[(f'{n}  {count(k)}',40,count(k)) for n,k in zip(names,keys)],10.5)
save(fig,'budgets')

# What each design solves with frozen joints, and what is left of its reach under two faults
fig,axs=plt.subplots(1,2,figsize=(WIDE,2.15),sharey=True)
fig.subplots_adjust(left=.115,right=.985,top=.78,bottom=.17,wspace=.09)
for ax,vs,title in zip(axs,[['locked'],['jammed','doubleEnergy']],['What moving pods add','What two faults take away']):
    ax.set(xlim=(30,168),ylim=(4.6,-.6),xticks=[40,80,120,160],xlabel='Maps completed at budget 40')
    ax.set_yticks(range(5),names)
    ax.grid(False,axis='y'); ax.grid(True,axis='x'); ax.tick_params(axis='y',labelcolor=INK)
    ax.set_title(title,pad=19)
    for y,(k,c) in enumerate(zip(keys,colors)):
        full=count(k); others=[count(k,v=v) for v in vs]
        ax.plot([min(others),full],[y,y],color=c,lw=2.2,alpha=.35,solid_capstyle='butt',zorder=2)
        for v,n in zip(vs,others):
            style=dict(marker='D',ms=4.6) if v=='doubleEnergy' else dict(marker='o',ms=5.4)
            if n!=full:
                ax.plot([n],[y],color='white',mec=c,mew=1.4,zorder=3,**style)
                ax.text(n-(0 if v=='doubleEnergy' else 4),y-(.36 if v=='doubleEnergy' else 0),n,ha='center' if v=='doubleEnergy' else 'right',va='center',fontsize=7,color=MUTED)
        ax.plot([full],[y],'o',ms=6.4,color=c,mec='white',mew=.8,zorder=4)
        ax.text(full+4,y,full,va='center',fontsize=7.5,color=INK)
marks=[Line2D([],[],lw=0,marker=m,ms=5,color=f,mec=MUTED,mew=1.2) for m,f in (('o',MUTED),('o','white'))]
axs[0].legend(marks,['pods move','pods locked'],loc='lower left',bbox_to_anchor=(-.03,.98),ncols=2,handletextpad=.3,columnspacing=1.4)
marks=[Line2D([],[],lw=0,marker=m,ms=5,color=f,mec=MUTED,mew=1.2) for m,f in (('o','white'),('D','white'))]
axs[1].legend(marks,['left pod jammed','changes cost double'],loc='lower left',bbox_to_anchor=(-.03,.98),ncols=2,handletextpad=.3,columnspacing=1.4)
save(fig,'stress')

# One column for every random field
matrix=[[int(ok(k,m))+int(ok(k,m,v='locked')) for m in sorted(clutter,key=lambda x:x[1]%6)] for k in keys]
fig,ax=plt.subplots(figsize=(WIDE,1.62))
fig.subplots_adjust(left=.115,right=.99,top=.84,bottom=.24)
kinds=['#dfe4e8',UP,'#1f9277']
ax.pcolormesh(np.arange(121)-.5,np.arange(6)-.5,matrix,cmap=ListedColormap(kinds),vmin=0,vmax=2,edgecolors='white',linewidth=.35)
for y in range(1,5): ax.axhline(y-.5,color='white',lw=2.4)
for x in range(20,120,20): ax.axvline(x-.5,color='white',lw=4)
ax.set(xlim=(-.5,119.5),ylim=(4.5,-.5),xlabel='Share of blocked floor cells')
ax.set_xticks(np.arange(6)*20+9.5,['10%','13.5%','17%','20.5%','24%','27.5%']); ax.set_yticks(range(5),names)
ax.tick_params(axis='y',labelcolor=INK); ax.grid(False); ax.spines['bottom'].set_visible(False)
fig.legend([Rectangle((0,0),1,1,color=c) for c in kinds[::-1]],['solved with locked pods','solved by changing shape','not solved'],
    loc='upper left',bbox_to_anchor=(.105,1.03),ncol=3,handlelength=.8,handleheight=.8,columnspacing=1.6)
save(fig,'clutter')

# Flat maps: gray blocks both layers, blue only the upper one
ROOF='#a9c1f2'
def field(ax,walls):
    a=np.array(walls).reshape((2,13,19))
    bare(ax)
    ax.pcolormesh(np.arange(20)-.5,np.arange(14)-.5,a[1]+a[0],cmap=ListedColormap([FLOOR,ROOF,'#8e98a3']),vmin=0,vmax=2,edgecolors='white',linewidth=.3)
    ax.set(xlim=(-.55,18.55),ylim=(12.55,-.55),aspect='equal')
def rings(ax,size):
    ax.plot([3],[6],'o',ms=size,color='white',mec=INK,mew=1.3,zorder=6)
    ax.plot([15],[6],'o',ms=size,color=UP,mec='white',mew=.8,zorder=6)
fig,axs=plt.subplots(2,4,figsize=(WIDE,2.62))
fig.subplots_adjust(left=.002,right=.998,top=.93,bottom=.005,wspace=.05,hspace=.24)
for ax,case in zip(axs.flat,[('slot',0),('fork',2),('elbow',2),('canopy',0),('weave',2),('pockets',0),('warehouse',5),('clutter',4)]):
    field(ax,ask(f"console.log(JSON.stringify([...require('./src/families').world('cradle','{case[0]}',{case[1]}).walls]))"))
    rings(ax,4.6)
    ax.set_title(f'{case[0].title()}, seed {case[1]}',fontsize=8,pad=3)
save(fig,'maps')

def episode(key,kind,seed):
    return ask(f"""const F=require('./src/families'),m=F.world('{key}','{kind}',{seed}),t=F.compile(m),r=F.solve(t,40);
    console.log(JSON.stringify({{walls:[...m.walls],route:[m.start,...r.plan.map(q=>q.p)],
    changes:r.plan.filter(q=>!q.act.D).map(q=>q.p),score:r.J}}))""")
for tag,kind,seed,chosen in [('witness','clutter',112,[2,3]),('crossing','fork',0,[0,1])]:
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.36))
    fig.subplots_adjust(left=.002,right=.998,top=.9,bottom=.01,wspace=.04)
    for ax,j in zip(axes,chosen):
        e=episode(keys[j],kind,seed)
        field(ax,e['walls'])
        p=np.array(e['route'])
        ax.plot(p%19,p//19,lw=2.4,color=colors[j],zorder=4)
        q=np.array(e['changes'])
        ax.plot(q%19,q//19,'D',ms=5.4,color='#f5a623',mec='white',mew=.9,zorder=5)
        rings(ax,7)
        ax.set_title(f"{names[j]}, score {e['score']}")
    save(fig,tag)

# Room for the center of mass, by the size of the contact pads
fig,axs=plt.subplots(1,2,figsize=(WIDE,2.05),sharey=True)
fig.subplots_adjust(left=.075,right=.8,top=.86,bottom=.2,wspace=.14)
lines=[('Cradle',colors[0],2),('Compass, Switchback',colors[1],1),('Saddle',colors[2],0)]
for ax,rho in zip(axs,[1,2]):
    w=np.linspace(.2,.5,100)
    ax.axhspan(-.42,0,color='#fbeeee',lw=0,zorder=0)
    ax.set(xlim=(.2,.5),ylim=(-.42,.52),yticks=[-.4,-.2,0,.2,.4],xticks=[.2,.35,.5],xticklabels=['0.2','0.35','0.5'],xlabel='Half width of a pad, in cells')
    ax.axhline(0,color=INK,lw=.9,zorder=2)
    ax.axvline(.35,ls=(0,(3,2)),color=FAINT,lw=.8)
    for label,c,slope in lines: ax.plot(w,w-slope*rho/(3+2*rho),color=c,lw=1.8,zorder=3)
    ax.set_title('Pods as heavy as core modules' if rho==1 else 'Pods twice as heavy')
axs[0].set_ylabel('Margin, in cells')
axs[0].text(.205,-.40,'tips over',fontsize=7.5,color=MUTED,va='bottom')
ends(axs[1],[(l,.5,.5-s*2/7) for l,c,s in lines],.085)
save(fig,'margin')

# Contacts of the start shapes, with the module numbers of the atlas
fig,axes=plt.subplots(1,5,figsize=(WIDE,1.12))
fig.subplots_adjust(left=0,right=1,top=.86,bottom=0,wspace=.02)
for ax,k,name,c in zip(axes,keys,names,colors):
    pts=np.array(ask(f"console.log(JSON.stringify(require('./src/families').model('{k}').modes[0].body))"))
    xy=pts[:,[0,2 if k=='saddle' else 1]].copy()
    if k!='saddle': xy[:,1]*=-1
    for i in range(5):
        for j in range(i):
            if abs(pts[i]-pts[j]).sum()==1: ax.plot(*xy[[i,j]].T,color=FAINT,lw=2.6,zorder=1)
    for i,(x,y) in enumerate(xy):
        ax.scatter(x,y,s=125,facecolor=c if i>2 else '#e8501e',zorder=2,linewidths=0)
        ax.text(x,y,str(i+1),color='white',ha='center',va='center_baseline',fontsize=7.5,weight='bold')
    bare(ax)
    ax.set(aspect='equal',xlim=(-2.5,2.5),ylim=(-1.45,1.45))
    ax.set_title(name,fontsize=8,loc='center',pad=2)
save(fig,'contacts')
