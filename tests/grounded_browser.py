"""Ground contact, legacy files and theme switching in offline Chrome."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from reach import Reach

root=Path(__file__).resolve().parents[1]
from tempfile import TemporaryDirectory
workspace = TemporaryDirectory(prefix='morph-browser-')
tmp = Path(workspace.name)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    p=Reach(browser.new_page(reduced_motion='reduce',viewport={'width':1366,'height':850},color_scheme='light',offline=True))
    def planned():
        p.wait_for_function("typeof planner !== 'undefined' && !planner.busy && (document.body.classList.contains('atlas') ? !!r : !!run)")
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    def snap(name):
        p.wait_for_timeout(450)
        assert not errors,errors
        p.screenshot(path=tmp/(name+'.png'))
    p.goto((root/'Morph Lab.html').as_uri())
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    p.click('#theme')
    assert p.evaluate('isDark() && run.metrics.J===58680')
    snap('night')
    p.reload()
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('isDark()')
    p.click('nav .atlas')
    p.wait_for_selector('#model')
    p.select_option('#model','cube')
    assert p.evaluate('isDark() && task.map.start===3+6*19 && task.map.goal===15+6*19')
    snap('ground-slot')
    p.select_option('#scenario','step');planned()
    assert p.evaluate('r.ok && r.plan.filter(x=>x.act.dz).length===2')
    # Sample every phase of the actual step playback. At the high crossing
    # each part of a bottom face touching lower terrain needs a skid.
    assert p.evaluate("""()=>{
      for(const [j,cur] of frames.slice(0,-1).entries()){
        const a=task.g.coords[cur.p],b=task.g.coords[frames[j+1].p];
        for(let k=0;k<=16;k++){
          const [x,y,z]=stridePoint(a,b,k/16);
          if((a[2]<b[2]&&z<1&&x!==a[0])||(a[2]>b[2]&&z<1&&x!==b[0]))return false;
          const pads=skids([{at:[x,y,z]},{at:[x+1,y,z]}],z,task.ground,19);
          const contact=Math.max(0,Math.min(x+1.5,7.5)-Math.max(x-.5,6.5));
          if(contact>0&&z<1)return false;
          if(z>0&&Math.abs(pads.reduce((s,q)=>s+q.w*q.d,0)+contact-2)>1e-8)return false;
        }
      }
      return true
    }""")
    p.select_option('#view','front')
    p.evaluate("show(frames.findIndex(f=>f.act?.dz===1))")
    p.click('#focus')
    snap('night-climb')
    p.click('#theme')
    assert p.evaluate('!isDark() && frames[i].act.dz===1')
    snap('light-climb')
    p.click('#play')
    p.wait_for_function("i===frames.length-1")
    assert p.evaluate('task.g.coords[frames[i].p][2]===0')
    snap('landed')
    p.click('#fit')
    p.select_option('#view','angled')
    p.set_input_files('#file',{'name':'legacy.json','mimeType':'application/json',
        'buffer':b'{"key":"cube","kind":"slot","seed":0,"budget":40,"fixed":false}'})
    p.wait_for_function("task.map.kind==='slot'");planned()
    assert p.evaluate('r.ok && task.map.goal===129 && task.map.start===117')
    p.click('#theme')
    p.set_viewport_size({'width':390,'height':844})
    snap('night-phone')
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.click('nav .lab')
    p.wait_for_selector('#policy',state='attached')
    assert p.evaluate('isDark()')
    assert not errors,errors
    print('Offline theme, supported ascent and descent, contact patches and legacy mission passed.')
    browser.close()
