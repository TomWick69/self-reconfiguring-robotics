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
