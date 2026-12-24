"""3D pictures for the paper on crossing unknown worlds, taken from the offline Explorer page.

python research/explorer-renders.py             every picture
python research/explorer-renders.py hero grow   only these groups
"""
import sys
from figstyle import folder
from explorer_stage import Scout,shrink

out=folder('explorer')

def shoot(s,name,tick,size=(1320,600),**camera):
    shrink(s.plate(tick,width=2*size[0],height=2*size[1],**camera),size).save(out/(name+'.jpg'),quality=91,subsampling=0)
    print(name,flush=True)

def hero(s):
    """On the raft in the middle of a world that is half unknown."""
    s.explore('medley',5)
    shoot(s,'hero',152.4,(2300,800),yaw=-.34,tilt=.6,center=[21.5,10.6],span=39)
def grow(s):
    """One trip at six moments. The map grows with it."""
    s.explore('medley',5)
    for k,t in enumerate((30,64,120,186,232,264),1):
        shoot(s,'grow-%d'%k,t,(1000,470),yaw=-.3,tilt=.82,center=[22.5,11.3],span=50)
def worlds(s):
    """What the worlds are really like, with a robot that has their timetables."""
    for kind,part in [('hammers',.5),('presses',.52),('carousel',.42),('tide',.45),('ferries',.6),('lighthouse',.55),
            ('belts',.52),('crumble',.5),('crevasses',.5),('crowd',.5),('maze',.42),('keeper',.46)]:
        found=s.explore(kind,5,mind='know',plan=False)
        assert found['ok'],kind
        shoot(s,'world-'+kind,round(part*found['ticks'])+.3,(900,430),yaw=-.3,tilt=.8,center=[22.8,11.2],span=46)
def bodies(s):
    """Four places where the shape decides."""
    s.explore('medley',5)
    shoot(s,'body-long',34.4,(1100,620),yaw=-.42,tilt=.62,center=[9.5,12.4],span=20)
    s.explore('crevasses',5)
    # The moment with the most modules over the second gap.
    over=s.do('''()=>{
        const list=library(run.options.n).list, hang=st=>list[st.from.s].cells.filter(([x,y])=>trip.world.ground[st.from.p+x+W*y]===HOLE).length;
        return run.steps.reduce((a,b)=>hang(b)>hang(a)?b:a).t}''')
    shoot(s,'body-bridge',over+.5,(1100,620),yaw=-.42,tilt=.62,center=s.robot(over),span=20)
    s.explore('ferries',5)
    shoot(s,'body-raft',152.5,(1100,620),yaw=-.42,tilt=.62,center=[15,12.5],span=20)
    s.explore('lighthouse',5)
    shoot(s,'body-shade',120.5,(1100,620),yaw=-.42,tilt=.62,center=[16,11.5],span=22)
def lost(s):
    """A lighthouse that no careful robot can pass."""
    found=s.explore('lighthouse',1)
    assert not found['ok']
    shoot(s,'lost',found['ticks'],(1320,600),yaw=-.3,tilt=.8,center=[22.8,11.2],span=46)

def trapped(s):
    """Two robots that have cut off their own way back."""
    for name,kind,seed,n,center,span in (('trapped-hammers','hammers',104,12,[27.5,11.4],25),('trapped-crumble','crumble',113,8,[20.5,11.6],27)):
        found=s.explore(kind,seed,n=n,plan=False)
        assert found['why']=='no way',kind
        shoot(s,name,found['ticks'],(1100,560),yaw=-.36,tilt=.7,center=center,span=span)

groups={f.__name__:f for f in (hero,grow,worlds,bodies,lost,trapped)}
if __name__=='__main__':
    with Scout() as scout:
        for name in sys.argv[1:] or groups:
            groups[name](scout)
