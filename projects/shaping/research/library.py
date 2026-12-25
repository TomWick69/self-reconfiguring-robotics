"""Turns pictures of Microsoft's Fluent Emoji into outlines that the page can build.

python research/library.py

library.txt says which pictures, how they are called and which words lead to them. Every picture is
drawn once, small loose pieces are left out, and the edge of the rest becomes a few polygons on a sheet
of 90 by 90. Further words come from the English emoji annotations of the Unicode CLDR. The result is
src/vendor/silhouettes.js. Needs Node, and pip install playwright matplotlib pillow."""
import base64
import hashlib
import json
import re
import subprocess
import tarfile
import tempfile
from collections import Counter
from pathlib import Path

import numpy as np
from contourpy import contour_generator
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
target = here.parent / 'src' / 'vendor'
PACKAGES = {
    '@iconify-json/fluent-emoji-flat@1.2.6': 'PICTURES',
    'cldr-annotations-full@49.1.0': 'WORDS',
}
SIDE = 384  # points of a drawn picture
SHEET = 89  # the longest side of an outline
LOOSE = .07  # pieces with a smaller share of the largest one are left out
# Signs that need no escape in a script or a page.
SIGNS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%()*+-./:=?@[]^_{}~,'
SIGNS += ''.join(chr(c) for c in range(0xC0, 0xC0 + 90 - len(SIGNS)))
# Words of the annotations that say too little about a single picture.
VAGUE = set('''a an and the of in on with for to at by or animal face food fruit vegetable drink sweet nature object person
people man woman men women symbol sign cute funny cool nice good bad happy sad hot cold new old big small red green blue
yellow orange pink purple black white brown gray grey left right up down open closed one two three first second third
body hair skin light dark emoji thing things stuff part side front back top bottom nothing empty zero none player fan'''.split())


def fetch(folder):
    """Both packages from the npm registry. npm compares the download with its checksum."""
    out = {}
    for name, key in PACKAGES.items():
        made = subprocess.run(['npm', 'pack', '--silent', '--ignore-scripts', name], cwd=folder, check=True, capture_output=True, text=True)
        into = folder / key
        with tarfile.open(folder / made.stdout.split()[-1]) as pack:
            pack.extractall(into, filter='data')
        out[key] = into / 'package'
    return out


def selection():
    """One entry for every line of library.txt."""
    out = []
    for line in (here / 'library.txt').read_text().splitlines():
        if not line.strip() or line.startswith('#'):
            continue
        more = [s.strip() for m in re.findall(r'\[(.*?)\]', line) for s in m.split(',')]
        line = re.sub(r'\[.*?\]', '', line)
        head, _, words = line.partition('|')
        slug, _, name = (s.strip() for s in head.partition('='))
        marks, slug = re.match(r'([*!+]*)(.*)', slug).groups()
        name = name or slug.replace('-', ' ').capitalize()
        out.append(dict(slug=slug, name=name, marks=marks, more=more, words=[w.strip().lower() for w in words.split(',') if w.strip()]))
    ids = [ident(e['name']) for e in out]
    assert len(set(ids)) == len(ids), [i for i, k in Counter(ids).items() if k > 1]
    return out


def ident(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower().replace('ñ', 'n')).strip('-')


def paint(bodies):
    """Every picture as points: True where it is painted at all."""
    script = """async ([bodies, side]) => {
      const c = new OffscreenCanvas(side, side), g = c.getContext('2d', { willReadFrequently: true }), out = [];
      for (const body of bodies) {
        const im = new Image();
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 32 32" width="${side}" height="${side}">${body}</svg>`);
        await im.decode(); g.clearRect(0, 0, side, side); g.drawImage(im, 0, 0, side, side);
        const p = g.getImageData(0, 0, side, side).data, bits = new Uint8Array(side * side / 8);
        for (let k = 0; k < side * side; k++) if (p[4 * k + 3] >= 128) bits[k >> 3] |= 128 >> (k & 7);
        out.push(btoa(String.fromCharCode(...bits)));
      }
      return out;
    }"""
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.route('http*://**', lambda route: route.abort())
        made = [m for i in range(0, len(bodies), 60) for m in page.evaluate(script, [bodies[i:i + 60], SIDE])]
        browser.close()
    return [np.unpackbits(np.frombuffer(base64.b64decode(m), np.uint8)).reshape(SIDE, SIDE).astype(bool) for m in made]


def pieces(mask):
    """Numbers of connected pieces, from 1 on."""
    label, count = np.zeros(mask.shape, int), 0
    for start in zip(*np.nonzero(mask)):
        if label[start]:
            continue
        count += 1
        label[start], heap = count, [start]
        while heap:
            y, x = heap.pop()
            for p in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= p[0] < len(mask) and 0 <= p[1] < len(mask) and mask[p] and not label[p]:
                    label[p] = count
                    heap.append(p)
    return label, count


def tidy(mask, marks):
    if '+' in marks:
        around = np.pad(mask, 1)
        label, _ = pieces(~around)
        mask = (label != label[0, 0])[1:-1, 1:-1]
    label, count = pieces(mask)
    if not count:
        raise SystemExit('An empty picture')
    size = np.bincount(label.ravel())[1:]
    keep = [i + 1 for i in range(count) if size[i] >= (1 if '!' in marks else LOOSE) * size.max()]
    return np.isin(label, keep)


def thin(ring, off):
    """Douglas and Peucker: leave out corners as long as the line moves by less than off."""
    if len(ring) < 3:
        return ring
    a, b = ring[0], ring[-1]
    d = b - a
    far = np.hypot(*(ring - a).T) if not d.any() else abs(d[0] * (ring[:, 1] - a[1]) - d[1] * (ring[:, 0] - a[0])) / np.hypot(*d)
    k = int(far.argmax())
    return np.array([a, b]) if far[k] < off else np.vstack([thin(ring[:k + 1], off)[:-1], thin(ring[k:], off)])


def outlines(mask):
    ys, xs = np.nonzero(mask)
    x0, y0 = xs.min(), ys.min()
    scale = SHEET / (max(xs.max() - x0, ys.max() - y0) + 1)
    grid = np.pad(mask.astype(float), 1)
    rings = []
    for line in contour_generator(z=grid).lines(.5):
        line = (np.asarray(line)[:-1] - 1 + .5 - [x0, y0]) * scale
        if abs(np.sum(line[:, 0] * np.roll(line[:, 1], 1) - line[:, 1] * np.roll(line[:, 0], 1))) / 2 < 6:
            continue  # a tiny hole or a crumb
        far = int(np.hypot(*(line - line[0]).T).argmax())
        ring = np.vstack([thin(line[:far + 1], .42)[:-1], thin(np.vstack([line[far:], line[:1]]), .42)[:-1]])
        rings.append(np.clip(np.rint(ring), 0, SHEET).astype(int))
    return rings


def fill(rings, wide, high, side=1):
    """The points inside, counted by the even-odd rule. Only to check the outlines."""
    y, x = np.mgrid[0:high, 0:wide] + .5
    odd = np.zeros((high, wide), bool)
    for ring in rings:
        for (ax, ay), (bx, by) in zip(np.roll(ring, 1, 0), ring):
            if ay != by:
                odd ^= ((ay > y) != (by > y)) & (x < ax + (bx - ax) * (y - ay) / (by - ay))
    return odd


def words_of(entry, notes, chars):
    """Words of the annotations for this picture, its name first."""
    out = []
    for char in chars[:1]:
        found = notes.get(char, {})
        out += found.get('tts', []) + found.get('default', [])
    return [w.lower() for w in out]


def main():
    entries = selection()
    with tempfile.TemporaryDirectory() as folder:
        packs = fetch(Path(folder))
        icons = json.loads((packs['PICTURES'] / 'icons.json').read_text())['icons']
        codes = json.loads((packs['PICTURES'] / 'chars.json').read_text())
        read = lambda f: json.loads((packs['WORDS'] / f / 'en/annotations.json').read_text())
        notes = read('annotations')['annotations']['annotations']
        rules = (packs['WORDS'] / 'LICENSE').read_text()
    char = {}
    for code, slug in codes.items():
        char.setdefault(slug, []).append(''.join(chr(int(c, 16)) for c in code.split('-') if c != 'fe0f'))
    # A word that belongs to many pictures says nothing, and names go before all other words.
    texts = [words_of(e, notes, char.get(e['slug'], [])) for e in entries]
    often = Counter(w for t in texts for w in set(t))
    taken = {e['name'].lower() for e in entries} | {w for e in entries for w in e['words']}
    rows, total = [], 0
    for e, text, mask in zip(entries, texts, paint([icons[e['slug']]['body'] for e in entries])):
        mask = tidy(mask, e['marks'])
        rings = outlines(mask)
        ys, xs = np.nonzero(mask)
        cut = mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        wide, high = max(r[:, 0].max() for r in rings), max(r[:, 1].max() for r in rings)
        again = fill(rings, wide, high)
        yy, xx = ((np.arange(n) + .5) * m / n for n, m in ((high, cut.shape[0]), (wide, cut.shape[1])))
        fine = cut[yy.astype(int)][:, xx.astype(int)]
        same = (again & fine).sum() / (again | fine).sum()
        if same < .93:
            print(f"{e['slug']}: the outline fits by {same:.2f} only")
        more = [w for w in dict.fromkeys(text) if w not in taken and w not in VAGUE and often[w] <= 1 and len(w) > 2]
        signs = [c for s in [e['slug'], *e['more']] for c in char.get(s, [])]
        code = ' '.join(''.join(SIGNS[v] for p in ring for v in p) for ring in rings)
        rows.append([ident(e['name']), e['name'], ' '.join(signs), ','.join(e['words']), ','.join(more), 'turn' if '*' in e['marks'] else '', code])
        total += len(code)
    lines = ',\n'.join('  ' + json.dumps('|'.join(r), ensure_ascii=False) for r in rows)
    (target / 'silhouettes.js').write_text(f"""/* Outlines of {len(rows)} pictures. research/library.py made this file, so do not change it by hand.
 *
 * Pictures: Fluent Emoji by Microsoft, MIT license. Words: Unicode CLDR, Unicode license. See the
 * notices next to this file.
 *
 * name of the shape in links | name | emoji | words | words of the CLDR | turn: a round body |
 * rings of corners, two signs for x and y */
'use strict';
module.exports = {{
  signs: {json.dumps(SIGNS, ensure_ascii=False)},
  side: {SHEET},
  rows: [
{lines},
  ],
}};
""")
    (target / 'unicode-LICENSE.txt').write_text(rules)
    print(f'{len(rows)} pictures, {total} signs, {sum(len(r[3]) + len(r[4]) for r in rows)} letters in words, sha256 '
          + hashlib.sha256((target / 'silhouettes.js').read_bytes()).hexdigest()[:16])


if __name__ == '__main__':
    main()
