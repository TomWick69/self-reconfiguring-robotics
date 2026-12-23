"""3D pictures for the paper on module shape, taken from the offline Crossing page.

python research/crossing-renders.py             every picture
python research/crossing-renders.py over around only these groups
"""
import sys
from PIL import Image
from figstyle import folder
from plates import Stage

out=folder('crossing')

def keep(image,name,size):
    """Pictures are drawn twice as large and shrunk, which smooths their outlines."""
    image.resize(size,Image.LANCZOS).save(out/(name+'.jpg'),quality=91,subsampling=0)
    print(name,flush=True)
def shoot(stage,name,part,size=(1320,660),nudge=.36,**camera):
    """Save one moment. A little past a whole beat, so that the movers are caught in the air."""
    beat=round(part*stage.found['beats'])+nudge
    keep(stage.plate(beat=beat,width=2*size[0],height=2*size[1],**camera),name,size)

def hero(s):
    s.plan('wall','hexagon','edge',modules=96,lanes=4,height=4)
    shoot(s,'hero',.5,(2300,800),yaw=-.5,tilt=.33,center=[.3,0,2.45],span=27)
def solids(s):
    for shape in ('triangle','cube','hexagon','dodecahedron','octahedron'):
        keep(s.emblem(shape,size=1040),'solid-'+shape,(520,520))
def moments(s):
    """One crossing at four moments."""
    s.plan('wall','cube','edge',modules=40,height=4)
    for k,part in enumerate((.17,.38,.62,.86),1):
        shoot(s,'moment-%d'%k,part,yaw=-.42,tilt=.26,center=[.5,0,3.1],span=20.5)
def over(s):
    """The same wall, six ways."""
    for shape,stance,part in [('triangle','edge',.5),('cube','edge',.5),('cube','edge-along',.5),('hexagon','edge',.5),('dodecahedron','flat',.5),('dodecahedron','blunt-turned',.5)]:
        s.plan('wall',shape,stance,modules=48,height=4)
        shoot(s,'over-%s-%s'%(shape,stance),part,yaw=-.62,tilt=.28,center=[.5,0,3.2],span=17.5)
def around(s):
    for shape,stance,part in [('triangle','upright',.5),('cube','flat',.5),('hexagon','upright',.5),('dodecahedron','blunt-turned',.5)]:
        s.plan('around',shape,stance,modules=48,width=6)
        shoot(s,'around-%s-%s'%(shape,stance),part,yaw=-.42,tilt=.78,center=[.5,-2.1,.5],span=18.5)
def through(s):
    s.plan('window','dodecahedron','blunt-turned',modules=36,opening=3.5)
    shoot(s,'window-in',.42,yaw=-.78,tilt=.24,center=[.5,0,2.7],span=17)
    shoot(s,'window-out',.6,yaw=.86,tilt=.26,center=[.5,0,2.7],span=17)
    s.plan('under','cube','flat',modules=36,opening=1.25)
    shoot(s,'under-cube',.5,yaw=-.62,tilt=.24,center=[.5,0,1.7],span=16)
    s.plan('under','hexagon','upright',modules=36,opening=.75)
    shoot(s,'under-hexagon',.5,yaw=-.62,tilt=.24,center=[.5,0,1.7],span=16)
def levels(s):
    for kind,shape,stance,part,center,options in [('gap','hexagon','edge',.52,[2.5,0,-.4],dict(gap=6)),('ledge','cube','edge',.5,[0,0,3.1],dict(height=4)),
            ('drop','triangle','edge',.5,[.5,0,-.9],dict(height=4)),('stairs','dodecahedron','flat',.5,[3,0,2.7],dict(height=4))]:
        s.plan(kind,shape,stance,modules=40,**options)
        shoot(s,kind,part,yaw=-.5,tilt=.3,center=center,span=18.5)

groups={f.__name__:f for f in (hero,solids,moments,over,around,through,levels)}
if __name__=='__main__':
    with Stage() as stage:
        for name in sys.argv[1:] or groups:
            groups[name](stage)
