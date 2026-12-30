"""Run with Playwright and Chrome. Watch robots explore, read their memory and compare them."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
page = (root / 'Explorer.html').as_uri()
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

    # The first view shows a robot on its way through a world that it does not know.
    assert p.inner_text('#status') == 'Arrived' and p.inner_text('#dimensions') == '8 modules'
    assert p.input_value('#scenario') == 'medley' and p.input_value('#mind') == 'learn'
    assert p.evaluate('now > 0 && now < run.ticks && run.ok')
    assert p.inner_text('#reason') and p.inner_text('#reasonMore')

    # The drawn modules stand exactly where the trip puts them, and never touch on the way.
    assert p.evaluate("""() => {
      const list = library(run.options.n).list, text = cells => cells.map(c => c.map(Math.round).join()).sort().join(' '),
        at = ({ p, s }) => list[s].cells.map(([x, y]) => [x + p % W, y + Math.floor(p / W)]);
      for (const s of run.steps) {
        if (text(scene.places(s.t)) !== text(at(s.from))) return 'start of ' + s.t;
        if (text(scene.places(s.t + s.d - 1e-9)) !== text(at(s.to))) return 'end of ' + s.t;
        for (let k = 1; k < 8; k++) {
          const now = scene.places(s.t + s.d * k / 8);
          for (let i = 0; i < now.length; i++)
            for (let j = 0; j < i; j++)
              if (Math.max(Math.abs(now[i][0] - now[j][0]), Math.abs(now[i][1] - now[j][1])) < 1 - 1e-6) return 'two in one place at ' + s.t;
        }
      }
      return 'fine';
    }""") == 'fine'

    # The film never shows more than the robot has seen, and what it calls proven stays free.
    assert p.evaluate("""() => {
      const { film, world } = trip, known = new Set(world.given), good = new Set();
      for (let t = 0; t < film.frames; t++) {
        for (const e of run.log[t] ?? []) {
          known.add(e >> 4);
          if (good.has(e >> 4) && (e & 15) !== FREE) return 'moved after its proof at ' + t;
        }
        for (let c = 0; c < W * H; c++) {
          const what = film.state[t * W * H + c] & 7;
          if (what === PROVEN && world.ground[c] !== CRACKED) good.add(c);
          if (what !== HIDDEN && what !== SOLID && !known.has(c)) return 'too early at ' + t;
          if (what === SOLID && world.ground[c] !== WALL && world.ground[c] !== POST) return 'no wall at ' + t;
        }
      }
      return good.size > 200 ? 'fine' : 'too little';
    }""") == 'fine'
    print('The drawn robot and its knowledge match the trip.')

    # Playback controls.
    slide(p, '#timeline', 40)
    assert p.inner_text('#position').startswith('40 / ')
    p.click('#next')
    assert p.inner_text('#position').startswith('41 / ')
    p.click('#back')
    p.keyboard.press('ArrowRight')
    assert p.inner_text('#position').startswith('41 / ')
    p.click('#play')
    p.wait_for_function("+$('timeline').value > 43")
    p.click('#play')
    here = p.inner_text('#position')
    p.wait_for_timeout(150)
    assert p.inner_text('#position') == here
    p.evaluate('seek(run.ticks)')
    assert p.is_disabled('#next') and p.inner_text('#reason') == 'Arrived'
    p.evaluate('seek(0)')
    assert p.is_disabled('#back')
    settle(p)

    # Every moment has an explanation.
    said = p.evaluate("""() => {
      const said = new Set();
      for (let t = 0; t <= run.ticks; t++) { seek(t); said.add($('reason').textContent); if (!$('reasonMore').textContent) return ['nothing at ' + t]; }
      return [...said];
    }""")
    assert {'Watching', 'Crossing', 'Changing its shape', 'Waiting for the right moment', 'Arrived'} <= set(said), said

    # Select a tile that moves, and that the robot sees often again, and read what it remembers about it.
    p.evaluate('seek(Math.floor(run.ticks / 2))')
    p.click('#panelToggle')
    p.click('[data-scroll=recall]')
    settle(p)
    x, y = p.evaluate("""() => {
      const box = $('grid').getBoundingClientRect(), row = Math.floor(now) * W * H,
        often = c => looks(c).filter(([t]) => t > now).length > 40,
        hits = [...Array(W * H).keys()].filter(c => (trip.film.state[row + c] & 7) === MOVES && trip.film.state[row + c] & SETTLED && often(c));
      for (const c of hits) {
        const [x, y] = scene.locate(c), at = [box.x + x, box.y + y];
        if (document.elementFromPoint(...at) !== $('grid')) continue;
        scene.select(c);
        if (/repeats every/.test($('verdict').textContent)) { const all = at; scene.select(-1); return all; }
      }
      return [0, 0];
    }""")
    p.mouse.click(x, y)
    settle(p)
    assert p.evaluate('scene.selected >= 0') and p.inner_text('#cellName').startswith('Tile ')
    assert 'Certain for good. It repeats every ' in p.inner_text('#verdict'), p.inner_text('#verdict')
    assert p.locator('#suspects button').count() == 24 and p.locator('#suspects .out').count() > 0
    assert p.locator('#forecast rect.open').count() == 0
    # What it expects is what really happens later.
    assert p.evaluate("""() => {
      const at = present(), c = scene.selected, { one } = remember(c, at);
      let checked = 0;
      for (const [t, q] of looks(c)) if (t > at) { checked++; if (one.tell(c, t) !== q) return false; }
      return checked > 40;
    }""")
    # A rhythm that is out shows two answers in one column.
    p.click('#suspects .out')
    assert 'cannot be' in p.inner_text('#foldHelp') and p.locator('#folded .clash').count() > 0
    p.click('#suspects button:not(.out)')
    assert 'still fits' in p.inner_text('#foldHelp') and p.locator('#folded .clash').count() == 0
    # Early on the same tile is open or unknown.
    p.evaluate("seek(trip.film.state.findIndex((s, i) => i % (W * H) === scene.selected && (s & 7) === MOVES) / (W * H) | 0)")
    assert 'fit' in p.inner_text('#verdict') or 'left' in p.inner_text('#verdict'), p.inner_text('#verdict')
    p.keyboard.press('Escape')
    assert p.evaluate('scene.selected') == -1
    print('Playback, explanations and the memory of a tile work.')

    # Camera and drawing options.
    for box in ('#truth', '#route', '#lighting'):
        p.click(box)
        settle(p)
        p.click(box)
    for name in p.evaluate("[...$('view').options].map(o => o.value).filter(v => v && v !== 'custom')"):
        p.select_option('#view', name)
        settle(p)
    p.click('#focus')
    p.click('#next')
    settle(p)
    p.click('#fit')
    settle(p)

    # Every world, and the ways in which a trip can end.
    kinds = p.evaluate("[...$('scenario').options].map(o => o.value)")
    assert len(kinds) == 13
    for kind in kinds:
        p.select_option('#scenario', kind)
        settle(p)
        assert p.inner_text('#status') == 'Arrived', kind
        assert p.evaluate('scene.places(run.ticks).length') == 8
    p.select_option('#scenario', 'medley')
    settle(p)
    slow = p.evaluate('run.ticks')
    ends = {}
    for mind in p.evaluate("[...$('mind').options].map(o => o.value)"):
        p.select_option('#mind', mind)
        settle(p)
        ends[mind] = p.inner_text('#status')
        p.evaluate('seek(run.ticks)')
        assert p.inner_text('#reason') == ends[mind]
    assert ends == {'learn': 'Arrived', 'guess': 'Was hit', 'avoid': 'Found no way', 'react': 'Was hit', 'know': 'Arrived'}, ends
    assert p.evaluate('run.ticks') < slow
    p.click('#reset')
    settle(p)

    # A wrong idea of the longest rhythm makes a careful robot careless.
    slide(p, '#bound', 12)
    assert p.inner_text('#status') == 'Was hit' and 'can be hit' in p.inner_text('#risk')
    p.click('#reset')
    settle(p)
    assert p.inner_text('#status') == 'Arrived' and 'never hit' in p.inner_text('#risk')

    # Bodies, sight and worlds.
    slide(p, '#count', 6)
    assert p.inner_text('#dimensions') == '6 modules'
    slide(p, '#sight', 12)
    assert p.evaluate('run.options.sight') == 12
    p.click('#flexible')
    settle(p)
    assert p.evaluate("run.steps.every(s => s.kind !== 'change')")
    p.click('#reset')
    settle(p)
    p.select_option('#scenario', 'crowd')
    settle(p)
    people = p.evaluate('trip.world.guests.length')
    slide(p, '[data-size=crowd]', 16)
    assert p.evaluate('trip.world.guests.length') > people
    before = p.inner_text('#seed')
    p.click('#regen')
    settle(p)
    assert p.inner_text('#seed') != before
    print('Worlds, robots, assumptions and bodies work.')

    # Compare all robots in the same world, then watch one of them.
    p.select_option('#scenario', 'presses')
    settle(p)
    p.click('#reset')
    settle(p)
    p.click('#compare')
    p.wait_for_function("$('benchState').textContent === 'Comparison complete.'")
    assert p.locator('#rows tr').count() == 5
    p.click('#rows tr:nth-child(5) button')
    settle(p)
    assert p.input_value('#mind') == 'know' and p.is_hidden('#modal') and p.inner_text('#status') == 'Arrived'
    with p.expect_download() as saved:
        p.click('#mapPhoto')
    assert saved.value.suggested_filename == 'morph-explorer.png'
    print('The comparison and the picture work.')

    # A link opens a certain moment, and wrong values are ignored.
    q = visit('?world=tide&seed=7&modules=6&sight=10&t=60')
    assert q.inner_text('#scenario option:checked') == 'Rising tide' and q.inner_text('#seed') == 'World 7'
    assert q.inner_text('#dimensions') == '6 modules' and q.inner_text('#position').startswith('60 / ')
    q = visit('?world=constructor&seed=-4&mind=__proto__&modules=1e9&sight=NaN&bound=99&watch=0&t=-1')
    assert q.input_value('#scenario') == 'medley' and q.input_value('#mind') == 'learn'
    assert q.inner_text('#dimensions') == '8 modules' and q.evaluate('o.bound === 24 && o.watch === null')

    # Phone layout.
    for width in (390, 360):
        q = visit(size=(width, 780))
        settle(q)
        assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')
        q.click('#panelToggle')
        q.click('[data-scroll=recall]')
        assert q.is_visible('#recall') and q.is_visible('nav .explorer')
    assert not errors, errors
    browser.close()
print('Explorer browser checks passed.')
