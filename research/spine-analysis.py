"""Rebuild the paper's numerical summaries and vector plots from the study CSV."""
import csv, hashlib, json, itertools, statistics as st
from pathlib import Path
from collections import defaultdict
import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap
import numpy as np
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
    w=csv.DictWriter(f,fieldnames=list(summary[0]));w.writeheader();w.writerows(summary)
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
colors=['#008172','#2564ab','#7350b4','#bf3a63','#485e69']
names=[k.title() if k!='bar' else 'Rigid bar' for k in keys]
ink='#162f3b'
plt.rcParams.update({'font.size':10,'text.color':ink,'axes.labelcolor':ink,'axes.edgecolor':'#adbfbb',
'xtick.color':ink,'ytick.color':ink,'axes.spines.top':False,'axes.spines.right':False,'pdf.fonttype':42})
def save(name):
    plt.savefig(out/(name+'.pdf'),bbox_inches='tight',pad_inches=.06)
    plt.close()
fig,ax=plt.subplots(figsize=(7.8,3.9))
for k,name,c in zip(keys,names,colors):
    ax.step(range(41),[count(k,b=b) for b in range(41)],where='post',color=c,label=name,lw=2)
ax.set(xlabel='Energy allowance',ylabel='Completed maps',xlim=(10,40),ylim=(0,165))
ax.set_axisbelow(True);ax.grid(axis='y',color='#e5efef')
ax.legend(frameon=False,loc='lower right',ncol=2)
save('budgets')
fig,axs=plt.subplots(2,1,figsize=(7.5,3.8),layout='constrained')
for ax,vs,title in zip(axs,[['locked','J'],['jammed','doubleEnergy']],['Rigid home pose and adaptive motion','Stress tests at budget 40']):
    for j,v in enumerate(vs):
        vals=[count(k,v=v) for k in keys]
        bars=ax.bar(np.arange(5)+(.18 if j else -.18),vals,width=.34,color=colors,alpha=1 if j else .42)
        ax.bar_label(bars,fontsize=9,padding=1)
    ax.set_xticks(range(5),names);ax.set(ylim=(0,192),yticks=[0,75,150],ylabel='Maps')
    ax.set_title(title,loc='left',fontsize=11)
save('stress')
matrix=[[int(ok(k,m))+int(ok(k,m,v='locked')) for m in sorted(clutter,key=lambda x:x[1]%6)] for k in keys]
fig,ax=plt.subplots(figsize=(8,2.1))
ax.imshow(matrix,cmap=ListedColormap(['#cad3d8','#eb813f','#12776d']),aspect='auto',interpolation='none',vmin=0,vmax=2)
for x in range(20,120,20):ax.axvline(x-.5,color='white',lw=2)
ax.set_xticks(np.arange(6)*20+9.5,['10.0','13.5','17.0','20.5','24.0','27.5'])
ax.set_yticks(range(5),names);ax.set_xlabel('Floor blockage probability (%)')
save('clutter')
fig,axs=plt.subplots(2,4,figsize=(8,3.7),layout='constrained')
for ax,case in zip(axs.flat,[('slot',0),('fork',2),('elbow',2),('canopy',0),('weave',2),('pockets',0),('warehouse',5),('clutter',4)]):
    import subprocess
    m=json.loads(subprocess.check_output(['node','-e',f"console.log(JSON.stringify([...require('./src/families').world('cradle','{case[0]}',{case[1]}).walls]))"],cwd=base))
    a=np.array(m).reshape((2,13,19))
    ax.imshow(a[1]+a[0],interpolation='none',cmap=ListedColormap(['#e9efef','#92aed9','#304959']),vmin=0,vmax=2)
    ax.scatter([3,15],[6,6],s=20,color=['#e96625','#00916d']);ax.set_title(case[0].title()+'  /  '+str(case[1]),fontsize=10)
    ax.axis('off')
save('maps')

def episode(key,kind,seed):
    script=f"""const F=require('./src/families'),m=F.world('{key}','{kind}',{seed}),t=F.compile(m),r=F.solve(t,40);
    console.log(JSON.stringify({{walls:[...m.walls],route:[m.start,...r.plan.map(q=>q.p)],
    changes:r.plan.filter(q=>!q.act.D).map(q=>q.p),score:r.J}}))"""
    return json.loads(subprocess.check_output(['node','-e',script],cwd=base))

for tag,kind,seed,chosen in [('witness','clutter',112,[2,3]),('crossing','fork',0,[0,1])]:
    fig,axes=plt.subplots(1,2,figsize=(8,3.1),layout='constrained')
    for ax,j in zip(axes,chosen):
        e=episode(keys[j],kind,seed)
        a=np.array(e['walls']).reshape((2,13,19))
        ax.imshow(a[1]+a[0],interpolation='none',cmap=ListedColormap(['#edf3f4','#92aed9','#304959']),vmin=0,vmax=2)
        p=np.array(e['route'])
        ax.plot(p%19,p//19,lw=2.8,color=colors[j])
        q=np.array(e['changes'])
        ax.scatter(q%19,q//19,marker='D',s=30,color='#ec8b12',edgecolors='white',lw=.6,zorder=4)
        ax.scatter([3,15],[6,6],s=80,facecolors='none',edgecolors=ink,zorder=5)
        ax.set_title(names[j]+'   /   J = '+str(e['score']),loc='left',fontsize=11)
        ax.set_xticks([0,3,6,9,12,15,18]);ax.set_yticks([0,3,6,9,12])
    save(tag)
fig,axs=plt.subplots(1,2,figsize=(8,2.8),layout='constrained')
for ax,rho in zip(axs,[1,2]):
    w=np.linspace(.2,.5,100)
    ax.axhline(0,color=ink,lw=1)
    for i,(label,c,slope) in enumerate(zip(['Cradle','Single flank','Saddle'],colors,[2,1,0])):
        ax.plot(w,w-slope*rho/(3+2*rho),color=c,lw=2,label=label)
    ax.set(xlim=(.2,.5),ylim=(-.42,.52),xlabel='Pad half-width (pitch)',ylabel='Margin (pitch)')
    ax.set_title('Pod mass / core mass = '+str(rho),fontsize=10,loc='left')
    ax.axvline(.35,ls=':',color='#7b9291')
axs[0].legend(loc='lower right',frameon=False,fontsize=8)
save('margin')

# Home-configuration contact graphs with the same module numbering as Atlas.
fig,axes=plt.subplots(1,5,figsize=(8.2,1.85),layout='constrained')
for ax,k,name,c in zip(axes,keys,names,colors):
    s=f"console.log(JSON.stringify(require('./src/families').model('{k}').modes[0].body))"
    pts=np.array(json.loads(subprocess.check_output(['node','-e',s],cwd=base)))
    xy=pts[:,[0,2 if k=='saddle' else 1]].copy()
    if k!='saddle':xy[:,1]*=-1
    for i in range(5):
        for j in range(i):
            if abs(pts[i]-pts[j]).sum()==1:ax.plot(*xy[[i,j]].T,color=ink,lw=3,zorder=1)
    for i,(x,y) in enumerate(xy):
        ax.scatter(x,y,s=215,facecolor=c if i>2 else '#c34c17',zorder=2)
        ax.text(x,y,str(i+1),color='white',ha='center',va='center',fontsize=9,weight='bold')
    ax.set(aspect='equal',xlim=(-2.65,2.65),ylim=(-1.6,1.6))
    ax.set_title(name,fontsize=10)
    ax.axis('off')
save('contacts')
