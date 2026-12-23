"""Offline WebGL, worker, file and pointer regressions. All exports are temporary."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess
import struct
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory(prefix='morph-check-') as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    p = Reach(browser.new_page(viewport={'width': 1440, 'height': 920}, reduced_motion='reduce', offline=True))
    errors = []
    p.add_init_script('''
      window.glCanvases=new Set();
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        if(type==='webgl2')glCanvases.add(this);
        return get.call(this,type,...args)
      };
    ''')
    p.on('pageerror', lambda error: errors.append(str(error)))
    p.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    p.set_default_timeout(20000)

    def wait():
        p.wait_for_function("typeof planner !== 'undefined' && !planner.busy && (atlasPage ? !!r : !!run)")
        p.evaluate('() => new Promise(done => requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        assert not errors, errors

    def load(name):
        p.goto((root / (name + '.html')).as_uri())
        wait()
        # Observe the real scenes through the Three.js mesh callback.
        p.evaluate("""()=>{
          window.rendered={};
          const render=Kit.Mesh.prototype.onBeforeRender;
          Kit.Mesh.prototype.onBeforeRender=function(renderer,scene,...args){
            rendered[scene.name]=scene;
            return render.call(this,renderer,scene,...args)
          };
          window.objects=id=>{
            const a=[];rendered[id].traverse(o=>{if(o.isMesh&&o.visible)a.push(o)});return a
          };
          const create=document.createElement.bind(document);
          window.allocations=0;
          document.createElement=(tag,...args)=>{
            if(tag==='canvas')allocations++;
            return create(tag,...args)
          };
          stage.refresh()
        }""")
        wait()

    def point(q):
        return p.evaluate("""q=>{
          const rect=$('grid').getBoundingClientRect(),[x,y]=stage.project(q);
          return [rect.x+x,rect.y+y]
        }""", q)

    def select(id, value):
        p.select_option('#' + id, value)
        wait()

    def drag(start, end, back=False):
        a = point(start)
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*point(end))
        if back:
            p.mouse.move(*a)
        p.mouse.up()
        wait()

    def exports():
        p.check('#ids')
        wait()
        assert p.evaluate("""async()=>{
          const img=new Image(),c=document.createElement('canvas');
          img.src=stage.mapPhoto();await img.decode();
          c.width=img.width;c.height=img.height;
          const g=c.getContext('2d');g.drawImage(img,0,0);
          const a=g.getImageData(0,0,c.width,c.height).data;
          for(let i=3;i<a.length;i+=4)if(a[i]!==255)return false;
          const label=document.querySelector('#labels span').getBoundingClientRect();
          const grid=$('grid').getBoundingClientRect();
          const x=Math.round((label.x-grid.x+4)*c.width/grid.width);
          const y=Math.round((label.y-grid.y+4)*c.height/grid.height);
          $('photoLabels').checked=false;
          img.src=stage.mapPhoto();await img.decode();g.drawImage(img,0,0);
          const sample=g.getImageData(x,y,10,10).data;
          return sample.some((v,i)=>Math.abs(v-a[4*((y+Math.floor(i/40))*c.width+x)+i%40])>20)
        }""")
        p.evaluate("""()=>{
          window.resized=false;
          new MutationObserver(()=>window.resized=true).observe($('modelView'),{attributes:true,attributeFilter:['width','height']})
        }""")
        p.click('#studio')
        p.wait_for_function("$('plate').naturalWidth===1440")
        assert not p.evaluate('window.resized')
        for button in ['saveModel','saveMotion']:
            with p.expect_download() as event:
                p.click('#'+button)
            path = Path(tmp) / event.value.suggested_filename
            event.value.save_as(path)
            blob = path.read_bytes()
            length = struct.unpack_from('<I',blob,12)[0]
            model = json.loads(blob[20:20+length])
            for mesh in model['meshes']:
                for primitive in mesh['primitives']:
                    assert 'indices' in primitive
                    color = model['accessors'][primitive['attributes']['COLOR_0']]
                    assert color['componentType']==5121 and color['normalized']
            if button=='saveMotion':
                assert model['animations'][0]['channels']
                assert len(model['nodes'])==len(p.evaluate('stage.parts()'))
            else:
                assert len(blob)<250000
            subprocess.run(['node','tests/validate-models.js',str(path)],cwd=root,check=True)
        p.click('#close')

    load('Robot Atlas')
    # Keep the pointer edit open long enough for a stale reply to arrive.
    def during_search():
        assert p.evaluate('''()=>{
          solve();
          if(!planner.busy) return false;
          const grid=atlasPage?task.map:map;
          const p=0, old=grid.walls[p];
          editMap(old?'erase':'wall',p,'paint');
          window.cancelledEdit={grid,p,old};
          return !planner.busy;
        }''')
        p.wait_for_timeout(180)
        assert p.evaluate('''()=>{
          const {grid,p,old}=cancelledEdit;
          const clean=(atlasPage? !r && frames.length===1 : !run) && grid.walls[p]!==old;
          grid.walls[p]=old;
          editMap('wall',p,'rollback');
          return clean;
        }''')
        wait()

    during_search()
    assert p.evaluate('''()=>{
      window.jobs=0;
      const start=planner.start;
      planner.start=(...a)=>{jobs++;return start(...a)};
      for(let k=30;k<=40;k++){
        $('budget').value=k;
        $('budget').dispatchEvent(new Event('input'));
      }
      return $('cap').value==='40' && jobs===0;
    }''')
    wait()
    assert p.evaluate('jobs===1')
    p.click('#gallery')
    p.wait_for_function("Array.from(document.querySelectorAll('#demoCards img')).every(i=>i.naturalWidth===520)")
    assert p.evaluate('glCanvases.size===1')
    p.click('#close')
    select('model','switchback')
    p.check('#yaw')
    wait()
    assert p.evaluate('task.m.modes.length===36')
    p.uncheck('#yaw')
    wait()
    select('model','cube')
    p.click('#midpoint')
    p.reach('#modelView')
    wait()
    assert p.evaluate("""()=>{
      const guide=id=>objects(id).find(o=>o.geometry.parameters?.radiusTop===.078);
      const g=guide('grid'),preview=guide('modelView');
      return g&&preview&&Math.abs(preview.scale.y-g.scale.y)<1e-8&&Math.abs(g.position.y-1.25)<1e-8
    }""")
    assert p.evaluate("""()=>{
      allocations=0;
      for(let k=0;k<=60;k++){fraction=k/60;redraw()}
      return allocations===0
    }""")
    select('scenario','step')
    select('view','top')
    p.click('[data-mode=wall]')
    p.click('#closePanel')
    for width in [360,390]:
        p.set_viewport_size({'width':width,'height':844})
        wait()
        assert p.evaluate('''()=>{
          const controls=['header','.title','.modes','.zoom','.bar'].map(s=>document.querySelector(s).getBoundingClientRect());
          return controls.every(a=>a.width&&a.height)&&controls.every((a,i)=>a.left>=0&&a.right<=innerWidth&&controls.slice(i+1).every(b=>a.right<=b.left||b.right<=a.left||a.top>=b.bottom||b.top>=a.bottom))
        }'''), width
    p.set_viewport_size({'width':1440,'height':920})
    p.click('[data-mode=view]')
    wait()
    p.evaluate("show(frames.findIndex(f=>task.g.coords[f.p][0]===7))")
    wait()
    assert p.locator('#section .wall').count()==13
    assert p.evaluate("""()=>objects('grid').some(o=>o.userData.moduleId===0 &&
       Math.abs(o.userData.shadow.position.y-1.035)<1e-6)""")
    p.evaluate("show(0)")
    wait()
    p.evaluate("window.initialPlan=r")
    drag([3,6,.8],[4,6,.8],True)
    assert p.evaluate('!task.map.custom && !undoStack.length && r===initialPlan')
    p.mouse.move(*point([3,6,.8]))
    p.mouse.down()
    x,y=point([7,6,0])
    p.mouse.move(x,y)
    revision=p.evaluate('revision')
    for offset in [1,2,-1,0]:
        p.mouse.move(x+offset,y)
    assert p.evaluate('revision')==revision
    p.mouse.up()
    wait()
    assert p.evaluate("task.map.start===7+19*6+247 && stage.parts().length===3")
    p.click('#undo')
    wait()
    p.click('[data-mode=wall]')
    assert p.input_value('#layer')==''
    p.mouse.click(*point([7,6,1]))
    wait()
    assert p.evaluate('task.map.walls[7+19*6+247]===1')
    p.click('[data-mode=view]')
    drag([3,6,.8],[7,6,0])
    assert p.evaluate('!task.valid && stage.parts().length===3')
    drag([7,6,1],[3,6,1])
    assert p.evaluate('task.valid && task.map.start===3+19*6')
    select('model','hex')
    select('scenario','slot')
    drag([3,6,.6],[3.49,6.25,.6])
    assert p.evaluate('task.map.start===4+6*19')
    p.click('#reset')
    select('seed','3')
    p.evaluate('show(frames.length-1)')
    wait()
    assert p.evaluate("""()=>{
       const dots=objects('grid').find(o=>o.isInstancedMesh&&o.geometry.parameters?.radiusTop===.05);
       if(!dots)return false;
       const expected=frames.slice(1).map(f=>task.g.coords[f.p]);
       const m=new Kit.Matrix4();
       for(let j=0;j<dots.count;j++){
         dots.getMatrixAt(j,m);
         if(!expected.some(([x,y])=>Math.abs(m.elements[12]-x-y/2)<1e-5&&Math.abs(m.elements[14]-y*Math.sqrt(.75))<1e-5))return false
       }
       return true
    }""")
    p.click('#projection')
    wait()
    assert p.get_attribute('#projection','aria-pressed')=='true'
    select('model','saddle')
    select('seed','0')
    assert p.evaluate("""()=>objects('grid').some(o=>o.userData.moduleId===3&&
      Math.abs(o.userData.shadow.position.y-1.035)<1e-6)""")
    p.evaluate("show(frames.findIndex(f=>task.g.coords[f.p][0]===8))")
    wait()
    assert p.locator('#section .roof').count()>0
    exports()
    p.check('#jam')
    p.check('#stable')
    p.click('#loads summary')
    p.check('#pricey')
    p.check('#dynamic')
    select('rating','heavy')
    wait()
    for button,selector in [('compare','#rows tr'),('race','#ranking tr'),('curve','#curvePlot button')]:
        p.click('#'+button)
        p.wait_for_selector(selector)
        header=p.inner_text('#content p:first-child')
        assert all(word in header for word in ['jammed','Support required','Double transfer energy','Load check']),header
        if button=='curve':
            assert p.locator('#curvePlot button').count()==41
            assert p.locator('#curvePlot button.infeasible').count()>0
            assert p.locator('#curvePlot button.infeasible i').count()==0
        p.click('#close')
    load('Morph Lab')
    during_search()
    assert p.evaluate('glCanvases.size===1 && animation===0')
    select('initial','upright')
    p.click('#advanced summary')
    select('library','horizontal')
    assert p.evaluate('''o.initial==='compact' && $('initial').querySelector('[value=upright]').disabled''')
    p.click('#reset')
    wait()
    p.evaluate("window.initialPlan=run")
    p.click('[data-mode=wall]')
    p.mouse.click(*point([21,3,0]))
    wait()
    assert p.evaluate("!map.custom && !undoStack.length && run===initialPlan")
    p.click('[data-mode=view]')
    assert p.evaluate("""()=>{
      const original=objects('grid').filter(o=>o.userData.moduleId!==undefined);
      allocations=0;
      for(let j=0;j<run.frames.length;j++)seek(j);
      return allocations===0&&original.length===12&&original.every(o=>o.parent&&o.userData.moduleId!==undefined)
    }""")
    p.evaluate("seek(0)")
    wait()
    exports()
    select('physics','si')
    p.click('#tuning summary')
    p.fill('#si-mass','0.5')
    p.press('#si-mass','Enter')
    wait()
    select('profile','cargo')
    assert float(p.input_value('#si-mass'))==.7
    mission=p.evaluate('({version:1,map,options:{vision:4}})')
    def upload(data):
        p.set_input_files('#file',{'name':'test.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
    upload(mission)
    p.wait_for_function('run?.options.vision===4')
    assert p.input_value('#vision')=='4'
    assert p.evaluate("""()=>{
      const floor=objects('grid').find(o=>o.name==='floor');
      allocations=0;
      for(let k=0;k<20;k++)seek(k);
      return !!floor?.parent&&allocations===0
    }""")
    for data in [dict(mission,options=[]),dict(mission,map=dict(mission['map'],seed=-1))]:
        p.evaluate("notice()")
        upload(data)
        p.wait_for_function("$('notice').textContent.startsWith('Import failed')")
        assert p.evaluate('run.options.vision===4')
    p.evaluate("solve();$('cancel').click()")
    assert p.evaluate("!planner.busy && !run && $('status').textContent==='Canceled'")
    p.add_init_script("window.Worker=class{constructor(){throw Error('Workers unavailable')}}")
    for name in ['Robot Atlas','Morph Lab']:
        p.goto((root/(name+'.html')).as_uri())
        wait()
    assert not errors,errors
    print('WebGL geometry, reuse, real drags, modal constraints, imports, cancellation and local fallback passed.')
    browser.close()
