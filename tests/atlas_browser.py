"""Exercise the standalone cross-family viewer against the published CSV."""
from pathlib import Path
import csv,json
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]
tmp=base/'tmp'
tmp.mkdir(exist_ok=True)
with open(base/'results'/'family-study.csv',encoding='utf8') as f:
    rows=list(csv.DictReader(f))
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True)
    p=browser.new_page(viewport={'width':1310,'height':830})
    errors=[]
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.goto((base/'Robot Atlas.html').as_uri())
    assert not errors,errors
    p.screenshot(path=tmp/'atlas.png',full_page=True)
    p.click('#next');p.click('#prev');p.click('#play')
    p.wait_for_function('i>0',timeout=5000);p.click('#play')
    def slider(name,v):
        p.locator('#'+name).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input'))}",v)
    for key in ['hinge','track','dock','cube','hex']:
        p.select_option('#model',key)
        rec=next(x for x in rows if x['key']==key and x['kind']=='slot' and x['budget']=='40' and x['seed']=='0')
        assert p.evaluate('r.J')==int(rec['score'])
        slider('step',100);assert 'Goal' in p.inner_text('#state')
        p.check('#locked');assert p.evaluate('r.ok')==bool(int(rec['fixedOK']))
        p.uncheck('#locked')
        slider('budget',0);assert not p.evaluate('r.ok')
        slider('budget',40)
        if key=='cube':
            p.select_option('#layer','3')
            assert '3' in p.inner_text('#plane')
            p.select_option('#layer','')
            p.screenshot(path=tmp/'cube.png',full_page=True)
    slider('budget',18);assert p.evaluate('r.J')==126
    slider('budget',20);assert p.evaluate('r.J')==116
    p.screenshot(path=tmp/'hex.png',full_page=True)
    with p.expect_download() as dl:p.click('#export')
    assert json.loads(Path(dl.value.path()).read_text())['result']['J']==116
    p.select_option('#scenario','clutter');p.select_option('#seed','4')
    p.select_option('#scenario','sealed');assert not p.evaluate('r.ok')
    p.set_viewport_size({'width':390,'height':844})
    p.screenshot(path=tmp/'atlas-phone.png',full_page=True)
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors,errors
    print('All five atlas models, constraints, playback, export and small-screen layout passed.')
    browser.close()
