"""3D pictures for the paper on five kinds of robots, taken from the atlas page.

Run it from the project root before research/family-figures.py. The pictures are
drawn twice as large and shrunk, so that thin edges stay smooth.
"""
from PIL import Image
from plates import Board,ROOT

DEST=ROOT/'research/figures/families'
DEST.mkdir(parents=True,exist_ok=True)
KEYS=['hinge','track','hex','dock','cube']
def keep(image,name):
    image.resize((image.width//2,image.height//2),Image.LANCZOS).save(DEST/(name+'.jpg'),quality=91)
    print('research/figures/families/'+name+'.jpg',flush=True)
FIND="""()=>frames.map((f,j)=>({j,at:task.g.coords[f.p],mode:f.s,label:task.m.modes[f.s].label,
    kind:frames[j+1]?.act?.kind??null,stride:frames[j+1]?.act?.D??0,next:frames[j+1]?.s??f.s}))"""

with Board('Robot Atlas') as b:
    for key in KEYS:
        found=b.robot(key,'slot',0,budget=40)
        assert found['ok']
        way=b.do(FIND)
        change=next(f['j'] for f in way if f['next']!=f['mode'] and not f['stride'] and f['kind']!='turn')
        inside=next(f['j'] for f in way if f['at'][0]==9)
        print(key,'change',change,way[change]['label'],'to',way[change+1]['label'],'gate',inside,way[inside]['label'],flush=True)
        camera=dict(width=1480,height=940,wide=11.4,yaw=-.38,tilt=.82,middle=[6.9,5.9,0] if key!='hex' else [5.6,6])
        for name,i,part in (('start',0,0),('change',change,.5),('gate',inside,0)):
            keep(b.plate(i,part,**camera),key+'-'+name)
        for name,i in (('a',0),('b',inside)):
            b.seek(i)
            keep(b.portrait(yaw=-.5,tilt=.62,width=1600),f'{key}-{name}')
    # The raised crossing over a step of two cells, seen from the front.
    found=b.robot('cube','step',1,budget=40)
    way=b.do(FIND)
    print('step',[(f['j'],f['at'],f['label']) for f in way][:12],flush=True)
    first=next(f['j'] for f in way if f['at'][2]==1)
    last=max(f['j'] for f in way if f['at'][2]==1)
    for name,i in (('1',first-1),('2',first),('3',last),('4',last+2)):
        keep(b.plate(i,width=1160,height=760,wide=8.6,yaw=-.24,tilt=.2,middle=[8,6,1]),'step-'+name)
