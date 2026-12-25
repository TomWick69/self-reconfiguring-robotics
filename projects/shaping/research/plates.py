"""Studio pictures of the swarm, taken from the offline page Shaper.html.

    with Stage() as stage:
        stage.change('cube', 'heart', n=128)
        image = stage.plate(.5, span=16)

Shapes are names of presets or recipes such as {'type': 'text', 'text': 'HI'}. Pictures are Pillow
images on a white ground. Moments run from 0 to 1, or are given in ticks with tick=.
"""
import base64
import io
import json
import math
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']


def flatten(url):
    """Decode a picture and lay it on white paper."""
    image = Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGBA')
    paper = Image.new('RGBA', image.size, 'white')
    paper.alpha_composite(image)
    return paper.convert('RGB')


def shrink(image, size):
    return image.resize(size, Image.LANCZOS)


class Stage:
    """The page in a browser without a window. Everything in it can be reached through do()."""

    def __init__(self, size=(1280, 800), theme='light', scale=1):
        self.size, self.theme, self.scale = size, theme, scale

    def __enter__(self):
        self.pw = sync_playwright().start()
        try:
            self.browser = self.pw.chromium.launch(channel='chrome', headless=True, args=GL)
        except Exception:
            self.browser = self.pw.chromium.launch(args=GL)
        self.page = p = self.browser.new_page(
            reduced_motion='reduce', device_scale_factor=self.scale,
            viewport={'width': self.size[0], 'height': self.size[1]})
        p.set_default_timeout(120000)
        self.errors = []
        p.on('pageerror', lambda e: self.errors.append(str(e)))
        p.goto((ROOT / 'Shaper.html').as_uri() + '#' + self.theme)
        self.ready()
        return self

    def __exit__(self, *_):
        self.browser.close()
        self.pw.stop()
        assert not self.errors, self.errors

    def ready(self):
        self.page.wait_for_function('!worker.busy && !goal && !!run && run.stages.at(-1).plan.metrics !== null')

    def do(self, code, argument=None):
        return self.page.evaluate(code, argument)

    def change(self, start, target, n=96, mode='parallel', hollow=False, support=False):
        """Plan one change. Returns the numbers of the plan."""
        def wish(shape):
            if isinstance(shape, str):
                return 'preset(%s)' % json.dumps(shape)
            return "{key: 'own', name: %s, spec: %s}" % (json.dumps(shape.get('name', 'Own shape')), json.dumps(shape))
        self.do("""() => {
            Object.assign(o, { start: %s, target: %s, n: %d, mode: %s, hollow: %s, support: %s });
            refreshForm();
            startOver();
        }""" % (wish(start), wish(target), n, json.dumps(mode), json.dumps(hollow), json.dumps(support)))
        self.ready()
        found = self.do("""() => {
            const { plan, audit } = run.stages.at(-1);
            return { ok: plan.ok, reason: plan.reason, audit: audit.ok, ticks: plan.ticks, metrics: plan.metrics };
        }""")
        assert found['audit'], found
        self.found = found
        return found

    def chain(self, *names, n=96, mode='parallel'):
        """Plan a chain of presets, each from where the last one ended."""
        self.change(names[0], names[1], n, mode)
        # From the first moment the page may still begin with the first shape.
        self.do('names => { seek(0); become(...names.map(preset)); }', list(names[1:]))
        self.ready()
        return self.do('run.stages.map(s => [s.to.name, s.at, s.ticks])')

    def seek(self, part=0, tick=None):
        self.do('at => seek(at)', part * self.do('run.ticks') if tick is None else tick)

    def plate(self, part=0, tick=None, ghost=True, trails=True, colors='motion', pace=None, **camera):
        """A picture of one moment. The camera takes width, height, yaw, tilt, center, span and flat.

        A module glows for a moment after its move. The page counts in seconds, so in a long run this can be many
        ticks. A pace of 1 is right for a run that is watched slowly."""
        self.do("""([ghost, trails, colors]) => {
            $('ghost').checked = ghost; $('trails').checked = trails; $('colors').value = colors;
        }""", [ghost, trails, colors])
        if pace:
            self.do('pace => run.stages.forEach(s => { s.pace = pace; })', pace)
        self.seek(part, tick)
        return flatten(self.do('camera => scene.plate(camera)', camera))

    def cells(self):
        """Every cell of the start and of all targets of the present run."""
        return self.do('run.stages.flatMap(({ plan }) => [...plan.start, ...plan.target])')

    def fit(self, width, height, yaw=-.5, tilt=.3, pad=1.16, cells=None):
        """A camera that shows all of these cells."""
        cells = cells or self.cells()
        low, high = ([f(c[k] for c in cells) for k in range(3)] for f in (min, max))
        w, d, h = (b - a + 1 for a, b in zip(low, high))
        wide = w * abs(math.cos(yaw)) + d * abs(math.sin(yaw))
        tall = h * math.cos(tilt) + (w * abs(math.sin(yaw)) + d * abs(math.cos(yaw))) * math.sin(tilt)
        return dict(width=width, height=height, yaw=yaw, tilt=tilt, center=[(a + b) / 2 for a, b in zip(low, high)],
                    span=pad * max(wide, tall * width / height) + 1)

    def shot(self, **options):
        """The page as it looks to a person."""
        return Image.open(io.BytesIO(self.page.screenshot(**options))).convert('RGB')
