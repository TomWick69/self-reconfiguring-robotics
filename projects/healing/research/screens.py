"""Pictures of the page Healer.html as people see it, for the documents and the README.

python3 research/screens.py               every picture
python3 research/screens.py light mind    only these
"""
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'research/figures'
READY = "typeof film !== 'undefined' && film.end >= %d && !link.busy && !skipping"
# The modules of the present moment as [number, x, y, z].
CELLS = "() => { const f = film.shot(now).answer.frame; return [...f.id].map((id, i) => [id, ...f.cell.subarray(3 * i, 3 * i + 3)]) }"


def visit(browser, query, t=0, dark=False):
    p = browser.new_page(viewport={'width': 1366, 'height': 850}, device_scale_factor=2,
                         color_scheme='dark' if dark else 'light')
    p.goto((ROOT / 'Healer.html').as_uri() + query)
    p.wait_for_function(READY % t, timeout=60000)
    return p


def go(p, ticks):
    """Let some ticks pass and stop there."""
    p.evaluate('setPlay(false)')
    end = p.evaluate('film.end') + ticks
    p.evaluate('async end => { while (film.end < end) await tick(); seek(end); }', end)
    p.wait_for_function(READY % end, timeout=60000)


def keep(p, name, width=2000, clip=None):
    p.evaluate("document.getElementById('notice')?.setAttribute('hidden', '')")
    p.wait_for_timeout(700)
    image = Image.open(io.BytesIO(p.screenshot(clip=clip))).convert('RGB')
    path = OUT / ('page-' + name + '.jpg')
    image.resize((width, round(image.height * width / image.width)), Image.LANCZOS).save(path, quality=90, subsampling=0)
    print(path.relative_to(ROOT), flush=True)


def light(browser):
    """A heart a few ticks after a blow."""
    p = visit(browser, '?wish=heart&n=128&t=130&play=0', 130)
    p.evaluate('seek(film.end)')
    hit = max(p.evaluate(CELLS), key=lambda c: c[3] + .6 * c[1] - .2 * c[2])
    p.evaluate("id => act({ do: 'smash', id, radius: 2.6 })", hit[0])
    go(p, 9)
    keep(p, 'light')


def dark(browser):
    """A chair that has been called to a flag."""
    p = visit(browser, '?wish=chair&n=128&t=130&play=0', 130, dark=True)
    p.evaluate('seek(film.end)')
    p.evaluate("act({ do: 'goal', at: [7, -6] })")
    go(p, 4)
    keep(p, 'dark')


def mind(browser):
    """What one module feels, knows and does."""
    p = visit(browser, '?wish=chair&n=64&t=24&play=0', 24)
    p.evaluate('seek(18)')
    chosen = max(p.evaluate(CELLS), key=lambda c: c[3] - .5 * c[2])
    p.evaluate('id => pick(id)', chosen[0])
    keep(p, 'mind')


def rounds(browser):
    """New names spread after a blow, round by round."""
    p = visit(browser, '?wish=heart&n=128&colors=names&t=70&play=0', 70)
    p.evaluate('seek(film.end)')
    p.evaluate("document.getElementById('lapse').click()")
    hit = max(p.evaluate(CELLS), key=lambda c: c[3] + .6 * c[1] - .2 * c[2])
    at = p.evaluate("async id => { await act({ do: 'smash', id, radius: 2.6 }); setPlay(false); const at = film.end; while (film.end < at + 2) await tick(); return at }", hit[0])
    p.wait_for_function(READY % (at + 1), timeout=60000)
    p.evaluate('at => seek(at + .8 * 5.5 / 36)', at)
    keep(p, 'rounds')


def tools(_):
    """The tools beside a robot, cut out of the first picture."""
    image = Image.open(OUT / 'page-light.jpg').crop((0, 220, 1060, 920))
    image.resize((1200, round(1200 * 700 / 1060)), Image.LANCZOS).save(OUT / 'page-tools.jpg', quality=90, subsampling=0)
    print('research/figures/page-tools.jpg', flush=True)


if __name__ == '__main__':
    every = {f.__name__: f for f in (light, dark, mind, rounds, tools)}
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True)
        for name in sys.argv[1:] or every:
            every[name](chrome)
        chrome.close()
