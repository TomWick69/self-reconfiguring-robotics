"""Run with Playwright and Chrome. Do to the swarm everything that a person can do, and look at what the page
shows. Four parts do not depend on each other. Names after the command run only some of them:
python tests/browser.py tools wishes views looks"""
import math
import struct
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root.parent / 'shaping/tests'))
from reach import Reach  # noqa: E402

page = (root / 'Healer.html').as_uri()
READY = "typeof film !== 'undefined' && !!scene && film.end >= %d && !link.busy && !skipping"

# Compares the drawn modules with what the world has told. Whole ticks must be exact. In between no two
# cubes may touch: they are one cell wide, so along some axis they are at least one cell apart.
CHECK = """fine => {
  let wrong = 0, closest = Infinity, moments = 0;
  for (let t = film.first; t < film.end; t++) for (let part = 0; part < fine; part++) {
    // Pieces that have been carried away glide to their new place for a moment.
    if (film.blows.some(b => b.by && t + 1 > b.t && t - b.t < 4)) continue;
    seek(t + part / fine);
    const f = film.shot(now).answer.frame, all = [...f.id].map(id => scene.where(id));
    if (!part) all.forEach((p, i) => p.forEach((x, k) => { if (Math.abs(x - f.cell[3 * i + k]) > 1e-5) wrong++; }));
    for (let a = 0; a < all.length; a++) for (let b = 0; b < a; b++) {
      const p = all[a], q = all[b];
      closest = Math.min(closest, Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])));
    }
    moments++;
  }
  return { wrong, closest, moments };
}"""
# The robots of the present moment: how many modules, and where they are.
ROBOTS = """() => { const { frame: f, robots } = film.shot(film.end).answer; return robots.map(r => {
  const cells = partOf(f, find(f, r.first)).map(i => Array.from(f.cell.subarray(3 * i, 3 * i + 3))), c = k => cells.map(x => x[k]);
  return { n: r.n, state: r.state, cells, low: [0, 1, 2].map(k => Math.min(...c(k))), high: [0, 1, 2].map(k => Math.max(...c(k))) };
}).sort((a, b) => b.n - a.n) }"""
SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><image href="http://127.0.0.1:9/secret.png" width="1" height="1"/>' \
      '<path d="M50 5 61 38 96 38 68 59 79 92 50 72 21 92 32 59 4 38 39 38z"/></svg>'


def box(x, y, z, w, d, h):
    """Six sides of a box as triangles."""
    p = [(x + a * w, y + b * d, z + c * h) for c in (0, 1) for b in (0, 1) for a in (0, 1)]
    quads = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return [t for a, b, c, d in quads for t in ((p[a], p[b], p[c]), (p[a], p[c], p[d]))]


TABLE = [t for part in [(0, 0, 5, 10, 6, 1), (0, 0, 0, 1, 1, 5), (9, 0, 0, 1, 1, 5), (0, 5, 0, 1, 1, 5), (9, 5, 0, 1, 1, 5)]
         for t in box(*part)]
OBJ = '\n'.join('v %g %g %g' % v for t in TABLE for v in t) + '\n' + '\n'.join(
    'f %d %d %d' % (3 * i + 1, 3 * i + 2, 3 * i + 3) for i in range(len(TABLE)))


def heart(t):
    return (16 * math.sin(t) ** 3 / 44,
            (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2) / 44)


with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    errors = []
    folder = Path(folder)

    def visit(query='', size=(1366, 850), motion='reduce', script=None, touch=False, t=0):
        p = Reach(browser.new_page(reduced_motion=motion, has_touch=touch,
                                   viewport={'width': size[0], 'height': size[1]}))
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        p.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
        if script:
            p.add_init_script(script)
        p.goto(page + query)
        p.wait_for_function(READY % t)
        return p

    def settle(p):
        """Wait until everything that was asked for has happened and is on the screen."""
        p.wait_for_function(READY % 0)
        p.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        p.wait_for_function(READY % 0)
        assert not errors, errors

    def whole(p, robots=1):
        """Let time pass until every robot is whole, and look whether the page says so."""
        settle(p)
        want = 'Whole' if robots == 1 else 'All are whole'
        if p.inner_text('#status') != want:
            p.keyboard.press('e')
            p.wait_for_function(
                "want => skipping || (!link.busy && document.getElementById('status').textContent === want)",
                arg=want,
            )
            # A slow computer may take a while for some hundred ticks.
            p.wait_for_function(READY % 0, timeout=180000)
            settle(p)
        assert p.inner_text('#status') == want, p.inner_text('#status')
        assert p.inner_text('#auditNow') == 'PASS' and p.inner_text('#robotsNow') == str(robots)
        n, home = (int(p.inner_text(s).split()[0]) for s in ('#size', '#placed'))
        assert n == home
        return p.evaluate(ROBOTS)

    def slide(p, selector, value):
        p.reach(selector)
        p.locator(selector).evaluate(
            "(e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })) }", value)

    def spot(p, cell):
        x, y = p.evaluate('cell => scene.locate(cell)', cell)
        b = p.locator('#grid').bounding_box()
        return b['x'] + x, b['y'] + y

    def drag(p, points, steps=6):
        p.mouse.move(*points[0])
        p.mouse.down()
        for at in points[1:]:
            p.mouse.move(*at, steps=steps)
        p.mouse.up()

    def story(p):
        p.click('[data-scroll=tale]')
        return p.inner_text('#story > li:first-child')

    def title(p):
        return p.inner_text('#target option:checked')

    def ask(p, text):
        p.fill('#wish', text)
        p.press('#wish', 'Enter')
        settle(p)
        return title(p)

    def tools():
        p = visit('?n=96')
        assert title(p) == 'Heart' and p.inner_text('#size') == '96 modules' and p.inner_text('#auditNow') == 'PASS'
        [robot] = whole(p)
        assert '96 modules in a heap' in story(p) and 'All 96 are counted' in story(p) and 'Whole after' in story(p)
        found = p.evaluate(CHECK, 4)
        assert found['wrong'] == 0 and found['closest'] > 1 - 1e-5 and found['moments'] > 60, found
        p.evaluate('seek(film.end)')
        print('The drawn swarm is where the world says, and no two modules overlap.')

        # Smash. The modules that would break off turn red before the click.
        top = max(robot['cells'], key=lambda c: (c[2], -c[1]))
        x, y = spot(p, [top[0], top[1], top[2] + .5])
        p.mouse.move(x, y)
        hot = p.evaluate('shown.hot.size')
        assert hot > 3
        p.mouse.click(x, y)
        [robot] = whole(p)
        assert robot['n'] == 96 - hot and '%d modules broken off' % hot in story(p)
        assert 'notice that a neighbor is gone' in story(p) and 'Whole again' in story(p)
        assert p.locator('#ticks i').count() == 1
        # The slider makes the blow larger, and a click beside the robot does nothing.
        p.mouse.move(x, y)
        slide(p, '#reach', 5)
        assert p.inner_text('#reachValue') == 'Large'
        p.mouse.click(*spot(p, [-5, -3, -.5]))
        assert 'Click on a robot' in p.inner_text('#notice') and p.evaluate(ROBOTS)[0]['n'] == 96 - hot

        # Cut with a stroke through the picture.
        p.click('[data-tool=cut]')
        assert p.evaluate("getComputedStyle($('amount')).visibility") == 'hidden'
        a, b = spot(p, [.3, 0, robot['high'][2] + 2.5]), spot(p, [.3, 0, -1.5])
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*b, steps=8)
        assert p.is_visible('#knife') and p.evaluate('shown.cold.size') > 20
        p.mouse.up()
        assert not p.is_visible('#knife')
        big, small = whole(p, 2)
        assert big['n'] + small['n'] == 96 - hot and 'Cut in two' in story(p)
        # A stroke beside the robot cuts nothing.
        drag(p, [(860, 110), (980, 150)])
        assert 'Draw a line' in p.inner_text('#notice') and len(p.evaluate(ROBOTS)) == 2

        # Carry one of them until both touch, and they are one again.
        p.click('[data-tool=carry]')
        near = min(small['cells'], key=lambda c: (c[1], abs(c[2] - 2)))
        gap = big['low'][0] - small['high'][0] - 1 if small['high'][0] < big['low'][0] else big['high'][0] + 1 - small['low'][0]
        front = [near[0], near[1] - .5, near[2]]
        drag(p, [spot(p, front), spot(p, [front[0] + gap / 2, *front[1:]]), spot(p, [front[0] + gap, *front[1:]])])
        settle(p)
        robots = p.evaluate(ROBOTS)
        if len(robots) == 2:  # Round shapes may touch only one cell further.
            big, small = robots
            way = 1 if small['high'][0] < big['low'][0] else -1
            near = min(small['cells'], key=lambda c: (c[1], abs(c[2] - 2)))
            front = [near[0], near[1] - .5, near[2]]
            drag(p, [spot(p, front), spot(p, [front[0] + way, *front[1:]])])
        [robot] = whole(p)
        assert robot['n'] == 96 - hot and 'carried away' in story(p) and 'touch each other and are one' in story(p)
        print('Smash, cut and carry work, and the robots heal.')

        # Feed. The new modules are shown before the click.
        p.click('[data-tool=feed]')
        slide(p, '#reach', 12)
        foot = min(robot['cells'], key=lambda c: (c[1], c[2]))
        x, y = spot(p, [foot[0], foot[1] - .5, foot[2]])
        p.mouse.move(x, y)
        assert p.evaluate('shown.cells.length') == 12
        p.mouse.click(x, y)
        [robot] = whole(p)
        assert robot['n'] == 108 - hot and '12 modules added' in story(p)

        # A flag, and away with it.
        p.click('[data-tool=flag]')
        p.mouse.click(*spot(p, [5, -6, -.5]))
        [robot] = whole(p)
        assert 'at the flag' in story(p) and p.evaluate('film.shot(film.end).answer.flag') == [5, -6]
        assert p.evaluate('film.shot(film.end).answer.robots[0].plan.at.join()') == '5,-6,0'
        assert title(p) == 'Heart'
        p.evaluate('scene.preset("top")')
        p.click('[data-tool=flag]')
        at = min(robot['cells'], key=lambda c: abs(c[0] - 5) + abs(c[1] + 6))
        top = max((c for c in robot['cells'] if c[:2] == at[:2]), key=lambda c: c[2])
        p.mouse.click(*spot(p, [top[0], top[1], top[2] + .5]))
        settle(p)
        if at[:2] == [5, -6]:
            assert p.evaluate('film.shot(film.end).answer.flag') is None
        p.evaluate('scene.preset("angled")')
        whole(p)
        print('Feeding and the flag work.')

        # Look into the mind of a module, and go on to its neighbors.
        p.keyboard.press('1')
        [robot] = p.evaluate(ROBOTS)
        front = min(robot['cells'], key=lambda c: (c[1], abs(c[0]) + abs(c[2] - 3)))
        p.mouse.click(*spot(p, [front[0], front[1] - .5, front[2]]))
        assert p.is_visible('#somebody') and p.is_visible('#pick')
        name = p.inner_text('#who')
        assert p.inner_text('#picked') == name and p.inner_text('#does') in ('Is at home', 'Is the head')
        assert p.locator('#net > g').count() == 6 and 'Follows' in p.inner_text('#knows')
        side = p.locator('#net > g[role=button]').first
        other = 'Module ' + side.get_attribute('data-id')
        side.click()
        assert p.inner_text('#who') == other != name
        p.keyboard.press('Escape')
        assert p.is_hidden('#pick') and p.is_visible('#nobody')

        # The numbers.
        p.click('[data-scroll=facts]')
        assert p.inner_text('#audit') == 'PASS' and 'every move' in p.inner_text('#verdict')
        assert p.locator('#activity path').count() >= 5 and 'million' in p.inner_text('#sums')
        chart = p.locator('#activity').bounding_box()
        p.mouse.click(chart['x'] + chart['width'] / 2, chart['y'] + chart['height'] / 2)
        assert p.evaluate('film.first + 5 < now && now < film.end - 5')

        # The keys do the same without aiming, also when nobody is left.
        n = p.evaluate(ROBOTS)[0]['n']
        p.keyboard.press('b')
        [robot] = whole(p)
        assert .7 * n < robot['n'] < .9 * n
        p.keyboard.press('x')
        assert len(whole(p, 2)) == 2
        p.keyboard.press('g')
        assert sum(r['n'] for r in whole(p, 2)) == robot['n'] + 16
        p.keyboard.press('r')
        p.wait_for_function('film.end < 3')
        settle(p)
        assert p.evaluate(ROBOTS)[0]['n'] == 96 and 'in a heap' in story(p) and p.locator('#story > li').count() == 1
        p.close()

        # Smash a small one completely. New modules on the empty floor begin anew.
        p = visit('?n=16&wish=cube')
        [robot] = whole(p)
        slide(p, '#reach', 5)
        middle = min(robot['cells'], key=lambda c: (c[1], abs(c[0]) + abs(c[2] - 1)))
        p.mouse.click(*spot(p, [middle[0], middle[1] - .5, middle[2]]))
        settle(p)
        assert p.inner_text('#status') == 'Nobody is left' and p.inner_text('#size') == '0 modules'
        p.keyboard.press('b')
        p.keyboard.press('x')
        p.keyboard.press('g')
        assert whole(p)[0]['n'] == 16
        p.close()
        print('Module, numbers and keys work.')

    def wishes():
        p = visit('?n=64')
        for text, name in [('a big chair', 'Chair'), ('haert', 'Heart'), ('🦀', 'Crab'), ('letter R', 'Letter R')]:
            assert ask(p, text) == name, (text, title(p))
            assert p.inner_text('#auditNow') == 'PASS' and p.input_value('#wish') == ''
            whole(p)
            assert 'A new wish: ' + name in story(p)
        assert 'HI' in ask(p, 'HI') and 'spell' in p.inner_text('#answer')
        whole(p)
        # The title follows the time.
        p.evaluate('seek(chapters.at(-1).t - 1)')
        assert title(p) == 'Letter R'
        p.select_option('#target', 'arch')
        settle(p)
        assert title(p) == 'Arch' and p.evaluate('now === film.end')
        whole(p)
        p.click('[data-scroll=tale]')
        p.click('#story > li:nth-child(2) button')
        assert 'HI' in title(p)
        p.fill('#wish', '')
        assert p.locator('#ideas [role=option]').count() == p.evaluate('SwarmKernel.presets.length + SwarmKernel.library.length')
        p.wait_for_selector('#ideas img')
        p.keyboard.press('Escape')
        # One after the other
        p.fill('#wish', 'star then ball then cube')
        p.press('#wish', 'Enter')
        for name in ('Star', 'Sphere', 'Cube'):
            p.wait_for_function("name => $('target').selectedOptions[0].text === name", arg=name)
        settle(p)
        # Whoever asks for something hollow gets it, and the next wish is solid again.
        for text, hollow in [('hollow heart', True), ('empty cube', False), ('chair', False), ('hollow sphere', False)]:
            ask(p, text)
            assert p.evaluate('o.hollow') == hollow, text
        # The switch in the setup holds for all wishes.
        p.evaluate("document.querySelector('[data-hollow=\"1\"]').click()")
        assert ask(p, 'chair') == 'Chair' and p.evaluate('o.hollow')
        p.evaluate("document.querySelector('[data-hollow=\"0\"]').click()")
        settle(p)
        print('Words, signs, letters and chains work, and the title follows the time.')

        # A drawing, a picture and a 3D file
        p.click('[data-way=draw]')
        pad = p.locator('.pad canvas').first.bounding_box()
        drag(p, [(pad['x'] + pad['width'] * (.5 + x), pad['y'] + pad['height'] * (.5 - y))
                 for x, y in [heart(2 * math.pi * i / 40) for i in range(41)]], 1)

        def seen():
            p.wait_for_function("!document.querySelector('.sketch').matches('.waiting') && !document.querySelector('.keep').disabled")
            return p.inner_text('.seen')

        def choose(path):
            with p.expect_file_chooser() as chooser:
                p.click('.sketch .drop')
            chooser.value.set_files(path)

        assert 'a heart' in seen()
        p.click('.keep')
        assert title(p) == 'My heart'
        whole(p)
        (folder / 'my_star.svg').write_text(SVG)
        (folder / 'table.obj').write_text(OBJ)
        p.click('[data-way=picture]')
        choose(folder / 'my_star.svg')
        assert 'a star' in seen()
        p.click('.keep')
        assert title(p) == 'my star'
        whole(p)
        p.click('[data-way=file]')
        choose(folder / 'table.obj')
        assert 'table' in seen()
        p.click('.keep')
        assert title(p) == 'table'
        whole(p)
        # What a person made stays in the list.
        assert p.locator('#target optgroup').first.get_attribute('label') == 'Yours'
        p.select_option('#target', label='My heart')
        whole(p)
        assert title(p) == 'My heart'
        print('Drawings, pictures and 3D files work.')

        # Setup
        p.click('[data-hollow="1"]')
        assert p.evaluate('o.hollow')
        whole(p)
        p.click('[data-hollow="0"]')
        assert not p.evaluate('o.hollow')
        slide(p, '#count', 40)
        p.wait_for_function('film.end < 5')
        settle(p)
        assert p.inner_text('#size') == '40 modules'
        p.select_option('#startPick', 'slab')
        settle(p)
        whole(p)
        slide(p, '#loss', .4)
        assert p.inner_text('#lossValue') == '40%'
        p.keyboard.press('b')
        whole(p)
        first = p.evaluate('film.end')
        slide(p, '#talk', 8)
        settle(p)
        p.wait_for_function('film.end < 5')
        whole(p)
        assert p.inner_text('#talkValue') == '8' and p.evaluate('film.end') != first
        p.click('#other')
        settle(p)
        assert p.evaluate('o.seed') == 2
        p.check('#storm')
        for _ in range(3):
            p.keyboard.press('e')
            p.wait_for_function('skipping')
            settle(p)
        p.evaluate('(async () => { while (film.end < 90) await tick(); seek(film.end); })()')
        p.wait_for_function('film.end >= 90')
        assert 'storm breaks off' in p.inner_text('#story') or 'storm breaks off' in story(p)
        p.uncheck('#storm')
        whole(p)
        p.close()
        print('Setup works: more modules, lost messages, fewer rounds, other dice, a storm.')

    def views():
        # It plays on by itself, unless somebody wants less motion.
        p = visit(motion='no-preference', t=16)
        at = p.evaluate('now')
        p.wait_for_function('now > %f' % (at + 1))
        p.click('#play')
        here = p.inner_text('#position')
        p.wait_for_timeout(200)
        assert p.inner_text('#position') == here
        # Step by step, back and forth
        p.evaluate('seek(12)')
        assert p.inner_text('#position') == '12'
        p.click('#next')
        p.keyboard.press('ArrowRight')
        assert p.inner_text('#position') == '14'
        p.click('#back')
        assert p.inner_text('#position') == '13'
        p.evaluate('seek(film.end)')
        end = p.evaluate('film.end')
        p.click('#next')
        p.wait_for_function('film.end === %d && now === film.end' % (end + 1))

        # Every view says what its colors mean.
        p.evaluate('seek(14)')
        for name, words in [('roles', 'Head'), ('names', 'Module'), ('tree', 'Close to the head'), ('smell', 'open place'), ('motion', 'Moving')]:
            p.select_option('#colors', name)
            settle(p)
            assert words in p.inner_text('#legend'), (name, p.inner_text('#legend'))
        p.select_option('#colors', 'names')
        assert p.evaluate("[...document.querySelectorAll('#legend b')].reduce((sum, b) => sum + +b.textContent, 0)") == 256

        # Every round of messages. Nobody moves before the last one.
        p.click('#lapse')
        p.wait_for_function('film.talk(now) && film.talk(now).at >= 3')
        p.click('#play')
        t = p.evaluate('Math.floor(now)')
        p.evaluate('t => seek(t + .8 * 20.5 / 36)', t)
        assert p.inner_text('#position') == '%d · round 21 of 36' % t
        f = p.evaluate("""() => { const f = film.shot(now).answer.frame;
          return [...f.id].every((id, i) => scene.where(id).every((x, k) => Math.abs(x - f.cell[3 * i + k]) < 1e-5)) }""")
        assert f
        p.evaluate('t => seek(t + .9)', t)
        assert 'they move' in p.inner_text('#position')
        p.click('#lapse')

        for switch in ('#ghost', '#trails', '#numbered', '#spin', '#lighting', '#projection'):
            p.click(switch)
            settle(p)
            p.click(switch)
        for name in ('top', 'side', 'front', 'back', 'iso', 'angled'):
            p.select_option('#view', name)
        p.click('#fit')
        p.keyboard.press('f')
        assert p.evaluate("document.body.classList.contains('expanded')")
        p.keyboard.press('Escape')
        assert not p.evaluate("document.body.classList.contains('expanded')")
        with p.expect_download() as saved:
            p.click('#photo')
        assert saved.value.suggested_filename == 'healer-heart.png'
        saved.value.save_as(folder / 'photo.png')
        photo = (folder / 'photo.png').read_bytes()
        wide, high = struct.unpack('>II', photo[16:24])
        w, h = p.evaluate("[$('grid').clientWidth, $('grid').clientHeight]")
        assert photo[:8] == b'\x89PNG\r\n\x1a\n' and wide >= w and abs(wide / high - w / h) < .01, (wide, high, w, h)
        plate = p.evaluate("fetch(scene.plate({ width: 640, height: 480, flat: true })).then(r => r.arrayBuffer()).then(b => [...new Uint8Array(b, 16, 8)])")
        assert plate == [0, 0, 2, 128, 0, 0, 1, 224]
        p.click('#theme')
        assert p.evaluate('document.documentElement.dataset.theme') == 'dark'
        settle(p)
        p.click('#guide')
        assert p.locator('#modal a[href="guides/guide-healing.pdf"]').count() == 1
        p.click('#close')
        p.close()
        print('Time, colors, slow motion, views and pictures work.')

        # Without workers the same code runs on the page.
        p = visit('?n=48', script="window.Worker = class { constructor() { throw Error('blocked') } }")
        assert ask(p, 'star') == 'Star'
        p.keyboard.press('b')
        whole(p)
        p.close()

        # A link opens a certain view, and wrong values are ignored.
        p = visit('?wish=chair&from=slab&n=80&loss=0.35&talk=16&seed=5&colors=roles&t=12&play=0', t=12)
        assert title(p) == 'Chair' and p.inner_text('#size') == '80 modules' and p.inner_text('#position') == '12'
        assert p.evaluate("[o.start, o.loss, o.talk, o.seed, $('colors').value].join()") == 'slab,0.35,16,5,roles'
        p.close()
        p = visit('?wish=__proto__&from=constructor&n=1e9&loss=2&talk=5&t=NaN&colors=x&seed=0')
        assert p.inner_text('#size') == '256 modules'
        assert p.evaluate("[o.start, o.loss, o.talk, o.seed, $('colors').value].join()") == 'cube,0,24,1,motion'
        p.close()
        p = visit('?wish=sphere&n=256&hollow=1&play=0')
        assert p.evaluate('o.hollow') and p.inner_text('#size') == '256 modules'
        whole(p)
        p.close()
        print('It works without workers, and links open a view.')

        # Phones
        for width in (390, 360):
            p = visit(size=(width, 780), touch=True)
            settle(p)
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
            outside = """() => [...document.querySelectorAll('button, select, input')].filter(e => {
              const b = e.getBoundingClientRect();
              return b.width && getComputedStyle(e).visibility === 'visible' && (b.left < -1 || b.right > innerWidth + 1);
            }).map(e => e.id || e.textContent)"""
            assert p.evaluate(outside) == []
            for tool in ('look', 'smash', 'kill', 'cut', 'carry', 'feed', 'flag'):
                p.click('[data-tool=%s]' % tool)
                assert p.evaluate(outside) == [], tool
            p.click('#panelToggle')
            for tab in ('tale', 'mind', 'facts', 'config'):
                p.click('[data-scroll=%s]' % tab)
                assert p.evaluate(outside) == [], tab
            p.click('#closePanel')
            p.click('#waysMenu [data-way=draw]')
            assert p.is_visible('.sketch') and p.evaluate(outside) == []
            p.click('#close')
            p.close()
        print('It fits on phones.')

    def looks():
        # Switch a module off. It stays where it is, and the others build around it.
        p = visit('?n=64&wish=cube')
        [robot] = whole(p)
        p.click('[data-tool=kill]')
        front = min(robot['cells'], key=lambda c: (c[1], abs(c[0]) + abs(c[2] - 2)))
        p.mouse.click(*spot(p, [front[0], front[1] - .5, front[2]]))
        settle(p)
        assert '1 dead' in p.inner_text('#size') and '63 modules' in p.inner_text('#size'), p.inner_text('#size')
        [robot] = whole(p)
        assert robot['n'] == 63
        dead = """() => { const f = film.shot(film.end).answer.frame;
          return Array.from({ length: f.n }, (_, i) => i).filter(i => SwarmKernel.ROLES[f.role[i]] === 'dead').map(i => Array.from(f.cell.subarray(3 * i, 3 * i + 3))) }"""
        assert p.evaluate(dead) == [front]
        p.close()
        print('Dead modules stay, and the others build around them.')

        # Natural colors, the cut and the load
        p = visit('?n=128&wish=heart&t=8&play=0', t=8)
        whole(p)
        # The first picture after a jump looks like the second one, also if the robot is larger or smaller than before.
        assert p.evaluate("""() => {
          const look = t => { seek(t); return scene.plate({ width: 480, height: 360, span: 24, center: [0, 0, 4] }); };
          return [0, film.end, 8, film.end - 4, film.end].filter(t => look(t) !== look(t));
        }""") == []
        settle(p)
        red = """() => scene.flat().filter(({ at }) => at).length && (async () => {
          const image = new Image();
          image.src = scene.plate({ width: 480, height: 360, span: 16 });
          await image.decode();
          const c = document.createElement('canvas'), g = c.getContext('2d');
          [c.width, c.height] = [480, 360];
          g.drawImage(image, 0, 0);
          const { data } = g.getImageData(0, 0, 480, 360);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] > 1.6 * data[i + 1] && data[i] > 1.6 * data[i + 2]) sum++;
          return sum;
        })()"""
        assert p.evaluate(red) < 50
        p.select_option('#colors', 'natural')
        settle(p)
        assert p.evaluate(red) > 3000 and 'On the way' in p.inner_text('#legend')
        shown = "() => { const f = film.shot(film.end).answer.frame; return [...f.id].filter(id => scene.where(id)).length }"
        assert p.evaluate(shown) == 128
        p.click('[data-cut=y]')
        settle(p)
        assert 20 < p.evaluate(shown) < 108
        p.click('[data-cut=""]')
        settle(p)
        assert p.evaluate(shown) == 128
        p.select_option('#colors', 'load')
        p.wait_for_function('!!film.shot(now).answer.frame.loads')
        settle(p)
        p.click('[data-scroll=facts]')
        assert 'weights' in p.inner_text('#legend') and 'Strongest pull' in p.inner_text('#burden')
        assert p.evaluate("""() => {
          const { values, most } = film.shot(now).answer.frame.loads, all = [...values.values()];
          return all.length === 128 && most > 1 && all.every(v => v >= 0 && v <= most);
        }""")
        p.close()
        print('Natural colors, the cut and the load work.')

        # A video of the last blow
        p = visit('?n=24&wish=cube&play=0', size=(480, 640))
        whole(p)
        p.keyboard.press('b')
        whole(p)
        with p.expect_download(timeout=200000) as saved:
            p.click('#record')
        assert saved.value.suggested_filename == 'healer-cube.webm'
        saved.value.save_as(folder / 'clip.webm')
        clip = (folder / 'clip.webm').read_bytes()
        assert clip[:4] == b'\x1a\x45\xdf\xa3' and len(clip) > 20000
        p.wait_for_function("!document.body.classList.contains('recording')")
        settle(p)
        assert p.evaluate('now === film.end') and p.is_hidden('#planning')
        p.close()
        print('Videos work.')

    parts = {'tools': tools, 'wishes': wishes, 'views': views, 'looks': looks}
    for name in sys.argv[1:] or parts:
        parts[name]()
        assert not errors, errors
    browser.close()
print('Healer browser checks passed.')
