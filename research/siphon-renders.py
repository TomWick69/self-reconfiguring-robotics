"""3D pictures for the paper on the siphon gait, taken from the offline Crossing page.

python research/siphon-renders.py           every picture
python research/siphon-renders.py hero file only these groups
"""
import sys
from PIL import Image
from figstyle import folder
from plates import Stage

out=folder('siphon')

def keep(image,name,size):
    """Pictures are drawn twice as large and shrunk, which smooths their outlines."""
    image.resize(size,Image.LANCZOS).save(out/(name+'.jpg'),quality=91,subsampling=0)
    print(name,flush=True)
def shoot(stage,name,beat,size=(1320,660),**camera):
    """Save one moment. Beats are counted in whole beats of the gait, whatever the clock of the plan."""
    keep(stage.plate(beat=beat*stage.found['phases'],width=2*size[0],height=2*size[1],**camera),name,size)
def middle(stage):
    """The whole beat closest to the middle of the crossing."""
    return round(stage.found['beats']/stage.found['phases']/2)

def hero(s):
    """Two lanes, half a beat apart."""
    s.plan('wall','hexagon','edge',modules=96,lanes=2,siphon=True,delay=.5,height=4)
    shoot(s,'hero',middle(s)+.27,(2300,800),yaw=-.55,tilt=.36,center=[.3,0,2.45],span=27)
def pair(s):
    """The same instant with lanes in step and with one lane half a beat late."""
    beat=None
    for name,options in [('step',{}),('late',dict(siphon=True,delay=.5))]:
        s.plan('wall','hexagon','edge',modules=80,lanes=2,height=4,**options)
        beat=beat or middle(s)+.27
        shoot(s,'pair-'+name,beat,yaw=-.62,tilt=.36,center=[.3,0,2.9],span=19)
def engine(s):
    """Four lanes, each a quarter of a beat behind its neighbor."""
    s.plan('wall','hexagon','edge',modules=160,lanes=4,siphon=True,delay=.25,height=4)
    shoot(s,'engine',middle(s)+.1,(1600,800),yaw=-.8,tilt=.52,center=[.2,0,2.75],span=22)
def low(s):
    """The far floor lies lower, like the outlet of a real siphon."""
    s.plan('wall','hexagon','edge',modules=80,lanes=2,siphon=True,delay=.5,height=3,landing=-6)
    shoot(s,'low',middle(s)+.27,(1800,820),yaw=-.42,tilt=.2,center=[1.6,0,-.45],span=29.5)
def file(s):
    """One lane. The planner holds a climber back until another module falls."""
    s.plan('gap','hexagon','edge',modules=48,siphon=True,gap=5)
    shoot(s,'file-gap',middle(s)+.27,(2300,620),yaw=-.38,tilt=.22,center=[2.4,0,.1],span=27)
    s.plan('wall','dodecahedron','flat',modules=48,siphon=True,height=4)
    shoot(s,'file-wall',middle(s)+.27,yaw=-.62,tilt=.3,center=[.5,0,2.6],span=19)

groups={f.__name__:f for f in (hero,pair,engine,low,file)}
if __name__=='__main__':
    with Stage() as stage:
        for name in sys.argv[1:] or groups:
            groups[name](stage)
