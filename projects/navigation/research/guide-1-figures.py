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

FACE,EDGE,POINT='#7cc4b2','#e3bf5a','#d9dfe3'
def dot(ax,x,y,r=.05,color=INK,**more): ax.add_patch(Circle((x,y),r,facecolor=color,edgecolor='none',**(dict(zorder=6)|more)))
def tiles(ax,cells,color,**more):
    for x,y in cells: ax.add_patch(Rectangle((x+.05,-y-.95),.9,.9,facecolor=color,**(dict(lw=0)|more)))

# A module cut open
if part('inside'):
    from matplotlib.patches import FancyBboxPatch
    fig,ax=plt.subplots(figsize=(WIDE,2.55)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0); plain(ax)
    ax.set_xlim(-6.35,6.35); ax.set_ylim(-2.2,2.3)
    box=lambda x,y,w,h,c,**k: ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle='round,pad=0,rounding_size=.12',facecolor=c,**(dict(edgecolor=INK,lw=.9)|k)))
    box(-1.75,-1.45,3.5,3.3,'#fff3ec',lw=1.6)
    for x in (-1.2,.45): ax.add_patch(Rectangle((x,-1.95),.75,.62,facecolor='#3b4a53',edgecolor=INK,lw=.9,zorder=0))
    box(-1.3,-1.15,1.15,.75,ORANGE); box(.15,-1.15,1.15,.75,ORANGE)
    box(-1.3,-.15,1.55,.95,'#cfe0fd'); box(.45,-.15,.85,.95,'#a9d9cc')
    ax.add_patch(Circle((0,1.32),.24,facecolor='#ffffff',edgecolor=INK,lw=.9)); dot(ax,0,1.32,.1)
    for x,y,w,h in ((-1.95,-.45,.24,1.2),(1.71,-.45,.24,1.2),(-.6,1.78,1.2,.22)): ax.add_patch(Rectangle((x,y),w,h,facecolor='#8a949c',edgecolor=INK,lw=.9,zorder=4))
    def label(text,at,to,side):
        ax.annotate(text,xy=at,xytext=to,ha='right' if side<0 else 'left',va='center',fontsize=7.8,linespacing=1.25,arrowprops=dict(arrowstyle='-',color=FAINT,lw=.8,shrinkA=3,shrinkB=0),zorder=9)
    label('Battery\nenergy for everything',(-1.1,.35),(-2.7,1.55),-1)
    label('Latch, one on every side\nholds a neighbor or lets it go',(-1.95,.0),(-2.7,.05),-1)
    label('Motors and wheels\ndrive the robot over the floor',(-1.1,-.85),(-2.7,-1.35),-1)
    label('Sensor\nsees walls and gaps',(.2,1.35),(2.7,1.6),1)
    label('Computer\nknows who moves when',(1.2,.4),(2.7,.4),1)
    label('Motor for the turn\nmoves the module around a neighbor',(1.2,-.8),(2.7,-.95),1)
    save(fig,out/'inside')

# The corners of a tile, counted in triangles
if part('corners'):
    fig,axes=plt.subplots(1,5,figsize=(WIDE,1.62)); fig.subplots_adjust(left=0,right=1,top=.86,bottom=.24,wspace=.08)
    for ax,(n,name) in zip(axes,((3,'Triangle'),(4,'Square'),(5,'Pentagon'),(6,'Hexagon'),(8,'Octagon'))):
        plain(ax); pts=polygon(n,0,0,1,pi/2 if n!=4 and n!=8 else pi/n)
        for k in range(1,n-1): outline(ax,[pts[0],pts[k],pts[k+1]],(ORANGE,SOFT)[k%2==0] if n>3 else SOFT,edge='white',lw=1.4,alpha=.5 if k%2 else 1)
        outline(ax,pts,'none',edge=INK,lw=1)
        dot(ax,*pts[0],.07)
        ax.set_xlim(-1.15,1.15); ax.set_ylim(-1.15,1.15); ax.set_title(name,fontsize=8,pad=2,loc='center')
        c=(n-2)*180/n
        ax.text(.5,-.02,f'{n-2} triangle{"s" if n>3 else ""}\neach corner {c:g}°',transform=ax.transAxes,ha='center',va='top',fontsize=7.5,color=MUTED,linespacing=1.25)
    save(fig,out/'corners')
if part('pairs'):
    fig,(ax,bx)=plt.subplots(1,2,figsize=(WIDE,2.3),gridspec_kw={'width_ratios':[1.25,1]}); fig.subplots_adjust(left=.075,right=.985,top=.88,bottom=.17,wspace=.12)
    xs=[2.3+.01*i for i in range(620)]; ax.plot(xs,[2+4/(x-2) for x in xs],color=HUES['hexagon'],lw=1.5)
    for n in range(3,9):
        for k in range(3,9): ax.plot(n,k,'o',ms=3,color='#ccd5d6',zorder=1)
    for n,k,t,off in ((3,6,'six triangles',(8,3)),(4,4,'four squares',(8,3)),(6,3,'three hexagons',(4,8))):
        ax.plot(n,k,'o',ms=8,color=ORANGE,mec='white',mew=1.2,zorder=5); ax.annotate(t,(n,k),textcoords='offset points',xytext=off,fontsize=7.5)
    ax.set_xlim(2.6,8.4); ax.set_ylim(2.5,8.5); ax.set_xticks(range(3,9)); ax.set_yticks(range(3,9)); ax.set_xlabel('Sides n of the tile'); ax.set_title('Tiles k that meet at a point'); ax.grid(False)
    plain(bx); r=1/(2*sin(pi/8)); w=2*r*cos(pi/8)
    for i in range(4):
        for j in range(3):
            outline(bx,polygon(8,i*w,j*w,r,pi/8),SOFT if (i,j)!=(1,1) else ORANGE,edge='white',lw=1.4)
            if i<3 and j<2: outline(bx,polygon(4,(i+.5)*w,(j+.5)*w,2**-.5,0),'#8fb8ad',edge='white',lw=1.4)
    dot(bx,w+.5,w+w/2,.1)
    bx.set_xlim(-w*.45,3.45*w); bx.set_ylim(-w*.3,2.3*w); bx.set_title('Two kinds of tiles',loc='left')
    save(fig,out/'pairs')

# Neighbors, counted layer by layer
if part('layers'):
    fig,axes=plt.subplots(2,3,figsize=(WIDE,3.3)); fig.subplots_adjust(left=.13,right=1,top=.93,bottom=.09,wspace=.02,hspace=.16)
    h=3**.5/2
    def shapes(kind):
        if kind=='cube': return [([(-.5+i,-.5+j),(.5+i,-.5+j),(.5+i,.5+j),(-.5+i,.5+j)],abs(i)+abs(j)) for i in (-1,0,1) for j in (-1,0,1)]
        if kind=='hexagon': return [(polygon(6,0,0,1/3**.5,pi/2),0)]+[(polygon(6,cos(k*pi/3),sin(k*pi/3),1/3**.5,pi/2),1) for k in range(6)]
        own=[(0,0),(1,0),(.5,h)]; found=[]
        for j in range(-1,2):
            for i in range(-3,4):
                a=(i+j*.5,j*h); up=[a,(a[0]+1,a[1]),(a[0]+.5,a[1]+h)]; low=[(a[0]+1,a[1]),(a[0]+1.5,a[1]+h),(a[0]+.5,a[1]+h)]
                for t in (up,low):
                    same=sum(1 for p in t if any(abs(p[0]-q[0])+abs(p[1]-q[1])<1e-6 for q in own))
                    if same: found.append((t,3-same if same<3 else 0))
        return found
    for col,(kind,title,notes) in enumerate((('triangle','Triangular prism',('3 by a face, 9 by an edge','1 by a face, 3 by an edge, 9 by a corner')),('cube','Cube',('4 by a face, 4 by an edge','1 by a face, 4 by an edge, 4 by a corner')),('hexagon','Hexagonal prism',('6 by a face','1 by a face, 6 by an edge')))):
        for row in (0,1):
            ax=axes[row,col]; plain(ax)
            for pts,d in shapes(kind):
                color=ORANGE if row==0 and d==0 else (FACE,EDGE,POINT)[d-1+row]
                outline(ax,pts,color,edge='white',lw=1.4)
            if kind=='triangle': ax.set_xlim(-1.35,2.35); ax.set_ylim(-1.05,1.95)
            else: ax.set_xlim(-1.85,1.85); ax.set_ylim(-1.62,1.62)
            if row==0: ax.set_title(title,fontsize=8,pad=2,loc='center')
            ax.text(.5,-.0,notes[row],transform=ax.transAxes,ha='center',va='top',fontsize=7.3,color=MUTED)
    fig.text(0,.73,'In its own\nlayer',fontsize=8,color=INK,va='center'); fig.text(0,.3,'In the layer\nabove',fontsize=8,color=INK,va='center')
    keys(fig,[('full face',FACE,'dot'),('edge',EDGE,'dot'),('corner',POINT,'dot')],loc='lower left',bbox_to_anchor=(-.012,.0),ncols=1)
    save(fig,out/'layers')
# How many solids meet at an edge
if part('around'):
    fig,axes=plt.subplots(1,4,figsize=(WIDE,1.85)); fig.subplots_adjust(left=0,right=1,top=.79,bottom=.16,wspace=.05)
    for ax,(title,angles,note) in zip(axes,(('Triangular prism',[60]*6,'turn by 60° or more'),('Cube',[90]*4,'turn by 90°'),('Hexagonal prism,\nrhombic dodecahedron',[120]*3,'turn by 120°'),('Truncated octahedron',[109.47,125.26,125.27],'no turn fits'))):
        plain(ax); at=90.
        assert abs(sum(angles)-360)<.01
        for i,a in enumerate(angles):
            ax.add_patch(Wedge((0,0),1,at,at+a,facecolor=ORANGE if i==0 else SOFT if len(set(angles))==1 else '#e4e7eb',edgecolor='white',lw=1.6))
            m=(at+a/2)*pi/180; ax.text(.62*cos(m),.62*sin(m),f'{a:.0f}°' if a==int(a) else f'{a:.1f}°',ha='center',va='center',fontsize=7.3,color='white' if i==0 else INK); at+=a
        dot(ax,0,0,.055); ax.set_xlim(-1.12,1.12); ax.set_ylim(-1.08,1.08); ax.set_title(title,fontsize=8,pad=3,loc='center')
        ax.text(.5,-.02,note,transform=ax.transAxes,ha='center',va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'around')

# All 23 stances
if part('stances'):
    rows=table('crossings',study='stances'); done=defaultdict(int); dips={}
    for r in rows: done[r['shape'],r['stance'],r['course']]+=int(r['ok']); dips[r['shape'],r['stance']]=r['dip']
    names=ask("const L=require('./src/lattice.js');console.log(JSON.stringify(Object.entries(L.stances).flatMap(([b,s])=>Object.entries(s).map(([k,v])=>[b,k,v[0]]))))")
    assert len(names)==23
    def verdict(k):
        if not any(done[k+(c,)] for c in ('open','wall')): return 'cannot walk',FAINT
        if done[k+('wall',)]==3: return 'climbs a wall','#1f9277'
        assert done[k+('wall',)]==0
        return ('stays level','#a8326f') if dips[k]>0 else ('climbs steps only','#b98a00')
    from collections import Counter
    print(Counter(verdict((b,s))[0] for b,s,_ in names))
    fig,axes=plt.subplots(5,6,figsize=(WIDE,7.1)); fig.subplots_adjust(left=0,right=1,top=.978,bottom=.085,wspace=.04,hspace=.42)
    for ax in axes.flat: bare(ax)
    flat=[]
    for base in ('triangle','cube','hexagon','dodecahedron','octahedron'): flat.append([n for n in names if n[0]==base])
    slots=[(0,i) for i in range(4)]+[(1,i) for i in range(6)]+[(2,i) for i in range(4)]+[(3,i) for i in range(6)]+[(4,i) for i in range(2)]+[(4,3)]
    order=flat[0]+flat[1]+flat[2]+flat[3]+flat[4]; assert len(order)==len(slots)
    with Stage() as s:
        for (r,c),(b,k,title) in zip(slots,order):
            ax=axes[r,c]; im=s.emblem(b,k,520); ax.imshow(im,interpolation='lanczos'); word,color=verdict((b,k))
            ax.text(.5,-.02,title.replace(', ',',\n') if len(title)>17 else title,transform=ax.transAxes,ha='center',va='top',fontsize=7.4,color=INK,linespacing=1.1)
            ax.plot(.07,.13,'o',ms=6,color=color,transform=ax.transAxes)
    for r,b in ((0,'triangle'),(1,'cube'),(2,'hexagon'),(3,'dodecahedron')): axes[r,0].set_title(NAMES[b],fontsize=8.5,pad=1)
    axes[4,3].set_title(NAMES['octahedron'],fontsize=8.5,pad=-3)
    keys(fig,[('climbs a wall','#1f9277','dot'),('climbs steps, but not the wall','#b98a00','dot'),('stays on its level','#a8326f','dot'),('cannot walk at all',FAINT,'dot')],loc='lower left',bbox_to_anchor=(-.01,-.008),ncols=4)
    save(fig,out/'stances')

# The rule that counts bodies
if part('split'):
    fig,axes=plt.subplots(1,2,figsize=(WIDE,1.72)); fig.subplots_adjust(left=0,right=1,top=.86,bottom=.02,wspace=.06)
    short=[r for r in partitions(6,3) if r[0]<3]; full=[r for r in partitions(6,3) if r[0]==3]; assert (len(short),len(full))==(4,3)
    for ax,rows,title in zip(axes,(short,full),('Longest row shorter than 3: four bodies','Longest row exactly 3: three bodies')):
        plain(ax); x=0
        for b in rows:
            for y,w in enumerate(b): tiles(ax,[(x+i,y) for i in range(w)],ORANGE if y==0 and rows is full else GRAY if rows is short else SOFT)
            x+=b[0]+1.2
        ax.set_xlim(-.1,12.6); ax.set_ylim(-6.1,.1); ax.set_title(title)
    save(fig,out/'split')

# Which bodies are firm
if part('firm'):
    fig,axes=plt.subplots(1,3,figsize=(WIDE,1.75)); fig.subplots_adjust(left=0,right=1,top=.86,bottom=.13,wspace=.05)
    for ax,b,title,note in zip(axes,((4,4,2,2),(5,3,2,2),(4,4,3,1)),('Firm','First row too long','First column too long'),('rows 1 and 2 equal, columns 1 and 2 equal','the last module hangs on one neighbor','the last module hangs on one neighbor')):
        plain(ax); marks=weak(b)
        for y,w in enumerate(b): tiles(ax,[(i,y) for i in range(w)],'#a9d9cc' if not marks else GRAY)
        tiles(ax,marks,ORANGE)
        if not marks:
            for x,y in ((0,0),(2,0),(0,2)): ax.add_patch(Rectangle((x+.12,-y-1.88),1.76,1.76,facecolor='none',edgecolor=INK,lw=1.2))
        else: dot(ax,(b[0]-.5) if b[0]>b[1] else .5,-.5 if b[0]>b[1] else -len(b)+.5,.13)
        ax.set_xlim(-.6,6.4); ax.set_ylim(-4.15,.1); ax.set_title(title); ax.text(0,-.02,note,transform=ax.transAxes,va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'firm')

# All bodies of four modules
if part('tetro'):
    seen={((0,0),)}
    for _ in range(3):
        grown=set()
        for b in seen:
            for x,y in b:
                for q in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
                    if q not in b:
                        c=[*b,q]; mx=min(p[0] for p in c); my=min(p[1] for p in c); grown.add(tuple(sorted((a-mx,d-my) for a,d in c)))
        seen=grown
    assert len(seen)==19
    fig,ax=plt.subplots(figsize=(WIDE,1.62)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0); plain(ax)
    rowed={tuple(sorted((i,j) for j,w in enumerate(b) for i in range(w))) for b in partitions(4)}
    order=sorted(seen,key=lambda b:(b not in rowed,max(p[1] for p in b),b)); x=0; y=0
    for i,b in enumerate(order):
        w=max(p[0] for p in b)+1
        if i==10: x=0; y=5
        tiles(ax,[(x+a,y+d) for a,d in b],ORANGE if b in rowed else '#c3cdd3'); x+=w+1.35
    ax.set_xlim(-.1,36); ax.set_ylim(-9.2,.1); save(fig,out/'tetro')

# The bodies of six modules as a map
if part('map'):
    data=ask("const l=require('./src/engine.js').catalog(6);console.log(JSON.stringify({s:l.shapes.map(s=>s.rows),e:l.shapes.flatMap(a=>a.edges.filter(t=>!t.alternate&&t.to>a.id).map(t=>[a.id,t.to,(t.steps*12+t.attach*8+t.detach*6)/100]))}))")
    assert len(data['s'])==11 and len(data['e'])==17
    at={(6,):(0,0),(5,1):(2.1,0),(4,2):(4.2,.9),(4,1,1):(4.2,-.9),(3,3):(6.2,1.75),(3,2,1):(6.6,0),(3,1,1,1):(9,-.9),(2,2,2):(8.7,1.75),(2,2,1,1):(10.3,.6),(2,1,1,1,1):(11.8,-.6),(1,)*6:(13.4,-.6)}
    fig,ax=plt.subplots(figsize=(WIDE,1.85)); fig.subplots_adjust(left=0,right=1,top=1,bottom=0); plain(ax)
    for a,b,e in data['e']:
        p,q=at[tuple(data['s'][a])],at[tuple(data['s'][b])]; ax.plot([p[0],q[0]],[p[1],q[1]],color=FAINT,lw=1.1,zorder=1)
    way=[(3,3),(4,2),(5,1),(6,)]
    ax.plot(*zip(*[at[w] for w in way]),color=ORANGE,lw=2,zorder=2)
    for b,(x,y) in at.items():
        s=.21; w,h=b[0]*s,len(b)*s; ax.add_patch(Circle((x,y),.74,facecolor='white',edgecolor=FAINT,lw=.8,zorder=3))
        for j,k in enumerate(b):
            for i in range(k): ax.add_patch(Rectangle((x-w/2+i*s+.012,y+h/2-(j+1)*s+.012),s-.024,s-.024,facecolor=ORANGE if b in way else '#9aa7af',lw=0,zorder=4))
    ax.set_xlim(-.85,14.25); ax.set_ylim(-1.72,2.55); save(fig,out/'map')

# Space that a change needs
if part('swing'):
    data=ask("const F=require('./src/families.js');const f=(k,i,j)=>{const m=F.model(k).modes,a=m[i].actions.find(a=>a.to===j);return {body:m[i].body,to:m[j].body,sweep:a.sweep}};console.log(JSON.stringify([f('hinge',0,1),f('track',0,1),f('hex',0,1),f('cube',0,5)]))")
    fig,axes=plt.subplots(1,3,figsize=(WIDE,2.05),gridspec_kw={'width_ratios':[1.25,1,1.25]}); fig.subplots_adjust(left=0,right=1,top=.88,bottom=.1,wspace=.06)
    ax=axes[0]; plain(ax); d=data[0]; put=lambda ax,c,color,**k: ax.add_patch(Rectangle((c[0]-.47,c[1]-.47),.94,.94,**(dict(facecolor=color,lw=0)|k)))
    cells={tuple(c[:2]) for c in d['sweep']}; assert len(cells)==7
    for c in cells: put(ax,c,'#fbe3b5')
    for c in d['body']: put(ax,c,ORANGE if c!=[0,1,0] else '#e8a020')
    ax.add_patch(Circle((-.5,.5),2**.5,facecolor='none',edgecolor=INK,lw=1,ls=(0,(4,2)),zorder=7)); dot(ax,-.5,.5,.08)
    ax.plot([-.5,.5],[.5,1.5],color=INK,lw=1,zorder=8); ax.text(-.12,1.22,'√2',fontsize=8,ha='right',zorder=9)
    ax.set_xlim(-2.6,2.1); ax.set_ylim(2.6,-1.05); ax.set_title('Hinge: 7 cells')
    ax=axes[1]; plain(ax); d=data[1]; cells={tuple(c[:2]) for c in d['sweep']}; assert len(cells)==14
    for c in cells: put(ax,c,'#fbe3b5')
    for c in d['body']: put(ax,c,ORANGE if c==[0,0,0] else '#e8a020')
    ax.set_xlim(-2.75,2.75); ax.set_ylim(2.75,-2.75); ax.set_title('Folding tracks: 14 cells')
    ax=axes[2]; plain(ax); d=data[2]; cells={tuple(c[:2]) for c in d['sweep']}; assert len(cells)==19
    hexa=lambda q,r:(q+r/2,-r*3**.5/2)
    for q,r in cells: outline(ax,polygon(6,*hexa(q,r),.55,pi/2),'#fbe3b5',edge='white',lw=1.2)
    for c in d['body']: outline(ax,polygon(6,*hexa(*c[:2]),.55,pi/2),ORANGE if c!=d['body'][2] else '#e8a020',edge='white',lw=1.2)
    ax.set_xlim(-2.9,2.9); ax.set_ylim(-2.45,2.45); ax.set_title('Hexagonal pods: 19 cells'); save(fig,out/'swing')

# Maps of the poses
if part('poses'):
    fig,axes=plt.subplots(1,5,figsize=(WIDE,1.72),gridspec_kw={'width_ratios':[1,1.3,1.5,.8,1.2]}); fig.subplots_adjust(left=0,right=1,top=.84,bottom=.13,wspace=.05)
    ring=lambda n,r,turn=pi/2:[(r*cos(turn+2*pi*i/n),r*sin(turn+2*pi*i/n)) for i in range(n)]
    data=ask("const F=require('./src/families.js');console.log(JSON.stringify(Object.fromEntries(['hinge','track','hex','dock','cube'].map(k=>[k,F.model(k).modes.map(m=>m.actions.map(a=>a.to))]))))")
    spots={'hinge':[(-.6,.6),(.6,.6),(-.6,-.6),(.6,-.6)],'track':[p for a,b in zip(ring(4,1.05),ring(4,.5)) for p in (a,b)],'hex':[p for a,b,c in zip(ring(6,.38),ring(6,.75),ring(6,1.12)) for p in (a,b,c)],'dock':[(0,.5),(0,-.5)],'cube':ring(6,.95)}
    colors={'hinge':[ORANGE,'#e8a020','#e8a020','#0b9a78'],'track':[ORANGE,'#0b9a78']*4,'hex':[ORANGE,'#e8a020','#0b9a78']*6,'dock':[ORANGE,'#0b9a78'],'cube':[ORANGE]+['#9aa7af']*5}
    for ax,(k,title,note) in zip(axes,(('hinge','Hinges','4 poses'),('track','Tracks','8 poses'),('hex','Hexagons','18 poses'),('dock','Docking','2 poses'),('cube','Cubes','6 poses'))):
        plain(ax)
        for i,to in enumerate(data[k]):
            for j in to: ax.plot(*zip(spots[k][i],spots[k][j]),color=FAINT,lw=1,zorder=1)
        for (x,y),c in zip(spots[k],colors[k]): dot(ax,x,y,.115,c)
        ax.set_xlim(-1.35,1.35); ax.set_ylim(-1.3,1.3); ax.set_title(title,fontsize=8,loc='center',pad=1); ax.text(.5,-.0,note,transform=ax.transAxes,ha='center',va='top',fontsize=7.5,color=MUTED)
    save(fig,out/'poses')

# Places for a pod, and the poses of the four designs
if part('sockets'):
    fig,axes=plt.subplots(1,5,figsize=(WIDE,1.9),gridspec_kw={'width_ratios':[1.75,.7,1,.8,1.05]}); fig.subplots_adjust(left=0,right=1,top=.86,bottom=.12,wspace=.08)
    ax=axes[0]; plain(ax)
    def cell(x,y,color,text='',**k):
        ax.add_patch(Rectangle((x-.46,y-.46),.92,.92,facecolor=color,**(dict(lw=0)|k))); ax.text(x,y,text,ha='center',va='center',fontsize=7.2,color='white' if color in (ORANGE,'#5a3fd0') else INK)
    for x in (-1,0,1): cell(x,0,ORANGE)
    cell(2,0,'#cfe9e2','end'); cell(0,-1,'#cfe9e2','middle'); cell(1,-1,'#cfe9e2','beside'); ax.add_patch(Circle((1,0),.36,facecolor='#5a3fd0',lw=0)); ax.text(1,0,'top',ha='center',va='center',fontsize=7.2,color='white')
    ax.set_xlim(-1.6,2.6); ax.set_ylim(-1.75,.75); ax.set_title('Places for the right pod',fontsize=8)
    data=ask("const F=require('./src/families.js');console.log(JSON.stringify(Object.fromEntries(['cradle','compass','saddle','switchback'].map(k=>[k,F.model(k).modes.map(m=>m.actions.map(a=>a.to))]))))")
    for ax,k in zip(axes[1:],('cradle','compass','saddle','switchback')):
        plain(ax); m=data[k]; n=round(len(m)**.5) if k!='cradle' else 0
        spots=[(0,.45),(0,-.45)] if k=='cradle' else [((j-(n-1)/2)*.72,((n-1)/2-i)*.72) for i in range(n) for j in range(n)]
        if k=='switchback': spots=[(x+(.16 if i//3==1 else 0),y+(.16 if i%3==1 else 0)) for i,(x,y) in enumerate(spots)]
        for i,to in enumerate(m):
            for j in to: ax.plot(*zip(spots[i],spots[j]),color=FAINT,lw=1,zorder=1)
        for i,(x,y) in enumerate(spots): dot(ax,x,y,.1,ORANGE if i==0 else '#9aa7af')
        arcs=sum(map(len,m)); ax.set_xlim(-1.05,1.05); ax.set_ylim(-1.05,1.05); ax.set_title(k.capitalize(),fontsize=8,loc='center',pad=1); ax.text(.5,-.0,f'{len(m)} poses, {arcs} moves',transform=ax.transAxes,ha='center',va='top',fontsize=7.3,color=MUTED)
        assert (len(m),arcs)=={'cradle':(2,2),'compass':(9,24),'saddle':(4,8),'switchback':(9,36)}[k]
    save(fig,out/'sockets')

# Small batteries, and kinds of maps
LOOK=(('switchback','Switchback','#a8326f'),('saddle','Saddle','#5a3fd0'),('compass','Compass','#2f7bf6'),('cradle','Cradle','#0b9a78'),('bar','Rigid bar',INK))
if part('battery'):
    rows=table('spine-study'); fig,ax=plt.subplots(figsize=(WIDE,2.35)); fig.subplots_adjust(left=.045,right=.99,top=.9,bottom=.17)
    for k,name,c in LOOK:
        count=[sum(1 for r in rows if r['key']==k and r['budget']==b and r['J'] is not None) for b in range(41)]
        ax.plot(range(41),count,color=c,lw=2.2 if k=='bar' else 1.4,ls='-')
        if k=='bar': assert (count[12],count[16])==(38,110)
    ax.set_xlim(8,40); ax.set_ylim(0,155); ax.set_yticks([0,50,100,150]); ax.set_xlabel('Energy in the battery'); ax.set_title('Solved maps, of 164')
    keys(ax,[(n,c,'-') for _,n,c in LOOK],loc='upper left',bbox_to_anchor=(-.01,1.0)); save(fig,out/'battery')
if part('where'):
    rows=[r for r in table('spine-study') if r['budget']==40]
    kinds=(('slot','Narrow slot'),('fork','Slot with a way around'),('elbow','Two slots, short landing'),('canopy','Low roof'),('weave','Two gates'),('pockets','Bend under a roof'),('warehouse','Storage aisles'),('clutter','Scattered blocks'))
    fig,ax=plt.subplots(figsize=(WIDE,2.35)); fig.subplots_adjust(left=.235,right=.995,top=.9,bottom=.02); bare(ax); ax.set_xlim(-.5,4.5); ax.set_ylim(7.5,-.5)
    for y,(kind,name) in enumerate(kinds):
        ax.text(-.56,y,name,ha='right',va='center',fontsize=8)
        for x,(k,_,_) in enumerate(LOOK):
            own=[r for r in rows if r['kind']==kind and r['key']==k]; n=sum(1 for r in own if r['J'] is not None); share=n/len(own)
            ax.add_patch(Rectangle((x-.47,y-.43),.94,.86,facecolor=AMOUNT(.12+.8*share) if n else '#f1f3f4',lw=0))
            ax.text(x,y,f'{n} of {len(own)}',ha='center',va='center',fontsize=7.6,color='white' if share>.6 else INK)
    for x,(_,n,_) in enumerate(LOOK): ax.text(x,-.62,n,ha='center',va='bottom',fontsize=8,fontweight='bold')
    save(fig,out/'where')
