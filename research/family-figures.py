"""Drawings and charts for the paper on five kinds of robots.

The photographs of real robots are separate. The 3D pictures come from
research/family-renders.py, which has to run first.
"""
import math
from matplotlib.patches import FancyBboxPatch,Rectangle
from PIL import Image
from figstyle import *

HERE=ROOT/'research/figures'
SHOTS=folder('families')
KEYS=['hinge','track','hex','dock','cube']
TITLES=['Hinged squares','Tracked chassis','Hexagonal pods','Docking pod','Sliding cubes']
TEAL='#0b9a78'
rows=table('family-study')
at=lambda key,budget:[r for r in rows if r['key']==key and r['budget']==budget]
def shot(name):
    return Image.open(SHOTS/(name+'.jpg'))
def tile(ax,x,y,color,**more):
    ax.add_patch(FancyBboxPatch((x-.46,y-.46),.92,.92,boxstyle='round,pad=0,rounding_size=.1',facecolor=color,edgecolor='none',**more))

# 1. Every robot at the start and in the gap
fig,axes=plt.subplots(2,5,figsize=(WIDE,1.86))
fig.subplots_adjust(left=.052,right=1,top=.9,bottom=0,wspace=.03,hspace=.04)
for i,(key,title) in enumerate(zip(KEYS,TITLES)):
    for j,part in enumerate('ab'):
        picture(axes[j,i],shot(key+'-'+part),title if not j else None)
for ax,text in zip(axes[:,0],('Start','In the gap')):
    ax.text(-.05,.5,text,transform=ax.transAxes,rotation=90,ha='right',va='center',fontsize=7.5,color=MUTED)
save(fig,HERE/'families')

# 2. Both ends of a swing fit, the way between them does not
fig,axes=plt.subplots(1,3,figsize=(WIDE,1.88))
fig.subplots_adjust(left=0,right=1,top=.88,bottom=0,wspace=.06)
corner=[(0,0),(1,0),(1,1),(0,1)]
def turned(theta):
    c,s=math.cos(theta),math.sin(theta)
    return [(-.5+x*c-y*s,.5+x*s+y*c) for x,y in corner]
for ax,title,theta in zip(axes,('Before: it fits','On the way: it hits the wall','After: it would fit again'),(0,math.pi/7,math.pi)):
    bare(ax)
    ax.set(xlim=(-2.56,1.56),ylim=(2.56,-.56),aspect='equal')
    for y in range(3):
        for x in range(-2,2):
            ax.add_patch(Rectangle((x-.5,y-.5),1,1,facecolor=FLOOR,edgecolor='white',lw=1.2))
    ax.add_patch(Rectangle((-.5,1.5),1,1,facecolor=WALL,edgecolor='none'))
    ax.text(0,2.02,'wall',ha='center',va='center',fontsize=7.5)
    if 0<theta<3:
        path=[(-.5+math.sqrt(2)*math.cos(t),.5+math.sqrt(2)*math.sin(t)) for t in [math.pi/4+k*math.pi/60 for k in range(61)]]
        ax.plot(*zip(*path),color=UP,lw=1,ls=(0,(3,2)))
        outline(ax,turned(0),'none',FAINT,lw=.8)
        outline(ax,turned(math.pi),'none',FAINT,lw=.8)
    for x,y in ((0,0),(1,0),(1,1)):
        tile(ax,x,y,'#8d97a1')
    outline(ax,turned(theta),UP if 0<theta<3 else TEAL,'white',lw=1)
    ax.plot([-.5],[.5],'o',ms=5,color=INK,mec='white',mew=1,zorder=9)
    ax.set_title(title,fontsize=8,pad=4)
save(fig,HERE/'hinge-check')

# 3. The raised crossing in 3D and from the side
fig,axes=plt.subplots(2,4,figsize=(WIDE,2.12),gridspec_kw={'height_ratios':[1.12,1]})
fig.subplots_adjust(left=0,right=1,top=.92,bottom=.07,wspace=.03,hspace=.06)
for i,(left,title) in enumerate(zip((2,3,5,7),('Approach','Rear on the skid','Front on the skid','Back on the floor'))):
    picture(axes[0,i],shot('step-'+str(i+1)),title)
    ax=axes[1,i]
    bare(ax)
    ax.set(aspect='equal',xlim=(.4,9.2),ylim=(-.5,3.2))
    ax.plot([.5,9.1],[0,0],color=FAINT,lw=1)
    height=lambda x:int(4<=x<=5)
    ax.add_patch(Rectangle((3.5,0),2,1,facecolor=WALL,edgecolor='none'))
    z=max(height(left),height(left+1))
    for x in (left,left+1):
        if z>height(x):
            ax.add_patch(Rectangle((x-.13,.1),.26,z-.1,facecolor='#e3a008'))
            ax.add_patch(Rectangle((x-.42,0),.84,.17,facecolor='#e3a008'))
        tile(ax,x,z+.5,UP)
    tile(ax,left,z+1.5,UP)
    ax.text(.55,2.95,f'z = {z}',va='top',fontsize=7.5,color=MUTED)
save(fig,HERE/'support-steps')

# 4. Missions at a budget of 40, and the hexagonal robot on one map
fig,(a,b)=plt.subplots(1,2,figsize=(WIDE,2.15),gridspec_kw={'width_ratios':[1,1.05]})
fig.subplots_adjust(left=.155,right=.985,top=.87,bottom=.18,wspace=.3)
a.grid(axis='x'); a.grid(axis='y',visible=False)
for i,key in enumerate(KEYS):
    locked=sum(int(r['fixedOK'] or 0) for r in at(key,40)); free=sum(int(r['ok']) for r in at(key,40))
    a.plot([locked,free],[i,i],color=FAINT,lw=2,zorder=2)
    a.plot([locked],[i],'o',ms=7,color='#7f8691',mec='white',mew=1.2,zorder=3)
    a.plot([free],[i],'o',ms=7,color=TEAL,mec='white',mew=1.2,zorder=3)
    a.text(locked-.6,i,str(locked),ha='right',va='center',fontsize=7.5)
    a.text(free+.6,i,str(free),ha='left',va='center',fontsize=7.5)
a.set(xlim=(5,21.5),ylim=(4.6,-.7),yticks=range(5),yticklabels=TITLES,xticks=[5,10,15,20],xlabel='Missions completed out of 20')
a.tick_params(axis='y',labelcolor=INK)
a.text(9,-.62,'shape locked',ha='center',fontsize=7.5,color=MUTED)
a.text(19,-.62,'free',ha='center',fontsize=7.5,color=MUTED)
a.set_title('Battery of 40 units',x=0)
line=[(r['budget'],r['score']) for r in rows if r['key']=='hex' and r['kind']=='slot' and r['seed']==0 and r['ok']]
b.step(*zip(*line),where='post',color=TEAL)
for x,y,text,dx in ((18,126,'keeps the triangle, 126',1.3),(20,116,'changes to the bar, 116',1.3)):
    b.plot([x],[y],'o',ms=6,color=INK,mec='white',mew=1.2,zorder=4)
    b.text(x+dx,y+1.2,text,fontsize=7.5,va='bottom')
b.set(xlim=(15,40.5),ylim=(92,133),xticks=[18,20,25,30,35,40],yticks=[100,110,120,130],xlabel='Battery units')
b.axvspan(15,18,color=FLOOR,lw=0,zorder=0)
b.set_title('Hexagonal pods, central slot: best score')
save(fig,HERE/'family-results')

# 5. Maps solved as the battery grows
fig,axes=plt.subplots(1,5,figsize=(WIDE,1.5),sharey=True)
fig.subplots_adjust(left=.045,right=.995,top=.85,bottom=.25,wspace=.2)
curves={key:[sum(int(r['ok']) for r in at(key,b)) for b in range(41)] for key in KEYS}
for ax,key,title in zip(axes,KEYS,TITLES):
    for other in KEYS:
        if other!=key:
            ax.plot(range(41),curves[other],color=GRID,lw=1.1)
    ax.plot(range(41),curves[key],color=TEAL,lw=1.8)
    first=next(b for b in range(41) if curves[key][b])
    ax.plot([first],[curves[key][first]],'o',ms=4.5,color=TEAL,mec='white',mew=1)
    ax.text(first-1.2,curves[key][first]+.3,str(first),ha='right',fontsize=7.5)
    ax.set(xlim=(0,40),ylim=(0,20.6),xticks=[0,20,40],yticks=[0,5,10,15,20])
    ax.set_title(title,fontsize=8,pad=4)
axes[2].set_xlabel('Battery units')
save(fig,SHOTS/'budgets')

# 6. How many labels the search opens with and without the lower bound
fig,ax=plt.subplots(figsize=(WIDE,1.62))
fig.subplots_adjust(left=.155,right=.93,top=.87,bottom=.12)
ax.grid(axis='x'); ax.grid(axis='y',visible=False)
for i,key in enumerate(KEYS):
    zero=sum(r['zeroExpanded'] for r in at(key,40)); bound=sum(r['expanded'] for r in at(key,40))
    ax.barh(i-.19,zero,.34,color='#c3c9cf'); ax.barh(i+.19,bound,.34,color=TEAL)
    ax.text(zero+1800,i-.19,f'{zero:,.0f}',va='center',fontsize=7.5)
    ax.text(bound+1800,i+.19,f'{bound:,.0f}',va='center',fontsize=7.5)
ax.set(ylim=(4.55,-.55),yticks=range(5),yticklabels=TITLES,xlim=(0,180000),xticks=[0,50000,100000,150000],xticklabels=['0','50,000','100,000','150,000'])
ax.tick_params(axis='y',labelcolor=INK)
ax.set_title('Labels opened on 20 maps, without (gray) and with the lower bound (green)',x=0)
save(fig,SHOTS/'effort')
for key in KEYS:
    print(key,'first',next(b for b in range(41) if curves[key][b]),'at 20',curves[key][20],'at 30',curves[key][30],'at 40',curves[key][40])
