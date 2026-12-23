"""Pictures of the four five-module designs, taken from the offline Robot Atlas.

    python3 research/spine-plates.py             all pictures of the paper
    python3 research/spine-plates.py portraits   only these parts: portraits, scenes
    python3 research/spine-plates.py --models    also write output/models/*.glb
    python3 research/spine-plates.py --models-only   write only those (npm run models)
"""
import sys
from PIL import Image
from figstyle import folder,ROOT
from plates import Board,flatten

out=folder('spines')
VIEWS={'hero':(.59,.59),'rear':(3.72,.42),'plan':(0,1.5707),'exploded':(-.63,.7),'front':(0,.001),'side':(1.5707,.001)}
# Modes that each design passes on its way from the start shape to the shape it moves into.
PATHS={'cradle':[0,1],'compass':[0,3,6],'saddle':[0,2],'switchback':[0,6]}

def pose(board,design,mode,to=None,part=0,yaw=.59,tilt=.59,spread=1,width=1400):
    """One design alone, at rest or a part of the way through a change of shape. Drawn twice as large and shrunk."""
    image=flatten(board.do("""([key,s,d,t,yaw,tilt,spread,w])=>{
        const m=F.model(key),act=d===null?null:m.modes[s].actions.find(a=>a.to===d);
        if(d!==null&&!act) throw Error('No such change of shape');
        return stage.portrait(samplePose(m,{s},act?{s:d,act}:null,t),yaw,tilt,spread,w,key)
    }""",[design,mode,to,part,yaw,tilt,spread,2*width]))
    return image.resize((width,round(width*image.height/image.width)),Image.LANCZOS)
def png(image,name):
    image.quantize(160,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).save(out/(name+'.png'),optimize=True)
def jpg(image,name):
    image.save(out/(name+'.jpg'),quality=91,optimize=True)
    print('research/figures/spines/'+name+'.jpg',flush=True)

def portraits(board):
    for key,path in PATHS.items():
        for view,(yaw,tilt) in VIEWS.items():
            png(pose(board,key,0,yaw=yaw,tilt=tilt,spread=1.42 if view=='exploded' else 1),key+'-'+view)
        look=dict(yaw=-.63,tilt=.54,width=960)
        for j,(s,to) in enumerate(zip(path,path[1:])):
            png(pose(board,key,s,to,.001,**look),f'{key}-move{2*j}')
            png(pose(board,key,s,to,.5,**look),f'{key}-move{2*j+1}')
        png(pose(board,key,path[-1],**look),f'{key}-move{2*len(path)-2}')
        print(key,flush=True)

def shot(board,name,i,part=0,ratio=.62,width=1300,**camera):
    image=board.plate(i,part,width=2*width,height=round(2*width*ratio),**camera)
    jpg(image.resize((width,round(width*ratio)),Image.LANCZOS),name)

# Moments of four missions: action, part of the way into the next one, and the cell in the middle of the picture.
SCENES={
    'cradle':('fork',0,[(0,.5,(4.2,6.3)),(6,0,(7.4,6.3)),(13,.5,(13.8,6.3))]),
    'compass':('pockets',1,[(4,.5,(5,7)),(10,.5,(8.4,7)),(15,.5,(10.4,5.2))]),
    'saddle':('elbow',2,[(4,0,(6,4.6)),(10,0,(8.6,6)),(15,0,(11.4,7.6))]),
    'switchback':('clutter',112,[(3,.5,(6.2,6.6)),(8,0,(8.6,7.4)),(11,.5,(10.2,7.6))]),
}
LOOK=dict(yaw=-.36,tilt=.8,wide=9.6)
def scenes(board):
    for key,(kind,seed,moments) in SCENES.items():
        assert board.robot(key,kind,seed,budget=40)['ok']
        # Walls and roof panels turn clear, so that the robot stays in sight.
        board.show(xray=True)
        for k,(i,part,middle) in enumerate(moments):
            shot(board,f'{key}-scene{k}',i,part,width=900,middle=middle,**LOOK)
    board.show(xray=False)
    # The same moment of three designs with the center of mass and the area that supports it.
    for key,(kind,seed,i) in {'cradle':('fork',0,0),'switchback':('fork',0,0),'saddle':('slot',0,0)}.items():
        found=board.robot(key,kind,seed,budget=40)
        board.show(plumb=True,route=False)
        modes=found['modes']
        i=next(k for k in range(len(modes)-1) if modes[k]!=modes[k+1])
        x,y=board.do('i=>{const p=frames[i].p;return [p%task.map.W,Math.floor(p/task.map.W)%task.map.H]}',i)
        shot(board,f'balance-{key}',i,.5,width=900,middle=(x,y+.2),yaw=-.36,tilt=.95,wide=7)
    board.show(plumb=False,route=True)
    # All obstacles in one view: a mission with walls and low roofs.
    board.show(xray=True)
    assert board.robot('switchback','clutter',112,budget=40)['ok']
    shot(board,'hero',3,.5,ratio=.47,width=1615,middle=(9,6.2),yaw=-.32,tilt=.82,wide=22)

def models(board):
    """Write the 3D files that the atlas offers for download."""
    p=board.page
    target=ROOT/'output/models'
    target.mkdir(parents=True,exist_ok=True)
    for key in PATHS:
        p.select_option('#model',key)
        board.ready()
        p.click('#studio')
        p.select_option('#posePick','1')
        with p.expect_download() as saved:
            p.click('#saveModel')
        saved.value.save_as(target/(key+'.glb'))
        p.click('#close')

if __name__=='__main__':
    only='--models-only' in sys.argv
    asked=[a for a in sys.argv[1:] if not a.startswith('-')] or ([] if only else ['portraits','scenes'])
    with Board('Robot Atlas') as board:
        for name in asked:
            {'portraits':portraits,'scenes':scenes}[name](board)
        if only or '--models' in sys.argv:
            models(board)
