/* One dialog with four ways to show a shape to the robots: draw it, use a picture, draw it from
 * two sides, or open a 3D file. What they will build and what they recognize is shown at once. */
import { $, dialog, fill, icon, tone } from './shell.js';
import { drawCells, drawMesh } from './thumbs.js';
import { percent, some, title } from './words.js';

/** Files with a 3D model, and pictures that can lie on it. */
const SOLID = /\.(obj|stl)$/i,
  PICTURE = /\.(png|jpe?g|webp|bmp|gif)$/i;

/** Pixels of a drawing, and of the mask that the robots get. */
const SIZE = 512,
  FINE = 128,
  HISTORY = 40,
  /** Largest files in bytes. */
  LIMITS = { picture: 30e6, model: 80e6 };
const layout = `
  <div class="segments" role="group" aria-label="How to show it">
    <button data-kind="draw">Draw</button><button data-kind="picture">Picture</button><button data-kind="outlines">Two outlines</button><button data-kind="file">3D file</button>
  </div>
  <div class="desk">
    <div class="work">
      <div class="boards"></div>
      <div class="tools hands">
        <div class="segments small" role="group" aria-label="Pen"><button data-pen="draw">Draw</button><button data-pen="erase">Erase</button></div>
        <label class="size" title="Width of the pen"><input type="range" min="12" max="160" step="4" aria-label="Width of the pen"></label>
        <button class="quiet" data-tool="fill" title="Fill the inside of a closed line">Fill</button>
        <button class="quiet" data-tool="mirror" title="Draw both halves at once">Mirror</button>
        <button class="icon small" data-tool="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${icon('undo')}</button>
        <button class="quiet" data-tool="clear">Clear</button>
      </div>
      <div class="glance model"><canvas width="720" height="560" role="img" aria-label="The 3D file"></canvas><span class="origin"></span></div>
      <button class="drop"><b></b><span></span></button>
    </div>
    <div class="outcome">
      <div class="glance"><canvas class="preview" width="480" height="380" role="img" aria-label="What the robots will build"></canvas><span class="caption"></span></div>
      <p class="seen" role="status"></p>
      <div class="options">
        <div class="segments" data-for="how" role="group" aria-label="From flat to solid"><button data-how="extrude">Give it depth</button><button data-how="sculpt">Sculpt in 3D</button><button data-how="revolve">Turn it around</button></div>
        <label class="slide" data-for="depth">Depth<output></output><input type="range" min="0" max="16" step="1" value="0"></label>
        <label class="slide" data-for="threshold">What counts as dark<output></output><input type="range" min="0" max="255" step="1" value="128"></label>
        <label class="switch" data-for="swap">Swap inside and outside<input type="checkbox"></label>
        <div class="segments" data-for="up" role="group" aria-label="Which way is up"><button data-up="z">Z is up</button><button data-up="y">Y is up</button></div>
        <div class="segments" data-for="shell" role="group" aria-label="Filling"><button data-shell="0">Solid</button><button data-shell="1">Hollow</button></div>
        <ul class="notes small"></ul>
      </div>
      <div class="tools final"><button class="primary keep"></button><button class="clean"></button></div>
    </div>
  </div>`;

/**
 * A pad to draw on. Only the opacity of its picture counts.
 * @param {string} label
 * @param {string} hint
 * @param {(byHand: boolean) => void} changed
 */
function createPad(label, hint, changed) {
  const root = document.createElement('figure'),
    canvas = document.createElement('canvas'),
    axis = document.createElement('i'),
    nib = document.createElement('i'),
    empty = document.createElement('figcaption'),
    ctx = canvas.getContext('2d', { willReadFrequently: true }),
    past = [];
  root.className = 'pad';
  canvas.width = canvas.height = SIZE;
  canvas.ariaLabel = label;
  canvas.role = 'img';
  axis.className = 'axis';
  nib.className = 'nib';
  empty.textContent = hint;
  root.append(canvas, axis, nib, empty);
  /** How the next stroke looks. Both pads of a dialog share it. */
  let pen = { erase: false, width: 56, mirror: false, fill: true },
    last = null,
    outside = null;

  const alpha = () => {
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE),
      out = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < out.length; i++) out[i] = data[4 * i + 3];
    return out;
  };
  function put(values) {
    const image = ctx.createImageData(SIZE, SIZE);
    for (let i = 0; i < values.length; i++) image.data[4 * i + 3] = values[i];
    ctx.putImageData(image, 0, 0);
    ink();
  }
  /** Everything takes the color of the text. */
  function ink() {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = tone('ink');
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.globalCompositeOperation = 'source-over';
  }
  /** Everything that a flood from the edge of the paper reaches. */
  function flood(values) {
    const seen = new Uint8Array(SIZE * SIZE),
      list = [];
    const add = (i) => {
      if (seen[i] || values[i] >= 128) return;
      seen[i] = 1;
      list.push(i);
    };
    for (let i = 0; i < SIZE; i++) {
      add(i);
      add(SIZE * (SIZE - 1) + i);
      add(SIZE * i);
      add(SIZE * i + SIZE - 1);
    }
    while (list.length) {
      const i = list.pop(),
        x = i % SIZE;
      if (x > 0) add(i - 1);
      if (x < SIZE - 1) add(i + 1);
      if (i >= SIZE) add(i - SIZE);
      if (i < SIZE * (SIZE - 1)) add(i + SIZE);
    }
    return seen;
  }
  /** Fill what the last stroke has closed in. Holes that were there before stay open. */
  function close() {
    const values = alpha(),
      now = flood(values),
      list = [];
    for (let i = 0; i < now.length; i++) if (!now[i] && values[i] < 128 && outside[i]) list.push(i);
    // Tiny gaps come from the pen, not from a wish. Larger ones get their soft edge covered too.
    for (const i of list)
      for (const j of [i, i - 1, i + 1, i - SIZE, i + SIZE])
        if (j >= 0 && j < values.length) values[j] = 255;
    if (list.length) put(values);
  }
  function keep() {
    past.push(alpha());
    if (past.length > HISTORY) past.shift();
  }
  function line(a, b) {
    ctx.globalCompositeOperation = pen.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = tone('ink');
    ctx.lineWidth = pen.width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const flip of pen.mirror ? [false, true] : [false]) {
      const x = (p) => (flip ? SIZE - p[0] : p[0]);
      ctx.moveTo(x(a), a[1]);
      ctx.lineTo(x(b) + (a === b ? 0.01 : 0), b[1]);
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }
  const place = (e) => {
    const box = canvas.getBoundingClientRect();
    return [
      ((e.clientX - box.left) * SIZE) / box.width,
      ((e.clientY - box.top) * SIZE) / box.height,
    ];
  };
  function show(e) {
    const [x, y] = place(e);
    nib.style.left = (100 * x) / SIZE + '%';
    nib.style.top = (100 * y) / SIZE + '%';
    nib.style.width = (100 * pen.width) / SIZE + '%';
    nib.hidden = false;
  }
  canvas.onpointerdown = (e) => {
    if (e.button || last) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    keep();
    outside = pen.fill && !pen.erase ? flood(alpha()) : null;
    last = place(e);
    line(last, last);
    show(e);
    empty.hidden = true;
  };
  canvas.onpointermove = (e) => {
    show(e);
    if (!last) return;
    for (const part of e.getCoalescedEvents?.() || [e]) {
      const next = place(part);
      line(last, next);
      last = next;
    }
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (!last) return;
    last = null;
    if (outside) close();
    finish();
  };
  canvas.onpointerleave = () => (nib.hidden = true);
  nib.hidden = true;

  /** Which part of the paper is used, or null. */
  function extent() {
    const values = alpha();
    let left = SIZE,
      right = -1;
    for (let i = 0; i < values.length; i++)
      if (values[i] >= 128) {
        left = Math.min(left, i % SIZE);
        right = Math.max(right, i % SIZE);
      }
    return right < 0 ? null : [left, right];
  }
  function finish(byHand = true) {
    empty.hidden = !!extent();
    changed(byHand);
  }
  return {
    root,
    extent,
    ink,
    set pen(next) {
      pen = next;
    },
    /** Show a line in the middle of the paper or of the drawing. Null hides it. */
    axis(place) {
      axis.hidden = place === null;
      if (place !== null) axis.style.left = (100 * place) / SIZE + '%';
    },
    get used() {
      return past.length > 0;
    },
    /** The pen is on the paper. */
    get busy() {
      return last !== null;
    },
    undo() {
      if (!past.length) return;
      put(past.pop());
      finish();
    },
    clear() {
      keep();
      ctx.clearRect(0, 0, SIZE, SIZE);
      finish();
    },
    /** Put a mask on the paper as large as it fits. */
    load({ width, height, data }, remember = true) {
      if (remember) keep();
      const image = document.createElement('canvas'),
        brush = image.getContext('2d'),
        pixels = brush.createImageData(width, height),
        k = (SIZE * 0.92) / Math.max(width, height);
      image.width = width;
      image.height = height;
      for (let i = 0; i < data.length; i++) pixels.data[4 * i + 3] = data[i] ? 255 : 0;
      brush.putImageData(pixels, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, (SIZE - width * k) / 2, (SIZE - height * k) / 2, width * k, height * k);
      ink();
      finish(false);
    },
    /** What the robots get to see, or null if the paper is empty. */
    mask() {
      const values = alpha(),
        step = SIZE / FINE,
        data = new Uint8Array(FINE * FINE);
      let count = 0;
      for (let y = 0; y < FINE; y++)
        for (let x = 0; x < FINE; x++) {
          let sum = 0;
          for (let j = 0; j < step; j++)
            for (let i = 0; i < step; i++) sum += values[(y * step + j) * SIZE + x * step + i];
          if (sum >= 127.5 * step * step) count += data[y * FINE + x] = 1;
        }
      return count ? { width: FINE, height: FINE, data } : null;
    },
  };
}

/** The pixels of a picture file. It is only drawn, so nothing in it can run or load anything. */
async function pixels(file) {
  if (file.size > LIMITS.picture) throw Error('This picture is too large. 30 MB are the most.');
  const url = URL.createObjectURL(
      // Some systems do not know the type of an SVG file.
      /\.svg$/i.test(file.name) ? new Blob([file], { type: 'image/svg+xml' }) : file,
    ),
    image = new Image();
  try {
    image.src = url;
    await image.decode();
    const w = image.naturalWidth || 512,
      h = image.naturalHeight || 512,
      k = 480 / Math.max(w, h),
      canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    throw Error('This file cannot be read as a picture.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
/**
 * @param {{
 *   toMask: (image: any, options: any) => any,
 *   parse: (name: string, data: any, extra: { materials: string[], textures: Record<string, any> }) => any,
 *   tint: { picture: (image: any, mask: any) => any, mesh: (triangles: any, colors: any, up: any) => any,
 *     dye: (spec: any, cells: number[][]) => Uint8Array | null },
 *   size: () => number, ready: () => void,
 *   preview: (spec: any, options: { hollow: boolean }) => Promise<any>,
 *   done: (result: { name: string, spec: any, hollow?: boolean, seen?: { n: number, hollow: boolean, identity: any } }) => void,
 * }} options ready is called when somebody opens the board, preview builds a shape in the background, and done
 *   gets the final choice
 */
export function createSketch({ toMask, parse, tint, size, ready, preview, done }) {
  const root = document.createElement('div');
  root.className = 'sketch';
  root.innerHTML = layout;
  /** @returns {any} */
  const find = (selector) => root.querySelector(selector),
    every = (selector) => /** @type {HTMLElement[]} */ ([...root.querySelectorAll(selector)]),
    chooser = document.createElement('input');
  chooser.type = 'file';
  let kind = 'draw',
    how = 'extrude',
    depth = 0,
    up = 'z',
    hollow = false,
    pen = { erase: false, width: 56, mirror: false, fill: true },
    /** The last picture, the way it is read, and the last 3D file. */
    picture = null,
    reading = { threshold: null, swap: false },
    model = null,
    /** The file and the axis that its picture shows. */
    drawn = '',
    /** Where a picture came from, as long as it is on the paper, and its colors. */
    source = '',
    paint = null,
    /** A picture was changed by hand after it was read. */
    corrected = false,
    trouble = '',
    /** What the preview shows: the recipe, its shape and what it looks like. */
    result = null,
    ticket = 0,
    files = 0,
    timer = 0;
  const front = createPad('Drawing', 'Draw a shape here', edited),
    side = createPad('Drawing from the right side', 'Draw the side view here', edited);
  find('.boards').append(front.root, side.root);

  function edited(byHand) {
    corrected = byHand;
    trouble = '';
    refresh();
  }
  /** What is on the desk right now, or null if there is nothing yet. @returns {any} */
  function recipe() {
    if (kind === 'file') {
      if (!model) return null;
      if (model.colors) model.paint[up] ??= tint.mesh(model.triangles, model.colors, up);
      return {
        type: 'mesh',
        triangles: model.triangles,
        up,
        name: model.name,
        ...(model.paint[up] ? { paint: model.paint[up] } : {}),
      };
    }
    const mask = kind === 'picture' && !picture ? null : front.mask();
    if (!mask) return null;
    if (kind === 'outlines') {
      const other = side.mask();
      return other && { type: 'hull', front: mask, side: other, name: 'My outlines' };
    }
    return {
      type: 'mask',
      mask,
      how,
      depth: depth || null,
      // Under Draw it is a drawing like any other, also if a picture was there first.
      name: (kind === 'picture' && source) || 'My drawing',
      ...(kind === 'picture' && source && paint ? { paint } : {}),
    };
  }
  function refresh() {
    const flat = kind === 'draw' || kind === 'picture',
      blank = kind === 'picture' && !picture;
    root.dataset.kind = kind;
    for (const button of every('[data-kind]'))
      button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    side.root.hidden = kind !== 'outlines';
    find('.boards').hidden = find('.hands').hidden = kind === 'file' || blank;
    find('.model').hidden = kind !== 'file' || !model;
    if (kind === 'file' && model && drawn !== model.stamp + up) {
      drawn = model.stamp + up;
      drawMesh(find('.model canvas'), model.triangles, up);
      find('.origin').textContent =
        model.name + ', ' + (model.triangles.length / 9).toLocaleString('en-US') + ' triangles';
    }
    const drop = find('.drop');
    drop.hidden = kind !== 'file' && kind !== 'picture';
    drop.classList.toggle('compact', kind === 'picture' ? !blank : !!model);
    drop.firstChild.textContent =
      kind === 'file'
        ? model
          ? 'Open another file'
          : 'Choose a 3D file'
        : blank
          ? 'Choose a picture'
          : 'Use another picture';
    drop.lastChild.textContent =
      kind === 'file'
        ? 'or drop an .obj or .stl file here. For its colors, add the .mtl file and the pictures'
        : 'or drop a PNG, JPG or SVG file here';
    // Which of the settings matter.
    const wanted = {
      how: flat && !blank,
      depth: flat && !blank && how === 'extrude',
      threshold: kind === 'picture' && !blank,
      swap: kind === 'picture' && !blank,
      up: kind === 'file' && !!model,
      shell: (kind === 'file' && !!model) || (flat && !blank && how !== 'extrude'),
    };
    for (const [key, on] of Object.entries(wanted)) find(`[data-for=${key}]`).hidden = !on;
    for (const [name, value] of Object.entries({
      how,
      up,
      shell: String(+hollow),
      pen: pen.erase ? 'erase' : 'draw',
    }))
      for (const button of every(`[data-${name}]`))
        button.setAttribute('aria-pressed', String(button.dataset[name] === value));
    for (const name of ['fill', 'mirror'])
      find(`[data-tool=${name}]`).setAttribute('aria-pressed', String(pen[name]));
    find('[data-tool=undo]').disabled = !front.used && !side.used;
    const thickness = find('.size input'),
      layers = find('[data-for=depth] input'),
      dark = find('[data-for=threshold] input');
    thickness.value = String(pen.width);
    layers.value = String(depth);
    if (reading.threshold !== null) dark.value = String(reading.threshold);
    [thickness, layers, dark].forEach(fill);
    find('[data-for=depth] output').textContent = depth
      ? depth + (depth === 1 ? ' module' : ' modules')
      : 'Automatic';
    find('[data-for=threshold] output').textContent = reading.threshold === null ? 'Automatic' : '';
    find('[data-for=swap] input').checked = reading.swap;
    const reach = front.extent();
    front.axis(
      flat && how === 'revolve' && reach
        ? (reach[0] + reach[1] + 1) / 2
        : pen.mirror
          ? SIZE / 2
          : null,
    );
    side.axis(pen.mirror ? SIZE / 2 : null);
    front.pen = side.pen = pen;
    clearTimeout(timer);
    // Wait for the next stroke for a moment.
    waiting(true);
    timer = window.setTimeout(look, 140);
  }
  /** From a change until its result is there. */
  const waiting = (on) => root.classList.toggle('waiting', on);
  function notes(list) {
    find('.notes').replaceChildren(
      ...list.map((text) => {
        const li = document.createElement('li');
        li.textContent = text;
        return li;
      }),
    );
  }
  /** An answer can change the height of the dialog and move the paper, so nobody gets one while drawing. */
  const drawing = () => front.busy || side.busy;
  /** Build it in the background and tell what it looks like. */
  async function look() {
    // The end of the stroke asks again.
    if (drawing()) return;
    const mine = ++ticket,
      spec = recipe(),
      shape = find('.preview');
    clearTimeout(timer);
    /** Show what was found. Until then the last result stays. */
    const show = (next, text, parts, hints = []) => {
      result = next;
      notes([...(kind === 'file' && model ? model.notes : []), ...hints]);
      find('.keep').disabled = !next;
      find('.clean').hidden = !next?.best;
      find('.keep').textContent = !next?.best
        ? 'Build it'
        : kind === 'file'
          ? 'Build the file'
          : 'Keep my drawing';
      find('.seen').replaceChildren(text, ...(parts || []));
      if (!next) {
        shape.getContext('2d').clearRect(0, 0, shape.width, shape.height);
        find('.caption').textContent = '';
      }
      waiting(false);
    };
    if (!spec)
      return show(
        null,
        trouble ||
          {
            draw: 'Draw something, and the robots tell you what they see.',
            picture: 'A dark shape on a light ground works best.',
            outlines: 'Draw the shape from the front, and then from its right side.',
            file: 'The robots build it out of ' + size() + ' modules.',
          }[kind],
      );
    try {
      const wantHollow =
          (kind === 'file' || ((kind === 'draw' || kind === 'picture') && how !== 'extrude')) &&
          hollow,
        n = size(),
        { shape: built, identity } = await preview(spec, { hollow: wantHollow }),
        seen = { n, hollow: wantHollow, identity };
      if (mine !== ticket || drawing()) return;
      const best = identity?.best || null;
      drawCells(shape, built.cells, {
        most: 40,
        foot: 0.1,
        colors: spec.paint ? tint.dye(spec, built.cells) : null,
      });
      find('.caption').textContent =
        built.cells.length + ' modules, ' + built.metrics.size.join(' × ');
      if (best) {
        const name = document.createElement('b');
        name.textContent = some(best.name);
        find('.clean').textContent = 'Use the clean ' + best.name.toLowerCase();
        show(
          { spec, best, seen },
          'Looks like ',
          [name, ', ' + percent(best.score) + '.'],
          built.notes,
        );
      } else
        show(
          { spec, best, seen },
          'The robots do not know this shape, but they can build it.',
          [],
          built.notes,
        );
    } catch (error) {
      if (mine === ticket && !drawing()) show(null, error.message);
    }
  }

  /** Put the present picture on the paper, read in the chosen way. */
  function read(remember) {
    const { threshold, swap } = reading,
      mask = toMask(picture.image, { threshold, swap });
    source = picture.name;
    paint = tint.picture(picture.image, mask);
    front.load(mask, remember);
  }
  /** @param {File[]} list a picture, or a 3D file with the files that hold its colors */
  async function take(list) {
    const solid = list.find((f) => SOLID.test(f.name)),
      file = solid ?? list.find((f) => !/\.mtl$/i.test(f.name)),
      flat = !solid;
    if (!file) return;
    trouble = '';
    try {
      if (flat) {
        kind = 'picture';
        picture = { image: await pixels(file), name: title(file.name) };
        reading = { threshold: null, swap: false };
        read(true);
      } else {
        kind = 'file';
        if (file.size > LIMITS.model) throw Error('This file is too large. 80 MB are the most.');
        const materials = await Promise.all(
            list.filter((f) => /\.mtl$/i.test(f.name)).map((f) => f.text()),
          ),
          textures = {};
        for (const f of list)
          if (PICTURE.test(f.name)) textures[f.name.toLowerCase()] = await pixels(f);
        const {
          triangles,
          colors,
          notes: remarks,
        } = parse(file.name, new Uint8Array(await file.arrayBuffer()), { materials, textures });
        model = {
          triangles,
          colors,
          notes: remarks,
          name: title(file.name),
          stamp: ++files + ' ',
          paint: {},
        };
      }
    } catch (error) {
      if (flat) picture = null;
      else model = null;
      trouble = error.message;
    }
    refresh();
  }

  /* Controls */
  root.addEventListener('click', (e) => {
    const button = /** @type {HTMLElement} */ (e.target).closest('button');
    if (!button) return;
    const { kind: tab, pen: hand, tool, how: way, up: axis, shell } = button.dataset;
    if (tab) {
      kind = tab;
      trouble = '';
    } else if (hand) pen = { ...pen, erase: hand === 'erase' };
    else if (tool === 'fill' || tool === 'mirror') pen = { ...pen, [tool]: !pen[tool] };
    else if (tool === 'undo') return undo();
    else if (tool === 'clear') {
      source = '';
      front.clear();
      if (kind === 'outlines') side.clear();
      return;
    } else if (way) how = way;
    else if (axis) up = axis;
    else if (shell) hollow = shell === '1';
    else return;
    refresh();
  });
  function undo() {
    if (kind === 'outlines' && side.used) side.undo();
    else front.undo();
  }
  root.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
    e.preventDefault();
    undo();
  });
  root.addEventListener('input', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target),
      part = /** @type {HTMLElement} */ (input.closest('[data-for]'))?.dataset.for;
    if (part === 'depth') depth = +input.value;
    else if (part === 'threshold' || part === 'swap') {
      if (part === 'threshold') reading.threshold = +input.value;
      else reading.swap = input.checked;
      // Undo skips all positions of the slider, but it brings back what was drawn by hand.
      return read(corrected);
    } else pen = { ...pen, width: +input.value };
    refresh();
  });
  find('.drop').onclick = () => {
    chooser.accept = kind === 'file' ? '.obj,.stl,.mtl,image/*' : 'image/*,.svg';
    chooser.multiple = kind === 'file';
    chooser.click();
  };
  chooser.onchange = () => {
    take([...chooser.files]);
    chooser.value = '';
  };
  root.ondragover = (e) => e.preventDefault();
  async function finish(clean) {
    // The last stroke counts, even if the preview is not that far yet.
    if (root.classList.contains('waiting')) await look();
    if (!result) return;
    const { spec, best, seen } = result;
    $('modal').close();
    if (clean) return done({ name: best.name, spec: { type: 'preset', id: best.id } });
    const name =
      kind === 'file' || (kind === 'picture' && source)
        ? spec.name
        : best
          ? 'My ' + best.name.toLowerCase()
          : spec.name;
    const wantHollow =
      kind === 'file' || ((kind === 'draw' || kind === 'picture') && how !== 'extrude');
    done({ name, spec: { ...spec, name }, seen, ...(wantHollow ? { hollow } : {}) });
  }
  find('.keep').onclick = () => finish(false);
  find('.clean').onclick = () => finish(true);

  function open(next) {
    kind = next;
    trouble = '';
    ready();
    dialog('Show them a shape', '');
    $('content').append(root);
    front.ink();
    side.ink();
    refresh();
    find(`[data-kind=${kind}]`).focus();
  }
  return {
    open,
    /** Take files from anywhere on the page. @param {File[]} list */
    async take(list) {
      open(list.some((f) => SOLID.test(f.name)) ? 'file' : 'picture');
      await take(list);
    },
  };
}
