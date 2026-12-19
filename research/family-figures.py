"""Original geometry and data figures. The licensed hardware plates are separate."""
import csv, json, subprocess, math
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle,Polygon,FancyBboxPatch,RegularPolygon,Arc
root=Path(__file__).resolve().parents[1]
dest=root/'research'/'figures'
ink='#163645';green='#00795F';orange='#b14517';slate='#536979';light='#dfebe7'
plt.rcParams.update({'axes.spines.top':False,'axes.spines.right':False,'font.size':10,'text.color':ink,
 'pdf.fonttype':42,'axes.labelcolor':ink,'xtick.color':slate,'ytick.color':slate,'axes.edgecolor':'#bbcdca'})
def save(name):
    plt.savefig(dest/(name+'.pdf'),bbox_inches='tight',pad_inches=.045)
    plt.close()
script="""
const F=require('./src/families'),data={};
for(const key in F.names){
  const t=F.compile(F.world(key)),r=F.solve(t,40);
  const crossing=r.plan.find(v=>t.g.coords[v.p][0]===9);
  data[key]=[t.m.modes[0].body,t.m.modes[crossing.s].body];
}
console.log(JSON.stringify(data))
"""
data=json.loads(subprocess.check_output(['node','-e',script],cwd=root))
def square(a,x,y,color,edge='none',alpha=1):
    a.add_patch(FancyBboxPatch((x-.47,y-.47),.94,.94,boxstyle='round,pad=0,rounding_size=.09',facecolor=color,edgecolor=edge,alpha=alpha))
def body(ax,cells,cx,cy,key,color):
    def proj(pt):
        x,y,z=pt
        if key=='hex':return (x+y/2,y*math.sqrt(3)/2)
        if key=='cube':return ((x-y)*.82,(x+y)*.39-z*.9)
        return x,y
    points=list(map(proj,cells));xs,ys=zip(*points)
    for c,(u,v) in sorted(zip(cells,points),key=lambda item:sum(item[0])):
        x,y=cx+u-(min(xs)+max(xs))/2,cy+v-(min(ys)+max(ys))/2
        if key=='hex':ax.add_patch(RegularPolygon((x,y),6,radius=.54,facecolor=color))
        elif key=='cube':
            for pts,col in [([(-.8,0),(0,.38),(0,1.27),(-.8,.89)],ink),([(0,.38),(.8,0),(.8,.89),(0,1.27)],slate),([(-.8,0),(0,-.38),(.8,0),(0,.38)],color)]:
                ax.add_patch(Polygon([(x+i,y+j-.41) for i,j in pts],closed=True,edgecolor='white',lw=.6,facecolor=col))
        else:
            square(ax,x,y,color)
            if key=='track':
                for offset in [-.28,.28]:
                    ax.add_patch(Rectangle((x-.32,y+offset-.06),.64,.12,fc='white',alpha=.83))
            else:ax.add_patch(Rectangle((x-.135,y-.135),.27,.27,fc='white',alpha=.82))
f,a=plt.subplots(figsize=(9,2.48));a.set(xlim=(-3.2,22.65),ylim=(6.4,-.6),aspect='equal');a.axis('off')
for i,(key,title) in enumerate(zip(data,['Hinged','Tracked','Hexagonal','Redocking','Cubic'])):
    x=2.18+i*4.57
    a.text(x,0,title,weight='bold',ha='center',va='center',fontsize=10)
    if i:a.plot([x-2.28]*2,[.68,6.25],lw=.7,c='#d5dfdf')
    for j in range(2):body(a,data[key][j],x,2.08+j*2.98,key,[slate,green][j])
for y,t in [(2.08,'Start'),(5.06,'At gate')]:a.text(-.24,y,t,ha='right',va='center',fontsize=9,weight='bold',color=ink)
save('families')
f,axs=plt.subplots(1,3,figsize=(8.25,2.33))
for i,(a,title) in enumerate(zip(axs,['01   Before','02   During the swing','03   After'])):
    a.set(xlim=(-2.6,1.62),ylim=(2.6,-.68),aspect='equal');a.axis('off')
    a.set_title(title,loc='left',fontsize=10,fontweight='bold')
    for y in range(3):
        for x in range(-2,2):a.add_patch(Rectangle((x-.5,y-.5),1,1,ec='white',lw=.9,fc='#e8f0ee'))
    for x,y in [(0,0),(1,0),(1,1)]:square(a,x,y,slate)
    square(a,0,2,'#f2c7ad')
    a.text(0,2.15,'wall',color='#813211',fontsize=9,ha='center',fontweight='bold')
    theta=[0,math.pi/4,math.pi][i]
    points=[(-.5+x*math.cos(theta)-y*math.sin(theta),.5+x*math.sin(theta)+y*math.cos(theta)) for x,y in [(0,0),(1,0),(1,1),(0,1)]]
    a.add_patch(Polygon(points,fc=green if i!=1 else orange,alpha=.91,lw=1,ec='white'))
    a.scatter([-.5],[.5],s=29,color=ink,edgecolor='white',lw=.9,zorder=9)
    if i==1:a.plot([-.5,.48],[1.5,1.5],color=orange,lw=1.6,ls='--')
f.subplots_adjust(wspace=.14);save('hinge-check')
# Side views of the planner's home shape on a two-cell step (seed 1).
f,axs=plt.subplots(1,4,figsize=(8.7,1.59))
for ax,left,title in zip(axs,[0,1,3,4],['Approach','Climb','Rear at lip','Return to floor']):
    ax.set(aspect='equal',xlim=(-.68,5.68),ylim=(-.47,3.25))
    ax.axis('off')
    ax.set_title(title,fontsize=10,fontweight='bold',loc='left')
    ax.add_patch(Rectangle((-.5,-.26),6,.26,fc=slate))
    for x in [2,3]:
        ax.add_patch(Rectangle((x-.5,0),1,1,fc='#90a4ae',ec='white',lw=.8))
    h=lambda x:int(2<=x<=3)
    z=max(h(left),h(left+1))
    for x in [left,left+1]:
        if z>h(x):
            ax.add_patch(Rectangle((x-.13,0),.26,z,fc=orange))
            ax.add_patch(Rectangle((x-.41,0),.82,.16,fc=orange))
        square(ax,x,z+.5,green)
    square(ax,left,z+1.5,ink)
    ax.text(2.5,-.81,'z = '+str(z),ha='center',fontsize=9,color=slate)
f.subplots_adjust(wspace=.12);save('support-steps')
rows=list(csv.DictReader((root/'results'/'family-study.csv').open()))
f,(a,b)=plt.subplots(1,2,figsize=(8.6,2.65),gridspec_kw={'width_ratios':[1.07,1]})
for i,(key,label) in enumerate(zip(data,['Hinged','Tracked','Hexagonal','Redocking','Cubic'])):
    r=[v for v in rows if v['key']==key and v['budget']=='40']
    locked=sum(int(v['fixedOK']) for v in r);adaptive=sum(int(v['ok']) for v in r)
    a.plot([locked,adaptive],[i,i],color='#a7bdbb',lw=2.2)
    a.scatter([locked],[i],s=47,c=slate,zorder=3);a.scatter([adaptive],[i],s=47,c=green,zorder=3)
    a.text(locked-.55,i,str(locked),va='center',ha='right',fontsize=9)
    a.text(adaptive+.55,i,str(adaptive),va='center',ha='left',fontsize=9)
a.set(xlim=(6,21),ylim=(4.6,-.6),yticks=range(5),yticklabels=['Hinged','Tracked','Hexagonal','Redocking','Cubic'],xticks=[8,12,16,20],xlabel='Missions completed out of 20')
a.set_title('Locked  /  Adaptive',fontsize=11,weight='bold',loc='left')
a.spines['left'].set_visible(False);a.tick_params(axis='y',length=0)
r=[v for v in rows if v['key']=='hex' and v['kind']=='slot' and v['seed']=='0' and v['ok']=='1']
x=[int(v['budget']) for v in r];y=[int(v['score']) for v in r]
b.set_title('Hexagonal pods, central slot',fontsize=11,weight='bold',loc='left')
b.grid(axis='y',color=light,lw=.7)
b.step(x,y,where='post',c=green,lw=2)
b.scatter([18,20],[126,116],c=[slate,orange],zorder=3)
b.annotate('First bar crossing',xy=(20,116),xytext=(24,121),arrowprops={'arrowstyle':'->','color':orange},fontsize=9)
b.set(xlim=(17,41),ylim=(93,130),xticks=[18,20,25,30,35,40],ylabel='Optimal score',xlabel='Energy allowance')
f.subplots_adjust(wspace=.32);save('family-results')
