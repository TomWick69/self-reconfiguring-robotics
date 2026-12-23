"""Studio pictures of crossings, taken from the offline Crossing page.

    with Stage() as stage:
        stage.plan('wall', 'hexagon', 'edge', modules=48)
        image = stage.plate(.5, span=24)

Pictures are Pillow images on a white ground. Moments run from 0 to 1, or are
given in beats with beat=.
"""
import base64,io
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
GL=['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']

def flatten(url):
    """Decode a picture and lay it on white paper."""
    image=Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGBA')
    paper=Image.new('RGBA',image.size,'white')
    paper.alpha_composite(image)
    return paper.convert('RGB')

class Stage:
    def __enter__(self):
        self.pw=sync_playwright().start()
        self.browser=self.pw.chromium.launch(args=GL)
        self.page=p=self.browser.new_page(color_scheme='light',reduced_motion='reduce',viewport={'width':1200,'height':760})
        p.set_default_timeout(60000)
        self.errors=[]
        p.on('pageerror',lambda e:self.errors.append(str(e)))
        p.goto((ROOT/'Crossing.html').as_uri()+'#light')
        self.ready()
        return self
    def __exit__(self,*_):
        self.browser.close()
        self.pw.stop()
        assert not self.errors,self.errors
    def ready(self):
        self.page.wait_for_function('!planner.busy && !!run')
    def plan(self,kind,shape,stance,modules=48,lanes=1,siphon=False,delay=None,route=False,xray=False,**options):
        """Plan one crossing. Extra keywords are sizes of the obstacle. The delay between lanes is in beats."""
        delay=None if delay is None else round(delay*12)
        found=self.page.evaluate("""async ([kind,base,stance,options,modules,lanes,siphon,delay,route,xray])=>{
            for(const [id,on] of [['route',route],['xray',xray]]) if($(id).checked!==on) $(id).click();
            Object.assign(o,{kind,base,stance,siphon,delay,options:{...fresh().options,...options},
                many:{modules,lanes},few:{modules,lanes}});
            solve();
            while(planner.busy) await new Promise(r=>setTimeout(r,30));
            return {ok:plan.run.ok,reason:plan.run.reason,beats:run.beats,phases:run.phases,beat:run.beat,
                time:run.metrics?.time,lift:run.metrics?.lift,moves:run.metrics?.moves,lanes:run.lanes}
        }""",[kind,shape,stance,options,modules,lanes,siphon,delay,route,xray])
        assert found['ok'],(kind,shape,stance,options,found['reason'])
        assert found['lanes']==lanes,'This course has no room for lanes'
        self.found=found
        return found
    def seek(self,part=0,beat=None):
        at=part*self.found['beats'] if beat is None else beat
        self.page.evaluate('at=>seek(at)',at)
        return at
    def modules(self):
        """Centers of all modules right now, along, across and up."""
        return self.page.evaluate('run.modules.map((_,i)=>scene.where(i))')
    def plate(self,part=0,beat=None,**camera):
        self.seek(part,beat)
        return flatten(self.page.evaluate('camera=>scene.plate(camera)',camera))
    def emblem(self,shape,stance='flat',size=480):
        return flatten(self.page.evaluate("""([base,stance,size])=>
            scene.emblem(shape(base,stance).bodies[0],size)""",[shape,stance,size]))

class Board:
    """Studio pictures of the simulator page and of the atlas.

        with Board('Robot Atlas') as board:
            board.robot('cradle', 'fork', 0, budget=40)
            image = board.plate(5, .5, wide=24)

    The scripts of the pages can be reached through do(). A picture shows action i,
    a part of the way into the next one. Its middle is given in cells."""
    def __init__(self,page='Morph Lab'):
        self.name=page
        self.result='run' if page=='Morph Lab' else 'r'
    def __enter__(self):
        self.pw=sync_playwright().start()
        self.browser=self.pw.chromium.launch(args=GL)
        self.page=p=self.browser.new_page(color_scheme='light',reduced_motion='reduce',viewport={'width':1200,'height':760})
        p.set_default_timeout(60000)
        self.errors=[]
        p.on('pageerror',lambda e:self.errors.append(str(e)))
        p.goto((ROOT/(self.name+'.html')).as_uri()+'#light')
        self.ready()
        return self
    def __exit__(self,kind,*_):
        self.browser.close()
        self.pw.stop()
        assert kind or not self.errors,self.errors
    def ready(self):
        self.page.wait_for_function('!planner.busy && !!'+self.result)
    def do(self,script,*args):
        return self.page.evaluate(script,*args)
    def show(self,**switches):
        """Switch parts of the view by the names of their check boxes: route, xray, envelope, ids, plumb, lighting."""
        for name,on in switches.items():
            self.do('([id,on])=>{if($(id).checked!==on)$(id).click()}',[name,on])
    def lab(self,scenario='fork',seed=0,**options):
        """Plan a mission of the simulator page. Extra keywords replace its default options."""
        self.do('([kind,seed,more])=>{preset(kind,seed);Object.assign(o,more);map=L.scenario(kind,seed,o.n,o.initial);populate();solve()}',
            [scenario,seed,options])
        self.ready()
        return self.do('()=>({...run.metrics,ok:run.ok,reason:run.reason,actions:run.frames.length-1})')
    def robot(self,design,scenario='slot',seed=0,budget=40,**checks):
        """Plan a mission of the atlas page. Extra keywords are check boxes such as locked, jam or stable."""
        self.do("""([design,kind,seed,budget,checks])=>{
            for(const [id,on] of Object.entries(checks)) $(id).checked=on;
            $('model').value=design; $('budget').value=budget;
            load(F.world(design,kind,seed));
        }""",[design,scenario,seed,budget,checks])
        self.ready()
        return self.do('()=>({ok:r.ok,actions:frames.length-1,score:r.J??r.score,modes:frames.map(f=>f.s)})')
    def seek(self,i=0,part=0):
        if self.name=='Morph Lab':
            self.do('([i,part])=>{seek(i);frac=part;draw()}',[i,part])
        else:
            self.do('([j,part])=>{show(j);fraction=part;redraw()}',[i,part])
    def plate(self,i=0,part=0,**camera):
        """Keywords: width, height, yaw, tilt, middle, wide (cells across the picture), flat."""
        self.seek(i,part)
        return flatten(self.do('camera=>stage.plate(camera)',camera))
    def portrait(self,yaw=-.59,tilt=.59,spread=1,width=1200,design=None,mode=0):
        """A robot alone. Without a design it is the one on the map in its present pose.
        A spread above 1 pulls its modules from each other."""
        return flatten(self.do("""([yaw,tilt,spread,width,design,mode])=>stage.portrait(
            design?samplePose(F.model(design),{s:mode},null,0):stage.parts(),yaw,tilt,spread,width,design)""",
            [yaw,tilt,spread,width,design,mode]))
