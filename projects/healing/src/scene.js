/* The scene of a living swarm. The floor grows with the way of the robots. Modules glow while they move,
 * break off, fall and arrive. Every view shows something else that the modules know: what they do, whom
 * they follow, who holds them, and how far it is to the next open place. */
import { $, isDark, tone, insets, narrow } from '../../shaping/src/shell.js';
import {
  V,
  PI,
  half,
  makeRenderer,
  studio,
  world,
  light,
  aim,
  capture,
  backdrop,
  scenery,
  sculpt,
  circle,
  outline,
} from '../../shaping/src/studio.js';
import {
  buildModule,
  createAir,
  bodyMaterial,
  floorMaterial,
  buildLines,
  buildHalos,
  buildTrails,
  buildShade,
  loadColor,
} from '../../shaping/src/materials.js';
import { createCut } from '../../shaping/src/cut.js';
import { createRig, gestures, painter, gizmo, orbit, calm } from '../../shaping/src/rig.js';
import { surface } from '../../shaping/src/outline.js';
import { ROLES } from './kernel.mjs';
import { DIR, find } from './film.js';
const T = Kit;

const MOST = 2048,
  /** Living modules and the pieces of blows. */
  ALL = 2 * MOST,
  FAR = 30000,
  /** Size of a module if one shall see who holds whom. */
  SMALL = 0.46;
/** Brightness of the two themes. All colors come from the style sheet. */
const looks = {
  light: { mark: 0.75, power: 0.95, spill: 0.75, halo: 0.42, cover: 1, shade: 0.42, under: 0.17 },
  dark: { mark: 0.8, power: 1.3, spill: 1.15, halo: 0.5, cover: 0.25, shade: 0.62, under: 0.55 },
};
/** The color of every role. */
export const PAINT = {
  loose: 'pale',
  counting: 'count',
  reported: 'told',
  head: 'head',
  home: 'rest',
  leaving: 'leave',
  traveling: 'move',
  helping: 'help',
  closing: 'help',
  falling: 'leave',
  early: 'pale',
  shaking: 'shake',
  moving: 'move',
  dead: 'dead',
};
const PAINTS = ROLES.map((name) => PAINT[name]),
  DEAD = ROLES.indexOf('dead'),
  NAMES = Array.from({ length: 8 }, (_, i) => 's' + (i + 1)),
  COLORS = [
    ...new Set([
      ...Object.values(PAINT),
      ...NAMES,
      ...'marked erase near far close wide edge floor grid pole flag'.split(' '),
    ]),
  ];

/** How much brighter a number is than its module */
const NUMBER = 7;
/** Cells have z up. The scene has y up. @param {number[]} cell */
const place = (cell) => V(cell[0], cell[2] + 0.5, -cell[1]);
const key = (x, y, z) => x + 2048 + 4096 * (y + 2048 + 4096 * (z + 8)),
  mix = (a, b, k) => a + (b - a) * k;

/** Clear faces in one color. Those of filled cells are left out. */
function pane(opacity, cut) {
  const mesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { color: { value: new T.Color() }, opacity: { value: opacity }, cut },
      vertexShader: `
        attribute float open;
        uniform vec4 cut;
        varying float vOpen;
        varying float vBeyond;
        void main() {
          vOpen = open;
          vBeyond = dot( ( modelMatrix * vec4( position, 1.0 ) ).xyz, cut.xyz ) - cut.w;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }`,
      fragmentShader: `
        uniform vec3 color;
        uniform float opacity;
        varying float vOpen;
        varying float vBeyond;
        void main() {
          if ( vOpen < 0.5 || vBeyond > 0.001 ) discard;
          gl_FragColor = vec4( color, opacity );
        }`,
    }),
  );
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}
/** @param {number[]} faces corners of squares, twelve numbers for each */
function skin(faces) {
  const geometry = new T.BufferGeometry(),
    squares = faces.length / 12,
    index = new Uint32Array(6 * squares);
  for (let i = 0; i < squares; i++)
    index.set(
      [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k),
      6 * i,
    );
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(faces), 3));
  geometry.setAttribute('open', new T.BufferAttribute(new Uint8Array(4 * squares).fill(1), 1));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return geometry;
}
/** The first three columns of the matrix of a cube that is turned around two axes. */
function tumble(angles, size) {
  if (!angles) return [size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0];
  const [a, b] = angles,
    [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)].map((x) => x * size);
  return [cb, (sa * sb) / size, (-ca * sb) / size, 0, 0, ca, sa, 0].concat([
    sb,
    (-sa * cb) / size,
    (ca * cb) / size,
    0,
  ]);
}
/** The numbers on the modules. There are more numbers than fields, so everybody gets a field for a while. */
function createSerials() {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  canvas.width = 4096;
  canvas.height = 1024;
  ctx.font = '600 24px ' + getComputedStyle(document.body).fontFamily;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  const texture = new T.CanvasTexture(canvas),
    shown = new Int32Array(MOST).fill(-1);
  texture.flipY = false;
  texture.anisotropy = 4;
  return {
    texture,
    put(field, id) {
      if (shown[field] === id) return;
      shown[field] = id;
      const x = 64 * (field % 64),
        y = 32 * (field >> 6);
      ctx.clearRect(x, y, 64, 32);
      ctx.fillText(String(id), x + 32, y + 17, 60);
      texture.needsUpdate = true;
    },
  };
}

/* What the views need to know about a frame. It is worked out once and kept with the frame. */
/** Which module is in a cell? @returns {Map<number, number>} places in the frame */
export function cells(frame) {
  frame.where ??= new Map(
    Array.from(frame.id, (_, i) => [
      key(frame.cell[3 * i], frame.cell[3 * i + 1], frame.cell[3 * i + 2]),
      i,
    ]),
  );
  return frame.where;
}
/** The place in the frame of the module before a face, or -1. */
export function beside(frame, i, way) {
  const [x, y, z] = DIR[way];
  return (
    cells(frame).get(
      key(frame.cell[3 * i] + x, frame.cell[3 * i + 1] + y, frame.cell[3 * i + 2] + z),
    ) ?? -1
  );
}
/** Who holds whom, and how many steps it is to the head. -1 stands for nobody. */
export function tree(frame, words = frame, ids = null) {
  if (words.tree) return words.tree;
  const { n } = frame,
    holder = new Int16Array(n).fill(-1),
    depth = new Int16Array(n).fill(-1),
    kids = Array.from({ length: n }, () => []);
  const all = ids ? ids.length : n,
    line = [];
  for (let k = 0; k < all; k++) {
    const i = ids ? find(frame, ids[k]) : k,
      up = words.up[k];
    if (i < 0) continue;
    if (up === 6) {
      depth[i] = 0;
      line.push(i);
    } else if (up < 6) {
      holder[i] = beside(frame, i, up);
      if (holder[i] >= 0) kids[holder[i]].push(i);
    }
  }
  for (const i of line)
    for (const child of kids[i])
      if (depth[child] < 0) {
        depth[child] = depth[i] + 1;
        line.push(child);
      }
  words.tree = { holder, depth, deepest: Math.max(1, ...depth) };
  return words.tree;
}

/**
 * What takes over the pointer. claim gets every press first and may return something that follows the drag.
 * @typedef {{ claim: (e: PointerEvent, pan: boolean) => any, tap: (e: PointerEvent) => void,
 *   hover: (e: PointerEvent) => void, leave: () => void }} Tool
 */

/**
 * @param {{ tool: () => Tool, moved: () => void,
 *   dye: (look: string | null, cells: number[][]) => Uint8Array | null }} hooks dye knows the natural colors of a shape
 */
export function createScene({ tool, moved, dye }) {
  const canvas = $('grid'),
    renderer = makeRenderer(canvas),
    environment = studio(renderer),
    scene = world('grid', environment),
    air = createAir(renderer.getContext().getParameter(0x8073)),
    body = bodyMaterial(air),
    ground = floorMaterial(air),
    colors = Object.fromEntries(COLORS.map((name) => [name, new T.Color()]));
  let look = looks.light,
    /** What is on the screen: a film, a moment and what the tools add to it. @type {any} */
    seen = null,
    selected = -1,
    following = true,
    /** The box that a fitted view shows, and where it is heading. @type {any} */
    box = null,
    goal = null,
    frame = { center: V(0, 3, 0), corners: [V(-5, 0, -5), V(5, 6, 5)] };

  /* Camera */
  const rig = createRig(canvas, {
    refresh: () => refresh(),
    insets,
    angle: ({ w, h }) => (w / h > 0.8 ? [-0.52, 0.3] : [-0.6, 0.36]),
    perspective: true,
    box: () => frame,
  });
  Object.assign(rig.goal, { yaw: -0.52, tilt: 0.3 });
  $('projection').setAttribute('aria-pressed', 'true');
  const paint = painter(renderer, render),
    { refresh } = paint,
    axes = gizmo($('axes'));
  new ResizeObserver(refresh).observe(canvas);
  let turning = false,
    turned = 0,
    /** Somebody draws one picture of a video after the other. */
    filming = false;
  function changed() {
    renderer.shadowMap.needsUpdate = true;
    refresh();
  }
  function render() {
    if (!rig.measure()) return false;
    const [w, h] = rig.size,
      stored = renderer.getSize(new T.Vector2());
    if (stored.x !== w || stored.y !== h) renderer.setSize(w, h, false);
    for (const l of lines) l.uniforms.view.value.set(w, h);
    const time = performance.now();
    if (turning && !filming) {
      if (!canvas.classList.contains('grabbing'))
        rig.goal.yaw += Math.min(0.1, (time - turned) / 1000) * 0.16;
      turned = time;
    }
    const grows = grow(time),
      moving = rig.step();
    renderer.render(scene, rig.camera);
    axes(rig.camera);
    moved();
    return moving || turning || grows;
  }

  /* The cut goes through the box around all robots and their drawings. */
  const cut = createCut({
    camera: () => rig.goal,
    changed() {
      if (seen) show(seen);
    },
  });

  /* The floor: a round plate under everything that happens */
  const floor = new T.Mesh(new T.BufferGeometry(), ground.material),
    under = buildShade();
  floor.receiveShadow = true;
  floor.renderOrder = -3;
  scene.add(floor, under.mesh);
  /** @type {{ x: number, z: number, r: number } | null} */
  let hall = null,
    /** The plate before the last change, and when that began. */
    hallBefore = null,
    hallTime = 0;
  /** Make room for a box of cells. The plate only gets smaller when everything starts anew. */
  function reach(b, anew) {
    const pad = 4,
      size = b.getSize(V()),
      middle = b.getCenter(V());
    let x = Math.round(middle.x),
      z = Math.round(middle.z),
      r = Math.max(11, Math.hypot(size.x, size.z) / 2 + pad);
    if (hall && !anew) {
      const far = Math.hypot(x - hall.x, z - hall.z);
      if (far + r - pad / 2 <= hall.r) return;
      // The smallest round plate that holds the old one and the new box
      if (far + hall.r > r) {
        const wide = (far + hall.r + r) / 2,
          k = far ? (wide - hall.r) / far : 0;
        x = hall.x + (x - hall.x) * k;
        z = hall.z + (z - hall.z) * k;
        r = wide;
      }
      r += pad;
    }
    hallBefore = anew || calm() ? null : hall;
    hallTime = performance.now();
    hall = { x, z, r };
    const s = sculpt();
    s.slab(circle(r, 160), -0.42, 0, 0xffffff, { top: 0.1, foot: 0.06, steps: 3 });
    floor.geometry.dispose();
    floor.geometry = s.build();
    grow(hallTime);
    refresh();
  }
  /** The plate grows for a moment. */
  function grow(time) {
    if (!hall) return false;
    const k = hallBefore ? 1 - (1 - Math.min(1, (time - hallTime) / 600)) ** 3 : 1,
      from = hallBefore ?? hall,
      x = mix(from.x, hall.x, k),
      z = mix(from.z, hall.z, k),
      r = mix(from.r, hall.r, k);
    floor.position.set(x, 0, z);
    floor.scale.set(r / hall.r, 1, r / hall.r);
    ground.uniforms.hall.value.set(x, z, r);
    under.mesh.position.set(x + 0.07 * r, -1.1, z);
    under.uniforms.box.value.set(r, r, r);
    under.uniforms.blur.value = Math.min(4, 0.22 * r + 1);
    if (k === 1) hallBefore = null;
    return k < 1;
  }
  let lit = '';
  /** Light and the space around the modules only cover the robots. */
  function lights(b, force = false) {
    const snap = (x, way) => way * Math.ceil((way * x) / 4) * 4,
      low = [b.min.x, 0, b.min.z].map((x) => snap(x, -1)),
      high = [b.max.x, b.max.y, b.max.z].map((x) => snap(x, 1)),
      stamp = [...low, ...high].join();
    if (stamp === lit && !force) return;
    if (stamp !== lit) air.fit(low, high);
    lit = stamp;
    const { sun, sky } = scene.userData,
      size = [0, 1, 2].map((k) => high[k] - low[k]);
    light(scene, isDark());
    sun.castShadow = $('lighting').checked;
    aim(
      sun,
      V((low[0] + high[0]) / 2, high[1] / 2, (low[2] + high[2]) / 2),
      Math.hypot(size[0], size[1], size[2]) * 0.56 + 1.5,
    );
    // Level ground in full light should have exactly the color of the style sheet.
    const up = V().copy(sun.position).sub(sun.target.position).normalize().y,
      bright = (sun.intensity * up + sky.intensity) / PI;
    ground.material.color.copy(colors.floor).multiplyScalar(1 / bright);
    ground.uniforms.lineColor.value.copy(colors.grid).multiplyScalar(1 / bright);
    ground.uniforms.shade.value = look.shade;
  }

  /* The swarm */
  const halos = buildHalos(MOST),
    trails = buildTrails(8192),
    geometry = buildModule(),
    state = new T.InstancedBufferAttribute(new Float32Array(3 * ALL), 3),
    swarm = new T.InstancedMesh(geometry, body.material, ALL),
    /** The number of the module that is drawn at this place, or -1 for a piece of a blow. */
    drawn = new Int32Array(ALL).fill(-1),
    /** Where the modules of the frame are at this moment, in cells. */
    spots = new Float32Array(3 * MOST),
    /** What is in the air, five numbers each: its place, whether it fills its cells, and its heat. */
    solid = new Float32Array(5 * ALL);
  geometry.setAttribute('state', state);
  swarm.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * ALL).fill(1), 3);
  swarm.frustumCulled = false;
  swarm.castShadow = swarm.receiveShadow = true;
  scene.add(trails.mesh, halos.mesh, swarm);
  // Nobody is there yet.
  swarm.count = 0;

  /** Every module keeps a field for its number, and the color that it has right now. */
  const fields = new Map(),
    free = Array.from({ length: MOST }, (_, i) => MOST - 1 - i),
    tints = new Float32Array(3 * MOST);
  /** @type {ReturnType<typeof createSerials> | null} */
  let serials = null,
    numbered = false;
  function keep({ id, n }) {
    const here = new Set(id);
    for (const [module, field] of fields)
      if (!here.has(module)) {
        fields.delete(module);
        free.push(field);
      }
    for (let i = 0; i < n; i++)
      if (!fields.has(id[i])) {
        const field = free.pop();
        if (field === undefined) continue;
        fields.set(id[i], field);
        tints[3 * field] = -1;
      }
    if (numbered) for (const [module, field] of fields) serials.put(field, module);
  }

  /** The colors of the names. A name keeps its color, unless a larger group next to it has the same one. */
  const named = new Map();
  let since = 0;
  function nameColors(names) {
    const sums = new Map(),
      taken = new Set(),
      last = NAMES.map(() => 0);
    for (const name of names) sums.set(name, (sums.get(name) ?? 0) + 1);
    for (const { slot, at } of named.values()) last[slot] = Math.max(last[slot], at);
    for (const [name] of [...sums].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
      const entry = named.get(name) ?? { slot: -1, at: 0 };
      if (entry.slot < 0 || (taken.has(entry.slot) && taken.size < NAMES.length)) {
        // The color that nobody has used for the longest time
        const free = NAMES.map((_, k) => k).filter((k) => !taken.has(k)),
          list = free.length ? free : NAMES.map((_, k) => k);
        entry.slot = list.reduce((a, k) => (last[k] < last[a] ? k : a));
      }
      entry.at = last[entry.slot] = ++since;
      taken.add(entry.slot);
      named.set(name, entry);
    }
    return (name) => colors[NAMES[named.get(name).slot]];
  }

  /** Every block is a little different, as if it were machined on its own. */
  const grain = (id) => 0.94 + 0.12 * ((id * 0.61803) % 1),
    shade = new T.Color(),
    ramp = (near, far, k) =>
      shade.copy(colors[near]).lerp(colors[far], Math.min(1, Math.max(0, k)));
  /**
   * The function that gives every module of this moment its color.
   * @returns {(i: number, moving: boolean) => any}
   */
  function painterOf({ film, now }, answer, mode) {
    const { frame: f } = answer,
      talk = film.talk(now),
      words = talk?.round ?? f,
      /** The place of a module in the list of those who talk. */
      spoken = talk ? new Map(Array.from(talk.id, (id, k) => [id, k])) : null,
      index = (i) => (spoken ? (spoken.get(f.id[i]) ?? -1) : i);
    if (mode === 'roles')
      return (i, moving) => {
        const k = index(i);
        return shade
          .copy(colors[moving || k < 0 ? 'move' : PAINTS[words.role[k]]])
          .multiplyScalar(0.97 + 0.06 * ((f.id[i] * 0.61803) % 1));
      };
    if (mode === 'names') {
      const colorOf = nameColors(words.name.filter((name) => name >= 0));
      return (i) => {
        const k = index(i);
        return shade
          .copy(k < 0 ? colors.pale : colorOf(words.name[k]))
          .multiplyScalar(0.97 + 0.06 * ((f.id[i] * 0.61803) % 1));
      };
    }
    if (mode === 'smell') {
      let most = 6;
      for (const x of f.smell) if (x < FAR) most = Math.max(most, x);
      return (i, moving) =>
        (moving
          ? shade.copy(colors.move)
          : f.smell[i] >= FAR
            ? shade.copy(colors.pale)
            : ramp('close', 'wide', f.smell[i] / most)
        ).multiplyScalar(0.97 + 0.06 * ((f.id[i] * 0.61803) % 1));
    }
    if (mode === 'tree') {
      const { depth, deepest } = tree(f, words, talk?.id);
      return (i, moving) => {
        const k = index(i),
          g = 0.97 + 0.06 * ((f.id[i] * 0.61803) % 1);
        if (moving || k < 0) return shade.copy(colors.move).multiplyScalar(g);
        if (depth[i] < 0) return shade.copy(colors.pale).multiplyScalar(g);
        if (!depth[i]) return shade.copy(colors.head).multiplyScalar(g);
        // In slow motion one can see the heartbeat run through the tree.
        if (talk)
          return ramp(
            'near',
            'far',
            words.lag[k] ? 0.55 + 0.45 * Math.min(1, words.lag[k] / 3) : 0,
          ).multiplyScalar(g);
        return ramp('near', 'far', depth[i] / deepest).multiplyScalar(g);
      };
    }
    if (mode === 'natural') {
      const hues = natural(answer);
      return (i, moving) => {
        const at = hues.get(key(f.cell[3 * i], f.cell[3 * i + 1], f.cell[3 * i + 2])),
          g = 1 + 0.5 * (grain(f.id[i]) - 1);
        // On its way a module is gray. It takes on the color of its place when it arrives.
        return (at && !moving ? shade.copy(at) : shade.copy(colors.pale)).multiplyScalar(g);
      };
    }
    if (mode === 'load')
      return (i, moving) => {
        const value = strain.values.get(f.id[i]);
        return moving || value === undefined
          ? shade.copy(colors.pale)
          : loadColor(shade, value / strain.most, isDark());
      };
    return (i) => shade.copy(colors.rest).multiplyScalar(grain(f.id[i]));
  }
  /** The load on every module by its number, and the one that has the darkest color. */
  let strain = { values: new Map(), most: 1 };
  let painted = '',
    /** The natural color of every cell of the drawings that the robots follow. */
    places = new Map();
  function natural({ robots }) {
    const list = robots.filter((r) => r.plan?.look && hulls.has(r.plan.key)),
      stamp = list.map(({ plan }) => plan.key + plan.at).join('|');
    if (stamp === painted) return places;
    painted = stamp;
    places = new Map();
    for (const { plan } of list) {
      const hull = hulls.get(plan.key);
      hull.hues ??= { list: dye(plan.look, hull.cells) };
      const { list: rgb } = hull.hues;
      if (rgb)
        hull.cells.forEach(([x, y, z], i) =>
          places.set(
            key(x + plan.at[0], y + plan.at[1], z + plan.at[2]),
            new T.Color().setRGB(
              rgb[3 * i] / 255,
              rgb[3 * i + 1] / 255,
              rgb[3 * i + 2] / 255,
              T.SRGBColorSpace,
            ),
          ),
        );
    }
    return places;
  }

  const b = new T.Box3();
  let count = 0,
    lamps = 0,
    strips = 0;
  /** Put every module where it belongs. */
  function pose(dt) {
    const { film, now, carry, hot, cold } = seen,
      { answer } = film.shot(now),
      { frame: f } = answer,
      mode = $('colors').value,
      glows = mode === 'motion',
      sparks = glows || mode === 'natural',
      small = mode === 'tree',
      streaks = glows && $('trails').checked,
      colorOf = painterOf(seen, answer, mode),
      { array: matrices } = swarm.instanceMatrix,
      { array: shades } = swarm.instanceColor,
      /** Colors follow within a moment, so nothing flickers. */
      soft = dt ? 1 - Math.exp(-dt * 11) : 1,
      talk = film.talk(now),
      noticed = glows ? alarmed(film, now) : new Map();
    keep(f);
    b.makeEmpty();
    count = lamps = strips = 0;
    if (box)
      cut.around(
        [box.min.x + 0.5, 0.5 - box.max.z, box.min.y],
        [box.max.x - 0.5, -0.5 - box.min.z, box.max.y - 1],
      );
    film.look(
      now,
      (s) => {
        if (count >= ALL) return;
        let [x, y] = [s.x, s.y];
        if (carry?.ids.has(s.id) && s.i >= 0) {
          x += carry.by[0];
          y += carry.by[1];
        }
        const left = cut.left(x, y, s.z),
          k = count++,
          scale = Math.max(1e-4, s.size * (small && s.i >= 0 ? SMALL : 1) * left),
          up = s.z + 0.5,
          back = -y,
          heat = glows || s.i < 0 ? s.heat : 0,
          warm = heat > 0.01 && left >= 0.5,
          full = s.i < 0 ? scale > 0.5 : !small && left > 0.5;
        matrices.set(tumble(s.spin, scale), 16 * k);
        matrices.set([x, up, back, 1], 16 * k + 12);
        drawn[k] = s.i < 0 || left < 0.5 ? -1 : s.id;
        state.array[3 * k] = heat;
        state.array[3 * k + 2] = sparks ? s.flash : 0;
        if (s.i < 0) {
          state.array[3 * k + 1] = -1;
          shade.copy(colors.rest).multiplyScalar(0.8);
          shades.set([shade.r, shade.g, shade.b], 3 * k);
        } else {
          const field = fields.get(s.id) ?? 0,
            at = 3 * field;
          spots.set([x, y, s.z], 3 * s.i);
          state.array[3 * k + 1] = field;
          // While all are still talking, nobody moves.
          if (f.role[s.i] === DEAD) shade.copy(colors.dead).multiplyScalar(grain(s.id));
          else colorOf(s.i, f.way[s.i] >= 0 && !(talk && !talk.moves));
          if (hot?.has(s.id)) shade.lerp(colors.erase, 0.85);
          else if (cold?.has(s.id)) shade.lerp(colors.marked, 0.7);
          else if (s.id === selected) shade.copy(colors.marked);
          else if (noticed.has(s.id)) shade.lerp(colors.erase, noticed.get(s.id));
          const quick = tints[at] < 0 ? 1 : soft;
          tints[at] = mix(tints[at], shade.r, quick);
          tints[at + 1] = mix(tints[at + 1], shade.g, quick);
          tints[at + 2] = mix(tints[at + 2], shade.b, quick);
          shades.set(tints.subarray(at, at + 3), 3 * k);
          b.expandByPoint(V(x - 0.5, s.z, back - 0.5)).expandByPoint(
            V(x + 0.5, s.z + 1, back + 0.5),
          );
        }
        solid.set([x, up, back, full ? 1 : 0, warm ? heat : 0], 5 * k);
        if (warm && lamps < MOST) halos.at.set([x, up, back, heat], 4 * lamps++);
      },
      streaks
        ? (from, to, old, young, heat) => {
            if (strips >= trails.most) return;
            trails.from.set([from[0], from[2] + 0.5, -from[1], old], 4 * strips);
            trails.to.set([to[0], to[2] + 0.5, -to[1], young], 4 * strips);
            trails.heat[strips++] = Math.min(1, heat + 0.25);
          }
        : undefined,
    );
    // Light and shadow need a place, also when nobody is left.
    if (b.isEmpty()) b.set(V(-2, 0, -2), V(2, 1, 2));
    swarm.count = count;
    for (const a of [swarm.instanceMatrix, swarm.instanceColor, state]) a.needsUpdate = true;
    swarm.boundingSphere = null;
    const h = halos.mesh.geometry,
      t = trails.mesh.geometry;
    h.instanceCount = lamps;
    h.attributes.at.needsUpdate = true;
    t.instanceCount = strips;
    t.attributes.from.needsUpdate = t.attributes.to.needsUpdate = true;
    t.attributes.heat.needsUpdate = true;
    halos.mesh.visible = lamps > 0;
    trails.mesh.visible = strips > 0;
    return answer;
  }
  /** Tell the air where everybody is. This has to wait until there is room for all of them. */
  function breathe() {
    air.clear();
    for (let k = 0; k < count; k++) {
      const [x, y, z, full, heat] = solid.subarray(5 * k, 5 * k + 5);
      if (full) air.fill(x, y, z);
      if (heat) air.warm(x, y, z, heat);
    }
    air.done();
  }
  /** Who has just felt that a neighbor is gone, and how strongly that still shows. */
  function alarmed(film, now) {
    const list = new Map();
    for (const back of [1, 0]) {
      const { answer } = film.shot(Math.max(film.first, now - back)),
        // In slow motion it lasts for some rounds.
        age = (now - answer.frame.t) * (answer.talk ? 6 : 1);
      if (age < 0 || age >= 2 || (back && age < 1)) continue;
      for (const id of answer.alarms) list.set(id, 1 - (age / 2) ** 2);
    }
    return list;
  }

  /* Lines: the outline of the drawing, the tree, wishes, and what the tools show */
  const edges = buildLines({ width: 1.3, cut: cut.plane }),
    behind = buildLines({ width: 1.1, hidden: true, cut: cut.plane }),
    branches = buildLines({ width: 2 }),
    chain = buildLines({ width: 2.6 }),
    veiled = buildLines({ width: 1.6, hidden: true }),
    asks = buildLines({ width: 1.8 }),
    agrees = buildLines({ width: 3 }),
    cursor = buildLines({ width: 2 }),
    lines = [edges, behind, branches, chain, veiled, asks, agrees, cursor],
    glass = pane(0.05, cut.plane),
    gift = pane(0.16, { value: [0, 0, 0, 1] });
  scene.add(glass, gift, ...lines.map((l) => l.mesh));
  /** Outlines of all drawings so far. */
  const hulls = new Map();
  let plans = '',
    /** The number of every cell of the shown outlines, and which of them are still open. */
    slots = new Map(),
    open = new Uint8Array(0);
  /** The outline of what every robot wants to become, and a breath of glass where a cell is still open. */
  function ghost({ robots, frame: f }) {
    const on = $('ghost').checked,
      list = robots.filter((r) => r.plan && hulls.has(r.plan.key)),
      stamp = list.map(({ plan }) => plan.key + plan.at).join('|');
    if (stamp !== plans) {
      plans = stamp;
      const all = list.map(({ plan }) => ({ at: plan.at, ...hulls.get(plan.key) })),
        shift = (numbers, [x, y, z]) => numbers.map((v, i) => v + [x, z, -y][i % 3]);
      slots = new Map();
      for (const { at, cells } of all)
        for (const [x, y, z] of cells) {
          const k = key(x + at[0], y + at[1], z + at[2]);
          if (!slots.has(k)) slots.set(k, slots.size);
        }
      open = new Uint8Array(slots.size);
      const outer = all.flatMap(({ hull, at }) => hull.lines.map((line) => shift(line, at)));
      edges.set(outer);
      behind.set(outer);
      glass.geometry.dispose();
      glass.geometry = skin(all.flatMap(({ hull, at }) => shift(hull.faces, at)));
      glass.userData.owners = all.flatMap(({ hull, at, cells }) =>
        hull.owners.map((o) =>
          slots.get(key(cells[o][0] + at[0], cells[o][1] + at[1], cells[o][2] + at[2])),
        ),
      );
    }
    let filled = 0;
    open.fill(1);
    for (let i = 0; i < f.n; i++) {
      const slot =
        f.way[i] < 0 && slots.get(key(f.cell[3 * i], f.cell[3 * i + 1], f.cell[3 * i + 2]));
      if (slot === false || slot === undefined) continue;
      open[slot] = 0;
      filled++;
    }
    // The outline fades as the last cells fill up, so a finished shape stands on its own.
    const shown = on ? Math.min(1, (slots.size - filled) / Math.max(1, 0.06 * slots.size)) : 0;
    edges.uniforms.opacity.value = (isDark() ? 0.62 : 0.5) * shown;
    behind.uniforms.opacity.value = (isDark() ? 0.16 : 0.13) * shown;
    glass.material.uniforms.opacity.value = (isDark() ? 0.055 : 0.05) * shown;
    edges.mesh.visible = behind.mesh.visible = glass.visible = shown > 0.004;
    if (!glass.visible || !glass.userData.owners?.length) return;
    const { open: attribute } = glass.geometry.attributes,
      { owners } = glass.userData;
    for (let i = 0; i < owners.length; i++) attribute.array.fill(open[owners[i]], 4 * i, 4 * i + 4);
    attribute.needsUpdate = true;
  }
  const spot = (i) => [spots[3 * i], spots[3 * i + 2] + 0.5, -spots[3 * i + 1]];
  /** Who holds whom, and the way from the chosen module to the head. */
  function threads(answer, talk) {
    const { frame: f } = answer,
      small = $('colors').value === 'tree',
      i = selected < 0 ? -1 : find(f, selected);
    if (!small && i < 0) {
      branches.set([]);
      chain.set([]);
      veiled.set([]);
      return;
    }
    const { holder } = tree(f, talk?.round ?? f, talk?.id),
      list = [],
      way = [];
    if (small)
      for (let k = 0; k < f.n; k++) if (holder[k] >= 0) list.push([...spot(k), ...spot(holder[k])]);
    for (let k = i; k >= 0 && holder[k] >= 0 && way.length < f.n; k = holder[k])
      way.push([...spot(k), ...spot(holder[k])]);
    branches.set(list);
    chain.set(way);
    veiled.set(way);
  }
  /** Arrows for the wishes of this round: thin while somebody asks, thick as soon as all have agreed. */
  function arrows(answer, talk) {
    const thin = [],
      thick = [];
    if (talk && !talk.moves)
      talk.id.forEach((id, k) => {
        const code = talk.round.want[k],
          i = code ? find(answer.frame, id) : -1;
        if (i < 0) return;
        const e = (code - 1) % 12 >> 1,
          d = Math.floor((code - 1) / 12),
          list = talk.round.sure[k] ? thick : thin,
          on = (p, way, far) => [
            p[0] + DIR[way][0] * far,
            p[1] + DIR[way][2] * far,
            p[2] - DIR[way][1] * far,
          ],
          from = on(spot(i), e, 0.5),
          corner = on(from, e, (code - 1) % 2 ? 0.5 : 0.62),
          turns = (code - 1) % 2 === 1,
          tip = turns ? on(corner, d, 0.62) : corner,
          last = turns ? d : e,
          side = turns ? e : d;
        list.push([...from, ...corner]);
        if (turns) list.push([...corner, ...tip]);
        for (const way of [side, side ^ 1])
          list.push([...tip, ...on(on(tip, last ^ 1, 0.24), way, 0.17)]);
      });
    asks.set(thin);
    agrees.set(thick);
  }

  /* The flag */
  const banner = new T.Group();
  {
    const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    banner.userData.build = () => {
      const s = sculpt(),
        pole = colors.pole.getHex(),
        cloth = colors.flag.getHex();
      s.slab(circle(0.34, 32), 0, 0.07, pole, { top: 0.03 });
      s.slab(circle(0.05, 12), 0.05, 2.7, pole, { top: 0.03 });
      s.within([0, 0, 0.025], [0, 0, 1], [0, 1, 0], () =>
        s.slab(
          outline(
            [
              [-0.04, 2.6],
              [-0.04, 1.7],
              [-1.25, 2.15],
            ],
            0.03,
          ),
          -0.025,
          0.025,
          cloth,
          { top: 0.012, foot: 0.012, base: true },
        ),
      );
      for (const mesh of [...banner.children]) {
        mesh.geometry.dispose();
        mesh.removeFromParent();
      }
      const mesh = new T.Mesh(s.build(), material);
      mesh.castShadow = true;
      banner.add(mesh);
    };
  }
  scene.add(banner);
  banner.visible = false;

  /* Views */
  /** Corners of a box, and some floor around it. */
  function around({ min, max }, pad = 2.6) {
    const center = V((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
      r = 0.5 * Math.hypot(max.x - min.x, max.z - min.z) + (narrow() ? 0.8 : pad);
    return {
      center,
      corners: [
        ...[min.x, max.x].flatMap((x) =>
          [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => V(x, y, z))),
        ),
        ...Array.from({ length: 16 }, (_, i) =>
          V(center.x + r * Math.cos((i * PI) / 8), 0, center.z + r * Math.sin((i * PI) / 8)),
        ),
      ],
    };
  }
  /** What a fitted view shows: all robots, what they want to become, and the flag. */
  function measure(answer) {
    const all = b.clone();
    for (const { plan } of answer.robots) {
      const size = plan && hulls.get(plan.key)?.size;
      if (!size) continue;
      const [x, y, z] = plan.at;
      all.expandByPoint(V(size[0] + x - 0.5, z, -(size[4] + y) - 0.5));
      all.expandByPoint(V(size[3] + x + 0.5, size[5] + z + 1, -(size[1] + y) + 0.5));
    }
    if (answer.flag) {
      const [x, y] = answer.flag;
      all.expandByPoint(V(x - 1, 0, -y - 1)).expandByPoint(V(x + 1, 3, -y + 1));
    }
    return all;
  }
  /** The camera follows slowly, so that it stays calm. */
  function follow(dt) {
    if (!box || !dt) box = goal.clone();
    else {
      const k = 1 - Math.exp(-dt * 1.9);
      box.min.lerp(goal.min, k);
      box.max.lerp(goal.max, k);
    }
    const next = around(box);
    if (following) frame = next;
    else frame = { center: frame.center, corners: next.corners };
    if (following) rig.goal.center.copy(frame.center);
  }
  const views = {
    iso: [-PI / 4, Math.atan(1 / Math.sqrt(2))],
    top: [0, half - 0.0001],
    front: [0, 0.05],
    side: [half, 0.05],
    back: [PI - 0.52, 0.3],
  };
  function fit() {
    following = true;
    if (goal) follow(0);
    rig.fit();
  }
  function preset(name) {
    const [yaw, tilt] = views[name] || rig.angle();
    $('view').value = name;
    following = true;
    if (goal) follow(0);
    rig.look(yaw, tilt);
  }
  gestures(canvas, rig, {
    claim: (e, pan) => tool().claim(e, pan),
    hover: (e) => tool().hover(e),
    leave: () => tool().leave(),
    tap: (e) => tool().tap(e),
    moved(type) {
      if (type === 'orbit') $('view').value = 'free';
      if (type === 'pan') {
        following = false;
        frame = { ...frame, center: rig.goal.center.clone() };
      }
    },
  });

  function recolor() {
    look = isDark() ? looks.dark : looks.light;
    for (const name of COLORS) colors[name].set(tone(name));
    body.uniforms.mark.value = numbered ? NUMBER : look.mark;
    body.uniforms.power.value = look.power;
    air.uniforms.spill.value = look.spill;
    halos.uniforms.strength.value = look.halo;
    halos.uniforms.cover.value = look.cover;
    trails.uniforms.strength.value = 0.8;
    under.uniforms.strength.value = look.under;
    for (const l of [edges, behind]) l.uniforms.color.value.copy(colors.edge);
    branches.uniforms.color.value.copy(colors.near);
    for (const l of [chain, veiled]) l.uniforms.color.value.copy(colors.marked);
    veiled.uniforms.opacity.value = 0.55;
    asks.uniforms.color.value.copy(colors.edge);
    asks.uniforms.opacity.value = 0.7;
    agrees.uniforms.color.value.copy(colors.move);
    glass.material.uniforms.color.value.copy(colors.edge);
    for (const l of [cursor, gift.material]) l.uniforms.color.value.copy(colors.help);
    banner.userData.build();
    plans = painted = '';
    if (seen) {
      lights(b, true);
      show(seen);
    }
    changed();
  }

  let giftStamp = '';
  /**
   * Show a moment of a film.
   * @param {{ film: any, now: number, carry?: { ids: Set<number>, by: number[] } | null,
   *   hot?: Set<number> | null, cold?: Set<number> | null, cells?: number[][] | null }} next
   *   carry: modules in somebody's hand. hot and cold: modules that a tool marks. cells: where new ones go
   * @param {number} [dt] seconds since the last picture, or 0 for a jump
   */
  function show(next, dt = 0) {
    seen = next;
    const answer = pose(dt),
      talk = next.film.talk(next.now),
      { cells: list } = next,
      stamp = list?.length ? list.map((c) => c.join()).join(';') : '';
    ghost(answer);
    threads(answer, talk);
    arrows(answer, talk);
    if (stamp !== giftStamp) {
      giftStamp = stamp;
      const preview = list?.length ? surface(list) : null;
      cursor.set(preview ? preview.lines : []);
      gift.visible = !!preview;
      if (preview) {
        gift.geometry.dispose();
        gift.geometry = skin(preview.faces);
      }
    }
    banner.visible = !!answer.flag;
    if (answer.flag) banner.position.set(answer.flag[0], 0, -answer.flag[1]);
    goal = measure(answer);
    follow(dt);
    reach(goal, false);
    lights(b);
    breathe();
    changed();
    return answer;
  }

  $('lighting').onchange = () => {
    lights(b, true);
    changed();
  };
  $('fit').onclick = fit;
  $('plus').onclick = () => rig.zoom(1.25);
  $('minus').onclick = () => rig.zoom(0.8);
  $('projection').onclick = () => $('projection').setAttribute('aria-pressed', String(rig.lens()));
  $('view').onchange = () => preset($('view').value);
  $('axes').onclick = () => preset('angled');

  /** The module under the pointer, the side that was hit, or the place on the floor. */
  function hit(e) {
    const ray = rig.cast(e),
      [first] = ray.intersectObject(swarm, false);
    if (first && drawn[first.instanceId] >= 0) {
      const { array } = swarm.instanceMatrix,
        away = first.point
          .clone()
          .sub(V(...array.subarray(16 * first.instanceId + 12, 16 * first.instanceId + 15)))
          .toArray(),
        axis = [0, 1, 2].reduce((a, k) => (Math.abs(away[k]) > Math.abs(away[a]) ? k : a), 0),
        side = [0, 0, 0];
      side[axis] = Math.sign(away[axis]);
      return { id: drawn[first.instanceId], side: [side[0], -side[2], side[1]], floor: null };
    }
    if (banner.visible && ray.intersectObject(banner, true).length)
      return { id: -1, side: null, floor: [banner.position.x, -banner.position.z] };
    const at = rig.surface(0);
    return { id: -1, side: null, floor: at && [at.x, -at.z] };
  }

  return {
    show,
    refresh,
    recolor,
    fit,
    preset,
    rig,
    cut,
    hit,
    /** Learn the load on every module. @param {{ values: Map<number, number>, most: number }} next */
    strain(next) {
      strain = next;
    },
    /** Learn the outlines of new drawings. @param {Record<string, number[][]>} list */
    learn(list) {
      for (const [name, cells] of Object.entries(list)) {
        const size = [0, 1, 2].map((k) => cells.map((c) => c[k]));
        hulls.set(name, {
          cells,
          hull: surface(cells),
          size: [...size.map((v) => Math.min(...v)), ...size.map((v) => Math.max(...v))],
        });
      }
    },
    /** Everything starts anew, so the floor may be small again. */
    clear() {
      hulls.clear();
      named.clear();
      plans = painted = '';
      strain = { values: new Map(), most: 1 };
      box = null;
      hall = null;
      selected = -1;
    },
    select(id) {
      selected = id;
    },
    get selected() {
      return selected;
    },
    get count() {
      return count;
    },
    /** The color that a name has on the screen, for texts. */
    nameTone(name) {
      const entry = named.get(name);
      return entry ? NAMES[entry.slot] : null;
    },
    /** Place of a module right now, in the coordinates of the cells. */
    where(id) {
      const k = drawn.subarray(0, count).indexOf(id),
        { array } = swarm.instanceMatrix;
      return k < 0
        ? null
        : [array[16 * k + 12], -array[16 * k + 14], array[16 * k + 13] - 0.5].map((x) => x + 0);
    },
    /** Pixel position of a point on the canvas. */
    locate(cell) {
      rig.settle();
      return rig.project(place(cell));
    },
    /** Pixel positions of all modules of the frame that is shown, two numbers for each. */
    flat() {
      const { frame: f } = seen.film.shot(seen.now).answer;
      return Array.from(f.id, (id, i) => ({
        id,
        at: rig.project(V(...spot(i))),
        cell: Array.from(spots.subarray(3 * i, 3 * i + 3)),
      }));
    },
    /** Turn the camera slowly. */
    turn(on) {
      turning = on;
      turned = performance.now();
      refresh();
    },
    numbers(on) {
      numbered = on;
      if (on) {
        serials ??= createSerials();
        body.uniforms.serials.value = serials.texture;
      }
      body.uniforms.numbered.value = Number(on);
      body.uniforms.mark.value = on ? NUMBER : look.mark;
      if (seen) show(seen);
    },
    /** The size of the canvas on the page. */
    get size() {
      rig.measure();
      return rig.size;
    },
    /** Get ready for a video, or go back to normal. */
    film(on) {
      filming = on;
      rig.settle();
      turned = performance.now();
      if (!on) paint.usual();
    },
    /**
     * Put the present moment on a sheet of paper, over the background of the page.
     * @param {CanvasRenderingContext2D} paper
     * @param {number} seconds since the last picture
     */
    picture(paper, seconds) {
      const { width, height } = paper.canvas;
      if (turning) rig.goal.yaw += 0.16 * seconds;
      rig.settle();
      paint.still(width / rig.size[0]);
      scenery(paper, tone('back-0'), tone('back-1'));
      paper.drawImage(canvas, 0, 0, width, height);
    },
    photo() {
      rig.settle();
      paint.still();
      return backdrop(canvas, tone('back-0'), tone('back-1')).toDataURL('image/png');
    },
    /**
     * Picture of the scene from any side at any size, on a clear background.
     * @param {{width?: number, height?: number, yaw?: number, tilt?: number, center?: number[], span?: number, flat?: boolean}} options
     */
    plate({ width = 1600, height = 900, yaw = -0.52, tilt = 0.3, center, span = 20, flat } = {}) {
      const camera = flat ? new T.OrthographicCamera() : new T.PerspectiveCamera(30, 1, 0.05, 900),
        middle = center ? place(center) : frame.center;
      orbit(camera, middle, yaw, tilt, span, (span * height) / width);
      renderer.shadowMap.needsUpdate = true;
      // On a clear background light has to be paint.
      halos.uniforms.cover.value = 1;
      const k = Math.max(1, width / 1200);
      for (const l of lines) l.uniforms.view.value.set(width / k, height / k);
      const image = capture(renderer, scene, camera, width, height).toDataURL('image/png');
      halos.uniforms.cover.value = look.cover;
      changed();
      return image;
    },
  };
}
