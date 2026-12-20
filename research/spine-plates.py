"""Export true orthographic WebGL renders from the offline Robot Atlas."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,sys

root=Path(__file__).resolve().parents[1]
folder=root/'research/figures/spines'
folder.mkdir(parents=True,exist_ok=True)
models=root/'output/models'
models.mkdir(parents=True,exist_ok=True)
views={'hero':(.59,.59),'plan':(0,1.5707),'front':(0,.001),'rear':(3.72,.42),'side':(1.5707,.001),'exploded':(-.63,.7)}
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    p=browser.new_page(color_scheme='light',reduced_motion='reduce',viewport={'width':1440,'height':900})
    errors=[]
    p.on('pageerror',lambda ex:errors.append(str(ex)))
    p.goto((root/'Robot Atlas.html').as_uri())
    def export(tag, yaw, tilt, s=0, dest=None, fraction=0., spread=1., width=1440):
        png=p.evaluate("""([s,d,t,yaw,tilt,spread,w])=>{
            const m=task.m,act=d===null?null:m.modes[s].actions.find(a=>a.to===d);
            if(d!==null&&!act)throw Error('Invalid edge');
            const parts=samplePose(m,{s},act?{s:d,act}:null,t);
            return stage.portrait(parts,yaw,tilt,spread,w).split(',')[1]
        }""",[s,dest,fraction,yaw,tilt,spread,width])
        (folder/(key+'-'+tag+'.png')).write_bytes(base64.b64decode(png))
    for key,path in {'cradle':[0,1],'compass':[0,3,6],'saddle':[0,2],'switchback':[0,6]}.items():
        p.select_option('#model',key)
        p.wait_for_function('!!r && !planner.busy')
        p.click('#studio')
        p.select_option('#posePick','1')
        with p.expect_download() as saved:
            p.click('#saveModel')
        saved.value.save_as(models/(key+'.glb'))
        p.click('#close')
        if '--models-only' in sys.argv:
            continue
        for view,angles in views.items():
            export(view,*angles,spread=1.42 if view=='exploded' else 1.,width=1920 if view=='hero' else 1440)
        for j,(s,d) in enumerate(zip(path,path[1:])):
            export('move'+str(j*2),-.63,.54,s,d,.001,width=960)
            export('move'+str(j*2+1),-.63,.54,s,d,.5,width=960)
        export('move'+str(2*len(path)-2),-.63,.54,path[-1],width=960)
        print(key,flush=True)
    assert not errors,errors
    browser.close()
