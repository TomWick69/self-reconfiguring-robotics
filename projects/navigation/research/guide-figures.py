"""Pictures of the start guide: a hero strip, a tour of the four pages and a reading map."""
import io
from PIL import Image
from figstyle import *
from matplotlib.patches import FancyBboxPatch
from plates import Board,Stage,ROOT,GL
from playwright.sync_api import sync_playwright

out=folder('guide')
def jpg(image,name,width=1600):
    image=image.resize((width,round(width*image.height/image.width)),Image.LANCZOS)
    image.save(out/(name+'.jpg'),quality=91,optimize=True)
    print(name,image.size,flush=True)
def hero():
    size=dict(width=1500,height=1000)
    with Board() as lab:
        lab.lab('fork',0,weights=[5,4,2,1])
        jpg(lab.plate(26,wide=21,middle=[23,9],yaw=-.4,tilt=.8,**size),'rover',1000)
    with Board('Robot Atlas') as atlas:
        found=atlas.robot('switchback','clutter',112)
        change=next(i for i,(a,b) in enumerate(zip(found['modes'],found['modes'][1:])) if a!=b)
        at=atlas.do('i=>task.g.coords[frames[i].p]',change)
        jpg(atlas.plate(change,.5,wide=10.5,middle=[at[0]+1.9,at[1]-.4,0],yaw=-.5,tilt=.62,**size),'lift',1000)
    with Stage() as stage:
        stage.plan('wall','hexagon','edge',modules=48)
        # A third of a beat after the middle, so that modules are on their way
        beat=int(stage.found['beats']/2)+.35
        jpg(stage.plate(beat=beat,span=18,yaw=-.5,tilt=.27,center=[.4,0,2.5],**size),'swarm',1000)
def shots():
    """The pages as a visitor sees them."""
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=GL)
        page=browser.new_page(color_scheme='light',reduced_motion='reduce',viewport={'width':1280,'height':800},device_scale_factor=2)
        def shoot():
            page.wait_for_timeout(700)
            return Image.open(io.BytesIO(page.screenshot())).convert('RGB')
        page.goto((ROOT/'Morph Lab.html').as_uri()+'#light')
        page.wait_for_function('!planner.busy&&!!run')
        page.evaluate('seek(26)')
        page.click('#panelToggle')
        lab=shoot()
        page.goto((ROOT/'Robot Atlas.html').as_uri()+'#light')
        page.wait_for_function('!planner.busy&&!!r')
        page.evaluate("()=>{$('model').value='switchback';$('budget').value=40;load(F.world('switchback','clutter',112))}")
        page.wait_for_function('!planner.busy&&!!r')
        page.evaluate('show(9)')
        atlas=shoot()
        page.goto((ROOT/'Crossing.html').as_uri()+'#light')
        page.wait_for_function('!planner.busy&&!!run')
        page.evaluate('seek(run.beats*.52)')
        crossing=shoot()
        page.goto((ROOT/'Explorer.html').as_uri()+'#light')
        page.wait_for_function('!planner.busy&&!!run')
        explorer=shoot()
        browser.close()
    # Numbers beside the places that the text explains, in page pixels
    fig,ax=plt.subplots(figsize=(WIDE,WIDE*800/1280))
    fig.subplots_adjust(0,0,1,1)
    ax.imshow(lab.resize((1920,1200),Image.LANCZOS),extent=(0,1280,800,0),interpolation='lanczos')
    bare(ax)
    for n,(x,y) in enumerate([(196,82),(124,115),(56,686),(500,694),(700,764),(1218,46),(1096,48),(1024,524)],1):
        ax.plot([x],[y],'o',ms=12,color=UP,mec='white',mew=1.2)
        ax.text(x,y+.5,str(n),color='white',ha='center',va='center_baseline',fontsize=7.5,fontweight='bold')
    ax.add_patch(plt.Rectangle((1,1),1278,798,fill=False,edgecolor=FAINT,lw=.8))
    fig.savefig(out/'tour.jpg',dpi=260,pil_kwargs=dict(quality=90,optimize=True))
    plt.close(fig)
    for name,image in (('atlas',atlas),('crossing',crossing),('explorer',explorer)):
        framed=Image.new('RGB',(image.width+4,image.height+4),FAINT)
        framed.paste(image,(2,2))
        jpg(framed,name,1300)
def reading():
    """Which guide explains which paper."""
    fig,ax=plt.subplots(figsize=(WIDE,3.26))
    fig.subplots_adjust(0,0,1,1)
    ax.set_xlim(0,100)
    ax.set_ylim(0,49.75)
    bare(ax)
    def box(x,y,w,h,text,note='',face='#e9f3f0',edge='#7cc4b2'):
        ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle='round,pad=0,rounding_size=.9',facecolor=face,edgecolor=edge,lw=.8))
        ax.text(x+1.4,y+h-1.75,text,fontsize=7.6,fontweight='bold',va='center')
        if note:
            ax.text(x+1.4,y+h-4.2,note,fontsize=6.7,color=MUTED,va='center')
    ax.text(.3,48.35,'Start',fontsize=8,color=MUTED,va='center')
    ax.text(26.3,48.35,'Study guides',fontsize=8,color=MUTED,va='center')
    ax.text(68.3,48.35,'Research papers',fontsize=8,color=MUTED,va='center')
    box(.3,18,17,6,'guide','this file',face='#fbf1e6',edge='#e3b98f')
    guides=[('guide-1-modules','shapes, joints, designs'),('guide-2-motion','driving, rebuilding, rolling'),
        ('guide-3-planning','routes, battery, sensors'),('guide-4-energy','forces, balance, siphon'),('guide-5-evidence','tests, graphs, proofs'),
        ('guide-6-unknown','no map, and things that move')]
    papers=[('robot-families','five kinds of robots'),('spines','four designs from five modules'),('paper','route and shape in one search'),
        ('crossing','shapes against obstacles'),('siphon','sinking modules lift others'),('explorer','unknown worlds that move')]
    level=lambda i:40.35-7.75*i
    links={0:[0,1,3],1:[3,1],2:[2],3:[4,1],4:[0,1,2,3,4,5],5:[5]}
    for g,to in links.items():
        ax.plot([17.3,26.3],[21,level(g)+3],color=FAINT,lw=.9,zorder=0)
        for p in to:
            ax.plot([57.3,68.3],[level(g)+3,level(p)+3],color=GRID if g==4 else FAINT,lw=.7 if g==4 else .9,zorder=-1 if g==4 else 0)
    for i,(name,note) in enumerate(guides):
        box(26.3,level(i),31,6,name,note)
    for i,(name,note) in enumerate(papers):
        box(68.3,level(i),31.4,6,name,note,face='#f3f5f7',edge=FAINT)
    save(fig,out/'reading')
if __name__=='__main__':
    import sys
    for part in sys.argv[1:] or ('hero','shots','reading'):
        globals()[part]()
