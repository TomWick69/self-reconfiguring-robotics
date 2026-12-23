"""Run with Playwright and Chrome. Plan, watch and compare crossings of whole swarms."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
page = (root / 'Crossing.html').as_uri()
READY = "typeof planner !== 'undefined' && !planner.busy && !!run"

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    errors = []

    def visit(query='', size=(1366, 850)):
        p = Reach(browser.new_page(reduced_motion='reduce', viewport={'width': size[0], 'height': size[1]}))
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        p.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
        p.goto(page + query)
        p.wait_for_function(READY)
        return p

    def settle(p):
        p.wait_for_function(READY)
        p.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        assert not errors, errors

    def slide(p, selector, value):
        p.reach(selector)
        p.locator(selector).evaluate(
            "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) }", value)
        settle(p)

    p = visit()
    settle(p)

    # The first view shows a finished plan in the middle of the crossing.
    assert p.inner_text('#status') == 'Crossed'
    assert p.inner_text('#dimensions') == '96 modules in 4 lanes'
    assert p.input_value('#scenario') == 'wall' and p.input_value('#solid') == 'hexagon'
    assert p.evaluate('run.events.length === run.metrics.moves && now > 0 && now < run.beats')

    # Drawn positions follow the plan at the start, between two beats and at the end.
    assert p.evaluate("""() => {
      const last = run.modules.map(m => m.at);
      for (const e of run.events) last[e.id] = e.to;
      const off = (id, at) => Math.hypot(...scene.where(id).map((x, k) => x - at[k]));
      seek(0);
      if (run.modules.some((m, id) => off(id, m.at) > 1e-6)) return false;
      const e = run.events[Math.floor(run.events.length / 2)], arm = Math.hypot(...e.from.map((x, k) => x - e.p[k]));
      seek(e.t + e.d / 2);
      if (Math.abs(off(e.id, e.p) - arm) > 1e-6) return false;
      seek(run.beats);
      return last.every((at, id) => off(id, at) < 1e-6) && last.every(at => at[0] > run.course.exit);
    }""")
    assert p.is_disabled('#next') and p.input_value('#timeline') == p.get_attribute('#timeline', 'max')
    print('The drawn swarm matches its plan.')

    # Playback controls.
    p.click('#back')
    assert p.is_enabled('#next')
    slide(p, '#timeline', 40)
    assert p.inner_text('#position').startswith('40 / ')
    p.click('#next')
    assert p.inner_text('#position').startswith('41 / ')
    p.keyboard.press('ArrowLeft')
    assert p.inner_text('#position').startswith('40 / ')
    p.click('#play')
    p.wait_for_function("+$('timeline').value > 41")
    p.click('#play')
    here = p.inner_text('#position')
    p.wait_for_timeout(150)
    assert p.inner_text('#position') == here
    settle(p)

    # Pick a module, read what it does and follow it.
    x, y = p.evaluate("""() => {
      const box = $('grid').getBoundingClientRect(), top = run.modules.keys().toArray()
        .map(id => ({ id, at: scene.locate(id), height: scene.where(id)[2] }))
        .sort((a, b) => b.height - a.height)[0];
      return [box.x + top.at[0], box.y + top.at[1]];
    }""")
    p.mouse.click(x, y)
    settle(p)
    assert p.is_visible('#pick') and p.inner_text('#picked').startswith('Module ')
    assert 'Height ' in p.inner_text('#pickedInfo') and 'Lane ' in p.inner_text('#pickedInfo')
    p.click('#track')
    settle(p)
    p.click('#next')
    p.keyboard.press('Escape')
    assert p.is_hidden('#pick')

    # Camera and drawing options.
    for box in ('#xray', '#route', '#tinted', '#lighting'):
        p.click(box)
        settle(p)
    for name in ('top', 'side', 'front', 'iso'):
        p.select_option('#view', name)
        settle(p)
    p.click('#focus')
    assert p.get_attribute('#focus', 'aria-pressed') == 'false'
    p.click('#fit')
    settle(p)
    p.click('#reset')
    settle(p)
    print('Playback, picking and views work.')

    # Sharing energy: the siphon gait never costs more, and nothing beats the limit.
    p.click('#siphon')
    settle(p)
    step = p.evaluate('numbers.step')
    assert p.evaluate('run === plan.run')
    p.click('#siphon')
    settle(p)
    best = p.evaluate('numbers.siphon')
    assert best < step / 2 and best >= p.evaluate('numbers.least') - 1e-9
    assert p.locator('#bars > div').count() == 4 and p.is_hidden('#tune')
    slide(p, '#delay', 0)
    assert abs(p.evaluate('numbers.siphon') - step) < 1e-6 and p.is_visible('#tune')
    p.click('#tune')
    settle(p)
    assert abs(p.evaluate('numbers.siphon') - best) < 1e-9

    # Lanes that listen to the line spread out by themselves and do almost as well.
    p.click('[data-timing=self]')
    settle(p)
    assert p.is_hidden('#delay') and p.is_hidden('#tune')
    assert p.evaluate('numbers.siphon') < 1.15 * best
    assert p.evaluate('Math.max(...delays(0))') < .05
    assert p.evaluate('delays(.25).sort((a, b) => a - b).every((d, i) => Math.abs(d - i / 4) < .1)')
    p.click('[data-timing=set]')
    settle(p)
    assert p.is_visible('#delay') and abs(p.evaluate('numbers.siphon') - best) < 1e-9
    slide(p, '#share', 0)
    assert abs(p.evaluate('numbers.step - numbers.apart')) < .02 * p.evaluate('numbers.apart')
    slide(p, '#share', 80)
    b = p.locator('#power').bounding_box()
    before = p.inner_text('#moment')
    p.mouse.move(b['x'] + b['width'] * .85, b['y'] + b['height'] / 2)
    assert p.inner_text('#moment') != before
    p.mouse.click(b['x'] + b['width'] * .85, b['y'] + b['height'] / 2)
    settle(p)
    print('The energy panel agrees with the plan.')

    # Every obstacle works with the suggested stance.
    kinds = p.evaluate('Object.keys(courses)')
    assert len(kinds) == 9
    for solid in ('dodecahedron', 'triangle', 'cube'):
        p.select_option('#solid', solid)
        settle(p)
        for kind in kinds if solid == 'cube' else ('window', 'around', 'ledge'):
            p.select_option('#scenario', kind)
            settle(p)
            assert p.inner_text('#status') == 'Crossed', (solid, kind)

    # A swarm that cannot cross says why and offers a way out.
    p.select_option('#scenario', 'wall')
    p.select_option('#stance', 'flat')
    settle(p)
    assert p.inner_text('#status') == 'Cannot cross' and '0.41 below the floor' in p.inner_text('#reason')
    assert p.is_disabled('#play') and p.inner_text('#position') == 'No moves'
    p.click('#remedy')
    settle(p)
    assert p.inner_text('#status') == 'Crossed' and p.is_hidden('#reason')
    p.select_option('#solid', 'octahedron')
    settle(p)
    assert 'twisted' in p.inner_text('#reason') and p.is_hidden('#remedy')
    p.click('[data-solid=hexagon]')
    settle(p)
    assert p.inner_text('#status') == 'Crossed'

    # Sizes, modules and lanes plan again.
    slide(p, '#lanes', 2)
    slide(p, '#count', 48)
    slide(p, '[data-size=height]', 2)
    assert p.inner_text('#dimensions') == '48 modules in 2 lanes'
    assert p.evaluate('run.course.boxes.find(b => b.tag === "wall").high[2]') < 3

    # Compare every shape on the same obstacle, then open one of them.
    p.click('#compare')
    p.wait_for_function("$('benchState').textContent === 'Comparison complete.'")
    assert p.locator('#rows tr').count() == 4 and 'Cannot' not in p.inner_text('#rows')
    p.click('#rows tr:nth-child(4) button')
    settle(p)
    assert p.input_value('#solid') == 'dodecahedron' and p.is_hidden('#modal')
    with p.expect_download() as saved:
        p.click('#mapPhoto')
    assert saved.value.suggested_filename == 'morph-crossing.png'
    print('Obstacles, shapes, failures and the comparison work.')

    # A link opens a certain crossing, and wrong values are ignored.
    q = visit('?course=gap&shape=cube&modules=48&lanes=2&gap=3&siphon=0')
    assert q.inner_text('#scenario option:checked') == 'Across a gap'
    assert q.inner_text('#dimensions') == '48 modules in 2 lanes'
    assert q.evaluate('!o.siphon && o.options.gap === 3')
    q = visit('?course=constructor&shape=__proto__&modules=1e9&lanes=-1&height=NaN')
    assert q.inner_text('#dimensions') == '96 modules in 4 lanes' and q.input_value('#scenario') == 'wall'

    # Cubes are faster if they may leave their lane, so the planner pairs them instead.
    q = visit('?shape=cube&modules=64&lanes=2&timing=self')
    q.click('#panelToggle')
    q.click('[data-scroll=energy]')
    assert q.is_visible('#siphon') and q.is_hidden('#delayBox')
    assert q.evaluate('numbers.siphon < numbers.step')

    # Phone layout.
    q = visit(size=(390, 844))
    settle(q)
    assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')
    q.click('#panelToggle')
    q.click('[data-scroll=energy]')
    assert q.is_visible('#siphon')
    assert not errors, errors
    browser.close()
print('Crossing browser checks passed.')
