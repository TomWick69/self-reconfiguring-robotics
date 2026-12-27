"""3D pictures for the paper and the guide, taken from the offline page Shaper.html.

python research/renders.py               every picture
python research/renders.py hero sizes    only these groups
"""
import json
import subprocess
import sys

from PIL import Image, ImageChops

from plates import ROOT, Stage, shrink

OUT = ROOT / 'research/figures'


def keep(image, name, size=None):
    path = (OUT / name).with_suffix('.jpg')
    path.parent.mkdir(parents=True, exist_ok=True)
    (shrink(image, size) if size else image).save(path, quality=91, subsampling=0)
    print(path.relative_to(ROOT), flush=True)


def shoot(s, name, size=(500, 450), part=1, tick=None, cells=None, pad=1.16, yaw=-.5, tilt=.3, **more):
    """One moment, drawn twice as large and made smaller, with all cells of the run in view."""
    camera = s.fit(2 * size[0], 2 * size[1], yaw, tilt, pad, cells)
    keep(s.plate(part, tick, **(camera | more)), name, size)


def strip(images, step):
    """Pictures in a row. They may overlap, because the paper is white and every mark on it is darker."""
    w, h = images[0].size
    paper = Image.new('RGB', (step * (len(images) - 1) + w, h), 'white')
    for i, image in enumerate(images):
        box = (i * step, 0, i * step + w, h)
        paper.paste(ImageChops.darker(image, paper.crop(box)), box)
    return paper


def ids(kind='all'):
    """Names of the shapes: the own ones, the further ones or those of the benchmark."""
    code = ("require('./src/shapes').presets.map(p => [p.id, p.name])" if kind == 'all' else
            "require('./src/shapes').library.map(p => [p.id, p.name])" if kind == 'library' else
            "((s, c) => Object.values(c).flat().map(id => s.presets.find(p => p.id === id)).map(p => [p.id, p.name]))"
            "(require('./src/shapes'), require('./research/study').classes)")
    out = subprocess.run(['node', '-p', f'JSON.stringify({code})'], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def hero(s):
    """From a cube to a hand, all modules at once."""
    s.change('cube', 'hand', n=256)
    images = [s.plate(part, width=1040, height=960, yaw=-.5, tilt=.3, span=20, center=[0, 0, 6.6]) for part in (0, .16, .4, .66, .87, 1)]
    row = strip(images, 760)
    keep(row, 'hero', (row.width // 2, row.height // 2))


def opening(s):
    """The first picture of the guide: from a cube to a dinosaur."""
    found = s.change('cube', 'dinosaur', n=256)
    print(found['ticks'])
    images = [s.plate(part, width=1060, height=1000, yaw=-.45, tilt=.26, span=20, center=[0, 0, 6.2]) for part in (0, .2, .42, .62, .84, 1)]
    row = strip(images, 760)
    keep(row, 'opening', (row.width // 2, row.height // 2))


def cover(s):
    """The picture for the website: a dinosaur that still needs its head."""
    s.change('cube', 'dinosaur', n=256)
    keep(s.plate(.6, **s.fit(3200, 1800, -.45, .26, 1.08)), 'cover', (1600, 900))


def chain(s):
    """Four changes in a row, seen when a shape is done and on the way to the next one."""
    stages = s.chain('cube', 'chair', 'heart', 'dog', 'rocket', n=128)
    print(stages)
    for k, (_, at, ticks) in enumerate(stages):
        for name, part in (('a', 0), ('b', .5)):
            shoot(s, f'chain-{k}{name}', tick=at + part * ticks, pad=1.05)
    shoot(s, 'chain-4a', pad=1.05)


def modes(s):
    """The same change with every planner, after the same time."""
    for mode in ('greedy', 'overlap', 'parallel', 'canonical'):
        found = s.change('cube', 'heart', n=128, mode=mode)
        print(mode, found['ok'], found['ticks'])
        cells = s.do('run.stages[0].plan.target')
        shoot(s, 'mode-' + mode, tick=min(30, found['ticks']), cells=cells, pad=1.3, pace=1)


def line(s):
    """Over a line: the start unrolls, only the line is left, and the target grows from it."""
    found = s.change('cube', 'chair', n=24, mode='canonical')
    print(found['ticks'])
    cells = s.do('[...run.stages[0].plan.start, ...run.stages[0].plan.moves.map(m => m.to)]')
    for k, part in enumerate((.12, .3, .5, .78)):
        shoot(s, f'line-{k}', (760, 330), part=part, pace=1.5, yaw=.32, tilt=.3, cells=cells, pad=1.0)


def balance(s):
    """A change in which the robot would fall, without the rule that forbids it and with it."""
    for name, support in (('falls', False), ('stands', True)):
        found = s.change('cube', 'bridge', n=64, support=support)
        print(name, found['ok'], found['ticks'])
        cells = s.do('run.stages[0].plan.target')
        shoot(s, f'balance-{name}-24', tick=24, cells=cells, pad=1.25, pace=1)


def drawing(s):
    """What the robots make of the drawing in the chart of the same name."""
    code = ("const pen = require('./research/sketches').sketch('dog', 12, { pen: true }), { solid } = require('./src/identify').filled(pen);"
            "console.log(JSON.stringify({ width: solid.width, height: solid.height, data: [...solid.data] }))")
    mask = json.loads(subprocess.run(['node', '-e', code], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    s.change({'type': 'mask', 'mask': mask, 'depth': 3, 'name': 'Drawing'}, 'cube', n=128)
    shoot(s, 'drawing-built', (400, 400), part=0, cells=s.do('run.stages[0].plan.start'), ghost=False, yaw=-.35, tilt=.22, pad=1.05)


def colors(s):
    """Which modules stay, which ones move and which ones still wait."""
    s.change('cube', 'hand', n=128)
    for mode in ('motion', 'kept', 'waiting'):
        shoot(s, 'colors-' + mode, tick=9, colors=mode, pace=1)


def loads(s):
    """What the modules of a resting robot carry. Each picture has its own scale."""
    for shape in ('chair', 'bridge', 'tree', 'dinosaur'):
        s.change(shape, shape, n=256)
        s.do("$('colors').value = 'load'; seek(run.ticks)")
        s.page.wait_for_function('current().loads?.has(current().ticks)')
        shoot(s, 'load-' + shape, (400, 380), colors='load', ghost=False)


def bodies(s):
    """Shapes that are round bodies if there are enough modules, in their natural colors."""
    names = ('dog', 'elephant', 'duck', 'penguin', 'turtle', 'car', 'castle', 'rocket', 'tree', 'giraffe')
    sheet = Image.new('RGB', (5 * 480, 2 * 440), 'white')
    for i, shape in enumerate(names):
        s.change(shape, shape, n=1024)
        image = s.plate(1, colors='natural', ghost=False, **s.fit(960, 880, -.6, .28, 1.12))
        sheet.paste(shrink(image, (480, 440)), (i % 5 * 480, i // 5 * 440))
    keep(sheet, 'bodies')


def sizes(s):
    """The same shape with more and more modules."""
    for shape in ('hand', 'chair'):
        for n in (16, 32, 64, 128, 256, 512):
            s.change(shape, shape, n=n)
            shoot(s, f'size-{shape}-{n}', (400, 420))


def gallery(s):
    """The shapes of the benchmark, and all others."""
    for id, _ in ids('study'):
        s.change(id, id, n=128)
        shoot(s, 'shape-' + id, (400, 360))


def atlas(s):
    """Every own shape on one sheet. The names are set by tables.py, in the white strip below each picture."""
    names, wide, size, strip = ids(), 10, (260, 240), 36
    sheet = Image.new('RGB', (wide * size[0], -(-len(names) // wide) * (size[1] + strip)), 'white')
    for i, (id, _) in enumerate(names):
        s.change(id, id, n=128)
        image = shrink(s.plate(1, **s.fit(2 * size[0], 2 * size[1], pad=1.2)), size)
        sheet.paste(image, (i % wide * size[0], i // wide * (size[1] + strip)))
    keep(sheet, 'atlas')


def wall(s):
    """The further shapes that a name or an emoji leads to, small and without words."""
    names, wide, size = ids('library'), 21, (130, 120)
    sheet = Image.new('RGB', (wide * size[0], -(-len(names) // wide) * size[1]), 'white')
    for i, (id, _) in enumerate(names):
        s.change(id, id, n=96)
        sheet.paste(shrink(s.plate(1, **s.fit(2 * size[0], 2 * size[1], pad=1.1)), size), (i % wide * size[0], i // wide * size[1]))
    keep(sheet, 'wall')


groups = {f.__name__: f for f in (hero, opening, cover, chain, modes, line, balance, drawing, colors, loads, bodies, sizes, gallery, atlas, wall)}
if __name__ == '__main__':
    with Stage() as stage:
        for name in sys.argv[1:] or groups:
            groups[name](stage)
