"""Pictures of the page Shaper.html as people see it, for the documents and the README.

python research/screens.py               every picture
python research/screens.py main draw     only these
"""
import math
import sys

from plates import ROOT, Stage, shrink

OUT = ROOT / 'research/figures'


def keep(image, name, width):
    path = OUT / ('page-' + name + '.jpg')
    shrink(image, (width, round(image.height * width / image.width))).save(path, quality=90, subsampling=0)
    print(path.relative_to(ROOT), flush=True)


def stroke(p, points, pad=0):
    """Draw a line by hand. (0, 0) is the middle of the sheet and 1 its width."""
    points = list(points)
    box = p.locator('.pad canvas').nth(pad).bounding_box()
    # A little farther than the end, so that the line closes.
    for i, (x, y) in enumerate([*points, *points[1:2]]):
        p.mouse.move(box['x'] + box['width'] * (.5 + x), box['y'] + box['height'] * (.5 - y), steps=1 + 5 * bool(i))
        if not i:
            p.mouse.down()
    p.mouse.up()


def heart(size=1):
    for i in range(41):
        t = 2 * math.pi * i / 40
        yield (size * 16 * math.sin(t) ** 3 / 44, size * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2) / 44)


def way(p, name):
    """Open one of the ways to show a shape, with an empty sheet."""
    p.locator('[data-way=%s] >> visible=true' % name).first.click()
    if name in ('draw', 'outlines'):
        p.click('.sketch [data-tool=clear]')


def judged(p):
    """Wait until the dialog knows what the robots would build."""
    p.wait_for_function("!document.querySelector('.sketch').matches('.waiting') && !document.querySelector('.keep').disabled")
    p.wait_for_timeout(500)


def dialog(s, name, width=1500):
    """Only the dialog, with a little of what lies behind it."""
    box = s.page.locator('#modal').bounding_box()
    edge = 10
    keep(s.shot(clip={'x': box['x'] - edge, 'y': box['y'] - edge, 'width': box['width'] + 2 * edge, 'height': box['height'] + 2 * edge}), name, width)
    s.page.click('#close')


def middle(s, *shapes, n, stage, part):
    """A chain, stopped in the middle of one of its changes."""
    stages = s.chain(*shapes, n=n)
    _, at, ticks = stages[stage]
    s.seek(tick=round(at + part * ticks))
    s.page.wait_for_timeout(700)


def main(s):
    middle(s, 'cube', 'chair', 'hand', 'dog', n=128, stage=1, part=.42)
    keep(s.shot(), 'light', 2000)


def draw(s):
    way(s.page, 'draw')
    stroke(s.page, heart())
    judged(s.page)
    dialog(s, 'draw')


def outlines(s):
    s.change('cube', 'chair', n=96)
    way(s.page, 'outlines')
    stroke(s.page, [(-.26, -.32), (.26, -.32), (.26, .04), (.36, .04), (0, .36), (-.36, .04), (-.26, .04), (-.26, -.32)])
    stroke(s.page, [(-.36, -.32), (.36, -.32), (.36, .36), (-.36, .36), (-.36, -.32)], 1)
    judged(s.page)
    dialog(s, 'outlines')


def file(s):
    way(s.page, 'file')
    with s.page.expect_file_chooser() as chooser:
        s.page.click('.sketch .drop')
    chooser.value.set_files(str(ROOT / 'tests/fixtures/vase.stl'))
    judged(s.page)
    dialog(s, 'file')


def sculpt(s):
    s.change('cube', 'chair', n=64)
    s.seek(1)
    way(s.page, 'sculpt')
    s.page.click('#adopt')
    s.page.mouse.move(700, 430)
    s.page.wait_for_timeout(700)
    keep(s.shot(), 'sculpt', 1500)
    s.page.click('#leave')


def words(s):
    s.page.fill('#wish', 'a big hart and then a moon')
    s.page.wait_for_timeout(9000)
    keep(s.shot(), 'words', 1500)
    s.page.keyboard.press('Escape')
    s.page.fill('#wish', '')


def gallery(s):
    s.page.fill('#wish', '')
    s.page.focus('#wish')
    s.page.wait_for_timeout(12000)
    s.page.evaluate("document.querySelector('#ideas').scrollTop = 700")
    s.page.wait_for_timeout(2500)
    keep(s.shot(), 'gallery', 1500)
    # Once to close the list and once to leave the field
    s.page.keyboard.press('Escape')
    s.page.keyboard.press('Escape')


def numbers(s):
    """All numbers of a plan, as long as the panel gets."""
    middle(s, 'cube', 'heart', n=128, stage=0, part=.5)
    s.page.set_viewport_size({'width': 1366, 'height': 1290})
    s.do("() => { openPanel(true); openTab('facts'); }")
    s.page.wait_for_timeout(1500)
    keep(s.shot(clip=s.page.locator('#panel').bounding_box()), 'numbers', 900)
    s.do('openPanel(false)')
    s.page.set_viewport_size({'width': 1366, 'height': 850})


def natural(s):
    """Every module in its natural color. Those that fit go to a place of their color."""
    s.do("() => { o.match = true; $('colors').value = 'natural'; }")
    middle(s, 'rocket', 'mushroom', n=512, stage=0, part=.8)
    keep(s.shot(), 'natural', 1500)
    s.do("() => { o.match = false; $('colors').value = 'motion'; }")


def cut(s):
    """A look inside while a cube turns into a hollow ball."""
    middle(s, 'cube', 'hollow-sphere', n=512, stage=0, part=.62)
    s.page.keyboard.press('i')
    s.page.wait_for_timeout(700)
    keep(s.shot(), 'cut', 1500)
    s.do("() => document.querySelector('[data-cut=\"\"]').click()")


light = {f.__name__: f for f in (main, draw, outlines, file, sculpt, words, gallery, numbers, natural, cut)}


def dark(s):
    middle(s, 'cube', 'heart', 'rocket', n=256, stage=0, part=.5)
    keep(s.shot(), 'dark', 2000)


if __name__ == '__main__':
    wanted = sys.argv[1:] or [*light, 'dark']
    if set(wanted) & set(light):
        with Stage((1366, 850), scale=2) as stage:
            stage.change('cube', 'chair', n=128)
            for name in wanted:
                if name in light:
                    light[name](stage)
    if 'dark' in wanted:
        with Stage((1366, 850), 'dark', scale=2) as stage:
            dark(stage)
