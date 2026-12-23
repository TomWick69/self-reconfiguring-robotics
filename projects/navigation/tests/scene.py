"""Run with Playwright and Chrome. Exercise actual pointer events on the 3D maps."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
from tempfile import TemporaryDirectory
workspace = TemporaryDirectory(prefix='morph-browser-')
tmp = Path(workspace.name)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    p = Reach(browser.new_page(reduced_motion='reduce',viewport={'width': 1366, 'height': 850}))
    def planned():
        p.wait_for_function("typeof planner !== 'undefined' && !planner.busy && (document.body.classList.contains('atlas') ? !!r : !!run)")
    errors=[]
    p.on('pageerror', lambda err: errors.append(str(err)))
    p.on('request',lambda req:errors.append(req.url) if req.url.startswith('http') else None)
    p.goto((root/'Morph Lab.html').as_uri())
    p.wait_for_function("typeof run !== 'undefined' && !!run")

    def settle():
        planned()
        p.evaluate('() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
        assert not errors,errors

    def pt(*xyz):
        settle()
        return p.evaluate("""v=>{
            const b=document.querySelector('#grid').getBoundingClientRect(),q=stage.project(v);
            return [b.x+q[0],b.y+q[1]]
        }""",xyz)

    def drag(a,b,button="left"):
        p.mouse.move(*a)
        p.mouse.down(button=button)
        p.mouse.move(*b,steps=4)
        p.mouse.up(button=button)
        settle()

    def click_cell(*xyz):
        p.mouse.click(*pt(*xyz))
        settle()

    def slider(name,v):
        p.locator('#'+name).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input'))}",v)
        settle()

    assert p.evaluate('ids.every(m=>m.size===o.n && new Set(m.values()).size===o.n && !m.has(undefined))')
    click_cell(2,12,.62)
    assert p.inner_text('#picked')=='Module 01',p.inner_text('#picked')
    p.click('#track')
    assert p.get_attribute('#focus','aria-pressed')=='true'
    p.click('#next')
    x,y=pt(3,12,0)
    b=p.locator('#grid').bounding_box()
    assert abs(x-b['x']-b['width']/2)<14
    p.click('#fit')
    p.click('#dismiss')
    p.click('#back')
    p.select_option('#scenario','blank')
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    a=pt(2,12,.62)
    b=pt(5,10,.62)
    drag(a,b)
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('map.start===5+10*map.W'),p.evaluate('map.start')
    drag(pt(41,12,.04),pt(37,16,.04))
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('map.goal===37+16*map.W'),p.evaluate('map.goal')
    print('Picked, followed, dragged and replanned.')
    a=pt(20,12,0)
    drag(a,(a[0]+60,a[1]+20))
    assert p.input_value('#view')=='free'
    a=pt(20,12,0)
    drag(a,(a[0]+32,a[1]+10),'right')
    b=pt(20,12,0)
    assert abs(b[0]-a[0]-32)<2 and abs(b[1]-a[1]-10)<2
    p.mouse.move(*b)
    p.mouse.wheel(0,-150)
    p.wait_for_timeout(200)
    assert abs(pt(20,12,0)[0]-b[0])<2
    p.click('[data-mode=wall]')
    drag(pt(18,8,0),pt(18,13,0))
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('map.walls.filter(Boolean).length===6')
    p.click('[data-mode=erase]')
    click_cell(18,11,.9)
    p.wait_for_function("typeof run !== 'undefined' && !!run")
    assert p.evaluate('map.walls.filter(Boolean).length===5 && !map.walls[18+11*map.W]')
    p.click('[data-mode=view]')
    p.click('#panelToggle')
    assert p.is_visible('aside')
    p.click('#expand')
    assert not p.is_visible('aside')
    p.keyboard.press('Escape')
    assert p.is_visible('aside')
    print('Orbit, pan, anchored zoom, wall brush and workspace expansion passed.')
    p.click('nav .atlas')
    p.wait_for_url((root/'Robot Atlas.html').as_uri())
    p.wait_for_function('typeof task!=="undefined" && !!task')
    assert p.evaluate("""() => {
        // For every internal edge in the five definitions both ends of
        // the displayed trajectory must coincide with the declared poses.
        for (const key in F.names){
          const m=F.model(key);
          for (const [s,mode] of m.modes.entries()) for(const a of mode.actions){
            const act=a.kind==='dock'?{...a,path:[mode.body[3],m.modes[a.to].body[3]]}:a;
            for(const t of [0,1]){
              const parts=samplePose(m,{s},{s:a.to,act},t);
              const body=m.modes[t?a.to:s].body;
              if(!parts.every(p=>p.at.every((v,k)=>Math.abs(v-body[p.id][k])<1e-8)))return false;
            }
          }
        }
        return true
    }""")
    p.select_option('#model','cube')
    assert p.is_checked('#xray')
    p.select_option('#view','top')
    p.select_option('#layer','3')
    p.click('[data-mode=wall]')
    click_cell(4,4,3)
    assert p.evaluate('task.map.walls[4+19*(4+3*13)]===1 && !task.map.walls[4+19*(4+2*13)]')
    with p.expect_download() as dl:
        p.click('#export')
    path=tmp/'atlas-3d.json'
    dl.value.save_as(path)
    before=json.loads(path.read_text())
    p.click('#reset')
    p.set_input_files('#file',path)
    p.wait_for_function('task.map.custom')
    assert p.evaluate('Array.from(task.map.walls)')==before['map']['walls']
    planned();assert p.evaluate('r.J')==before['result']['J']
    p.select_option('#model','hex')
    click_cell(4,4,0)
    assert p.evaluate('task.map.walls[4+19*4]===1')
    p.click('[data-mode=view]')
    p.click('#compare')
    p.click('#rows tr:last-child button')
    assert p.is_checked('#locked')
    p.click('#reset')
    p.select_option('#model','track')
    p.select_option('#view','iso')
    slider('step',3)
    p.screenshot(path=tmp/'track.png')
    assert not errors,errors
    print('All mechanical endpoints, axial and voxel picks, saved edits and mode comparison passed.')
    browser.close()
