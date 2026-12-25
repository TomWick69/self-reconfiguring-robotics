"""3D pictures for the paper and the guide, taken from the offline page Healer.html.

python research/renders.py               every picture
python research/renders.py heal walk     only these groups
"""
import math
import sys

from PIL import Image, ImageChops

from plates import ROOT, Stage, shrink

OUT = ROOT / 'research/figures'


def keep(image, name, size=None):
    path = (OUT / name).with_suffix('.jpg')
    path.parent.mkdir(parents=True, exist_ok=True)
    (shrink(image, size) if size else image).save(path, quality=91, subsampling=0)
    print(path.relative_to(ROOT), flush=True)


def shoot(s, name, tick, camera, size=(500, 450), **more):
    """One moment, drawn twice as large and made smaller."""
    keep(s.plate(tick, **(camera | more)), name, size)


def strip(images, step):
    """Pictures in a row. They may overlap, because the paper is white and every mark on it is darker."""
    w, h = images[0].size
    paper = Image.new('RGB', (step * (len(images) - 1) + w, h), 'white')
    for i, image in enumerate(images):
        box = (i * step, 0, i * step + w, h)
        paper.paste(ImageChops.darker(image, paper.crop(box)), box)
    return paper


def blow(s, part=.2, where=(1, -1, 1)):
    """A blow that hits the side `where` and takes this part of all modules away."""
    modules = s.modules()
    ident, cell = max(modules, key=lambda m: sum(a * b for a, b in zip(m[1], where)))
    far = sorted(math.dist(cell, c) for _, c in modules)
    return s.act({'do': 'smash', 'id': ident, 'radius': far[int(len(far) * part)]})


def heal(s):
    """A heart is formed, hit, and whole again. The same life gives the strip on top of the paper."""
    s.open('wish=heart&n=200')
    done = s.finish()
    camera = s.fit(1000, 900, pad=1.3)
    wide = s.fit(1040, 960, pad=1.25)
    row = [s.plate(t, **wide) for t in (0, done * .3)] + [s.plate(done, **wide)]
    shoot(s, 'heal-0', done, camera)
    begin, end = blow(s)
    print('formed', done, 'healed', begin, end)
    shoot(s, 'heal-1', begin + .35, camera)
    shoot(s, 'heal-2', begin + (end - begin) * .4, camera)
    shoot(s, 'heal-3', end, camera)
    row += [s.plate(t, **wide) for t in (begin + .35, begin + (end - begin) * .4, end)]
    whole = strip(row, 860)
    keep(whole, 'hero', (whole.width // 2, whole.height // 2))


def cover(s):
    """The picture for the website: a dinosaur that is healing."""
    s.open('wish=dinosaur&n=250')
    s.finish()
    camera = s.fit(3200, 1800, -.45, .26, 1.12)
    begin, end = blow(s, .22)
    print('cover', begin, end)
    keep(s.plate(begin + (end - begin) * .35, **camera), 'cover', (1600, 900))


def split(s):
    """One heart is cut in two. Both halves heal, touch and become one again."""
    s.open('wish=heart&n=160')
    done = s.finish()
    modules = sorted(s.modules(), key=lambda m: (m[1][0], m[0]))
    part = [ident for ident, _ in modules[len(modules) // 2:]]
    whole = s.cells()
    begin, two = s.act({'do': 'cut', 'ids': part, 'way': [1, 0]})
    cut = s.cells(begin)
    apart = s.cells(two)
    right = [c for m, c in s.modules() if m in set(part)]
    left = [c for m, c in s.modules() if m not in set(part)]
    gap = min(c[0] for c in right) - max(c[0] for c in left) - 1
    touch, one = s.act({'do': 'carry', 'id': part[0], 'by': [-gap, 0]})
    print('whole', done, 'cut', begin, 'two', two, 'gap', gap, 'touch', touch, 'one', one)
    camera = s.fit(1000, 900, pad=1.3, cells=whole + cut + apart + s.cells(one))
    for k, tick in enumerate((begin - .001, begin + .3, two - .001, touch + .3, one)):
        shoot(s, f'split-{k}', tick, camera)


def view(s):
    """The same moment of a healing robot in four color views."""
    s.open('wish=heart&n=160')
    s.finish()
    camera = s.fit(1000, 900, pad=1.2)
    begin, end = blow(s, .25)
    print('view', begin, end)
    for colors in ('roles', 'names', 'tree', 'smell'):
        shoot(s, f'view-{colors}', begin + round((end - begin) * .3), camera, colors=colors)


def walk(s):
    """A chair goes to a flag as a carpet that is laid down in front and taken up behind."""
    s.open('wish=chair&n=96')
    done = s.finish()
    start = s.cells()
    begin, end = s.act({'do': 'goal', 'at': [18, 0]})
    print('walk', done, begin, end)
    camera = s.fit(1000, 900, pad=1.36, cells=start + s.cells(end))
    for k, part in enumerate((0, .3, .55, 1)):
        shoot(s, f'walk-{k}', begin + part * (end - begin), camera)


def rounds(s):
    """The names after a blow, round by round, in slow motion."""
    s.open('wish=heart&n=160')
    s.finish()
    s.do("() => { $('lapse').click(); setPlay(false); }")
    s.ready()
    camera = s.fit(1000, 900, pad=1.2)
    begin, end = blow(s, .25)
    print('rounds', begin, end)
    # The messages take the first 80 % of a tick: 24 rounds of talk and 12 of the handshake.
    for k, (tick, r) in enumerate(((1, 8), (1, 13), (1, 21), (2, 16))):
        shoot(s, f'rounds-{k}', begin + tick + .8 * (r + .5) / 36, camera, colors='names')


GROUPS = dict(heal=heal, cover=cover, split=split, view=view, walk=walk, rounds=rounds)

if __name__ == '__main__':
    names = sys.argv[1:] or GROUPS
    with Stage() as stage:
        for name in names:
            GROUPS[name](stage)
