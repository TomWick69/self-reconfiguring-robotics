"""Studio pictures of the swarm, taken from the offline page Healer.html.

    with Stage('wish=heart&n=200') as stage:
        stage.finish()
        begin, end = stage.act({'do': 'smash', 'id': 7, 'radius': 2})
        image = stage.plate(begin + 5, **stage.fit(1000, 900))

Pictures are Pillow images on a white ground. Moments are given in ticks.
"""
import base64
import io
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

    def __init__(self, query='wish=heart', size=(1280, 800), theme='light', scale=1):
        self.query, self.size, self.theme, self.scale = query, size, theme, scale

    def __enter__(self):
        self.pw = sync_playwright().start()
        try:
            self.browser = self.pw.chromium.launch(channel='chrome', headless=True, args=GL)
        except Exception:
            self.browser = self.pw.chromium.launch(args=GL)
        self.page = self.browser.new_page(
            reduced_motion='reduce', device_scale_factor=self.scale, color_scheme=self.theme,
            viewport={'width': self.size[0], 'height': self.size[1]})
        self.page.set_default_timeout(120000)
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.open(self.query)
        return self

    def __exit__(self, *_):
        self.browser.close()
        self.pw.stop()
        assert not self.errors, self.errors

    def open(self, query):
        """Begin another life."""
        self.page.goto('about:blank')
        self.page.goto((ROOT / 'Healer.html').as_uri() + f'?{query}&play=0')
        self.ready()

    def ready(self):
        self.page.wait_for_function(
            "typeof film !== 'undefined' && !!film.shot(film.end)?.answer && !link.busy && !skipping")

    def do(self, code, argument=None):
        return self.page.evaluate(code, argument)

    @property
    def end(self):
        return self.do('film.end')

    def finish(self):
        """Let time pass until everybody is whole. Returns the last tick."""
        self.do('finish()')
        self.ready()
        return self.end

    def act(self, job):
        """Do something to the swarm and wait until it is whole. Returns the ticks before and after."""
        begin = self.end
        self.do('job => act(job)', job)
        self.ready()
        return begin, self.end

    def seek(self, tick):
        self.do('at => seek(at)', tick)

    def plate(self, tick=None, colors='motion', ghost=True, trails=True, **camera):
        """A picture of one moment. The camera takes width, height, yaw, tilt, center, span and flat."""
        self.do("""([colors, ghost, trails]) => {
            $('colors').value = colors; $('ghost').checked = ghost; $('trails').checked = trails; again();
        }""", [colors, ghost, trails])
        self.seek(self.end if tick is None else tick)
        return flatten(self.do('camera => scene.plate(camera)', camera))

    def cells(self, *ticks):
        """The cells of all modules at these ticks, or now."""
        return self.do("""ticks => ticks.flatMap(t => {
            const { cell, n } = film.shot(t).answer.frame;
            return Array.from({ length: n }, (_, i) => [cell[3 * i], cell[3 * i + 1], cell[3 * i + 2]]);
        })""", list(ticks) or [self.end])

    def modules(self):
        """Number and cell of every module that is there at the end."""
        ids = self.do('Array.from(film.shot(film.end).answer.frame.id)')
        return list(zip(ids, self.cells()))

    def fit(self, width, height, yaw=-.5, tilt=.3, pad=1.16, cells=None):
        """A camera that shows all of these cells."""
        cells = cells or self.cells()
        low, high = ([f(c[k] for c in cells) for k in range(3)] for f in (min, max))
        w, d, h = (b - a + 1 for a, b in zip(low, high))
        wide = w * abs(math.cos(yaw)) + d * abs(math.sin(yaw))
        tall = h * math.cos(tilt) + (w * abs(math.sin(yaw)) + d * abs(math.cos(yaw))) * math.sin(tilt)
        return dict(width=width, height=height, yaw=yaw, tilt=tilt, center=[(a + b) / 2 for a, b in zip(low, high)],
                    span=pad * max(wide, tall * width / height) + 1)
