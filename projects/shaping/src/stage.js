/* The scene: a floor, the swarm, the outline of the shape that it heads for, and a camera. */
import { $, isDark, tone, insets, narrow } from './shell.js';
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
  plate,
} from './studio.js';
import {
  buildModule,
  buildSolidModule,
  createAir,
  bodyMaterial,
  floorMaterial,
  buildLines,
  buildHalos,
  buildTrails,
  buildShade,
  buildSerials,
  loadColor,
} from './materials.js';
import { createCut } from './cut.js';
import { smooth } from './motion.js';
import { createRig, gestures, painter, gizmo, orbit } from './rig.js';
import { surface } from './outline.js';
import { modelGLB } from './gltf.js';
const T = Kit;

/** Colors of the light and the dark theme. The style sheet has the same ones for the legend. */
const looks = {
  light: {
    floor: 0xf4f5f7,
    grid: 0xd9dce2,
    rest: 0x5c5e63,
    clay: 0xe4e6ea,
    line: 0x2b2f36,
    kept: 0x4f9d95,
    moved: 0x9aa0a9,
    waiting: 0x8d83b6,
    moving: 0xf0951c,
    marked: 0x7a5bd0,
    erase: 0xd7263d,
    mark: 0.75,
    power: 0.95,
    spill: 0.75,
    halo: 0.42,
    trail: 0.8,
    cover: 1,
    shade: 0.42,
  },
  dark: {
    floor: 0x232529,
    grid: 0x373a41,
    rest: 0x64666c,
    clay: 0xb0b3b9,
    line: 0xe9ecf2,
    kept: 0x5bb0a7,
    moved: 0x80868f,
    waiting: 0x988fc6,
    moving: 0xf5a524,
    marked: 0xa48bf0,
    erase: 0xff6b7f,
    mark: 0.8,
    power: 1.3,
    spill: 1.15,
    halo: 0.5,
    trail: 0.8,
    cover: 0.25,
    shade: 0.62,
  },
};
/** Seconds that the swarm rests at every shape of a chain. */
export const pause = 0.8;
/**
 * Cells have z up. The scene has y up, and the front of a shape faces the viewer.
 * @param {number[]} cell
 */
const place = ([x, y, z]) => V(x, z + 0.5, -y);

/**
 * What takes over the pointer, for example the sculptor. claim gets every press first and may
 * return something that follows the drag.
 * @typedef {{ claim: (e: PointerEvent, pan: boolean) => any, tap: (e: PointerEvent) => void,
 *   hover: (e: PointerEvent) => void, leave: () => void }} Tool
 */

/** Clear faces in one color. Those of filled cells are left out. */
function pane(opacity, cut) {
  return new T.Mesh(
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
}
/** @param {{ faces: number[] }} hull */
function skin({ faces }) {
  const geometry = new T.BufferGeometry(),
    corners = faces.length / 3,
    index = new Uint32Array((corners / 4) * 6);
  for (let i = 0; i < corners / 4; i++)
    index.set(
      [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k),
      6 * i,
    );
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(faces), 3));
  geometry.setAttribute('open', new T.BufferAttribute(new Uint8Array(corners).fill(1), 1));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return geometry;
}

/** Screen colors from 0 to 255 as light, or -1 where a module has no color. */
function linear(list, n) {
  const out = new Float32Array(3 * n).fill(-1),
    color = new T.Color();
  if (list)
    for (let i = 0; i < n; i++)
      color
        .setRGB(list[3 * i] / 255, list[3 * i + 1] / 255, list[3 * i + 2] / 255, T.SRGBColorSpace)
        .toArray(out, 3 * i);
  return out;
}

/** @param {{ picked: (id: number) => void, tool: () => Tool | null | undefined }} hooks */
export function createStage({ picked, tool }) {
  const canvas = $('grid'),
    renderer = makeRenderer(canvas),
    environment = studio(renderer),
    scene = world('grid', environment),
    air = createAir(renderer.getContext().getParameter(0x8073)),
    body = bodyMaterial(air),
    ground = floorMaterial(air);
  let look = looks.light,
    /** The change that is shown, and the moment. */
    stage = null,
    clock = 0,
    /** @type {any} */
    swarm = null,
    count = 0,
    selected = -1,
    following = true,
    frame = { center: V(), corners: [V()] },
    extent = new T.Box3(V(-3, 0, -3), V(3, 4, 3));
  const colors = {
    rest: new T.Color(),
    kept: new T.Color(),
    moved: new T.Color(),
    waiting: new T.Color(),
    moving: new T.Color(),
    marked: new T.Color(),
    clay: new T.Color(),
  };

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
    if (turning && !filming) {
      const time = performance.now();
      if (!canvas.classList.contains('grabbing'))
        rig.goal.yaw += Math.min(0.1, (time - turned) / 1000) * 0.16;
      turned = time;
    }
    const moving = rig.step();
    renderer.render(scene, rig.camera);
    axes(rig.camera);
    return moving || turning;
  }
  let turning = false,
    turned = 0,
    /** Somebody draws one picture of a video after the other. */
    filming = false;

  /* The cut goes through the box around the start and the target. */
  const cut = createCut({
    camera: () => rig.goal,
    changed() {
      if (!stage || work) return;
      pose();
      changed();
    },
  });

  /* The floor */
  const floor = new T.Mesh(new T.BufferGeometry(), ground.material),
    under = buildShade();
  floor.receiveShadow = true;
  floor.renderOrder = -3;
  scene.add(floor, under.mesh);
  let hall = '',
    /** Middle and radius of a round plate. A view of the swarm shows all of it. */
    rim = null;
  /** A round plate that holds everything, or a long one for long shapes. */
  function buildFloor() {
    const size = extent.getSize(V()),
      middle = extent.getCenter(V()),
      long = Math.max(size.x, size.z) > 44,
      across = 2 * Math.ceil(Math.hypot(size.x, size.z) / 2 + 1.6) + 1,
      w = long ? size.x + 9 : across,
      d = long ? size.z + 9 : across,
      r = Math.min(w, d) / 2,
      stamp = [w, d, middle.x, middle.z].join();
    if (stamp === hall) return;
    hall = stamp;
    rim = long ? null : { x: middle.x, z: middle.z, r };
    const s = sculpt();
    s.slab(long ? plate(w, d, r - 0.01, 24) : circle(r, 128), -0.42, 0, 0xffffff, {
      top: 0.1,
      foot: 0.06,
      steps: 3,
    });
    floor.geometry.dispose();
    floor.geometry = s.build();
    floor.position.set(middle.x, 0, middle.z);
    ground.uniforms.hall.value.set(middle.x, middle.z, long ? 1e4 : r);
    under.mesh.position.set(middle.x + 0.35 * r * 0.2, -1.1, middle.z);
    under.uniforms.box.value.set(w / 2, d / 2, r);
    under.uniforms.blur.value = Math.min(4, 0.22 * r + 1);
  }
  function lights() {
    const { sun } = scene.userData,
      size = extent.getSize(V());
    light(scene, isDark());
    sun.castShadow = $('lighting').checked;
    aim(sun, extent.getCenter(V()), Math.hypot(size.x, size.y, size.z) * 0.56 + 1.5);
    // Level ground in full light should have exactly the color of the palette.
    const bright =
      (sun.intensity * V().copy(sun.position).sub(sun.target.position).normalize().y +
        scene.userData.sky.intensity) /
      PI;
    ground.material.color.set(look.floor).multiplyScalar(1 / bright);
    ground.uniforms.lineColor.value.set(look.grid).multiplyScalar(1 / bright);
  }

  /* The swarm */
  const halos = buildHalos(2048),
    trails = buildTrails(8192);
  scene.add(trails.mesh, halos.mesh);
  function instances(most) {
    const geometry = buildModule(),
      state = new T.InstancedBufferAttribute(new Float32Array(3 * most), 3),
      mesh = new T.InstancedMesh(geometry, body.material, most);
    geometry.setAttribute('state', state);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * most).fill(1), 3);
    for (let i = 0; i < most; i++) {
      mesh.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 16 * i);
      state.array[3 * i + 1] = i;
    }
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function discard(mesh) {
    mesh?.removeFromParent();
    mesh?.geometry.dispose();
    mesh?.dispose();
  }
  /** Every block is a little different, as if it were machined on its own. */
  const grain = (id) => 0.94 + 0.12 * ((id * 0.61803) % 1);
  const shade = new T.Color(),
    second = new T.Color();
  /** The load that every module carries, or NaN for those that move, and the one that has the darkest color. */
  /** @type {{ values: Float32Array, most: number, soft: boolean }} */
  const unknown = { values: new Float32Array(0), most: 1, soft: false };
  let strain = unknown,
    /** What is shown right now. It follows softly while time goes by. */
    felt = new Float32Array(0);
  /** The natural color of a module goes from that of its first place to that of its last one while it travels. */
  function natural(id, s) {
    const { from, to } = stage.hues,
      ways = stage.track.ways[id],
      a = ways.length ? ways[0].t : 0,
      b = ways.length ? ways.at(-1).b : stage.ticks,
      k = b > a ? smooth((clock - a) / (b - a)) : 1;
    for (const [list, out] of /** @type {[Float32Array, any][]} */ ([
      [from, shade],
      [to, second],
    ]))
      if (list[3 * id] < 0) out.copy(colors.rest);
      else out.fromArray(list, 3 * id);
    return shade.lerp(second, k).multiplyScalar(1 + 0.5 * (grain(id) - 1) + (s.moving ? 0.12 : 0));
  }
  let counts = { moving: 0, placed: 0, waiting: 0 };
  /**
   * Put every module where it belongs. After the end of a change the time goes on for a
   * moment, so that the last glow can fade.
   */
  function pose() {
    const { track, goal, still } = stage,
      { array: matrices } = swarm.instanceMatrix,
      { array: tints } = swarm.instanceColor,
      { array: states } = swarm.geometry.attributes.state,
      mode = $('colors').value,
      glows = mode === 'motion',
      sparks = glows || mode === 'natural',
      streaks = glows && $('trails').checked,
      pace = stage.pace,
      long = 4 * pace;
    let moving = 0,
      placed = 0,
      waiting = 0,
      lamps = 0,
      pieces = 0;
    open.fill(1);
    air.clear();
    if (mode === 'load' && felt.length !== count) felt = new Float32Array(count).fill(NaN);
    const { min, max } = stage.view.both;
    cut.around([min.x + 0.5, 0.5 - max.z, min.y], [max.x - 0.5, -0.5 - min.z, max.y - 1]);
    for (let id = 0; id < count; id++) {
      const s = track.look(id, clock, pace),
        x = s.x,
        y = s.z + 0.5,
        z = -s.y,
        heat = glows ? s.heat : 0,
        left = cut.left(s.x, s.y, s.z);
      matrices[16 * id] = matrices[16 * id + 5] = matrices[16 * id + 10] = Math.max(left, 1e-4);
      matrices[16 * id + 12] = x;
      matrices[16 * id + 13] = y;
      matrices[16 * id + 14] = z;
      states[3 * id] = heat;
      states[3 * id + 2] = sparks ? s.flash : 0;
      if (left > 0.5) air.fill(x, y, z);
      if (s.moving) moving++;
      else {
        const slot = goal.get(s.x, s.y, s.z);
        if (slot >= 0) {
          placed++;
          open[slot] = 0;
        }
        if (s.ahead) waiting++;
      }
      if (glows) shade.copy(colors.rest).multiplyScalar(grain(id));
      else if (mode === 'natural') natural(id, s);
      else if (mode === 'load') {
        const value = strain.values.length === count ? strain.values[id] : NaN;
        felt[id] =
          strain.soft && felt[id] >= 0 && value >= 0 ? felt[id] + 0.2 * (value - felt[id]) : value;
        if (felt[id] >= 0 && !s.moving) loadColor(shade, felt[id] / strain.most, isDark());
        else shade.copy(colors.moved);
      } else if (mode === 'kept') shade.copy(still[id] ? colors.kept : colors.moved);
      else shade.copy(s.moving ? colors.moving : s.ahead ? colors.waiting : colors.rest);
      if (id === selected) shade.copy(colors.marked);
      tints[3 * id] = shade.r;
      tints[3 * id + 1] = shade.g;
      tints[3 * id + 2] = shade.b;
      if (heat > 0.01 && left > 0.5) {
        air.warm(x, y, z, heat);
        if (lamps < 2048) {
          halos.at.set([x, y, z, heat], 4 * lamps);
          lamps++;
        }
      }
      if (streaks && s.heat > 0.01 && left > 0.5)
        track.tail(
          id,
          clock,
          long,
          (a, b, old, young) => {
            if (pieces >= trails.most) return;
            trails.from.set([a[0], a[2] + 0.5, -a[1], old], 4 * pieces);
            trails.to.set([b[0], b[2] + 0.5, -b[1], young], 4 * pieces);
            trails.heat[pieces] = Math.min(1, s.heat + 0.25);
            pieces++;
          },
          Math.max(6, Math.ceil(long)),
        );
    }
    counts = { moving, placed, waiting };
    for (const a of [swarm.instanceMatrix, swarm.instanceColor, swarm.geometry.attributes.state])
      a.needsUpdate = true;
    swarm.boundingSphere = null;
    const h = halos.mesh.geometry,
      t = trails.mesh.geometry;
    h.instanceCount = lamps;
    h.attributes.at.needsUpdate = true;
    t.instanceCount = pieces;
    t.attributes.from.needsUpdate = t.attributes.to.needsUpdate = true;
    t.attributes.heat.needsUpdate = true;
    halos.mesh.visible = lamps > 0;
    trails.mesh.visible = pieces > 0;
    air.done();
  }

  /* The shape that the swarm heads for: its outline, and a breath of glass where a cell is still open */
  const edges = buildLines({ width: 1.3, cut: cut.plane }),
    behind = buildLines({ width: 1.1, hidden: true, cut: cut.plane }),
    route = buildLines({ width: 2.6 }),
    /** Where the next module of a sculpture goes, and the layer that is worked on. */
    cursor = buildLines({ width: 2 }),
    sheet = buildLines({ width: 0.8 }),
    lines = [edges, behind, route, cursor, sheet],
    glass = pane(0.05, cut.plane),
    hint = pane(0.16, { value: [0, 0, 0, 1] });
  glass.renderOrder = hint.renderOrder = 1;
  glass.frustumCulled = hint.frustumCulled = hint.visible = false;
  hint.geometry = skin(surface([[0, 0, 0]]));
  hint.geometry.translate(0, -0.5, 0);
  scene.add(glass, hint, ...lines.map((l) => l.mesh));
  let open = new Uint8Array(0),
    shown = 0;
  function buildGhost() {
    const { lines, owners } = stage.hull;
    glass.geometry.dispose();
    glass.geometry = skin(stage.hull);
    glass.userData.owners = owners;
    edges.set(lines);
    behind.set(lines);
    open = new Uint8Array(stage.goal.size);
  }
  /** The outline fades as the last cells fill up, so that a finished shape stands on its own. */
  function ghost(fade) {
    const on = $('ghost').checked,
      left = count - counts.placed,
      near = Math.min(1, left / Math.max(1, 0.06 * count));
    shown = on ? fade * near : 0;
    edges.uniforms.opacity.value = (isDark() ? 0.62 : 0.5) * shown;
    behind.uniforms.opacity.value = (isDark() ? 0.16 : 0.13) * shown;
    glass.material.uniforms.opacity.value = (isDark() ? 0.055 : 0.05) * shown;
    edges.mesh.visible = behind.mesh.visible = glass.visible = shown > 0.004;
    if (!glass.visible) return;
    const { array } = glass.geometry.attributes.open,
      { owners } = glass.userData;
    for (let i = 0; i < owners.length; i++) array.fill(open[owners[i]], 4 * i, 4 * i + 4);
    glass.geometry.attributes.open.needsUpdate = true;
  }

  /* Views */
  /** Corners of a box, and the floor that far around it or the whole plate. */
  function box({ min, max }, around = 2.6) {
    const center = V((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
      wide = 0.5 * Math.hypot(max.x - min.x, max.z - min.z) + around,
      { x, z, r } = (around && !narrow() && rim) || { ...center, r: wide };
    return {
      center,
      corners: [
        ...[min.x, max.x].flatMap((x) =>
          [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => V(x, y, z))),
        ),
        ...Array.from({ length: 16 }, (_, i) =>
          V(x + r * Math.cos((i * PI) / 8), -0.42, z + r * Math.sin((i * PI) / 8)),
        ),
      ],
    };
  }
  const bounds = (cells) => {
    const b = new T.Box3();
    for (const cell of cells) {
      const p = place(cell);
      b.expandByPoint(p.clone().addScalar(-0.5)).expandByPoint(p.addScalar(0.5));
    }
    return b;
  };
  /**
   * What a fitted view shows: both shapes. If the swarm spreads much wider on its way,
   * the view widens with it.
   */
  function measure(change) {
    const { plan, track } = change,
      both = bounds([...plan.start, ...plan.target]),
      all = both.clone();
    for (const { from, to, via } of plan.moves)
      for (const c of [from, via || from, to]) {
        const p = place(c);
        all.expandByPoint(p.clone().addScalar(-0.5)).expandByPoint(p.addScalar(0.5));
      }
    const a = both.getSize(V()),
      b = all.getSize(V());
    let boxes = null;
    if (Math.max(b.x, b.y, b.z) > 1.6 * Math.max(a.x, a.y, a.z)) {
      const steps = Math.min(200, plan.ticks);
      const raw = Array.from({ length: steps + 1 }, (_, i) => {
        const b = new T.Box3();
        for (let id = 0; id < track.n; id++) {
          const s = track.look(id, (i * plan.ticks) / steps);
          b.expandByPoint(V(s.x - 0.5, s.z, -s.y - 0.5)).expandByPoint(
            V(s.x + 0.5, s.z + 1, 0.5 - s.y),
          );
        }
        return b;
      });
      // An even mean over a stretch of time keeps the camera calm.
      const wide = Math.ceil(steps * 0.07);
      boxes = raw.map((_, i) => {
        const b = new T.Box3(V(), V());
        let n = 0;
        for (let j = Math.max(0, i - wide); j <= Math.min(steps, i + wide); j++, n++) {
          b.min.add(raw[j].min);
          b.max.add(raw[j].max);
        }
        b.min.divideScalar(n);
        b.max.divideScalar(n);
        return b;
      });
    }
    return { both, all, boxes };
  }
  function aimAt() {
    if (work) {
      frame = box(work.view, 0);
      return;
    }
    const { both, boxes } = stage.view;
    if (!boxes) {
      frame = box(both);
      return;
    }
    const at = (Math.min(clock, stage.plan.ticks) / stage.plan.ticks) * (boxes.length - 1),
      i = Math.min(boxes.length - 2, Math.floor(at)),
      b = boxes[i].clone();
    b.min.lerp(boxes[i + 1].min, at - i);
    b.max.lerp(boxes[i + 1].max, at - i);
    frame = box(b);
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
    if (stage) aimAt();
    rig.fit();
  }
  function preset(name) {
    const [yaw, tilt] = views[name] || rig.angle();
    $('view').value = name;
    following = true;
    if (stage) aimAt();
    rig.look(yaw, tilt);
  }

  /* Picking a module shows its way */
  function select(id) {
    selected = id;
    const points = id >= 0 && stage ? stage.track.path(id).map(place) : [];
    route.set(points.slice(1).map((p, i) => [...points[i].toArray(), ...p.toArray()]));
    if (stage) {
      pose();
      changed();
    }
    picked(id);
  }
  gestures(canvas, rig, {
    claim: (e, pan) => tool()?.claim(e, pan),
    hover: (e) => tool()?.hover(e),
    leave: () => tool()?.leave(),
    tap(e) {
      const taker = tool();
      if (taker) return taker.tap(e);
      if (!swarm) return;
      const [hit] = rig.cast(e).intersectObject(swarm, false);
      select(hit ? hit.instanceId : -1);
    },
    moved(type) {
      if (type === 'orbit') $('view').value = 'free';
      if (type === 'pan') following = false;
    },
  });

  /* The workshop: cells that somebody puts together by hand take the place of the swarm */
  /** @type {any} */
  let work = null,
    clay = null,
    full = 0;
  const corners = [0, 1].flatMap((a) =>
    [0, 1].flatMap((b) =>
      [0, 1, 2].map((axis) => {
        const from = [0, 0, 0];
        from[(axis + 1) % 3] = a;
        from[(axis + 2) % 3] = b;
        const to = [...from];
        to[axis] = 1;
        return [from, to];
      }),
    ),
  );
  /**
   * Show a sculpture. Without one the swarm comes back.
   * @param {{ cells: number[][], layer: number | null, spot: number[] | null, erase: boolean,
   *   wide: number, high: number } | null} next wide and high tell how far the workshop reaches
   */
  function workshop(next) {
    const opened = next && !work;
    if (opened && selected >= 0) select(-1);
    work = next;
    if (swarm) swarm.visible = !work;
    if (clay) clay.visible = !!work;
    if (!work) {
      cursor.set([]);
      sheet.set([]);
      hint.visible = false;
      return;
    }
    const { cells, layer, spot, erase, wide, high } = work,
      around = bounds([...cells, [0, 0, 0]]);
    if (!clay || cells.length > full) {
      discard(clay);
      full = Math.max(256, 2 * cells.length);
      clay = instances(full);
    }
    around.min.min(V(-4, 0, -4));
    around.max.max(V(4, 5, 4));
    work.view = around;
    if (opened) {
      extent = new T.Box3(V(-wide - 0.5, 0, -wide - 0.5), V(wide + 0.5, high, wide + 0.5));
      air.fit([-wide, 0, -wide], [wide, high - 1, wide]);
      buildFloor();
      lights();
      fit();
    }
    drawWork();
    const at = spot && place(spot),
      grow = erase ? 1.03 : 0.985;
    cursor.uniforms.color.value.set(erase ? look.erase : look.marked);
    cursor.set(
      at
        ? corners.map(([a, b]) =>
            [a, b].flatMap((p) => [0, 1, 2].map((k) => at.getComponent(k) + (p[k] - 0.5) * grow)),
          )
        : [],
    );
    hint.visible = !!at;
    if (at) hint.position.copy(at);
    hint.scale.setScalar(grow);
    hint.material.uniforms.color.value.copy(cursor.uniforms.color.value);
    // A sheet of squared paper around the sculpture, as high as the chosen layer.
    const y = layer === null ? 0 : layer + 0.01,
      [a, b] = [around.min.x, around.min.z].map((x) => Math.max(-wide, Math.floor(x) - 2) - 0.5),
      [c, d] = [around.max.x, around.max.z].map((x) => Math.min(wide, Math.ceil(x) + 2) + 0.5),
      rules = [];
    if (layer !== null) {
      for (let x = a; x <= c; x++) rules.push([x, y, b, x, y, d]);
      for (let z = b; z <= d; z++) rules.push([a, y, z, c, y, z]);
    }
    sheet.set(rules);
    changed();
  }
  function drawWork() {
    const { cells, layer } = work,
      { array: matrices } = clay.instanceMatrix,
      { array: tints } = clay.instanceColor,
      seen = layer === null ? cells : cells.filter((c) => c[2] <= layer);
    air.clear();
    seen.forEach((cell, i) => {
      const { x, y, z } = place(cell);
      matrices.set([x, y, z], 16 * i + 12);
      air.fill(x, y, z);
      shade
        .copy(colors.clay)
        .multiplyScalar(grain(i) * (layer === null || cell[2] === layer ? 1 : 0.55));
      tints.set([shade.r, shade.g, shade.b], 3 * i);
    });
    air.done();
    clay.count = seen.length;
    clay.instanceMatrix.needsUpdate = clay.instanceColor.needsUpdate = true;
    clay.boundingSphere = null;
    for (const part of [halos.mesh, trails.mesh, edges.mesh, behind.mesh, glass])
      part.visible = false;
  }

  function recolor() {
    const dark = isDark();
    look = dark ? looks.dark : looks.light;
    for (const key of Object.keys(colors)) colors[key].set(look[key]);
    Object.assign(body.uniforms.mark, { value: look.mark });
    body.uniforms.power.value = look.power;
    air.uniforms.spill.value = look.spill;
    ground.uniforms.shade.value = look.shade;
    halos.uniforms.strength.value = look.halo;
    trails.uniforms.strength.value = look.trail;
    halos.uniforms.cover.value = look.cover;
    under.uniforms.strength.value = dark ? 0.55 : 0.17;
    edges.uniforms.color.value.set(look.line);
    behind.uniforms.color.value.set(look.line);
    glass.material.uniforms.color.value.set(look.line);
    route.uniforms.color.value.set(look.marked);
    sheet.uniforms.color.value.set(look.line);
    sheet.uniforms.opacity.value = 0.16;
    lights();
    if (work) workshop(work);
    else if (stage) {
      pose();
      ghost(1);
    }
    changed();
  }

  /**
   * Show one change of a run at a moment.
   * @param {any} next the change
   * @param {number} time ticks since it began. It may run past the end
   * @param {number} [fade] how far the outline has appeared
   */
  function show(next, time, fade = 1) {
    if (work) return;
    if (next !== stage) {
      const fresh = !stage;
      stage = next;
      if (stage.track.n !== count) {
        discard(swarm);
        count = stage.track.n;
        swarm = instances(count);
      }
      buildGhost();
      if (selected >= 0) select(selected < count ? selected : -1);
      clock = time;
      aimAt();
      if (following && !fresh) rig.fit();
    }
    clock = time;
    if (stage.view.boxes && following) {
      aimAt();
      rig.goal.center.copy(frame.center);
    }
    pose();
    ghost(fade);
    changed();
  }

  $('lighting').onchange = () => {
    lights();
    changed();
  };
  $('fit').onclick = fit;
  $('plus').onclick = () => rig.zoom(1.25);
  $('minus').onclick = () => rig.zoom(0.8);
  $('projection').onclick = () => $('projection').setAttribute('aria-pressed', String(rig.lens()));
  $('view').onchange = () => preset($('view').value);
  $('axes').onclick = () => preset('angled');
  $('dismiss').onclick = () => select(-1);

  return {
    /** Prepare a change for this scene. */
    prepare(change) {
      const { plan, track } = change,
        slots = new Map(plan.target.map((c, i) => [c.join(), i])),
        keyOf = (x, y, z) => x + 4096 + 8192 * (y + 4096 + 8192 * (z + 4096)),
        by = new Map(plan.target.map(([x, y, z], i) => [keyOf(x, y, z), i]));
      return Object.assign(change, {
        hues: { from: linear(change.dyes?.from, track.n), to: linear(change.dyes?.to, track.n) },
        hull: surface(plan.target),
        goal: {
          size: slots.size,
          get: (x, y, z) => by.get(keyOf(x, y, z)) ?? -1,
        },
        still: track.ways.map((list, id) => !list.length && slots.has(plan.start[id].join())),
        view: measure(change),
      });
    },
    /** Make room for all changes of a run. The camera only moves if it has to. */
    load(changes) {
      extent = new T.Box3();
      for (const { view } of changes) extent.union(view.all);
      air.fit(
        [extent.min.x + 0.5, extent.min.y, extent.min.z + 0.5],
        [extent.max.x - 0.5, extent.max.y, extent.max.z - 0.5],
      );
      buildFloor();
      lights();
    },
    show,
    refresh,
    recolor,
    fit,
    preset,
    select,
    rig,
    cut,
    /**
     * Learn the load on every module, or forget it.
     * @param {{ values: Float32Array, most: number, soft: boolean } | null} next
     */
    strain(next) {
      strain = next ?? unknown;
      if (!next) felt.fill(NaN);
    },
    get counts() {
      return counts;
    },
    get selected() {
      return selected;
    },
    /** Place of a module right now, in the coordinates of the cells. */
    where(id) {
      const { array } = swarm.instanceMatrix;
      return [array[16 * id + 12], -array[16 * id + 14], array[16 * id + 13] - 0.5].map(
        (x) => x + 0,
      );
    },
    /** Pixel position of a point on the canvas. */
    locate(cell) {
      rig.settle();
      return rig.project(place(cell));
    },
    workshop,
    /** The line of sight through a pointer, in the coordinates of the cells. */
    sight(e) {
      const { origin: o, direction: d } = rig.cast(e).ray;
      return { from: [o.x, -o.z, o.y], way: [d.x, -d.z, d.y] };
    },
    /** Turn the camera slowly. */
    turn(on) {
      turning = on;
      turned = performance.now();
      refresh();
    },
    numbers(on) {
      if (on)
        body.uniforms.serials.value ??= buildSerials(getComputedStyle(document.body).fontFamily);
      body.uniforms.numbered.value = +on;
      refresh();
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
        middle = center ? place(center) : box(stage.view.both).center;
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
    /** A 3D file of the present moment, or of all changes of a run with their motion. */
    glb(run) {
      const geometry = buildSolidModule(0x4b505a, 0x24272d, 0x9aa1ad),
        { array } = swarm.instanceMatrix,
        places = Array.from({ length: count }, (_, id) => {
          const cell = run ? run[0].plan.start[id] : null;
          return cell
            ? place(cell).toArray()
            : Array.from(array.subarray(16 * id + 12, 16 * id + 15));
        });
      try {
        return modelGLB(geometry, places, run ? places.map((at, id) => keys(run, id, at)) : null);
      } finally {
        geometry.dispose();
      }
    },
  };
}
/** The moments in seconds at which a module sets off or turns, and where it is then. */
function keys(run, id, at) {
  const times = [0],
    points = [at];
  let begin = 0;
  for (const { track, rate, ticks } of run) {
    for (const { t, d, from, way } of track.ways[id]) {
      const start = begin + t / rate;
      if (start > times.at(-1) + 1e-6) {
        times.push(start);
        points.push(points.at(-1));
      }
      times.push(begin + (t + d) / rate);
      points.push(place(from.map((x, k) => x + way[k] * d)).toArray());
    }
    // The same rest at every shape as on the page.
    begin += ticks / rate + pause;
  }
  return { times, points };
}
