"""Run with Playwright and Chrome. Ask for shapes in every way the page knows, and watch them form.

Five parts do not depend on each other. Names after the command run only some of them:
python tests/browser.py scene inputs plans views looks"""
import base64
import json
import math
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
page = (root / 'Shaper.html').as_uri()
IDLE = "typeof worker !== 'undefined' && !worker.busy && !goal && !!run"
READY = IDLE + ' && run.stages.at(-1).plan.metrics !== null'

# Compares the drawn modules with a replay of the plan. Whole ticks must be exact. In between no two
# cubes may touch: they are one cell wide, so along some axis they are at least one cell apart.
CHECK = """fine => {
  let wrong = 0, closest = Infinity, moments = 0;
  for (const { at, ticks, plan } of run.stages) {
    const cells = plan.start.map(c => [...c]), end = [];
    for (let t = 0; t <= ticks; t++) {
      for (const [id, cell] of end[t] || []) cells[id] = cell;
      if (t || !at) {
        seek(at + t);
        for (let id = 0; id < cells.length; id++)
          if (scene.where(id).some((x, k) => Math.abs(x - cells[id][k]) > 1e-5)) wrong++;
      }
      for (const m of plan.moves) if (m.t === t) {
        if (m.via) (end[t + 1] ??= []).push([m.id, m.via]);
        (end[t + (m.via ? 2 : 1)] ??= []).push([m.id, m.to]);
      }
      if (t === ticks) break;
      for (let part = 1; part < fine; part++) {
        seek(at + t + part / fine);
        const all = cells.map((_, id) => scene.where(id));
        for (let a = 0; a < all.length; a++) for (let b = 0; b < a; b++) {
          const p = all[a], q = all[b];
          closest = Math.min(closest, Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])));
        }
        moments++;
      }
    }
  }
  return { wrong, closest, moments };
}"""


def box(x, y, z, w, d, h):
    """Six sides of a box as triangles."""
    p = [(x + a * w, y + b * d, z + c * h) for c in (0, 1) for b in (0, 1) for a in (0, 1)]
    quads = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return [t for a, b, c, d in quads for t in ((p[a], p[b], p[c]), (p[a], p[c], p[d]))]


TABLE = [t for part in [(0, 0, 5, 10, 6, 1), (0, 0, 0, 1, 1, 5), (9, 0, 0, 1, 1, 5), (0, 5, 0, 1, 1, 5), (9, 5, 0, 1, 1, 5)]
         for t in box(*part)]
OBJ = '\n'.join('v %g %g %g' % v for t in TABLE for v in t) + '\n' + '\n'.join(
    'f %d %d %d' % (3 * i + 1, 3 * i + 2, 3 * i + 3) for i in range(len(TABLE)))
# The same table with a red top and blue legs
# A cube with a neighbor that stands beside the cell before its front. The front gets darker towards it. How much, and
# how much changes if the cube is turned around the line of sight?
TURNED = """() => {
  const T = Kit, air = createAir(256), { material } = bodyMaterial(air), scene = new T.Scene(),
    renderer = new T.WebGLRenderer(), cube = new T.InstancedMesh(buildModule(), material, 1),
    camera = new T.OrthographicCamera(-.5, .5, .5, -.5, .1, 10), target = new T.WebGLRenderTarget(64, 64),
    look = (angle) => {
      cube.setMatrixAt(0, new T.Matrix4().makeRotationZ(angle).setPosition(0, 2.5, 0));
      cube.instanceMatrix.needsUpdate = true;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const data = new Uint8Array(4 * 64 * 64);
      renderer.readRenderTargetPixels(target, 0, 0, 64, 64, data);
      return data;
    };
  air.fit([-2, .5, -2], [2, 4.5, 2]);
  air.clear();
  air.fill(1, 2.5, 1);
  air.done();
  cube.geometry.setAttribute('state', new T.InstancedBufferAttribute(new Float32Array(3), 3));
  cube.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
  cube.frustumCulled = false;
  scene.add(cube, new T.HemisphereLight(0xffffff, 0xffffff, 2));
  camera.position.set(0, 2.5, 5);
  const [a, b] = [0, Math.PI / 2].map(look), mean = (from, to) => {
    let sum = 0;
    for (let y = 12; y < 52; y++) for (let x = from; x < to; x++) sum += a[4 * (x + 64 * y)];
    return sum / 40 / (to - from);
  };
  renderer.dispose();
  return { shade: mean(6, 12) - mean(52, 58), differ: a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length };
}"""
PAINTED = '\n'.join('v %g %g %g' % v for t in TABLE for v in t) + '\nmtllib table.mtl\n' + '\n'.join(
    {0: 'usemtl Top\n', 12: 'usemtl Legs\n'}.get(i, '') + 'f %d %d %d' % (3 * i + 1, 3 * i + 2, 3 * i + 3)
    for i in range(len(TABLE)))
MTL = 'newmtl Top\nKd 0.8 0.1 0.1\nnewmtl Legs\nKd 0.1 0.2 0.9\n'
STL = b'\0' * 80 + struct.pack('<I', len(TABLE)) + b''.join(
    struct.pack('<12fH', 0, 0, 0, *[x for v in t for x in v], 0) for t in TABLE)
SVG = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">' \
      '<image xlink:href="http://127.0.0.1:9/secret.png" width="1" height="1"/><style>@import "http://127.0.0.1:9/a.css";</style>' \
      '<path d="M50 5 61 38 96 38 68 59 79 92 50 72 21 92 32 59 4 38 39 38z"/></svg>'


def heart(t):
    return (16 * math.sin(t) ** 3 / 44,
            (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2) / 44)


with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    errors = []
    folder = Path(folder)

    def visit(query='', size=(1366, 850), motion='reduce', script=None, touch=False, timeout=30000):
        p = Reach(browser.new_page(reduced_motion=motion, has_touch=touch,
                                   viewport={'width': size[0], 'height': size[1]}))
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        p.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
        if script:
            p.add_init_script(script)
        p.goto(page + query)
        p.wait_for_function(READY, timeout=timeout)
        return p

    def settle(p):
        p.wait_for_function(READY)
        p.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        assert not errors, errors

    def slide(p, selector, value):
        p.reach(selector)
        p.locator(selector).evaluate(
            "(e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })) }", value)

    def target(p):
        return p.inner_text('#target option:checked')

    def ask(p, text):
        p.fill('#wish', text)
        p.press('#wish', 'Enter')
        settle(p)
        return target(p)

    def save(p, button):
        with p.expect_download() as saved:
            p.click(button)
        path = folder / saved.value.suggested_filename
        saved.value.save_as(path)
        return path

    def stroke(p, pad, points, steps=1):
        """Draw a line on a pad. Points go from -1/2 to 1/2, y points up."""
        b = p.locator('.pad canvas').nth(pad).bounding_box()
        for i, (x, y) in enumerate(points):
            p.mouse.move(b['x'] + b['width'] * (.5 + x), b['y'] + b['height'] * (.5 - y), steps=steps)
            if not i:
                p.mouse.down()
        p.mouse.up()

    def seen(p):
        p.wait_for_function("!document.querySelector('.sketch').matches('.waiting') && !document.querySelector('.keep').disabled")
        return p.inner_text('.seen')

    def blank(p):
        p.wait_for_function("!document.querySelector('.sketch').matches('.waiting') && document.querySelector('.keep').disabled")
        return p.inner_text('.seen')

    def scene():
        # The first view is a moment in the middle of a change.
        p = visit()
        settle(p)
        assert target(p) == 'Hand' and p.inner_text('#origin option:checked') == 'Cube'
        assert p.inner_text('#size') == '256 modules' and p.inner_text('#auditNow') == 'PASS'
        assert p.evaluate('now > 0 && now < run.ticks && scene.counts.moving > 0')
        placed = p.evaluate("""() => {
          const cells = new Set(run.stages[0].plan.target.map(String));
          return scene.counts.placed + ' / ' + cells.size + ' placed';
        }""")
        assert p.inner_text('#placed') == placed

        # Drawn positions follow the plan exactly, and no module is ever drawn inside another one.
        for change in (None, 'chair'):
            if change:
                assert ask(p, change) == 'Chair'
            found = p.evaluate(CHECK, 8)
            assert found['wrong'] == 0 and found['closest'] > 1 - 1e-5 and found['moments'] > 60, found
        p.evaluate('seek(run.ticks)')
        assert p.evaluate('scene.counts.placed === 256 && scene.counts.moving === 0')
        print('The drawn swarm matches its plan in every eighth of a tick.')

        # Names, longer sentences, other words, small mistakes, letters and signs.
        for text, name in [('heart', 'Heart'), ('a big chair', 'Chair'), ('donut', 'Torus'), ('haert', 'Heart'),
                           ('letter R', 'Letter R'), ('kangoroo', 'Kangaroo'), ('🦀', 'Crab'), ('🧊➡️🐸', 'Frog')]:
            assert ask(p, text) == name, (text, target(p))
            assert p.inner_text('#auditNow') == 'PASS' and p.input_value('#wish') == ''
        # Whoever asks for something hollow gets it, and the next wish is solid again.
        for text, hollow in [('hollow heart', True), ('empty cube', False), ('hollow chair', True), ('chair', False)]:
            ask(p, text)
            assert p.evaluate('o.hollow') == hollow, text
        assert 'HI' in ask(p, 'HI') and 'spell' in p.inner_text('#answer')
        # Suggestions appear while typing, and the keys choose among them.
        p.fill('#wish', '')
        assert p.locator('#ideas [role=option]').count() == p.evaluate('presets.length + library.length')
        # Pictures are only made for what somebody can see.
        p.wait_for_selector('#ideas img')
        assert 0 < p.locator('#ideas img').count() < 100
        p.keyboard.type('he')
        assert p.is_visible('#go') and 'Heart' in p.inner_text('#ideas')
        while p.inner_text('#ideas [aria-selected=true] b') != 'Helix':
            p.keyboard.press('ArrowDown')
        p.keyboard.press('Enter')
        settle(p)
        assert target(p) == 'Helix'
        p.fill('#wish', 'mug')
        p.keyboard.press('Escape')
        assert p.is_hidden('#ideas')
        p.fill('#wish', '')
        p.locator('#ideas .tile', has_text='Bridge').first.click()
        settle(p)
        assert target(p) == 'Bridge'
        print('The field understands names, words, mistakes and letters.')

        # Playback controls.
        slide(p, '#timeline', 7)
        assert p.inner_text('#position').startswith('7 / ')
        p.click('#next')
        p.keyboard.press('ArrowRight')
        assert p.inner_text('#position').startswith('9 / ')
        p.click('#back')
        p.focus('#timeline')
        p.keyboard.press('ArrowLeft')
        assert p.inner_text('#position').startswith('7 / ')
        p.click('#play')
        p.wait_for_function('now > 8')
        p.click('#play')
        here = p.inner_text('#position')
        p.wait_for_timeout(150)
        assert p.inner_text('#position') == here
        # Pick a module and read what it does.
        x, y = p.evaluate("""() => {
          const at = plan => Math.max(...plan.start.map((_, id) => scene.where(id)[2])),
            top = at(run.stages[0].plan), id = run.stages[0].plan.start.findIndex((_, i) => scene.where(i)[2] === top);
          return scene.locate(scene.where(id));
        }""")
        p.mouse.click(x, y)
        assert p.is_visible('#pick') and p.inner_text('#picked').startswith('Module ')
        p.keyboard.press('Escape')
        assert p.is_hidden('#pick')
        for name in ('top', 'side', 'front', 'back', 'iso', 'angled'):
            p.select_option('#view', name)
        for colors, count in (('kept', 2), ('waiting', 3), ('motion', 1)):
            p.select_option('#colors', colors)
            assert p.locator('#legend span').count() == count
        for switch in ('#ghost', '#trails', '#numbered', '#lighting', '#projection'):
            p.click(switch)
            settle(p)
            p.click(switch)
        p.click('#fit')
        settle(p)
        print('Playback, picking, colors and views work.')
        p.close()

    def inputs():
        p = visit()
        settle(p)
        # A drawing is recognized. It can be kept as it is or replaced by the clean shape.
        p.click('[data-way=draw]')
        stroke(p, 0, [heart(2 * math.pi * i / 40) for i in range(41)])
        assert 'a heart' in seen(p) and '%' in seen(p)
        assert p.inner_text('.clean') == 'Use the clean heart'
        p.click('.keep')
        settle(p)
        assert target(p) == 'My heart' and p.evaluate("run.stages.at(-1).to.spec.type") == 'mask'
        p.click('[data-way=draw]')
        seen(p)
        p.click('.clean')
        settle(p)
        assert target(p) == 'Heart' and p.evaluate("run.stages.at(-1).to.spec.id") == 'heart'
        # Erase, undo, mirror, a certain depth, and turning around the axis.
        p.click('[data-way=draw]')
        p.click('.sketch [data-tool=clear]')
        assert 'Draw something' in blank(p)
        p.click('.sketch [data-tool=undo]')
        assert 'heart' in seen(p)
        p.click('.sketch [data-tool=clear]')
        p.click('.sketch [data-tool=mirror]')
        stroke(p, 0, [(0, .35), (.25, .35), (.25, -.3), (0, -.3)], 6)
        assert seen(p)
        slide(p, '.sketch [data-for=depth] input', 3)
        p.wait_for_function("document.querySelector('.caption').textContent.includes('× 3 ×')")
        p.click('.sketch [data-how=sculpt]')
        seen(p)
        p.click('.sketch [data-how=revolve]')
        p.wait_for_function("!document.querySelector('.caption').textContent.includes('× 3 ×')")
        seen(p)
        # A second drawing from the side.
        p.click('.sketch [data-kind=outlines]')
        assert 'right side' in blank(p)
        # An answer is due after this click, but nothing may move the paper while the pen is on it.
        side = p.locator('.pad canvas').nth(1)
        place = side.bounding_box()
        p.click('.sketch [data-tool=mirror]')
        p.mouse.move(place['x'] + place['width'] / 2, place['y'] + place['height'] / 2)
        p.mouse.down()
        p.wait_for_timeout(400)
        p.wait_for_function('!eye.busy')
        assert side.bounding_box() == place
        p.mouse.up()
        stroke(p, 1, [(-.2, -.3), (.2, -.3), (.2, .3), (-.2, .3), (-.2, -.3)], 4)
        assert seen(p)
        p.click('.keep')
        settle(p)
        assert p.evaluate("run.stages.at(-1).to.spec.type") == 'hull' and p.inner_text('#auditNow') == 'PASS'
        print('Drawings are recognized and built.')

        # Pictures and 3D files. An SVG file may not load anything.
        (folder / 'my_star.svg').write_text(SVG)
        (folder / 'table.obj').write_text(OBJ)
        (folder / 'table.stl').write_bytes(STL)
        (folder / 'broken.stl').write_bytes(b'solid nothing here')
        (folder / 'broken.png').write_bytes(b'no picture')

        def choose(path):
            with p.expect_file_chooser() as chooser:
                p.click('.sketch .drop')
            chooser.value.set_files(path)

        p.click('[data-way=picture]')
        choose(folder / 'broken.png')
        p.wait_for_function("document.querySelector('.seen').textContent.includes('cannot be read')")
        blank(p)
        choose(folder / 'my_star.svg')
        assert 'a star' in seen(p), seen(p)
        slide(p, '.sketch [data-for=threshold] input', 90)
        p.click('.sketch [data-for=swap]')
        seen(p)
        p.click('.sketch [data-for=swap]')
        assert 'a star' in seen(p)
        # Under Draw it is a drawing like any other, without the name and the colors of the file.
        p.click('.sketch [data-kind=draw]')
        assert 'a star' in seen(p)
        p.click('.keep')
        settle(p)
        assert target(p) == 'My star' and not p.evaluate('run.stages.at(-1).to.spec.paint')
        p.click('[data-way=picture]')
        assert 'a star' in seen(p)
        p.click('.keep')
        settle(p)
        assert target(p) == 'my star'
        p.click('[data-way=file]')
        choose(folder / 'broken.stl')
        assert len(blank(p)) > 10
        for kind in ('obj', 'stl'):
            choose(folder / ('table.' + kind))
            assert 'table' in seen(p), seen(p)
            assert p.inner_text('.origin') == 'table, 60 triangles'
            assert p.evaluate("""() => {
              const c = document.querySelector('.model canvas');
              return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((x, i) => i % 4 === 3 && x).length / c.width / c.height;
            }""") > .1
        p.click('.sketch [data-up=y]')
        seen(p)
        p.click('.sketch [data-up=z]')
        seen(p)
        p.click('.keep')
        settle(p)
        assert target(p) == 'table' and p.evaluate("run.stages.at(-1).to.spec.type") == 'mesh'
        assert p.inner_text('#auditNow') == 'PASS'
        print('Pictures and 3D files are read, and broken ones are refused.')

        # Sculpting on the floor of the scene.
        def spot(cell):
            return p.evaluate('cell => scene.locate(cell)', cell)

        p.keyboard.press('s')
        assert p.is_visible('#workbench') and p.is_disabled('#done')
        for cell in ([0, 0, -.5], [1, 0, -.5], [2, 0, -.5]):
            p.mouse.click(*spot(cell))
        for z in range(3):
            p.mouse.click(*spot([0, 0, z + .5]))
        assert sorted(p.evaluate('sculptor.cells')) == [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3], [1, 0, 0], [2, 0, 0]]
        p.keyboard.press('Control+z')
        p.keyboard.press('Control+z')
        p.keyboard.press('Control+y')
        assert p.evaluate('sculptor.cells.length') == 5
        p.click('[data-hand=erase]')
        p.mouse.click(*spot([2, -.5, 0]))
        assert p.evaluate('sculptor.cells.length') == 4 and p.is_disabled('#done')
        # Paint a layer with a drag, with its mirror image.
        p.click('[data-hand=add]')
        slide(p, '#layer', 1)
        p.click('#mirror')
        p.mouse.move(*spot([1, 2, -.5]))
        p.mouse.down()
        p.mouse.move(*spot([4, 2, -.5]), steps=12)
        p.mouse.up()
        assert p.evaluate("[-4, -3, -2, -1, 1, 2, 3, 4].every(x => sculptor.cells.some(c => c.join() === x + ',2,0'))")
        # The keys work too.
        p.focus('#grid')
        p.mouse.move(5, 400)
        before = p.evaluate('sculptor.cells.length')
        for key in ('ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'):
            p.keyboard.press(key)
        assert p.evaluate('sculptor.cells.length') > before
        # Start with the present shape and change it by one module.
        p.click('#clear')
        slide(p, '#layer', 0)
        p.click('#mirror')
        p.click('#adopt')
        assert p.evaluate('sculptor.cells.length') == 256
        p.mouse.click(*p.evaluate("""() => {
          const top = sculptor.cells.reduce((a, b) => b[2] > a[2] ? b : a);
          return scene.locate([top[0], top[1], top[2] + .5]);
        }"""))
        assert p.inner_text('#sculpted') == '257 modules'
        p.click('#done')
        p.wait_for_function("document.querySelectorAll('#choices button').length >= 2")
        p.locator('#choices button').first.click()
        settle(p)
        assert p.inner_text('#size') == '257 modules' and p.is_hidden('#workbench')
        assert p.evaluate('run.stages.at(-1).shape.metrics.repairedVoxels') == 0
        assert p.inner_text('#auditNow') == 'PASS'
        print('Sculpting works with mouse and keys.')

        # Exports hold everything, and a changed or foreign file is refused.
        saved = save(p, '#save')
        data = json.loads(saved.read_text())
        assert data['format'] == 'shaper-session' and len(data['changes']) == 1

        def small_auditor(path):
            # The program from the study guide reads these files too.
            program = [sys.executable, '-B', str(root / 'guides/small_auditor.py'), str(path)]
            return subprocess.run(program, capture_output=True, text=True, check=True).stdout.strip()

        assert small_auditor(saved) == 'All fine.'
        before = p.evaluate('JSON.stringify(run.stages[0].plan)')
        ask(p, 'heart')

        def load(path, content=None):
            if content is not None:
                path.write_text(content)
            p.set_input_files('#file', path)
            p.wait_for_function("!$('notice').hidden || run.stages[0].to.name !== 'Heart'")
            p.wait_for_function(IDLE)
            return p.inner_text('#notice') if p.is_visible('#notice') else ''

        bad = folder / 'bad.json'
        assert 'not a JSON file' in load(bad, '{"format":')
        assert 'not saved by this page' in load(bad, '{"format":"other"}')
        foreign = json.loads(saved.read_text())
        foreign['changes'][0]['plan']['start'][0] = [0.5, 0, 0]
        assert 'damaged' in load(bad, json.dumps(foreign))
        foreign = json.loads(saved.read_text())
        moves = foreign['changes'][0]['plan']['moves']
        moves[len(moves) // 2]['to'][0] += 1
        assert 'auditor refuses' in load(bad, json.dumps(foreign))
        assert small_auditor(bad).startswith('Refused in tick ')
        assert target(p) == 'Heart'
        assert load(saved) == ''
        settle(p)
        assert p.evaluate('JSON.stringify(run.stages[0].plan)') == before and p.inner_text('#auditNow') == 'PASS'
        example = root / 'examples/locked-robot.json'
        assert small_auditor(example) == 'All fine.'
        p.set_input_files('#file', example)
        p.wait_for_function(READY + " && run.stages[0].from.name === 'Locked robot'")
        assert p.inner_text('#auditNow') == 'PASS' and p.inner_text('#size') == '45 modules'
        assert load(saved) == ''
        p.wait_for_function(READY + " && run.stages[0].from.name !== 'Locked robot'")

        # Pictures and 3D models.
        p.evaluate('seek(run.ticks / 2)')
        photo = save(p, '#photo').read_bytes()
        size = p.evaluate("[$('grid').width, $('grid').height]")
        assert photo[:8] == b'\x89PNG\r\n\x1a\n' and list(struct.unpack('>II', photo[16:24])) == size
        plate = p.evaluate("fetch(scene.plate({ width: 640, height: 480, flat: true })).then(r => r.arrayBuffer()).then(b => [...new Uint8Array(b, 16, 8)])")
        assert plate == [0, 0, 2, 128, 0, 0, 1, 224]
        models = [save(p, '#saveModel'), save(p, '#saveMotion')]

        def scene_of(path):
            data = path.read_bytes()
            return json.loads(data[20:20 + struct.unpack('<I', data[12:16])[0]])

        pose, motion = map(scene_of, models)
        assert len(pose['nodes']) == len(motion['nodes']) == 257 and len(pose['meshes']) == 1 and 'animations' not in pose
        moved = p.evaluate('new Set(run.stages.flatMap(s => s.plan.moves.map(m => m.id))).size')
        assert len(motion['animations'][0]['channels']) == moved
        subprocess.run(['node', root / 'tests/validate-models.js', *models], check=True, cwd=root)
        print('Exports, imports, pictures and 3D models work.')
        p.close()

    def plans():
        # A chain of shapes: every change starts with the modules where the last one left them.
        p = visit()
        settle(p)
        p.click('#addChain')
        for name in ('arch', 'star', 'slab'):
            ask(p, name)
            p.click('#addChain')
        assert p.locator('#chain li').count() == 5
        p.click('#chain li:nth-child(4) button:nth-of-type(1)')
        p.click('#chain li:nth-child(5) button:nth-of-type(3)')
        assert p.locator('#chain b').all_inner_texts() == ['Cube', 'Hand', 'Star', 'Arch']
        p.click('#playChain')
        settle(p)
        assert p.evaluate('run.stages.map(s => s.to.name).join()') == 'Hand,Star,Arch'
        assert p.evaluate("""run.stages.every((s, i) => s.audit.ok && s.plan.ok
          && (!i || JSON.stringify(s.plan.start) === JSON.stringify(settle(run.stages[i - 1].plan))))""")
        assert p.locator('#ticks i').count() == 2 and p.evaluate('run.ticks === run.stages.reduce((n, s) => n + s.ticks, 0)')
        p.evaluate('seek(run.stages[1].at + 1)')
        assert target(p) == 'Star' and p.inner_text('#origin option:checked') == 'Hand'
        found = p.evaluate(CHECK, 2)
        assert found['wrong'] == 0 and found['closest'] > 1 - 1e-5, found
        print('A chain never jumps.')

        # Four planners, a plan that stops early, and balance.
        p.click('#reset')
        settle(p)
        p.click('#compare')
        p.wait_for_function("$('benchState').textContent === 'Comparison complete.'", timeout=120000)
        assert p.locator('#rows tr').count() == 4 and 'FAIL' not in p.inner_text('#rows')
        p.click('#rows tr:nth-child(3) button')
        settle(p)
        assert p.evaluate("run.stages[0].plan.mode") == 'canonical' and p.is_visible('#lapse')
        p.evaluate('seek(run.ticks / 2)')
        settle(p)
        p.click('[data-planner=overlap]')
        settle(p)
        assert p.evaluate('run.stages[0].plan.metrics.peakMoving') == 1
        p.click('[data-scroll=facts]')
        assert p.inner_text('#audit') == 'PASS' and p.locator('#activity .curve').count() == 1
        print('All planners can be compared and watched.')

        q = visit('?from=hollow-cube&shape=combs&mode=greedy&n=96')
        if not q.evaluate('run.stages[0].plan.ok'):
            assert q.inner_text('#status') == 'Stopped' and len(q.inner_text('#reason')) > 20
            q.click('#remedies button')
            settle(q)
        assert q.inner_text('#auditNow') == 'PASS'
        q = visit('?from=cube&shape=pyramid&support=1')
        assert q.is_checked('#support') and q.evaluate('run.stages[0].plan.options.support')
        if q.evaluate('run.stages[0].plan.ok'):
            assert q.evaluate('run.stages[0].audit.report.margin > 0')

        # The time for a plan is that of both workers. They are a lot slower than the last part, which only compares.
        q = visit('?from=torus&shape=helix&n=512&play=0')
        assert q.evaluate('''run.stages[0].plan.info.shared && run.stages[0].plan.info.planMs > 100'''), \
            q.evaluate('run.stages[0].plan.info')
        q.close()
        # Cancel before the first plan is there. The start shape stands on the floor then, and it can be saved.
        q = Reach(browser.new_page(reduced_motion='reduce'))
        q.on('pageerror', lambda e: errors.append(str(e)))
        q.goto(page + '?from=torus&shape=helix&n=2048&mode=canonical&play=0')
        q.wait_for_function('''() => {
          if (typeof run === 'undefined' || $('planning').hidden) return false;
          run = null;
          $('cancel').click();
          return true;
        }''')
        q.wait_for_function(IDLE)
        assert 'Canceled' in q.inner_text('#notice') and q.evaluate('run.ticks === 0')
        assert q.inner_text('#target option:checked') == 'Torus' and not errors, errors
        path = save(q, '#save')
        q.evaluate("window.before = run")
        q.set_input_files('#file', path)
        q.wait_for_function(IDLE + " && run !== before && run.stages.at(-1).to.name === 'Torus'")
        assert q.evaluate('run.ticks === 0 && run.stages.length === 1') and not errors, errors
        q.close()
        # Every shape is only once in the lists.
        assert p.evaluate('''() => ['origin', 'target', 'startPick', 'targetPick'].every(id => {
          const keys = [...$(id).options].map(x => x.value);
          return new Set(keys).size === keys.length;
        })''')
        ask(p, 'crab')
        ask(p, 'heart')
        ask(p, 'crab')
        assert p.evaluate('''() => [...$('target').options].filter(x => x.text === 'Crab').length === 1''')

        # Cancel keeps the last plan.
        p.click('#reset')
        settle(p)
        p.evaluate("""() => { window.kept = run; o.mode = 'canonical'; }""")
        slide(p, '#count', 1024)
        p.wait_for_function("!$('planning').hidden")
        p.click('#cancel')
        p.wait_for_function(IDLE)
        assert 'Canceled' in p.inner_text('#notice') and p.evaluate('run.stages.length === 1')

        # Dark mode.
        p.click('#theme')
        assert p.evaluate("document.documentElement.dataset.theme") == 'dark'
        p.close()

    def views():
        # It plays on by itself, unless somebody wants less motion.
        q = visit(motion='no-preference')
        at = q.evaluate('now')
        q.wait_for_function('now > %f' % (at + 1))
        q.close()

        # Without workers the same code runs on the page.
        q = visit(script="window.Worker = class { constructor() { throw Error('blocked') } }")
        assert ask(q, 'star') == 'Star' and q.inner_text('#auditNow') == 'PASS'
        q.close()

        # A link opens a certain view, and wrong values are ignored.
        q = visit('?shape=heart&from=slab&n=128&mode=overlap&hollow=1&t=12&play=0')
        assert target(q) == 'Heart' and q.inner_text('#size') == '128 modules' and q.inner_text('#position').startswith('12 / ')
        assert q.evaluate("o.mode === 'overlap' && o.hollow && run.stages[0].from.key === 'slab'")
        q.close()
        q = visit('?text=HI')
        assert 'HI' in target(q)
        q.close()
        q = visit('?shape=__proto__&from=constructor&n=1e9&mode=toString&t=NaN&hollow=x&colors=x')
        assert target(q) == 'Hand' and q.inner_text('#size') == '256 modules' and q.evaluate("o.mode") == 'parallel'
        q.close()
        q = visit('?from=cube&shape=heart&n=1024&hollow=1&play=0', timeout=90000)
        assert target(q) == 'Heart' and q.inner_text('#size') == '1,024 modules' and q.evaluate('o.hollow') and q.inner_text('#auditNow') == 'PASS'
        q.close()

        # Phones.
        for width in (390, 360):
            q = visit(size=(width, 780), touch=True)
            settle(q)
            assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')
            outside = """() => [...document.querySelectorAll('button, select, input')].filter(e => {
              const b = e.getBoundingClientRect();
              return b.width && getComputedStyle(e).visibility === 'visible' && (b.left < -1 || b.right > innerWidth + 1);
            }).map(e => e.id || e.textContent)"""
            assert q.evaluate(outside) == []
            q.click('#panelToggle')
            for tab in ('queue', 'facts', 'config'):
                q.click('[data-scroll=%s]' % tab)
                assert q.evaluate(outside) == [], tab
            q.click('#closePanel')
            q.click('#waysMenu [data-way=draw]')
            assert q.is_visible('.sketch') and q.evaluate(outside) == []
            q.click('#close')
            q.click('#waysMenu [data-way=sculpt]')
            assert q.is_visible('#workbench') and q.evaluate(outside) == []
            q.click('#leave')
            assert q.is_visible('#wish')
            q.close()

    def looks():
        # How many pixels of the picture are red and blue?
        tints = """async () => {
          const image = new Image();
          image.src = scene.plate({ width: 480, height: 360, span: 16 });
          await image.decode();
          const c = document.createElement('canvas'), g = c.getContext('2d');
          [c.width, c.height] = [480, 360];
          g.drawImage(image, 0, 0);
          const { data } = g.getImageData(0, 0, 480, 360), sum = { red: 0, blue: 0 };
          for (let i = 0; i < data.length; i += 4) {
            const [r, gr, b, a] = data.subarray(i, i + 4);
            if (a < 200) continue;
            if (r > 1.6 * gr && r > 1.6 * b) sum.red++;
            if (b > 1.4 * r && b > 1.2 * gr) sum.blue++;
          }
          return sum;
        }"""
        p = visit('?from=cube&shape=heart&n=216&hollow=1&t=1000&play=0', size=(900, 640))
        settle(p)
        assert p.evaluate('now === run.ticks')
        plain = p.evaluate(tints)
        assert plain['red'] < 50, plain
        p.select_option('#colors', 'natural')
        settle(p)
        assert p.evaluate(tints)['red'] > 3000, p.evaluate(tints)
        # Cut it open. Whoever is in front of the plane is gone.
        shown = "() => run.stages[0].plan.target.filter(c => scene.cut.left(...c) > .5).length"
        assert p.evaluate(shown) == 216
        p.click('[data-cut=y]')
        settle(p)
        assert 50 < p.evaluate(shown) < 166 and p.get_attribute('[data-cut=y]', 'aria-pressed') == 'true'
        ends = []
        for name in ('min', 'max'):
            slide(p, '#cutAt', p.get_attribute('#cutAt', name))
            settle(p)
            ends.append(p.evaluate(shown))
        assert max(ends) == 216 and min(ends) < 50, ends
        p.click('[data-cut=""]')
        settle(p)
        assert p.evaluate(shown) == 216
        for axis in 'xyz':
            p.keyboard.press('i')
            assert p.get_attribute('[data-cut=%s]' % axis, 'aria-pressed') == 'true'
        p.keyboard.press('i')
        assert p.evaluate(shown) == 216
        print('Natural colors and the cut show what they should.')

        # The load, at the end and on the way
        p.select_option('#colors', 'load')
        p.wait_for_function('run.stages[0].loads?.has(run.ticks)')
        settle(p)
        assert 'weights' in p.inner_text('#legend')
        p.click('[data-scroll=facts]')
        assert 'Strongest pull' in p.inner_text('#loadFacts')
        slide(p, '#timeline', 9)
        p.wait_for_function('run.stages[0].loads.has(9)')
        assert p.evaluate("""() => {
          const { values, most } = run.stages[0].loads.get(9), all = [...values];
          return most > 1 && all.some(Number.isNaN) && all.every(v => Number.isNaN(v) || (v >= 0 && v <= most + 1e-3));
        }""")
        # No weight gets lost while modules go around an edge.
        assert p.evaluate('''() => {
          const stage = run.stages[0];
          for (let t = 0; t < stage.ticks; t++) {
            const { cells, moving } = burden(stage, t);
            if (cells.length + moving.length !== 216) return false;
            const sum = ShapeKernel.carry(cells, moving).weights.reduce((a, b) => a + b, 0);
            if (Math.abs(sum - 216) > 1e-6) return false;
          }
          return true;
        }''')
        # Another change while the scale still works on the last one: old colors go, and the new ones come.
        q = visit('?from=cube&shape=helix&n=1024&colors=load&play=0')
        q.wait_for_function('scale.busy')
        q.evaluate('''() => {
          const { strain } = scene, [{ to, shape }] = run.stages;
          scene.strain = next => { window.colored = next; strain(next); };
          window.second = still(to, { shape });
          adopt([second], 0);
        }''')
        assert q.evaluate('window.colored === null'), 'the colors of another change are still there'
        q.wait_for_function('second.loads?.has(0) && window.colored?.values === second.loads.get(0).values', timeout=60000)
        q.click('[data-scroll=facts]')
        q.wait_for_function("$('loadFacts').textContent.includes('Strongest pull')")
        q.close()
        # The corner shade belongs to the place and not to the cube. A cube that is turned by a quarter looks the same.
        found = p.evaluate(TURNED)
        assert found['shade'] > 8 and found['differ'] < 2, found
        # Modules may go where their color is needed.
        p.click('#match')
        settle(p)
        assert p.evaluate('o.match') and p.inner_text('#auditNow') == 'PASS'
        p.click('#match')
        settle(p)
        print('The load is worked out for every moment.')

        # A 3D file with its materials keeps its colors, also in a saved file.
        (folder / 'table.obj').write_text(PAINTED)
        (folder / 'table.mtl').write_text(MTL)
        p.select_option('#colors', 'motion')
        p.click('[data-way=file]')
        with p.expect_file_chooser() as chooser:
            p.click('.sketch .drop')
        chooser.value.set_files([folder / 'table.obj', folder / 'table.mtl'])
        seen(p)
        p.click('.keep')
        settle(p)
        p.evaluate('seek(run.ticks)')
        assert p.input_value('#colors') == 'natural' and p.evaluate('!!run.stages.at(-1).to.spec.paint')
        found = p.evaluate(tints)
        assert found['red'] > 1000 and found['blue'] > 300, found
        saved = save(p, '#save')
        ask(p, 'cube')
        p.set_input_files('#file', saved)
        p.wait_for_function(READY + " && run.stages.at(-1).to.name === 'table'")
        assert p.evaluate('run.stages.at(-1).to.spec.paint.data instanceof Int32Array')
        p.close()

        # A video, and one that is stopped.
        p = visit('?from=cube&shape=slab&n=16&play=0', size=(480, 640))
        settle(p)
        path = save(p, '#record')
        clip = path.read_bytes()
        assert path.name == 'shaper-slab.webm' and clip[:4] == b'\x1a\x45\xdf\xa3' and len(clip) > 20000
        long = p.evaluate("""async text => {
          const video = document.createElement('video');
          video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(text), c => c.charCodeAt(0))], { type: 'video/webm' }));
          await new Promise((done, stop) => { video.onloadedmetadata = done; video.onerror = () => stop(Error(video.error.message)); });
          return [video.duration, video.videoWidth, video.videoHeight];
        }""", base64.b64encode(clip).decode())
        assert long[0] > 1 and long[1] % 2 == 0 and long[2] % 2 == 0, long
        p.wait_for_function("!document.body.classList.contains('recording')")
        assert p.is_hidden('#planning')
        p.click('#record')
        p.wait_for_function("document.body.classList.contains('recording') && !$('planning').hidden")
        # Nothing changes meanwhile, and Escape stops it like the button does.
        for key in (' ', 'ArrowRight', 'c'):
            p.keyboard.press(key)
        assert p.evaluate("animation === 0 && $('colors').value") == 'motion'
        p.keyboard.press('Escape')
        p.wait_for_function("!document.body.classList.contains('recording')")
        p.click('#record')
        p.wait_for_function("document.body.classList.contains('recording') && !$('planning').hidden")
        p.click('#cancel')
        p.wait_for_function("!document.body.classList.contains('recording')")
        settle(p)
        assert p.inner_text('#auditNow') == 'PASS'
        # The encoder fails in the middle. No picture stays behind, and the page tells what happened.
        p.evaluate('''() => {
          window.open_ = 0;
          const { VideoFrame } = window, { encode } = VideoEncoder.prototype;
          window.VideoFrame = class extends VideoFrame {
            constructor(...a) { super(...a); open_++; }
            close() { super.close(); open_--; }
          };
          let left = 5;
          VideoEncoder.prototype.encode = function (...a) {
            if (!left--) throw Error('out of memory');
            encode.apply(this, a);
          };
        }''')
        p.click('#record')
        p.wait_for_function("$('notice').textContent.includes('out of memory')")
        assert p.evaluate('open_') == 0
        settle(p)
        p.close()
        # A browser that can only record what it plays, and that is slow. The video still shows everything.
        p = visit('?from=cube&shape=slab&n=16&play=0', size=(480, 640), script='delete window.VideoEncoder')
        settle(p)
        p.evaluate('''() => {
          const { picture } = scene, { stop } = MediaStreamTrack.prototype;
          Object.assign(window, { latest: 0, stopped_: 0 });
          MediaStreamTrack.prototype.stop = function () { stopped_++; stop.call(this); };
          scene.picture = (...a) => {
            const begin = performance.now();
            while (performance.now() - begin < 150);
            latest = Math.max(latest, now);
            picture(...a);
          };
        }''')
        path = save(p, '#record')
        assert len(path.read_bytes()) > 5000
        found = p.evaluate('[latest, run.ticks, stopped_]')
        assert found[0] == found[1] and found[2] > 0, found
        p.close()
        print('Colors of 3D files survive, and videos can be watched.')

    parts = {'scene': scene, 'inputs': inputs, 'plans': plans, 'views': views, 'looks': looks}
    for name in sys.argv[1:] or parts:
        parts[name]()
        assert not errors, errors
    browser.close()
print('Shaper browser checks passed.')
