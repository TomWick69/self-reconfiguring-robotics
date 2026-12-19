"""Optional UI regression test. Requires Playwright and installed Chrome."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
tmp=root/'tmp'
tmp.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    p=browser.new_page(viewport={'width':1366,'height':850})
    errors=[]
    p.on('pageerror',lambda err: errors.append(str(err)))
    p.goto((root/'Morph Lab.html').as_uri())
    def ready():
        p.wait_for_function("run !== null", timeout=15000)
        assert not errors,errors
    ready()
    p.screenshot(path=tmp/'desktop.png',full_page=True)
    assert p.eval_on_selector('#scores','el=>el.innerText').find('586.80')>=0
    p.click('#play');p.wait_for_function('idx>0');p.click('#play')
    p.click('#next');p.click('#back')
    p.locator('#timeline').evaluate("e=>{e.value=18;e.dispatchEvent(new Event('input'))}")
    p.locator('#phase').evaluate("e=>{e.value=0.333;e.dispatchEvent(new Event('input'))}")
    assert 'Corner' in p.inner_text('#phaseText')
    p.locator('.inspector:has(#detail)').screenshot(path=tmp/'graph.png')
    p.click('#jump')
    assert p.evaluate('idx===19')
    p.screenshot(path=tmp/'transfer.png')
    p.click('#compare')
    p.wait_for_function("document.getElementById('rows').children.length===7")
    p.screenshot(path=tmp/'comparison.png')
    p.click('#close')
    with p.expect_download() as dl:p.click('#save')
    dl.value.save_as(tmp/'roundtrip.json')
    for k in ['door','fault','hidden','sealed','open','elbow','tunnel','blank']:
        p.select_option('#scenario',k);ready()
        print(k,p.locator('#status').inner_text(),p.evaluate('run.metrics.calls'))
        if k=='hidden':
            p.check('#truth');p.uncheck('#truth')
        if k=='sealed':assert p.evaluate('!run.ok')
    p.click('[data-mode=wall]')
    # Click a known cell in the rotated map. Screen pixels depend on the camera.
    x,y=p.evaluate("stage.project([10,10,0])")
    p.locator('#grid').click(position={'x':x,'y':y});ready()
    assert p.evaluate("map.walls[10+10*map.W]===1 && map.walls.reduce((a,b)=>a+b)===1")
    p.click('[data-mode=view]')
    p.set_input_files('#file',tmp/'roundtrip.json')
    p.wait_for_function("run?.metrics.J===58680")
    p.set_input_files('#file',root/'examples'/'clutter-106.json')
    p.wait_for_function("run?.metrics.E===11998")
    p.select_option('#vision','5');ready()
    assert p.evaluate('run.metrics.E===17746 && run.ok')
    p.select_option('#vision','0');ready()
    assert p.evaluate('run.metrics.E===8300 && run.ok')
    p.select_option('#scenario','fork');ready()
    p.locator('#advanced summary').click()
    p.select_option('#library','short');ready()
    assert p.evaluate("run.metrics.D===59 && run.metrics.transfers===0")
    p.click('#reset');ready()
    p.select_option('#physics','si');ready()
    assert p.evaluate('run.metrics.D===59 && run.metrics.E===5487')
    p.locator('#drivePanel').screenshot(path=tmp/'physics.png')
    p.locator('#tuning summary').click()
    p.fill('#si-grip','0.01');p.press('#si-grip','Enter');ready()
    assert p.evaluate("!run.ok && run.reason.includes('traction')")
    p.click('#nominal');ready()
    assert p.evaluate("run.ok && run.options.physics!==null")
    p.select_option('#scenario','tunnel');ready()
    p.select_option('#physics','si');ready()
    p.click('#jump')
    p.locator('#phase').evaluate("e=>{e.value=.999;e.dispatchEvent(new Event('input'))}")
    assert p.evaluate('run.metrics.transfers===16 && run.metrics.E===13387')
    p.select_option('#scenario','fork');ready()
    p.set_viewport_size({'width':390,'height':844})
    p.screenshot(path=tmp/'mobile.png',full_page=True)
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors,errors
    print('Interface checks passed.')
    browser.close()

