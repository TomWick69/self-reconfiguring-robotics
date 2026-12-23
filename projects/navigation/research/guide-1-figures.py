"""Pictures and charts of study guide 1. Name parts to draw only those."""
import sys
from math import cos,sin,pi,tan
from matplotlib.patches import Circle,Rectangle,Wedge
from figstyle import *
from plates import *
out=folder('guide-1')
ORANGE,SOFT,GRAY='#ff5a1f','#fbd9ca','#dfe3e8'
want=set(sys.argv[1:])
def part(name): return not want or name in want
def jpg(image,name,width=1600):
    image.resize((width,round(width*image.height/image.width)),Image.LANCZOS).save(out/(name+'.jpg'),quality=91)
    print('research/figures/guide-1/'+name+'.jpg',flush=True)
def trim(image,margin=20):
    """Cut the white around a picture."""
    from PIL import ImageChops
    box=ImageChops.difference(image,Image.new('RGB',image.size,'white')).point(lambda v:255 if v>14 else 0).getbbox()
    a,b,c,d=box
    return image.crop((max(0,a-margin),max(0,b-margin),min(image.width,c+margin),min(image.height,d+margin)))
def polygon(n,x=0,y=0,r=1,turn=0):
    return [(x+r*cos(turn+2*pi*i/n),y+r*sin(turn+2*pi*i/n)) for i in range(n)]
def plain(ax):
    bare(ax); ax.set_aspect('equal')

# Which regular tiles fit around a point
if part('floor'):
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.95))
    fig.subplots_adjust(left=0,right=1,top=.88,bottom=.17,wspace=.06)
    for ax,(n,count,title,note) in zip(axes,((3,6,'Triangle','6 × 60° = 360°'),(4,4,'Square','4 × 90° = 360°'),
            (6,3,'Hexagon','3 × 120° = 360°'),(5,3,'Pentagon','3 × 108° = 324°'))):
        plain(ax)
        inner=pi*(n-2)/n
        side=1.02 if n<5 else .8 if n==5 else .66
        r=side/(2*sin(pi/n))
        start=pi/2 if n!=4 else 0
        for k in range(count):
            a=start+inner*(k+.5)
            pts=polygon(n,r*cos(a),r*sin(a),r,a+pi)
            outline(ax,pts,SOFT if k else ORANGE,edge='white',lw=1.4)
        if n==5:
            ax.add_patch(Wedge((0,0),.62,(start+inner*3)*180/pi,(start+2*pi)*180/pi,facecolor='#ffffff',edgecolor=INK,lw=.9,ls=(0,(3,2))))
            ax.annotate('gap of 36°',xy=(.16,.52),xytext=(.62,1.12),fontsize=7.5,color=INK,ha='center',arrowprops=dict(arrowstyle='-',color=FAINT,lw=.7))
        ax.add_patch(Circle((0,0),.055,facecolor=INK,zorder=5))
        ax.set_xlim(-1.45,1.45); ax.set_ylim(-1.38,1.38)
        ax.set_title(title,fontsize=8,pad=3,loc='center')
        ax.text(.5,-.03,note,transform=ax.transAxes,ha='center',va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'floor')

# Neighbors of a tile
if part('neighbors'):
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.75))
    fig.subplots_adjust(left=0,right=1,top=.88,bottom=.12,wspace=.08)
    h=3**.5/2
    for ax,kind in zip(axes,('triangle','square','hexagon')):
        plain(ax)
        if kind=='triangle':
            mid=(0,0); r=1/3**.5; own=polygon(3,0,0,r,pi/2)
            near=[polygon(3,2*r/2*cos(a),2*r/2*sin(a),r,-pi/2) for a in (-pi/2,pi/6,5*pi/6)]
            title,note='Triangle','3 neighbors'
            links=[(r*cos(a),r*sin(a)) for a in (-pi/2,pi/6,5*pi/6)]
        elif kind=='square':
            own=[(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]; links=[(1,0),(-1,0),(0,1),(0,-1)]
            near=[[(x+i,y+j) for x,y in own] for i,j in links]; title,note='Square','4 neighbors'
        else:
            r=.58; own=polygon(6,0,0,r,pi/2); links=[(2*r*h*cos(k*pi/3),2*r*h*sin(k*pi/3)) for k in range(6)]
            near=[polygon(6,x,y,r,pi/2) for x,y in links]; title,note='Hexagon','6 neighbors'
        for t in near: outline(ax,t,GRAY,edge='white',lw=1.4)
        outline(ax,own,ORANGE,edge='white',lw=1.4)
        for x,y in links:
            ax.plot([0,x],[0,y],color=INK,lw=.8,zorder=4); ax.add_patch(Circle((x,y),.05,facecolor=INK,zorder=5))
        ax.add_patch(Circle((0,0),.05,facecolor='white',edgecolor=INK,lw=.8,zorder=6))
        ax.set_xlim(-1.7,1.7); ax.set_ylim(-1.55,1.55)
        ax.set_title(title,fontsize=8,pad=3,loc='center')
        ax.text(.5,-.01,note,transform=ax.transAxes,ha='center',va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'neighbors')

# All 22 bodies of eight modules in rows, weak ones marked
def partitions(n,cap=None):
    cap=cap or n
    if not n: yield (); return
    for a in range(min(cap,n),0,-1):
        for rest in partitions(n-a,a): yield (a,)+rest
def weak(rows):
    cells={(x,y) for y,w in enumerate(rows) for x in range(w)}; found=[]
    for c in cells:
        left=cells-{c}; seen={next(iter(left))}; todo=list(seen)
        while todo:
            x,y=todo.pop()
            for q in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
                if q in left and q not in seen: seen.add(q); todo.append(q)
        if len(seen)<len(left): found.append(c)
    return found
if part('bodies'):
    all8=list(partitions(8)); assert len(all8)==22
    assert sum(1 for r in all8 if weak(r))==19
    fig,ax=plt.subplots(figsize=(WIDE,1.72)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0); plain(ax)
    x=y=0; row=0; places=[]
    limit=62
    for rows in all8:
        if x+rows[0]>limit: x=0; y+=deep+1.4; deep=0
        if x==0: deep=0
        places.append((rows,x,y)); deep=max(deep,len(rows)); x+=rows[0]+1.5
    for rows,x0,y0 in places:
        marks=weak(rows)
        for j,w in enumerate(rows):
            for i in range(w):
                ax.add_patch(Rectangle((x0+i+.05,-(y0+j)-.95),.9,.9,facecolor=ORANGE if marks and (i,j) in marks else ('#a9d9cc' if not marks else GRAY),lw=0))
    ax.set_xlim(-.3,limit+.3); ax.set_ylim(-(max(p[2]+len(p[0]) for p in places)+.2),.2)
    save(fig,out/'bodies')

# Growth of the number of bodies
if part('growth'):
    fig,axes=plt.subplots(1,2,figsize=(WIDE,2.05),gridspec_kw={'width_ratios':[1.35,1]})
    fig.subplots_adjust(left=.05,right=.985,top=.86,bottom=.2,wspace=.22)
    count={n:sum(1 for _ in partitions(n)) for n in range(4,17)}
    assert [count[n] for n in (6,8,12,16)]==[11,22,77,231]
    ax=axes[0]; dots(ax,list(count.items()),HUES['hexagon'],ms=4.5)
    for n in (8,12,16): ax.annotate(str(count[n]),(n,count[n]),textcoords='offset points',xytext=(-5,5),ha='right',fontsize=7.5)
    ax.set_title('Bodies made of rows, no row longer than the one above'); ax.set_xlabel('Modules'); ax.set_ylim(0,255); ax.set_xlim(3.5,16.4); ax.set_xticks(range(4,17,2)); ax.set_yticks([0,100,200])
    ax=axes[1]; free={4:19,5:63,6:216,7:760,8:2725}
    dots(ax,list(free.items()),HUES['triangle'],ms=4.5)
    for n in (6,7,8): ax.annotate(f'{free[n]:,}',(n,free[n]),textcoords='offset points',xytext=(-5,5),ha='right',fontsize=7.5)
    ax.set_title('Any connected body'); ax.set_xlabel('Modules'); ax.set_ylim(0,3050); ax.set_xlim(3.8,8.15); ax.set_xticks(range(4,9)); ax.set_yticks([0,1000,2000]); ax.set_yticklabels(['0','1,000','2,000'])
    save(fig,out/'growth')

# Results of the five designs
if part('designs'):
    rows=[('Switchback',148,62),('Saddle',144,87),('Compass',141,48),('Cradle',140,83),('Rigid bar',134,134)]
    got={r['key']:r for r in table('spine-summary')}
    for name,solved,locked in rows:
        r=got['bar' if name=='Rigid bar' else name.lower()]; assert (r['solved'],r['locked'])==(solved,locked),name
    fig,ax=plt.subplots(figsize=(WIDE,1.75)); fig.subplots_adjust(left=.12,right=.93,top=.86,bottom=.17)
    ax.grid(False)
    for i,(name,solved,locked) in enumerate(rows[::-1]):
        ax.barh(i,164,height=.56,color='#eef1f3',lw=0)
        ax.barh(i,solved,height=.56,color='#7cc4b2',lw=0); ax.barh(i,locked,height=.56,color='#1f9277',lw=0)
        if solved!=locked: ax.plot([locked,locked],[i-.29,i+.29],color='white',lw=1.4)
        ax.text(166,i,f'{solved}',va='center',fontsize=7.5)
    ax.set_yticks(range(5)); ax.set_yticklabels([r[0] for r in rows[::-1]],color=INK); ax.set_xlim(0,172); ax.set_xticks([0,41,82,123,164]); ax.set_xlabel('Missions out of 164')
    keys(ax,[('without changing its shape','#1f9277','dot'),('only by changing its shape','#7cc4b2','dot')],loc='lower left',bbox_to_anchor=(-.012,.97),ncols=2)
    save(fig,out/'designs')

# The five solids and their stances
if part('solids'):
    with Stage() as s:
        for base in ('triangle','cube','hexagon','dodecahedron','octahedron'):
            jpg(trim(s.emblem(base,'flat',900)),'solid-'+base,640)
        for base,stance in (('cube','edge'),('hexagon','edge'),('hexagon','upright')):
            jpg(trim(s.emblem(base,stance,900)),f'stance-{base}-{stance}',640)
        s.plan('wall','hexagon','edge',modules=32,lanes=2); jpg(s.plate(.42,width=3200,height=1200,span=27,center=[.3,0,2.45],yaw=-.5,tilt=.33),'swarm')
if part('robots'):
    with Board('Robot Atlas') as b:
        # Halfway through the first change of shape, or up the ledge
        for design,k,middle in (('hinge',0,[4.6,6]),('track',0,[4.6,6]),('hex',0,[4.4,6]),('dock',1,[4.4,6.2]),('cube',2,[6.3,6])):
            r=b.robot(design,'step' if design=='cube' else 'slot',0); assert r['ok']
            if design!='cube': assert r['modes'][k]!=r['modes'][k+1]
            b.show(route=False,envelope=design!='cube')
            jpg(b.plate(k,.5,width=2000,height=1300,wide=10.5,middle=middle,yaw=-.45,tilt=.72),design,1000)
        for design,mode in (('cradle',0),('cradle',1),('compass',0),('compass',4),('saddle',0),('saddle',3),('switchback',0),('switchback',5)):
            jpg(b.portrait(design=design,mode=mode,width=1800,yaw=.59,tilt=.59),f'{design}-{mode}',900)
