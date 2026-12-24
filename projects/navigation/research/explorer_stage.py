"""Studio pictures of explorers, taken from the offline Explorer page.

    with Scout() as scout:
        scout.explore('medley', 5)
        image = scout.plate(120, span=46)

Pictures are Pillow images on a white ground. Moments are given in ticks.
"""
from PIL import Image
from playwright.sync_api import sync_playwright
from plates import GL,ROOT,flatten

class Scout:
    def __enter__(self):
        self.pw=sync_playwright().start()
        self.browser=self.pw.chromium.launch(args=GL)
        self.page=p=self.browser.new_page(color_scheme='light',reduced_motion='reduce',viewport={'width':1200,'height':760})
        p.set_default_timeout(120000)
        self.errors=[]
        p.on('pageerror',lambda e:self.errors.append(str(e)))
        p.goto((ROOT/'Explorer.html').as_uri()+'#light')
        self.ready()
        return self
    def __exit__(self,kind,*_):
        self.browser.close()
        self.pw.stop()
        assert kind or not self.errors,self.errors
    def ready(self):
        self.page.wait_for_function('!planner.busy && !!run')
    def do(self,script,*args):
        return self.page.evaluate(script,*args)
    def explore(self,kind,seed,plan=True,truth=False,extra=None,**options):
        """Send a robot through a world. Extra keywords replace its default options."""
        self.do("""([kind,seed,more,extra,plan,truth])=>{
            for(const [id,on] of [['route',plan],['truth',truth]]) if($(id).checked!==on) $(id).click();
            o={...fresh(),kind,seed,...more,extra}; refreshForm(); solve();
        }""",[kind,seed,options,extra or {},plan,truth])
        self.ready()
        self.found=self.do('()=>({ok:run.ok,why:run.why,ticks:run.ticks,stats:run.stats})')
        return self.found
    def seek(self,tick):
        self.do('t=>{setPlay(false);seek(t)}',tick)
    def robot(self,tick):
        """Middle of the robot at a moment, in cells."""
        places=self.do('t=>scene.places(t)',tick)
        return [sum(p[k] for p in places)/len(places) for k in (0,1)]
    def plate(self,tick,**camera):
        self.seek(tick)
        return flatten(self.do('camera=>scene.plate(camera)',camera))

def shrink(image,size):
    """Pictures are drawn twice as large and shrunk, which smooths their outlines."""
    return image.resize(size,Image.LANCZOS)
