/* The scene of the Explorer page: a board of tiles that shows what the robot knows, the
 * things that move on it, and the robot itself. */
import { $, isDark, tone, insets } from './shell.js';
import {
  V,
  PI,
  half,
  makeRenderer,
  studio,
  world,
  light,
  aim,
  coated,
  capture,
  backdrop,
  sculpt,
  plate,
  circle,
  tones,
} from './studio.js';
import { buildModule } from './models.js';
import { palette, softShadows, tube, stroke, smooth } from './terrain.js';
import { createRig, gestures, painter, gizmo, orbit } from './rig.js';
const T = Kit;
/** Height of a wall, and how far the tide lets the floor vary. */
const HIGH = 0.9,
  SLOPE = 0.7,
  /** Unknown tiles lie a little lower. */
  SUNK = 0.3;
const robotTone = 0xff5a1f,
  marked = 0x7a5bd0;
/** Tile colors: unknown, quiet, proven, moving, and what the robot expects right now. */
const paints = (dark) =>
  dark
    ? {
        hidden: 0x1b1d21,
        quiet: 0x2a2d33,
        proven: 0x444a54,
        moves: 0x3b3427,
        unsure: 0x8f6b26,
        free: 0x1f7369,
        blocked: 0xa23a45,
        carries: 0x33599f,
        water: 0x24516e,
        cracked: 0x5a4c3d,
        tray: 0x0f1013,
        wall: 0x6a717d,
        glass: 0x8fb0c4,
      }
    : {
        hidden: 0xcdd1d8,
        quiet: 0xdfe2e7,
        proven: 0xfbfbfc,
        moves: 0xf0e4cd,
        unsure: 0xf0c069,
        free: 0x9fd8cf,
        blocked: 0xe88c8c,
        carries: 0x9dbbf2,
        water: 0x9fcbe2,
        cracked: 0xe6d3bd,
        tray: 0x9da3ae,
        wall: 0xc3c8d0,
        glass: 0x9ebfd2,
      };
const ease = (x) => {
  const u = Math.max(0, Math.min(1, x));
  return u * u * (3 - 2 * u);
};

/**
 * @param {typeof import('./explorer-kernel.mjs')} kernel
 * @param {{picked: (cell: number) => void}} hooks
 */
export function createScene(kernel, { picked }) {
  const { W, H, LEFT, RIGHT, WALL, HOLE, CRACKED, POST, ways } = kernel,
    { HIDDEN, QUIET, PROVEN, MOVES, SEEN, SETTLED } = kernel,
    N = W * H;
  const canvas = $('grid'),
    renderer = makeRenderer(canvas),
    environment = studio(renderer),
    scene = world('grid', environment);
  const group = (name, parent = scene) => {
    const x = new T.Group();
    x.name = name;
    parent.add(x);
    return x;
  };
  const board = group('board'),
    stuff = group('things'),
    folk = group('guests'),
    lines = group('lines'),
    shell = coated(),
    point = (x, y, h = 0) => V(x, h, y),
    middle = V((W - 1) / 2, 0, (H - 1) / 2);
  let data = null,
    colors = paints(isDark()),
    time = 0,
    frame = -1,
    selected = -1,
    following = false,
    things = [],
    guests = [],
    /** First frame in which a cell is known, and when a plate has dropped. */
    birth = new Int32Array(N),
    drop = new Map(),
    /** Module places at the start of every step, so that each module keeps its number. */
    /** @type {any[]} */
    poses = [],
    /** @type {ArrayLike<number> & Record<number, number>} */
    stepAt = [],
    planAt = -2,
    box = { center: middle.clone(), corners: [V()] };

  /* Camera */
  const rig = createRig(canvas, {
    refresh: () => refresh(),
    insets: () => insets(rig?.goal.yaw ?? 0),
    angle: ({ w, h }) => (w / h > 0.85 ? [-0.3, 0.86] : [-1.2, 0.9]),
    perspective: true,
    box: () => box,
  });
  Object.assign(rig.goal, { yaw: -0.3, tilt: 0.86 });
  $('projection').setAttribute('aria-pressed', 'true');
  const paint = painter(renderer, render),
    { refresh } = paint,
    axes = gizmo($('axes'));
  new ResizeObserver(refresh).observe(canvas);
  function changed() {
    renderer.shadowMap.needsUpdate = true;
    refresh();
  }
  function render() {
    if (!data || !rig.measure()) return false;
    const [w, h] = rig.size,
      stored = renderer.getSize(new T.Vector2());
    if (stored.x !== w || stored.y !== h) renderer.setSize(w, h, false);
    const moving = rig.step();
    renderer.render(scene, rig.camera);
    axes(rig.camera);
    pins();
    return moving;
  }

  /* Building blocks */
  const kept = new Map(),
    cached = (key, make) => {
      if (!kept.has(key)) kept.set(key, make());
      return kept.get(key);
    };
  function clear(parent) {
    parent.traverse((x) => {
      if (x.isInstancedMesh) x.dispose();
      if (!x.userData.own) return;
      x.geometry.dispose();
      if (x.material !== shell) x.material.dispose();
    });
    parent.clear();
  }
  /** Build a part from slabs. It keeps its own colors, or takes the tint where it says shell. */
  function part(parent, draw, own = true) {
    const s = sculpt();
    draw(s);
    const mesh = new T.Mesh(s.build(), shell);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.own = own;
    parent.add(mesh);
    return mesh;
  }
  /** A beam between two heights with softly rounded edges. */
  const bar = (s, w, d, low, high, color, coat = 'matte', r = 0.05) =>
    s.slab(plate(w, d, Math.min(r, w / 2.1, d / 2.1), 2), low, high, color, coat, {
      foot: 0.02,
      top: 0.03,
      steps: 1,
      base: true,
    });

  /* The board */
  const blockGeometry = (() => {
    const s = sculpt();
    s.slab(plate(0.99, 0.99, 0.05, 2), 0, 1, 0xffffff, 'matte', { top: 0.045, steps: 2 });
    return s.build();
  })();
  /** Lambert tiles with a square inside that grows, and stripes for danger. */
  function tiles() {
    const s = sculpt();
    s.slab(plate(0.955, 0.955, 0.07, 3), -0.95, 0, 0xffffff, 'matte', { top: 0.03, steps: 2 });
    // A wider foot closes the gaps, so nobody can look down between two tiles.
    s.slab(plate(0.998, 0.998, 0.01, 1), -0.95, -0.06, 0xb4b9c2, 'matte');
    const geometry = s.build(),
      core = new T.InstancedBufferAttribute(new Float32Array(4 * N), 4),
      mark = new T.InstancedBufferAttribute(new Float32Array(N), 1);
    geometry.setAttribute('core', core);
    geometry.setAttribute('mark', mark);
    const material = new T.MeshLambertMaterial({ vertexColors: true, toneMapped: false });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 core;
          attribute float mark;
          varying vec4 vCore;
          varying float vMark;
          varying vec3 vAt;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vCore = core;
          vMark = mark;
          vAt = vec3( position.xz, normal.y );`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec4 vCore;
          varying float vMark;
          varying vec3 vAt;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if ( vAt.z > 0.9 && vCore.w > 0.0 ) {
            float edge = max( abs( vAt.x ), abs( vAt.y ) ), soft = max( fwidth( edge ), 1e-4 );
            float inside = 1.0 - smoothstep( 0.42 * vCore.w - soft, 0.42 * vCore.w + soft, edge );
            vec3 tint = vCore.rgb;
            if ( vMark > 0.5 ) {
              float s = ( vAt.x + vAt.y ) * 3.0, wide = fwidth( s );
              float line = smoothstep( 0.25 - wide, 0.25 + wide, abs( fract( s ) - 0.5 ) );
              tint = mix( tint * 0.8, tint, mix( line, 0.5, clamp( 2.0 * wide, 0.0, 1.0 ) ) );
            }
            diffuseColor.rgb = mix( diffuseColor.rgb, tint, inside );
          }`,
        );
    };
    const mesh = new T.InstancedMesh(geometry, material, N);
    mesh.name = 'tiles';
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.setColorAt(0, new T.Color(1, 1, 1));
    mesh.userData.own = true;
    return Object.assign(mesh, { core, mark });
  }
  let floor = null,
    walls = null,
    ghosts = null,
    glass = null,
    sea = null,
    ring = null,
    cracks = null;
  const matrix = new T.Matrix4(),
    color = new T.Color(),
    dummy = new T.Object3D();
  /** Height of the top of a cell. Only the tide has uneven ground. */
  const land = (c) => {
    const h = data.world.height?.[c];
    return h === undefined || h >= 2 ? 0 : (h - 1) * SLOPE;
  };
  function instances(parent, geometry, material, list, name = '') {
    const mesh = new T.InstancedMesh(geometry, material, Math.max(1, list.length));
    mesh.count = list.length;
    mesh.frustumCulled = false;
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  function buildBoard() {
    clear(board);
    const { world: place } = data,
      { ground, water } = place,
      pool = new Set(water ?? []);
    floor = tiles();
    board.add(floor);
    const matte = cached(
      'matte',
      () => new T.MeshLambertMaterial({ vertexColors: true, toneMapped: false }),
    );
    const solid = [],
      clearly = [],
      plates = [];
    for (let c = 0; c < N; c++) {
      if (ground[c] === WALL) solid.push(c);
      if (ground[c] === POST) clearly.push(c);
      if (ground[c] === CRACKED) plates.push(c);
    }
    walls = instances(board, blockGeometry, matte, solid, 'walls');
    walls.castShadow = walls.receiveShadow = true;
    walls.userData.cells = solid;
    ghosts = instances(
      board,
      blockGeometry,
      cached(
        'ghost',
        () =>
          new T.MeshLambertMaterial({
            vertexColors: true,
            toneMapped: false,
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
          }),
      ),
      solid,
      'ghosts',
    );
    ghosts.renderOrder = 4;
    // Only the outer faces show: the same boxes fill the depth buffer first.
    const cover = instances(
      ghosts,
      blockGeometry,
      cached('cover', () => new T.MeshBasicMaterial({ colorWrite: false })),
      solid,
    );
    cover.instanceMatrix = ghosts.instanceMatrix;
    cover.renderOrder = 3.5;
    glass = instances(
      board,
      blockGeometry,
      cached(
        'glass',
        () =>
          new T.MeshStandardMaterial({
            transparent: true,
            opacity: 0.3,
            roughness: 0.1,
            depthWrite: false,
          }),
      ),
      clearly,
      'glass',
    );
    glass.userData.cells = clearly;
    glass.renderOrder = 3;
    // Thin lines across plates that will not hold for long.
    cracks = instances(
      board,
      cached('crack', () => new T.BoxGeometry(0.62, 0.006, 0.035)),
      cached('crackMat', () => new T.MeshBasicMaterial({ color: 0x3a2f25, toneMapped: false })),
      plates.flatMap((c) => [c, c, c]),
      'cracks',
    );
    cracks.userData.cells = plates;
    // The tray below, seen through holes.
    const tray = new T.Mesh(
      new T.BoxGeometry(W + 0.1, 0.2, H + 0.1),
      new T.MeshLambertMaterial({ color: colors.tray, toneMapped: false }),
    );
    tray.position.set(middle.x, -1.25, middle.z);
    tray.receiveShadow = true;
    tray.userData.own = true;
    board.add(tray);
    const under = softShadows(board, 1, { size: 0.47, blur: 0.08, tone: palette(isDark()).shade });
    under.set(0, middle.x + 0.5, -1.7, middle.z + 0.7, isDark() ? 0.5 : 0.22, W * 1.06, H * 1.13);
    sea = null;
    if (place.things.some((m) => m.type === 'tide')) {
      sea = new T.Mesh(
        new T.BoxGeometry(RIGHT - LEFT + 0.96, 0.02, H - 4.04),
        new T.MeshStandardMaterial({
          color: isDark() ? 0x2f7da6 : 0x5fb0d8,
          transparent: true,
          opacity: 0.62,
          roughness: 0.12,
          depthWrite: false,
        }),
      );
      sea.userData.own = true;
      sea.renderOrder = 2;
      sea.receiveShadow = true;
      sea.position.set((LEFT + RIGHT) / 2, 0, (H - 1) / 2);
      board.add(sea);
    }
    ring = new T.Mesh(
      frameGeometry(0.98, 0.07),
      new T.MeshBasicMaterial({ color: marked, toneMapped: false }),
    );
    ring.userData.own = true;
    ring.visible = false;
    ring.renderOrder = 6;
    board.add(ring);
    // The goal is a set of frames on the floor.
    const goal = new T.InstancedMesh(
        cached('goal', () => frameGeometry(0.86, 0.06)),
        cached('goalMat', () => new T.MeshBasicMaterial({ color: robotTone, toneMapped: false })),
        data.lib.n,
      ),
      gx = place.goal % W,
      gy = Math.floor(place.goal / W);
    data.lib.list[data.lib.compact].cells.forEach(([x, y], i) =>
      goal.setMatrixAt(i, matrix.makeTranslation(gx + x, 0.012, gy + y)),
    );
    goal.renderOrder = 2;
    goal.frustumCulled = false;
    board.add(goal);
    floor.userData.pool = pool;
    lights();
    frame = -1;
  }
  /** A flat square frame. */
  function frameGeometry(size, line) {
    const a = size / 2,
      b = a - line,
      at = [],
      index = [];
    for (const r of [a, b])
      for (const [x, z] of [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ])
        at.push(x, 0, z);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      index.push(k, k + 4, j, j, k + 4, j + 4);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3));
    geometry.setIndex(index);
    return geometry;
  }
  function lights() {
    const { sun } = scene.userData;
    light(scene, isDark());
    sun.castShadow = $('lighting').checked;
    if (sun.shadow.mapSize.x !== 4096) {
      sun.shadow.mapSize.set(4096, 4096);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    aim(sun, middle, Math.hypot(W, H) * 0.53);
  }

  /** Colors of all tiles for one tick. */
  function paintTiles() {
    const { film } = data,
      at = Math.min(film.frames - 1, Math.max(0, Math.floor(time))),
      { pool } = floor.userData,
      { ground } = data.world,
      { core, mark } = floor;
    frame = at;
    for (let c = 0; c < N; c++) {
      const code = film.state[at * N + c],
        share = film.share[at * N + c] / 255,
        what = code & 7,
        now = (code >> 4) & 3,
        wet = pool.has(c),
        dropped = drop.has(c) && at >= drop.get(c);
      let base = colors.hidden,
        inner = 0,
        size = 0,
        stripes = 0;
      if (what === QUIET) {
        base = wet ? colors.water : ground[c] === CRACKED ? colors.cracked : colors.quiet;
        inner = wet ? colors.water : colors.proven;
        size = share;
      } else if (what === PROVEN) base = ground[c] === CRACKED ? colors.cracked : colors.proven;
      else if (what === MOVES) {
        base = wet ? colors.water : colors.moves;
        const sure = code & SETTLED;
        size = wet ? 0 : 0.3 + 0.7 * share;
        inner = !now
          ? colors.unsure
          : now === 1
            ? sure
              ? colors.free
              : colors.unsure
            : now === 2
              ? colors.blocked
              : colors.carries;
        stripes = +(now === 2);
      }
      color.set(base);
      // A cell that nobody looks at is a little darker.
      if (what !== HIDDEN && !(code & SEEN)) color.multiplyScalar(isDark() ? 0.8 : 0.93);
      floor.setColorAt(c, color);
      color.set(inner);
      if (!(code & SEEN)) color.multiplyScalar(isDark() ? 0.8 : 0.93);
      core.array[4 * c] = color.r;
      core.array[4 * c + 1] = color.g;
      core.array[4 * c + 2] = color.b;
      core.array[4 * c + 3] = dropped ? 0 : size;
      mark.array[c] = stripes;
    }
    floor.instanceColor.needsUpdate = core.needsUpdate = mark.needsUpdate = true;
    for (const mesh of [walls, ghosts]) {
      color.set(colors.wall);
      for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, color);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    color.set(colors.glass);
    for (let i = 0; i < glass.count; i++) glass.setColorAt(i, color);
    if (glass.instanceColor) glass.instanceColor.needsUpdate = true;
  }
  /** Tiles rise when they are discovered, and plates fall. */
  function poseTiles() {
    const { ground } = data.world,
      { pool } = floor.userData,
      reveal = $('truth').checked;
    for (let c = 0; c < N; c++) {
      const x = c % W,
        y = Math.floor(c / W),
        up = birth[c] < 0 ? 0 : birth[c] === 0 ? 1 : ease((time - birth[c]) / 0.7),
        fallen = drop.has(c) ? Math.max(0, time - drop.get(c)) : 0,
        hole = ground[c] === HOLE && (up > 0 || reveal);
      const h = land(c) - SUNK * (1 - up) - (pool.has(c) ? 0.16 * up : 0) - 2.2 * fallen * fallen;
      // Nothing is drawn in a hole or once a plate is gone.
      const size = +(!hole && h > -3);
      matrix.makeScale(size, size, size);
      floor.setMatrixAt(c, matrix.setPosition(x, h, y));
    }
    floor.instanceMatrix.needsUpdate = true;
    const stand = (mesh, tall, shown) => {
      mesh.userData.cells.forEach((c, i) => {
        const up = shown(c);
        // Nothing is drawn where a wall is not known yet.
        matrix.makeScale(+(up > 0), tall * up, +(up > 0));
        matrix.setPosition(c % W, 0, Math.floor(c / W));
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    const known = (c) => (birth[c] < 0 ? 0 : birth[c] === 0 ? 1 : ease((time - birth[c]) / 0.7));
    stand(walls, HIGH, known);
    stand(glass, 0.62, (c) => (reveal ? 1 : known(c)));
    ghosts.visible = reveal;
    ghosts.userData.cells = walls.userData.cells;
    if (reveal) stand(ghosts, HIGH, (c) => +(known(c) < 1));
    cracks.userData.cells.forEach((c, i) => {
      const gone = birth[c] < 0 || time < birth[c] || (drop.has(c) && time >= drop.get(c));
      for (let k = 0; k < 3; k++) {
        dummy.position.set((c % W) + 0.12 * (k - 1), 0.004, Math.floor(c / W) + 0.17 * (k - 1));
        dummy.rotation.set(0, 0.5 + k * 1.15 + (c % 5) * 0.4, 0);
        dummy.scale.set(gone ? 0 : k === 1 ? 1.2 : 0.7, +!gone, +!gone);
        dummy.updateMatrix();
        cracks.setMatrixAt(3 * i + k, dummy.matrix);
      }
    });
    cracks.instanceMatrix.needsUpdate = true;
  }

  /* Things that move */
  const steel = 0x5b626e,
    dark = tones.ink,
    amber = 0xf5a524;
  const makers = {
    hammer(m, parent) {
      const span = m.swing + m.r + 1.3;
      part(parent, (s) => {
        // A beam on two legs. The trolley runs along it.
        for (const side of [-1, 1])
          s.within([m.x, 0, m.y + side * span], [0, 1, 0], [0, 0, 1], () =>
            bar(s, 0.34, 0.34, -0.3, 2.86, steel),
          );
        s.within([m.x, 0, m.y], [0, 1, 0], [0, 0, 1], () =>
          bar(s, 0.42, 2 * span + 0.5, 2.6, 2.9, steel),
        );
      });
      const head = group('head', parent);
      part(head, (s) => {
        s.slab(circle(m.r - 0.04, 40), 0.05, 0.92, dark, 'matte', {
          foot: 0.05,
          top: 0.06,
          base: true,
        });
        s.slab(circle(m.r - 0.015, 40), 0.3, 0.62, amber, 'matte');
        s.slab(circle(0.34, 24), 0.9, 1.08, steel, 'matte', { top: 0.03 });
        s.slab(circle(0.13, 16), 1, 2.62, tones.metal, 'metal');
        bar(s, 0.72, 0.6, 2.4, 2.62, dark);
      });
      return (t) => head.position.set(m.x, 0, kernel.swing(m, t));
    },
    press(m, parent) {
      const cx = m.x + (m.w - 1) / 2,
        cy = m.y + (m.h - 1) / 2,
        head = group('head', parent);
      const mesh = part(head, (s) => {
        s.slab(plate(m.w - 0.08, m.h - 0.08, 0.1, 3), 0, 0.42, dark, 'matte', {
          foot: 0.03,
          top: 0.05,
          base: true,
        });
        s.slab(plate(m.w - 0.06, m.h - 0.06, 0.1, 3), 0.1, 0.22, amber, 'matte');
        s.slab(circle(0.3, 22), 0.4, 0.62, steel, 'matte', { top: 0.03 });
        s.slab(circle(0.16, 16), 0.5, 2.4, tones.metal, 'metal');
      });
      // A raised plate must not hide what is below it.
      mesh.material = coated({ transparent: true });
      const still = part(parent, (s) =>
        s.within([cx, 0, cy], [0, 1, 0], [0, 0, 1], () =>
          s.slab(circle(0.42, 24), 2.45, 3.05, steel, 'matte', {
            foot: 0.04,
            top: 0.06,
            base: true,
          }),
        ),
      );
      still.material = coated({ transparent: true, opacity: 0.55 });
      return (t) => {
        const u = t - Math.floor(t),
          on = kernel.down(m, t),
          // It drops at the start of its first tick down and rises at the end of its last one.
          before = kernel.down(m, t - 1),
          after = kernel.down(m, t + 1),
          up = !on
            ? 1
            : Math.max(before ? 0 : 1 - ease(u / 0.22), after ? 0 : ease((u - 0.8) / 0.2));
        head.position.set(cx, 0.02 + 1.75 * up, cy);
        mesh.material.opacity = 1 - 0.68 * up;
        mesh.castShadow = true;
      };
    },
    arm(m, parent) {
      const wheel = group('wheel', parent);
      wheel.position.set(m.x, 0, m.y);
      part(wheel, (s) => {
        s.slab(circle(0.42, 32), 0, 1.34, dark, 'matte', { top: 0.08, steps: 3 });
        s.slab(circle(0.44, 32), 0.5, 0.62, amber, 'matte');
        for (let a = 0; a < m.arms; a++) {
          const angle = (2 * PI * a) / m.arms;
          s.within(
            [(Math.cos(angle) * m.long) / 2, 0, (Math.sin(angle) * m.long) / 2],
            [0, 1, 0],
            [-Math.sin(angle), 0, Math.cos(angle)],
            () => {
              bar(s, m.long + m.r, 2 * m.r * 0.9, 0.06, 0.24, steel, 'matte', 0.2);
              bar(s, m.long + m.r, 2 * m.r * 0.9, 0.82, 0.96, steel, 'matte', 0.2);
              for (const x of [-0.17, 0.17, 0.49])
                s.within([x * m.long, 0, 0], [0, 1, 0], [0, 0, 1], () =>
                  bar(s, 0.2, 0.36, 0.2, 0.86, steel),
                );
            },
          );
        }
      });
      return (t) => (wheel.rotation.y = -kernel.heading(m, t));
    },
    tide(m) {
      return (t) => {
        sea.position.y = (kernel.level(m, t) - 1) * SLOPE + 0.005;
      };
    },
    ferry(m, parent) {
      const raft = group('raft', parent);
      part(raft, (s) => {
        s.slab(plate(m.w - 0.06, m.h - 0.06, 0.16, 4), -0.24, -0.02, 0xd8b98e, 'matte', {
          foot: 0.04,
          top: 0.03,
          base: true,
        });
        s.slab(plate(m.w - 0.02, m.h - 0.02, 0.18, 4), -0.18, -0.09, dark, 'matte');
        for (let j = 1; j < 2 * m.h; j++)
          s.within([0, -0.02, j / 2 - m.h / 2], [0, 1, 0], [0, 0, 1], () =>
            s.slab(plate(m.w - 0.3, 0.03, 0.01, 1), 0, 0.004, 0xa78657, 'matte'),
          );
      });
      return (t) => {
        const [cells] = kernel.travel(m, t);
        raft.position.set(
          m.x + (m.w - 1) / 2 + cells * ways[m.way][0],
          0,
          m.y + (m.h - 1) / 2 + cells * ways[m.way][1],
        );
      };
    },
    belt(m, parent) {
      const [dx, dy] = ways[m.way],
        long = dx ? m.w : m.h,
        wide = dx ? m.h : m.w,
        count = long * wide,
        chevron = cached('chevron', () => {
          const s = sculpt();
          for (const j of [-1, 1])
            s.within([0.02, 0, j * 0.13], [0, 1, 0], [j * 0.75, 0, 1], () =>
              s.slab(plate(0.1, 0.34, 0.03, 2), 0, 0.012, tones.ink, 'matte'),
            );
          return s.build();
        }),
        material = new T.MeshBasicMaterial({
          color: 0x2f6fde,
          transparent: true,
          opacity: 0.5,
          toneMapped: false,
          depthWrite: false,
        }),
        mesh = instances(parent, chevron, material, Array(count).fill(0), 'belt');
      mesh.renderOrder = 2;
      return (t) => {
        const [cells, way] = kernel.travel(m, t),
          shift = (((cells % 1) + 1) % 1) - 0.5;
        material.opacity = way ? 0.75 : 0.16;
        for (let i = 0; i < count; i++) {
          const a = Math.floor(i / wide) + shift + 0.5,
            b = i % wide,
            // At both ends the marks fade out by shrinking.
            size = Math.max(0.01, Math.min(1, 3 * Math.min(a + 0.5, long - 0.5 - a)));
          dummy.position.set(m.x + (dx ? a : b), 0.012, m.y + (dx ? b : a));
          dummy.rotation.set(0, -Math.atan2(dy, dx) + (way < 0 ? PI : 0), 0);
          dummy.scale.set(size, 1, size);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      };
    },
    lamp(m, parent) {
      part(parent, (s) =>
        s.within([m.x, 0, m.y], [0, 1, 0], [0, 0, 1], () => {
          s.slab(circle(0.46, 32), 0, 0.3, dark, 'matte', { top: 0.05 });
          s.slab(circle(0.36, 32), 0.3, 0.85, tones.bone, 'matte');
          s.slab(circle(0.34, 32), 0.85, 1.3, 0xc9253f, 'matte');
          s.slab(circle(0.32, 32), 1.3, 1.85, tones.bone, 'matte');
          s.slab(circle(0.42, 32), 1.85, 1.95, dark, 'matte', { top: 0.03 });
          s.slab(circle(0.24, 24), 1.95, 2.3, tones.light, 'light');
          s.slab(circle(0.32, 32), 2.3, 2.5, dark, 'matte', { top: 0.12, steps: 3 });
        }),
      );
      const rays = 90,
        at = new Float32Array(3 * (rays + 2)),
        geometry = new T.BufferGeometry(),
        index = [];
      for (let i = 0; i < rays; i++) index.push(0, i + 2, i + 1);
      geometry.setAttribute('position', new T.BufferAttribute(at, 3));
      geometry.setIndex(index);
      const beam = new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({
          color: isDark() ? 0xffd27a : 0xffb52e,
          transparent: true,
          opacity: isDark() ? 0.45 : 0.55,
          side: T.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      beam.userData.own = true;
      beam.frustumCulled = false;
      beam.renderOrder = 3;
      parent.add(beam);
      const { ground } = data.world;
      at.set([m.x, 0.03, m.y], 0);
      return (t) => {
        const middle = kernel.heading(m, t);
        for (let i = 0; i <= rays; i++) {
          const a = middle + m.wide * (i / rays - 0.5),
            far = shine(ground, m.x, m.y, a, m.reach);
          at.set([m.x + far * Math.cos(a), 0.03, m.y + far * Math.sin(a)], 3 * (i + 1));
        }
        geometry.attributes.position.needsUpdate = true;
      };
    },
  };
  /** How far a ray gets before a wall stops it. */
  function shine(ground, x, y, angle, reach) {
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    let i = Math.round(x),
      j = Math.round(y),
      far = 0;
    while (far < reach) {
      const a = dx ? (i + 0.5 * Math.sign(dx) - x) / dx : Infinity,
        b = dy ? (j + 0.5 * Math.sign(dy) - y) / dy : Infinity;
      far = Math.min(a, b);
      if (far >= reach) return reach;
      if (a <= b) i += Math.sign(dx);
      if (b <= a) j += Math.sign(dy);
      if (i < 0 || j < 0 || i >= W || j >= H || ground[i + W * j] === WALL) return far;
    }
    return reach;
  }
  function buildThings() {
    clear(stuff);
    things = data.world.things.map((m, i) => {
      const parent = group(m.type, stuff);
      return { m, parent, met: data.met[i], move: makers[m.type](m, parent) };
    });
  }

  /* Guests */
  function buildGuests() {
    clear(folk);
    const hues = [0x4a5160, 0x7f8691, 0x2f6fde, 0x12958a];
    guests = data.world.guests.map((g, i) => {
      const parent = group(g.type, folk),
        w = g.w ?? 1,
        h = g.h ?? 1;
      part(parent, (s) => {
        if (g.type === 'walker') {
          s.slab(circle(0.27, 24), 0, 0.5, hues[i % 4], 'matte', {
            foot: 0.05,
            top: 0.14,
            steps: 3,
          });
          s.slab(circle(0.17, 22), 0.5, 0.8, tones.bone, 'matte', {
            foot: 0.1,
            top: 0.15,
            steps: 4,
          });
          return;
        }
        const keeper = g.type === 'keeper';
        s.slab(plate(w - 0.1, h - 0.1, 0.1, 3), 0.03, 0.94, keeper ? marked : 0x12958a, 'matte', {
          foot: 0.04,
          top: 0.07,
          base: true,
        });
        s.slab(plate(w - 0.34, h - 0.34, 0.08, 3), 0.93, 0.955, dark, 'matte');
        if (keeper)
          for (const z of [-0.35, 0.35])
            s.within([-w / 2 + 0.05, 0.62, z], [-1, 0, 0], [0, 1, 0], () => {
              s.slab(circle(0.17, 20), -0.05, 0.02, tones.bone, 'matte');
              s.slab(circle(0.08, 14), 0, 0.03, tones.ink, 'glass');
            });
        else
          for (const z of [-1, 1])
            s.within([0, 0.955, (z * h) / 4], [0, 1, 0], [0, 0, 1], () =>
              s.slab(plate(0.1, h / 2 - 0.7, 0.04, 2), 0, 0.008, tones.bone, 'matte'),
            );
      });
      return { g, parent, w, h };
    });
  }
  function poseGuests() {
    const { run, film } = data,
      at = Math.min(run.people ? run.people.length - 1 : 0, Math.floor(time)),
      u = Math.min(1, time - at),
      reveal = $('truth').checked;
    guests.forEach(({ parent, w, h }, i) => {
      const [x, y, dx, dy] = run.people?.[at]?.[i] ?? [
          data.world.guests[i].x,
          data.world.guests[i].y,
          0,
          0,
        ],
        look = Math.min(film.frames - 1, at) * N;
      let seen = false;
      for (let j = 0; j < h; j++)
        for (let k = 0; k < w; k++) if (film.state[look + x + k + W * (y + j)] & SEEN) seen = true;
      parent.visible = seen || reveal;
      parent.position.set(x + dx * u + (w - 1) / 2, 0, y + dy * u + (h - 1) / 2);
    });
  }

  /* The robot */
  let robot = null,
    contact = null;
  const STRIDE = 64,
    unpack = (k) => {
      const x = ((((k + 32) % STRIDE) + STRIDE) % STRIDE) - 32;
      return [x, (k - x) / STRIDE];
    };
  /** Follow every module through all changes of shape. */
  function track() {
    const { run, lib } = data;
    poses = [];
    stepAt = Array(run.ticks + 1).fill(-1);
    let cells = lib.list[lib.compact].cells.map((c) => [...c]);
    run.steps.forEach((step, i) => {
      for (let t = step.t; t < step.t + step.d && t <= run.ticks; t++) stepAt[t] = i;
      const moves =
        step.kind === 'change'
          ? lib.list[step.from.s].edges[step.edge].trace.map((m) => ({
              from: unpack(m.from),
              to: unpack(m.to),
              via: m.via === null ? null : unpack(m.via),
            }))
          : null;
      poses.push({ step, cells, moves });
      if (moves) {
        cells = cells.map((c) => [...c]);
        for (const { from, to } of moves) {
          const id = cells.findIndex(([x, y]) => x === from[0] && y === from[1]);
          cells[id] = [...to];
        }
      }
    });
    poses.push({
      step: { t: run.ticks, d: 1, kind: 'wait', from: last(run), to: last(run) },
      cells,
      moves: null,
    });
  }
  const last = (run) => run.steps.at(-1)?.to ?? { p: data.world.start, s: data.lib.compact };
  /** Place of every module at a moment, in cells. */
  function places(now) {
    const t = Math.min(Math.floor(now), data.run.ticks),
      pose = poses[stepAt[t] >= 0 ? stepAt[t] : poses.length - 1],
      { step } = pose,
      u = Math.max(0, Math.min(1, (now - step.t) / step.d)),
      x0 = step.from.p % W,
      y0 = Math.floor(step.from.p / W),
      dx = (step.to.p % W) - x0,
      dy = Math.floor(step.to.p / W) - y0,
      out = pose.cells.map(([x, y]) => [x0 + x + dx * u, y0 + y + dy * u]);
    if (pose.moves) {
      const at = pose.cells.map((c) => c),
        whole = Math.min(pose.moves.length, u * pose.moves.length);
      pose.moves.forEach(({ from, to, via }, k) => {
        if (k >= whole) return;
        const id = at.findIndex(([x, y]) => x === from[0] && y === from[1]),
          part = ease(whole - k),
          stops = via ? [from, via, to] : [from, to],
          s = part * (stops.length - 1),
          i = Math.min(stops.length - 2, Math.floor(s)),
          f = s - i;
        out[id] = [0, 1].map(
          (a) => (a ? y0 : x0) + stops[i][a] + (stops[i + 1][a] - stops[i][a]) * f,
        );
        at[id] = to;
      });
    }
    return out;
  }
  function buildRobot() {
    robot?.removeFromParent();
    robot?.dispose();
    contact?.dispose();
    robot = new T.InstancedMesh(
      cached('rover', () => buildModule('rover', 0xffffff)),
      shell,
      data.lib.n,
    );
    robot.castShadow = robot.receiveShadow = true;
    robot.frustumCulled = false;
    robot.name = 'robot';
    scene.add(robot);
    contact = softShadows(scene, data.lib.n, { size: 0.42, blur: 0.3 });
    track();
  }
  const height = (x, y) => {
    if (!data.world.height) return 0;
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j,
      at = (a, b) => land(Math.min(W - 1, a) + W * Math.min(H - 1, b));
    return (
      (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) +
      v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
    );
  };
  const heart = V();
  function poseRobot() {
    const { run } = data,
      hurt = !run.ok && ['hit', 'fell'].includes(run.why) && time >= run.ticks - 0.5;
    heart.set(0, 0, 0);
    places(time).forEach(([x, y], i) => {
      const h = height(x, y);
      matrix.makeTranslation(x, h, y);
      robot.setMatrixAt(i, matrix);
      robot.setColorAt(i, color.set(hurt ? 0xc9253f : robotTone));
      contact.set(i, x + 0.03, h + 0.008, y + 0.03, 0.3);
      heart.x += x / data.lib.n;
      heart.z += y / data.lib.n;
    });
    robot.instanceMatrix.needsUpdate = robot.instanceColor.needsUpdate = true;
  }

  /* The plan */
  const center = ({ p, s }) => {
    const { w, h } = data.lib.list[s];
    return [(p % W) + (w - 1) / 2, Math.floor(p / W) + (h - 1) / 2];
  };
  let dots = null,
    lookout = null;
  function buildPlan() {
    const { plans } = data.run,
      k = plans.findLastIndex((x) => x.t <= time),
      plan = plans[k],
      tag = k + Math.floor(time) / 1e6;
    if (tag === planAt) return;
    planAt = tag;
    clear(lines);
    dots = lookout = null;
    if (!plan || !$('route').checked || time >= data.run.ticks) return;
    const from = Math.floor(time) - plan.t,
      states = data.run.steps,
      now = poses[stepAt[Math.floor(time)]]?.step.from ?? states[0].from,
      // The plan counts steps, not ticks, so look for the place where the robot is.
      at = plan.way.findLastIndex((x, i) => i <= from && x.p === now.p && x.s === now.s),
      rest = plan.way.slice(at + 1),
      points = [];
    for (const state of [now, ...rest]) {
      const [x, y] = center(state),
        before = points.at(-1);
      if (!before || Math.hypot(before.x - x, before.z - y) > 1e-6) points.push(point(x, y, 0.06));
    }
    if (points.length > 1) {
      const mesh = new T.Mesh(
        tube(smooth(points, 0.45), 0.055),
        stroke(isDark() ? 0xffffff : 0x16171a, {
          dash: 0.8,
          transparent: true,
          opacity: 0.8,
        }),
      );
      mesh.userData.own = true;
      mesh.renderOrder = 7;
      lines.add(mesh);
    }
    const { film } = data,
      row = frame * N,
      open = plan.open.filter((c) => (film.state[row + c] & 7) !== PROVEN);
    if (open.length) {
      dots = instances(
        lines,
        cached('dot', () => {
          const s = sculpt();
          s.slab(circle(0.15, 20), 0, 0.03, marked, 'matte', { top: 0.01, steps: 1 });
          return s.build();
        }),
        shell,
        open,
        'open',
      );
      open.forEach((c, i) =>
        dots.setMatrixAt(i, matrix.makeTranslation(c % W, land(c) + 0.03, Math.floor(c / W))),
      );
      dots.renderOrder = 6;
    }
    if (plan.via) {
      lookout = center(plan.via);
      const { list } = data.lib,
        spots = instances(
          lines,
          cached('spot', () => frameGeometry(0.8, 0.05)),
          cached('spotMat', () => new T.MeshBasicMaterial({ color: marked, toneMapped: false })),
          list[plan.via.s].cells,
          'lookout',
        );
      list[plan.via.s].cells.forEach(([x, y], i) => {
        const c = plan.via.p + x + W * y;
        spots.setMatrixAt(i, matrix.makeTranslation(c % W, land(c) + 0.02, Math.floor(c / W)));
      });
      spots.renderOrder = 6;
    }
  }
  function pins() {
    const put = (el, at) => {
      if (!at) return (el.hidden = true);
      const [x, y] = rig.project(at),
        [w, h] = rig.size;
      el.hidden = x < 0 || y < 0 || x > w || y > h;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-140%)`;
    };
    const { compact } = data.lib,
      gone =
        Math.hypot(
          ...center({ p: data.world.goal, s: compact }).map((v, i) => v - [heart.x, heart.z][i]),
        ) < 1.5;
    put(
      $('startPin'),
      time < 1 ? null : point(...center({ p: data.world.start, s: compact }), 0.1),
    );
    put($('goalPin'), gone ? null : point(...center({ p: data.world.goal, s: compact }), 0.1));
    put($('lookPin'), lookout && point(...lookout, 0.1));
  }

  /* Views */
  function aimAt() {
    const near = following,
      // The near edge of the board looks larger, so it needs some room.
      wide = near ? 11 : 0.56 * W,
      deep = near ? 8 : 0.56 * H,
      mid = near ? point(heart.x, heart.z) : middle.clone(),
      corners = [-wide, wide].flatMap((x) =>
        [-deep, deep].flatMap((z) => [near ? 0 : -1, 1].map((y) => V(mid.x + x, y, mid.z + z))),
      );
    box = { center: mid, corners };
  }
  function show(now) {
    if (!data) return;
    time = now;
    const at = Math.min(data.film.frames - 1, Math.max(0, Math.floor(time)));
    if (at !== frame) paintTiles();
    poseTiles();
    const reveal = $('truth').checked;
    for (const { parent, met, move } of things) {
      parent.visible = reveal || (met >= 0 && time >= met);
      if (parent.visible || sea) move(time);
    }
    if (sea) sea.visible = reveal || (data.met[0] >= 0 && time >= data.met[0]);
    poseGuests();
    poseRobot();
    buildPlan();
    if (following) rig.goal.center.set(heart.x, 0, heart.z);
    if (selected >= 0)
      ring.position.set(selected % W, land(selected) + 0.035, Math.floor(selected / W));
    ring.visible = selected >= 0;
    changed();
  }
  function follow(on) {
    following = on;
    $('focus').setAttribute('aria-pressed', String(on));
    $('focus').title = on ? 'Show the whole board (R)' : 'Travel along (R)';
  }
  function fit() {
    aimAt();
    rig.fit();
  }
  const views = {
    iso: [-PI / 4, Math.atan(1 / Math.sqrt(2))],
    top: [0, half - 0.0001],
    side: [0, 0.2],
    front: [-half, 0.35],
  };
  function preset(name) {
    const [yaw, tilt] = views[name] || rig.angle();
    $('view').value = name;
    aimAt();
    rig.look(yaw, tilt);
  }
  function select(cell) {
    selected = cell;
    show(time);
    picked(cell);
  }
  gestures(canvas, rig, {
    tap(e) {
      rig.cast(e);
      const at = rig.surface(0),
        x = at ? Math.round(at.x) : -1,
        y = at ? Math.round(at.z) : -1;
      select(x >= 0 && y >= 0 && x < W && y < H ? x + W * y : -1);
    },
    moved(type) {
      if (type === 'orbit') $('view').value = 'free';
      if (type === 'pan') follow(false);
    },
  });
  function recolor() {
    colors = paints(isDark());
    if (!data) return;
    buildBoard();
    buildThings();
    planAt = -2;
    show(time);
  }
  $('lighting').onchange = () => {
    lights();
    changed();
  };
  for (const id of ['truth', 'route'])
    $(id).onchange = () => {
      planAt = -2;
      show(time);
    };
  $('focus').onclick = () => {
    follow(!following);
    fit();
  };
  $('fit').onclick = fit;
  $('plus').onclick = () => rig.zoom(1.25);
  $('minus').onclick = () => rig.zoom(0.8);
  $('projection').onclick = () => $('projection').setAttribute('aria-pressed', String(rig.lens()));
  $('view').onchange = () => preset($('view').value);
  $('axes').onclick = () => preset('angled');

  return {
    /** Show another trip. */
    load(next, now) {
      const fresh = !data;
      data = { ...next, lib: kernel.library(next.run.options.n) };
      const { film, run } = data;
      birth = new Int32Array(N).fill(-1);
      for (let t = film.frames - 1; t >= 0; t--)
        for (let c = 0; c < N; c++) if (film.state[t * N + c] & 7) birth[c] = t;
      drop = new Map(run.falls);
      selected = -1;
      planAt = -2;
      buildRobot();
      buildBoard();
      buildThings();
      buildGuests();
      show(now);
      if (fresh) {
        const [w, h] = [canvas.clientWidth, canvas.clientHeight];
        follow(w / h < 0.85);
        const [yaw, tilt] = rig.angle();
        Object.assign(rig.goal, { yaw, tilt });
        aimAt();
        rig.goal.center.copy(box.center);
        rig.fit(rig.state());
      }
    },
    show,
    refresh,
    recolor,
    follow,
    fit,
    preset,
    select,
    places,
    /** Pixel position of a cell on the canvas. */
    locate(c) {
      rig.settle();
      return rig.project(point(c % W, Math.floor(c / W), land(c)));
    },
    get selected() {
      return selected;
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
    plate({ width = 1600, height = 900, yaw = -0.3, tilt = 0.86, center, span = 48, flat } = {}) {
      const camera = flat ? new T.OrthographicCamera() : new T.PerspectiveCamera(30, 1, 0.05, 900),
        [x, y] = center ?? [middle.x, middle.z];
      orbit(camera, point(x, y), yaw, tilt, span, (span * height) / width);
      renderer.shadowMap.needsUpdate = true;
      const image = capture(renderer, scene, camera, width, height).toDataURL('image/png');
      changed();
      return image;
    },
  };
}
