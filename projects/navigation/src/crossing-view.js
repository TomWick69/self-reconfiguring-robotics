/* The scene of the Crossing page: one obstacle, many identical modules and a
 * camera that travels with them. */
import { $, isDark, tone, insets } from './shell.js';
import {
  V,
  PI,
  half,
  rgb,
  makeRenderer,
  studio,
  world,
  light,
  aim,
  coated,
  capture,
  backdrop,
} from './studio.js';
import { buildSolid } from './models.js';
import { blocks, clay, palette, softShadows, tube, stroke } from './terrain.js';
import { createRig, gestures, painter, gizmo, orbit, span } from './rig.js';
const T = Kit,
  climbing = 0xff5a1f,
  falling = 0x2f7bf6,
  marked = 0x7a5bd0,
  // Grid lines run between whole numbers, so shift the course to put its edge on one.
  offset = 0.5;
/**
 * Simulator axes are x along the way, y across and z up.
 * @param {number[]} v
 */
const place = ([x, y, z]) => V(x + offset, z, -y),
  origin = place([0, 0, 0]);

/** @param {{ease: (u: number) => number, torque: (m: any, u: number) => number, picked: (id: number) => void}} physics */
export function createScene({ ease, torque, picked }) {
  const canvas = $('grid'),
    renderer = makeRenderer(canvas),
    environment = studio(renderer),
    scene = world('grid', environment),
    photo = world('portrait', environment);
  const group = (name) => {
    const x = new T.Group();
    x.name = name;
    scene.add(x);
    return x;
  };
  const land = group('land'),
    swarm = group('swarm'),
    lines = group('lines'),
    shell = coated();
  let run = null,
    bodies = [],
    tracks = [],
    meshes = [],
    contact = null,
    solids = [],
    extent = new T.Box3(),
    time = 0,
    selected = -1,
    /** Position and lifting rate of the selected module, and whether the camera stays with it. */
    detail = null,
    trailing = false,
    following = true,
    base = 0,
    frame = { center: V(), corners: [V()] };
  const colors = {
    rest: new T.Color(),
    up: new T.Color(climbing),
    down: new T.Color(falling),
    level: new T.Color(),
    path: new T.Color(),
  };

  /* Camera */
  const rig = createRig(canvas, {
    refresh: () => refresh(),
    insets: () => insets(rig?.goal.yaw ?? 0),
    angle: ({ w, h }) => (w / h > 0.8 ? [-0.55, 0.42] : [-1.02, 0.62]),
    perspective: true,
    box: () => frame,
  });
  Object.assign(rig.goal, { yaw: -0.55, tilt: 0.42 });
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
    if (!run || !rig.measure()) return false;
    const [w, h] = rig.size,
      stored = renderer.getSize(new T.Vector2());
    if (stored.x !== w || stored.y !== h) renderer.setSize(w, h, false);
    const moving = rig.step();
    renderer.render(scene, rig.camera);
    axes(rig.camera);
    return moving;
  }

  /* The obstacle */
  function clear(parent) {
    parent.traverse((x) => {
      x.geometry?.dispose();
      if (x.material !== shell) x.material?.dispose();
      if (x.isInstancedMesh) x.dispose();
    });
    parent.clear();
  }
  function lights() {
    const { sun } = scene.userData,
      size = extent.getSize(V()),
      reach = Math.hypot(size.x, size.y, size.z) * 0.52,
      // Long courses need a finer shadow map to keep their edges crisp.
      detail = reach > 26 ? 4096 : 2048;
    if (sun.shadow.mapSize.x !== detail) {
      sun.shadow.mapSize.set(detail, detail);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    for (const s of [scene, photo]) light(s, isDark());
    sun.castShadow = $('lighting').checked;
    aim(sun, extent.getCenter(V()), reach);
  }
  /** Cut the endless floor down to a model that just holds the whole crossing. */
  function buildLand() {
    clear(land);
    const { course, modules, events } = run,
      tones = palette(isDark()),
      xs = [...modules.map((m) => m.at[0]), ...events.map((e) => e.to[0])],
      ys = [...modules.map((m) => m.at[1]), ...events.map((e) => e.to[1])],
      { width, opening } = course.options,
      left = Math.floor(Math.min(...xs)) - 2,
      right = Math.ceil(Math.max(course.exit + 6, ...xs)) + 2,
      wide = {
        around: width / 2 + 1.5,
        window: opening / 2 + 2.5,
      }[course.kind],
      across = Math.ceil(Math.max(wide ?? 0, ...ys.map(Math.abs)) + 1.6) + 0.5,
      deep = course.kind === 'gap' ? 5 : 1.4,
      bottom = Math.min(0, course.end) - deep;
    const low = [left, -across, bottom],
      high = [right, across, 60];
    solids = course.boxes
      .map((b) => ({
        tag: b.tag,
        low: b.low.map((x, k) => Math.max(x, low[k])),
        high: b.high.map((x, k) => Math.min(x, high[k])),
      }))
      .filter((b) => b.low.every((x, k) => b.high[k] - x > 1e-6));
    base = bottom;
    extent = new T.Box3();
    const turned = solids.map((b) => {
      const a = place([b.low[0], b.high[1], b.low[2]]),
        c = place([b.high[0], b.low[1], b.high[2]]);
      extent.expandByPoint(a).expandByPoint(c);
      return { tag: b.tag, low: a.toArray(), high: c.toArray() };
    });
    const paintOf = {
        floor: [rgb(tones.floor), rgb(tones.floor)],
        wall: (isDark() ? [0x6a717d, 0x5f6671] : tones.wall).map(rgb),
      },
      floors = turned.filter((b) => b.tag === 'floor'),
      // Lines measure the ways a module can take, so the tops of walls stay plain.
      grid = { color: tones.grid, top: Math.max(...floors.map((b) => b.high[1])) + 0.01 },
      glass = $('xray').checked,
      add = (list, options, clear = false) => {
        const mesh = new T.Mesh(
          blocks(list, { tone: (tag, top) => paintOf[tag][+!top] }),
          clay({ grid, ...options }),
        );
        mesh.receiveShadow = true;
        mesh.castShadow = !clear;
        mesh.renderOrder = clear ? 3 : 0;
        land.add(mesh);
      };
    add(glass ? floors : turned, {});
    if (glass && floors.length < turned.length)
      add(
        turned.filter((b) => b.tag !== 'floor'),
        { transparent: true, opacity: 0.28, depthWrite: false },
        true,
      );
    const under = softShadows(land, 1, { size: 0.47, blur: 0.08, tone: tones.shade }),
      size = extent.getSize(V()),
      middle = extent.getCenter(V());
    under.set(
      0,
      middle.x + 0.5,
      place([0, 0, bottom]).y - 0.5,
      middle.z + 0.8,
      isDark() ? 0.5 : 0.2,
      size.x * 1.06,
      size.z * 1.2,
    );
    lights();
  }
  /**
   * Top of the terrain under a point, no higher than the point itself.
   * @param {number[]} point
   */
  function ground([x, y, z]) {
    let top = base;
    for (const b of solids)
      if (x > b.low[0] && x < b.high[0] && y > b.low[1] && y < b.high[1] && b.high[2] < z)
        top = Math.max(top, b.high[2]);
    return top;
  }

  /* The modules */
  const turn = new T.Quaternion(),
    pose = new T.Quaternion(),
    spot = V(),
    matrix = new T.Matrix4(),
    one = V(1, 1, 1),
    shade = new T.Color();
  /**
   * Where a module is and how it is turned. Returns how fast its weight rises, or
   * null while it turns at the same height.
   */
  function sample(track, now) {
    const { moves } = track;
    let { k } = track;
    while (k + 1 < moves.length && moves[k + 1].t <= now) k++;
    while (k > 0 && moves[k].t > now) k--;
    track.k = k;
    const m = moves[k];
    if (!m || now <= m.t) {
      spot.copy(track.at);
      pose.identity();
      return 0;
    }
    const u = Math.min(1, (now - m.t) / m.d);
    turn.setFromAxisAngle(m.axis, m.event.angle * ease(u));
    spot.copy(m.arm).applyQuaternion(turn).add(m.hinge);
    pose.copy(turn).multiply(m.start);
    if (u >= 1) return 0;
    return m.event.lever > 1e-6 ? torque(m.event, u) * Math.sin(PI * u) : null;
  }
  function buildSwarm() {
    clear(swarm);
    contact?.dispose();
    const byModule = run.modules.map(() => []);
    for (const e of run.events) byModule[e.id].push(e);
    tracks = run.modules.map(({ at, type }, i) => {
      const facing = new T.Quaternion();
      return {
        id: i,
        type,
        at: place(at),
        k: 0,
        moves: byModule[i].map((e) => {
          const hinge = place(e.p),
            axis = place(e.axis).sub(origin),
            m = {
              event: e,
              t: e.t,
              d: e.d,
              hinge,
              axis,
              arm: place(e.from).sub(hinge),
              start: facing.clone(),
            };
          facing.premultiply(new T.Quaternion().setFromAxisAngle(axis, e.angle));
          return m;
        }),
      };
    });
    meshes = bodies.map((body, type) => {
      const list = tracks.filter((t) => t.type === type),
        mesh = new T.InstancedMesh(buildSolid(body), shell, Math.max(1, list.length));
      mesh.count = list.length;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.userData.tracks = list;
      mesh.onBeforeShadow = () => mesh.geometry.setDrawRange(0, mesh.geometry.userData.shared);
      mesh.onAfterShadow = () => mesh.geometry.setDrawRange(0, Infinity);
      swarm.add(mesh);
      return mesh;
    });
    contact = softShadows(scene, tracks.length, { size: 0.4, blur: 0.34 });
  }
  /** Rest height of a module's center above whatever it stands on. */
  let rest = 0.5;
  function pose3D(now) {
    const tinted = $('tinted').checked,
      center = V();
    let slowest = Infinity,
      fastest = -Infinity;
    for (const mesh of meshes) {
      for (const [j, track] of mesh.userData.tracks.entries()) {
        const rate = sample(track, now);
        mesh.setMatrixAt(j, matrix.compose(spot, pose, one));
        if (track.id === selected) shade.set(marked);
        else if (!tinted) shade.copy(colors.up);
        else if (rate === null) shade.copy(colors.level);
        else
          shade
            .copy(colors.rest)
            .lerp(rate > 0 ? colors.up : colors.down, Math.min(1, Math.abs(rate) / 0.06));
        mesh.setColorAt(j, shade);
        center.add(spot);
        slowest = Math.min(slowest, spot.x);
        fastest = Math.max(fastest, spot.x);
        const at = [spot.x - offset, -spot.z, spot.y],
          floor = ground(at),
          gap = Math.max(0, spot.y - rest - floor);
        contact.set(
          track.id,
          spot.x + 0.04,
          floor + 0.012,
          spot.z + 0.03,
          0.34 * Math.max(0, 1 - gap / 0.9) ** 2,
        );
        if (track.id === selected) detail = { at, rate };
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.boundingSphere = null;
    }
    center.divideScalar(tracks.length);
    // Room for the end of the swarm that is farther from its center.
    return { center, length: 2 * Math.max(fastest - center.x, center.x - slowest) };
  }

  /* Paths through space */
  function buildLines() {
    clear(lines);
    const add = (points, radius, material) => {
      const mesh = new T.Mesh(tube(points, radius), material);
      mesh.renderOrder = 5;
      lines.add(mesh);
    };
    if ($('route').checked)
      for (const strand of run.strands || [])
        add(
          strand.map(place),
          0.05,
          stroke(colors.path.getHex(), { transparent: true, opacity: 0.85, depthTest: false }),
        );
    const track = tracks[selected];
    if (track?.moves.length) {
      const points = [track.at.clone()];
      for (const m of track.moves)
        for (let j = 1; j <= 8; j++)
          points.push(
            m.arm
              .clone()
              .applyAxisAngle(m.axis, (m.event.angle * j) / 8)
              .add(m.hinge),
          );
      add(points, 0.035, stroke(marked));
    }
  }

  /* Views */
  /** What a fitted view shows: the travelling swarm, or the whole course. */
  function aimAt({ center, length }) {
    const box = extent.clone(),
      top = Math.max(3, extent.max.y + 1);
    if (following) {
      const side = Math.min(length + 3, extent.max.x - extent.min.x) / 2,
        middle = extent.getCenter(V()),
        depth = Math.min(3.5, extent.max.z - middle.z);
      box.min.set(center.x - side, 0, middle.z - depth);
      box.max.set(center.x + side, top, middle.z + depth);
    }
    const { min, max } = box,
      corners = [min.x, max.x].flatMap((x) =>
        [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => V(x, y, z))),
      );
    frame = { center: box.getCenter(V()), corners };
  }
  let shown = { center: V(), length: 10 };
  function show(now) {
    if (!run) return;
    time = now;
    shown = pose3D(now);
    if (following) {
      const target = trailing && detail?.at,
        at = rig.goal.center;
      if (target) at.set(target[0] + offset, target[2], -target[1]);
      else at.x = shown.center.x;
    }
    changed();
  }
  function follow(on) {
    following = on;
    $('focus').setAttribute('aria-pressed', String(on));
    $('focus').title = on ? 'Show the whole course (R)' : 'Travel along (R)';
  }
  function fit() {
    aimAt(shown);
    rig.fit();
  }
  const views = {
    iso: [-PI / 4, Math.atan(1 / Math.sqrt(2))],
    top: [0, half - 0.0001],
    side: [0, 0.05],
    front: [-half, 0.2],
  };
  function preset(name) {
    const [yaw, tilt] = views[name] || rig.angle();
    $('view').value = name;
    aimAt(shown);
    rig.look(yaw, tilt);
  }

  /* Picking */
  function select(id) {
    selected = id;
    detail = null;
    trailing = false;
    buildLines();
    show(time);
    picked(id);
  }
  gestures(canvas, rig, {
    tap(e) {
      const ray = rig.cast(e),
        [hit] = ray.intersectObjects(meshes, false);
      select(hit ? hit.object.userData.tracks[hit.instanceId].id : -1);
    },
    moved(type) {
      if (type === 'orbit') $('view').value = 'free';
      if (type === 'pan') follow(false);
    },
  });

  function recolor() {
    const dark = isDark();
    colors.rest.set(dark ? 0xc9cdd4 : 0xf4f5f7);
    colors.level.set(dark ? 0x6d7480 : 0x7f8691);
    colors.path.set(dark ? 0xffffff : 0x16171a);
    if (!run) return;
    buildLand();
    buildLines();
    show(time);
  }
  recolor();
  $('lighting').onchange = () => {
    lights();
    changed();
  };
  $('xray').onchange = recolor;
  $('tinted').onchange = () => show(time);
  $('route').onchange = () => {
    buildLines();
    refresh();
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
  $('dismiss').onclick = () => select(-1);
  $('track').onclick = () => {
    trailing = true;
    follow(true);
    show(time);
    refresh();
  };

  return {
    /** Show another crossing. Only a new plan rebuilds the obstacle. */
    load(next, shape, now, keep = false) {
      const same = keep && run;
      run = next;
      bodies = shape.bodies;
      rest = shape.floor;
      if (!same) {
        selected = -1;
        detail = null;
        trailing = false;
        picked(-1);
        buildLand();
      }
      buildSwarm();
      buildLines();
      const from = rig.state();
      show(now);
      if (!same) {
        aimAt(shown);
        rig.fit(from);
      }
    },
    show,
    refresh,
    recolor,
    follow,
    fit,
    preset,
    /** Center of a module right now, along, across and up. */
    where(id) {
      sample(tracks[id], time);
      return [spot.x - offset, -spot.z, spot.y];
    },
    /** Pixel position of a module's center on the canvas. */
    locate(id) {
      rig.settle();
      sample(tracks[id], time);
      return rig.project(spot);
    },
    get selected() {
      return detail && { id: selected, ...detail };
    },
    photo() {
      rig.settle();
      paint.still();
      return backdrop(canvas, tone('back-0'), tone('back-1')).toDataURL('image/png');
    },
    /** Picture of one module on a clear background. */
    emblem(body, size = 160) {
      const mesh = new T.InstancedMesh(buildSolid(body), shell, 1),
        camera = new T.OrthographicCamera();
      mesh.setMatrixAt(0, matrix.identity());
      mesh.setColorAt(0, colors.rest);
      photo.add(mesh);
      const box = new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position),
        { x, y, z } = box.getSize(V()),
        wide = span(x, y, z, -0.5, 0.45, 1) * 1.05;
      orbit(camera, box.getCenter(V()), -0.5, 0.45, wide, wide);
      try {
        return capture(renderer, photo, camera, size, size).toDataURL('image/png');
      } finally {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
    /**
     * Picture of the scene from any side at any size, on a clear background.
     * @param {{width?: number, height?: number, yaw?: number, tilt?: number, center?: number[], span?: number, flat?: boolean}} options
     */
    plate({ width = 1600, height = 900, yaw = -0.55, tilt = 0.42, center, span = 20, flat } = {}) {
      const camera = flat ? new T.OrthographicCamera() : new T.PerspectiveCamera(30, 1, 0.05, 900);
      orbit(camera, place(center), yaw, tilt, span, (span * height) / width);
      renderer.shadowMap.needsUpdate = true;
      const image = capture(renderer, scene, camera, width, height).toDataURL('image/png');
      changed();
      return image;
    },
  };
}
