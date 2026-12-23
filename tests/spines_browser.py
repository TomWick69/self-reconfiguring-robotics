"""Check the offline study UI and both shared 3D views."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from reach import Reach
import csv,json,struct
root=Path(__file__).resolve().parents[1]
from tempfile import TemporaryDirectory
workspace = TemporaryDirectory(prefix='morph-browser-')
tmp = Path(workspace.name)
with (root/'results/spine-study.csv').open() as f:
    scores={(r['key'],r['kind'],int(r['seed'])):int(r['J'] or 0) for r in csv.DictReader(f) if r['budget']=='40'}
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    p=Reach(browser.new_page(reduced_motion='reduce',viewport={'width':1440,'height':900}))
    p.set_default_timeout(12000)
    def planned():
        p.wait_for_function("typeof planner !== 'undefined' && !planner.busy && (document.body.classList.contains('atlas') ? !!r : !!run)")
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda req:errors.append(req.url) if req.url.startswith('http') else None)
    atlas=(root/'Robot Atlas.html').as_uri()
    p.goto(atlas)
    def settle():
        planned()
        p.evaluate('() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
        assert not errors,errors
    def edit(x,y,z):
        settle()
        u,v=p.evaluate('q=>stage.project(q)',[x,y,z])
        b=p.locator('#grid').bounding_box()
        p.mouse.click(b['x']+u,b['y']+v)
        settle()
    def photo():
        p.click('#studio');p.select_option('#anglePick','Rear');p.check('#separate')
        assert 'NaN' not in p.inner_text('#plateInfo')
        with p.expect_download() as d:p.click('#savePhoto')
        assert Path(d.value.path()).read_bytes()[:4]==b'\x89PNG'
        with p.expect_download() as d:p.click('#saveModel')
        data=Path(d.value.path()).read_bytes()
        magic,version,total,n,tag=struct.unpack_from('<5I',data)
        assert (magic,version,total,tag)==(0x46546c67,2,len(data),0x4e4f534a)
        model=json.loads(data[20:20+n])
        assert len(model['nodes']) in [5,12]
        assert len(data)==28+n+model['buffers'][0]['byteLength']
        p.click('#close');settle()
    planned();p.click('#bench')
    assert p.locator('#cases .total td').all_inner_texts()==['Solved / 164','140','141','144','148','134']
    p.select_option('#group','clutter');p.select_option('#subset',label='Cheaper than bar')
    assert p.locator('#cases tr').count()>1
    p.screenshot(path=tmp/'benchmark.png')
    p.select_option('#subset',label='All outcomes');p.select_option('#group','slot')
    p.select_option('#variant',label='Double transfer energy')
    p.locator('#cases tr').nth(1).locator('button').first.click()
    planned();assert p.evaluate("task.m.key==='cradle' && r.J===100 && $('pricey').checked")
    p.click('#gallery')
    settle()
    p.screenshot(path=tmp/'gallery.png')
    for key,kind,seed in [('cradle','fork',0),('compass','pockets',1),('saddle','elbow',2),('switchback','clutter',112)]:
        if not p.is_visible('#demoCards'):p.click('#gallery')
        p.click('[data-design='+key+']');settle()
        assert p.evaluate('[task.m.key,task.map.kind,task.map.seed,r.J]')==[key,kind,seed,scores[key,kind,seed]]
        assert p.input_value('#seed')==str(seed)
        p.click('#race');p.wait_for_selector('#ranking tr')
        assert p.locator('#ranking tr').count()==5
        assert [v if v else '—' for v in [str(scores[k,kind,seed] or '') for k in ['cradle','compass','saddle','switchback','bar']]]==p.locator('#ranking td:nth-child(2)').all_inner_texts()
        p.click('#close')
        if key=='cradle':
            p.check('#stable');planned();assert p.evaluate('r.J===88')
            p.click('#loads summary');p.select_option('#pad','0.45');planned();assert p.evaluate('r.J===84')
            p.select_option('#massRatio','2');planned();assert p.evaluate('r.J===88')
            p.click('#loads summary')
            p.uncheck('#stable');p.check('#jam');planned();assert p.evaluate('r.J===88')
            p.uncheck('#jam')
            p.click('#curve');p.locator('#curvePlot button').nth(19).click()
            planned();assert p.evaluate('r.D===16 && b===19')
        if key=='saddle':photo()
    p.check('#ids');settle()
    assert p.locator('#labels span').count()>=3
    p.screenshot(path=tmp/'spines.png')
    p.click('#change');p.click('[data-scroll=inspect]');settle()
    p.click('#midpoint');assert p.evaluate('fraction===.5')
    assert p.locator('#bodyProjection rect').count()==10
    assert p.locator('#supportPlot polygon').count()==1
    p.screenshot(path=tmp/'spines-inspect.png')
    p.select_option('#speed','5');p.click('#play')
    p.wait_for_function('!timer && i===frames.length-1',timeout=30000)
    assert p.evaluate('r.J===143')
    p.click('[data-scroll=config]')
    p.check('#jam');p.check('#stable')
    p.select_option('#view','top');p.select_option('#layer','1');p.click('[data-mode=wall]');edit(4,3,1)
    assert p.evaluate('task.map.walls[4+19*(3+13)]===1')
    p.click('#undo');assert p.evaluate('task.map.walls[4+19*(3+13)]===0')
    p.click('#redo');assert p.evaluate('task.map.walls[4+19*(3+13)]===1')
    with p.expect_download() as d:p.click('#export')
    dest=tmp/'spine-import.json';d.value.save_as(dest)
    p.select_option('#model','hex')
    p.set_input_files('#file',dest);p.wait_for_function("task.map.key==='switchback'")
    assert p.is_checked('#jam') and p.is_checked('#stable') and p.input_value('#seed')=='112'
    assert p.evaluate('task.map.walls[4+19*(3+13)]===1')
    p.set_viewport_size({'width':390,'height':844})
    p.click('#gallery');settle()
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth && $("modal").scrollWidth<=$("modal").clientWidth')
    p.click('[data-design=compass]');settle()
    p.screenshot(path=tmp/'spines-small.png',full_page=True)
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.goto(atlas+'?design=switchback');settle();planned();assert p.evaluate('r.J===143')
    # Recompute every adaptive, locked, jammed and double-price cell with
    # the actual browser adapter. This includes infeasible cells.
    assert p.evaluate("""()=>{
      let checks=0;
      for(const {kind,seed,scores} of study) for(const [key,prices] of Object.entries(scores)){
        const map=F.world(key,kind,seed);
        let t;
        for(let j=0;j<4;j++){
          $('jam').checked=j===2;$('pricey').checked=j===3;
          if(j!==1)t=prepare(map);
          const z=F.solve(t,40,{fixed:j===1});
          if((z.ok?z.J:null)!==prices[j])throw Error([kind,seed,key,j].join('/'));
          checks++;
        }
      }
      $('jam').checked=$('pricey').checked=false;
      return checks
    }""")==3280
    assert p.evaluate("""()=>{
      for(const key in F.spines){
        const m=F.model(key);
        for(const [s,mode] of m.modes.entries())for(const act of mode.actions)for(let j=0;j<=20;j++){
          const pts=samplePose(m,{s},{s:act.to,act},j/20);
          for(const p of pts){
            if(pts.some(q=>p.id!==q.id&&p.at.every((x,k)=>Math.abs(x-q.at[k])<.999999)))return false;
            if(p.moving&&j===10&&act.sweep.length&&!act.sweep.some(q=>String(q)===String(p.at)))return false;
          }
        }
      }
      return true
    }""")
    p.set_viewport_size({'width':1366,'height':850})
    p.goto((root/'Morph Lab.html').as_uri());p.wait_for_function("typeof run !== 'undefined' && !!run")
    photo();p.click('#studio')
    assert p.locator('#posePick option').count()==78
    p.select_option('#posePick','1');assert 'outgoing' in p.inner_text('#plateInfo')
    p.click('#close');p.check('#ids');settle()
    p.select_option('#scenario','blank');p.wait_for_function("typeof run !== 'undefined' && !!run")
    p.click('[data-mode=wall]');edit(12,8,0)
    assert p.evaluate('map.walls[12+map.W*8]===1')
    p.click('#undo');p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('map.walls[12+map.W*8]===0')
    p.click('#redo');p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('map.walls[12+map.W*8]===1')
    assert not errors,errors
    print('New designs, intermediate sweeps, support, comparison, battery, edits, PNG and mission round-trip passed.')
    browser.close()
