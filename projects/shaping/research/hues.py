"""Takes the colors of the pictures that library.py turns into outlines.

python research/hues.py

Every picture is drawn once and cut like its outline. Then a coarse sheet of up to 18 by 18 fields lies over it,
and each field gets the color that covers most of it, out of a few colors for the whole picture. The result is
src/vendor/hues.js. Needs the same as library.py."""
import base64
import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

from library import SIDE, fetch, ident, selection, target, tidy

SHEET = 18  # fields along the longer side
MOST = 8  # colors of a picture
NEAR = 34  # colors that are closer than this are one color
DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'


def paint(bodies):
    """Every picture as points with red, green, blue and cover."""
    script = """async ([bodies, side]) => {
      const c = new OffscreenCanvas(side, side), g = c.getContext('2d', { willReadFrequently: true }), out = [];
      for (const body of bodies) {
        const im = new Image();
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 32 32" width="${side}" height="${side}">${body}</svg>`);
        await im.decode(); g.clearRect(0, 0, side, side); g.drawImage(im, 0, 0, side, side);
        const p = g.getImageData(0, 0, side, side).data;
        let text = '';
        for (let k = 0; k < p.length; k += 32768) text += String.fromCharCode(...p.subarray(k, k + 32768));
        out.push(btoa(text));
      }
      return out;
    }"""
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        page.route('http*://**', lambda route: route.abort())
        for i in range(0, len(bodies), 20):
            for made in page.evaluate(script, [bodies[i:i + 20], SIDE]):
                yield np.frombuffer(base64.b64decode(made), np.uint8).reshape(SIDE, SIDE, 4)
        browser.close()


def palette(colors):
    """The colors that cover most, and for every point the one that it is closest to."""
    exact, number, size = np.unique(colors, axis=0, return_inverse=True, return_counts=True)
    number, chosen = number.ravel(), []
    for k in np.argsort(-size):
        if len(chosen) == MOST or size[k] < .004 * len(colors):
            break
        if all(np.linalg.norm(exact[k].astype(float) - exact[c]) > NEAR for c in chosen):
            chosen.append(k)
    list_ = exact[chosen].astype(float)
    nearest = np.linalg.norm(exact[:, None].astype(float) - list_[None], axis=2).argmin(1)
    return exact[chosen], nearest[number]


def sheet(image, mask):
    ys, xs = np.nonzero(mask)
    y0, x0, y1, x1 = ys.min(), xs.min(), ys.max() + 1, xs.max() + 1
    cell = max(y1 - y0, x1 - x0) / SHEET
    wide, high = max(1, round((x1 - x0) / cell)), max(1, round((y1 - y0) / cell))
    colors, kind = palette(image[ys, xs, :3])
    count = np.zeros((high, wide, len(colors)), int)
    row = ((ys - y0) * high // (y1 - y0)).clip(0, high - 1)
    column = ((xs - x0) * wide // (x1 - x0)).clip(0, wide - 1)
    np.add.at(count, (row, column, kind), 1)
    fields = np.where(count.sum(2) > 0, count.argmax(2), -1)
    used = [k for k in range(len(colors)) if (fields == k).any()]
    fields = np.where(fields < 0, -1, np.array([used.index(k) if k in used else 0 for k in range(len(colors))])[fields])
    return colors[used], fields


def code(fields):
    """Runs of fields: a letter for the color or a dot for none, and how many there are if it is not one."""
    out, line = [], fields.ravel()
    start = 0
    for i in range(1, len(line) + 1):
        if i < len(line) and line[i] == line[start] and i - start < 35:
            continue
        out.append(('.' if line[start] < 0 else chr(65 + line[start])) + (DIGITS[i - start] if i - start > 1 else ''))
        start = i
    return ''.join(out)


def main():
    entries = selection()
    with tempfile.TemporaryDirectory() as folder:
        icons = json.loads((fetch(Path(folder))['PICTURES'] / 'icons.json').read_text())['icons']
    rows = []
    for e, image in zip(entries, paint([icons[e['slug']]['body'] for e in entries])):
        colors, fields = sheet(image, tidy(image[:, :, 3] >= 128, e['marks']))
        rows.append(f"{ident(e['name'])}|{fields.shape[1]}|{''.join('%02x%02x%02x' % tuple(c) for c in colors)}|{code(fields)}")
    lines = ',\n'.join('  ' + json.dumps(r) for r in rows)
    out = target / 'hues.js'
    out.write_text(f"""/* Colors of {len(rows)} pictures. research/hues.py made this file, so do not change it by hand.
 *
 * Pictures: Fluent Emoji by Microsoft, MIT license. See the notice next to this file.
 *
 * name of the shape in links | fields in a row | colors | fields from the top left on: a letter for the color or a
 * dot for none, and how many of them follow each other */
'use strict';
module.exports = [
{lines},
];
""")
    print(len(rows), 'pictures,', out.stat().st_size, 'bytes, sha256', hashlib.sha256(out.read_bytes()).hexdigest()[:16])


if __name__ == '__main__':
    main()
