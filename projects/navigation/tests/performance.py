"""Report local offline timings without asserting machine-dependent thresholds."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    page = Reach(browser.new_page(viewport={'width': 1440, 'height': 920}, offline=True,
                                  reduced_motion='reduce'))
    for name in ['Morph Lab', 'Robot Atlas']:
        path = root / (name+'.html')
        page.goto(path.as_uri())
        page.wait_for_function("typeof planner !== 'undefined' && !planner.busy && (atlasPage ? !!r : !!run)")
        timings = page.evaluate("""async () => {
          const frame = () => new Promise(resolve=>requestAnimationFrame(resolve));
          await frame(); await frame();
          const solved = performance.now();
          const start = performance.now();
          for (let j=0;j<200;j++){
            if (atlasPage) fraction = j/200;
            else frac = j/200;
            if (atlasPage) redraw();
            else draw();
          }
          return {
            interactive: Math.round(performance.getEntriesByType('navigation')[0].domInteractive),
            paintedAndSolved: Math.round(solved),
            redraw: +((performance.now()-start)/200).toFixed(3)
          };
        }""")
        if name == 'Robot Atlas':
            for cold in [True, False]:
                duration = page.evaluate("""()=>{
                  const t = performance.now();
                  $('gallery').click();
                  return +(performance.now()-t).toFixed(2);
                }""")
                timings['galleryCold' if cold else 'galleryWarm'] = duration
                page.wait_for_function("""() => {
                  const photos = Array.from(document.querySelectorAll('#demoCards img'));
                  return photos.length===4 && photos.every(i=>i.naturalWidth===520)
                }""")
                page.click('#close')
        print(name, path.stat().st_size, 'bytes. Timings in ms', timings)
    browser.close()
