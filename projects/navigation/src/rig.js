/* The camera. It orbits a point, fits the scene into the part of the window that
 * no control covers, and eases between views. */
import { V, PI, half } from './studio.js';
const T = Kit;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const eased = 300,
  copy = (v) => ({ ...v, center: v.center.clone(), free: { ...v.free } });

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   box: () => {center: import('three').Vector3, corners: import('three').Vector3[]},
 *   insets: () => {top: number, right: number, bottom: number, left: number},
 *   refresh: () => void, angle: (free: {w: number, h: number}) => number[], perspective?: boolean,
 * }} options box holds what a fitted view must show
 */
export function createRig(canvas, { box, insets, refresh, angle, perspective = false }) {
  const flat = new T.OrthographicCamera(),
    deep = new T.PerspectiveCamera(30, 1, 0.05, 900),
    ray = new T.Raycaster(),
    up = V(0, 1, 0);
  let camera = perspective ? deep : flat,
    width = 0,
    height = 0,
    motion = null;
  /** Where the view is heading. Follow, zoom and pan change this. */
  const goal = { yaw: 0, tilt: 0.88, scale: 1, center: V(), free: { x: 0, y: 0, w: 1, h: 1 } };
  let shown = goal;

  /** Read the window. Returns false while the canvas is hidden. */
  function measure() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return false;
    const { top, right, bottom, left } = insets(),
      free = {
        x: left,
        y: top,
        w: Math.max(60, w - left - right),
        h: Math.max(60, h - top - bottom),
      };
    const resized = w !== width || h !== height,
      moved = Object.keys(free).some((k) => Math.abs(free[k] - goal.free[k]) > 0.5);
    if (!moved && !resized) return true;
    const from = copy(shown);
    goal.free = free;
    if (resized) {
      width = w;
      height = h;
      if (motion) motion.from.free = free;
    } else if (!motion) ease(from);
    return true;
  }
  /** World units per pixel that fit the box at the given angles. */
  function unit({ yaw, tilt, free }) {
    const { center, corners } = box(),
      s = Math.sin(yaw),
      c = Math.cos(yaw);
    let across = 0.5,
      along = 0.5;
    for (const v of corners) {
      const x = v.x - center.x,
        y = v.y - center.y,
        z = v.z - center.z;
      across = Math.max(across, Math.abs(c * x - s * z));
      along = Math.max(along, Math.abs(Math.cos(tilt) * y - Math.sin(tilt) * (s * x + c * z)));
    }
    return Math.max((2 * across) / free.w, (2 * along) / free.h) * (camera === deep ? 1.12 : 1);
  }
  function apply(state = shown) {
    const { yaw, tilt, center, free } = state,
      k = unit(state) / state.scale;
    orbit(camera, center, yaw, tilt, k * width, k * height);
    camera.setViewOffset(
      width,
      height,
      width / 2 - free.x - free.w / 2,
      height / 2 - free.y - free.h / 2,
      width,
      height,
    );
    camera.updateMatrixWorld();
  }
  /** Prepare the camera for one frame. Returns true while a transition runs. */
  function step() {
    if (motion) {
      const t = (performance.now() - motion.time) / eased;
      if (t < 1) {
        const k = (1 - Math.max(0, t)) ** 3,
          { from } = motion,
          mix = (a, b) => b + (a - b) * k,
          turn = from.yaw - goal.yaw;
        shown = {
          yaw: goal.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * k,
          tilt: mix(from.tilt, goal.tilt),
          scale: Math.exp(mix(Math.log(from.scale), Math.log(goal.scale))),
          center: goal.center.clone().lerp(from.center, k),
          free: {
            x: mix(from.free.x, goal.free.x),
            y: mix(from.free.y, goal.free.y),
            w: mix(from.free.w, goal.free.w),
            h: mix(from.free.h, goal.free.h),
          },
        };
        apply();
        return true;
      }
      motion = null;
    }
    shown = goal;
    apply();
    return false;
  }
  function ease(from) {
    if (calm() || !width) return;
    motion = { from, time: performance.now() };
    refresh();
  }
  /** Stop easing and act on the final view. */
  function settle() {
    motion = null;
    shown = goal;
    if (width) apply();
  }
  const state = () => copy(shown);
  function fit(from = state()) {
    goal.scale = 1;
    goal.center.copy(box().center);
    ease(from);
    refresh();
  }
  function look(yaw, tilt) {
    const from = state();
    goal.yaw = yaw;
    goal.tilt = tilt;
    fit(from);
  }
  function cast(e) {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - b.left)) / width - 1, 1 - (2 * (e.clientY - b.top)) / height),
      camera,
    );
    return ray;
  }
  /** Where the last cast ray meets a level plane. */
  const surface = (y) => ray.ray.intersectPlane(new T.Plane(up, -y), V());
  /** Zoom and keep the point under the cursor where it is. */
  function zoom(factor, at = null) {
    if (!width) return;
    settle();
    const y = goal.center.y;
    if (at) cast(at);
    const a = at && surface(y);
    goal.scale = Math.max(0.4, Math.min(40, goal.scale * factor));
    apply();
    if (a) {
      cast(at);
      const b = surface(y);
      if (b) goal.center.add(a.sub(b));
    }
    refresh();
  }
  function pan(dx, dy) {
    settle();
    const k = unit(goal) / goal.scale,
      { yaw, tilt, center } = goal,
      s = Math.sin(yaw),
      c = Math.cos(yaw);
    center.addScaledVector(V(c, 0, -s), -dx * k);
    // Slide along the ground, or straight up when the view is almost level.
    if (tilt > 0.3) center.addScaledVector(V(-s, 0, -c), (dy * k) / Math.sin(tilt));
    else center.y += (dy * k) / Math.cos(tilt);
    refresh();
  }
  function turn(dx, dy) {
    settle();
    goal.yaw -= dx * 0.008;
    goal.tilt = Math.max(0.045, Math.min(half - 0.0001, goal.tilt + dy * 0.008));
    refresh();
  }
  function project(v) {
    const p = v.clone().project(camera);
    return [((p.x + 1) * width) / 2, ((1 - p.y) * height) / 2];
  }
  return {
    goal,
    ray,
    measure,
    step,
    settle,
    ease,
    state,
    fit,
    look,
    /** The usual angles for a window of this shape. */
    angle: () => angle(goal.free),
    zoom,
    pan,
    turn,
    cast,
    surface,
    project,
    /** Zoom level at which this many world units span the free width. */
    closeup: (across, up) =>
      (unit(goal) * goal.free.w) / Math.max(across, (up * goal.free.w) / goal.free.h),
    lens(on = camera === flat) {
      camera = on ? deep : flat;
      refresh();
      return on;
    },
    get camera() {
      return camera;
    },
    get size() {
      return [width, height];
    },
  };
}

/** Place a camera around a point so that the given width and height fill the frame there. */
export function orbit(camera, origin, yaw, tilt, width, height) {
  const distance = camera.isPerspectiveCamera
    ? height / (2 * Math.tan((camera.fov * PI) / 360))
    : 350;
  camera.aspect = width / height;
  camera.position
    .copy(origin)
    .addScaledVector(
      V(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)),
      distance,
    );
  camera.lookAt(origin);
  camera.near = camera.isPerspectiveCamera ? Math.max(0.05, distance * 0.02) : 0.1;
  camera.far = 900;
  camera.left = -width / 2;
  camera.right = width / 2;
  camera.top = height / 2;
  camera.bottom = -height / 2;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
/** Width that frames a box of the given size at this angle. */
export function span(x, y, z, yaw, tilt, ratio) {
  const s = Math.abs(Math.sin(yaw)),
    c = Math.abs(Math.cos(yaw));
  return Math.max(c * x + s * z, ratio * (Math.sin(tilt) * (s * x + c * z) + Math.cos(tilt) * y));
}

/**
 * Orbit, pan, pinch and wheel for a canvas. A page may take over a drag through claim.
 * @param {{claim?: (e: PointerEvent, pan: boolean) => any, tap?: (e: PointerEvent) => void,
 *   hover?: (e: PointerEvent) => void, leave?: () => void, moved?: (type: string) => void}} hooks
 */
export function gestures(canvas, rig, hooks) {
  const { claim, tap, hover, leave, moved } = hooks,
    pointers = new Map();
  let drag = null;
  const spread = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  function finish(e, completed) {
    const last = drag;
    drag = null;
    canvas.classList.remove('grabbing');
    if (last?.own) last.own.end?.(e, last.moved, completed);
    else if (completed && last && !last.moved && last.type === 'orbit') tap?.(e);
  }
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    if (!rig.size[0]) return;
    rig.settle();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    if (pointers.size > 1) return finish(e, false);
    const shift = !!(e.button || e.shiftKey);
    drag = {
      type: shift ? 'pan' : 'orbit',
      own: claim?.(e, shift) || null,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    };
    if (drag.own?.pan) drag = { ...drag, type: 'pan', own: null };
    if (!drag.own) canvas.classList.add('grabbing');
  };
  canvas.onpointermove = (e) => {
    const before = pointers.get(e.pointerId);
    if (!before) return hover?.(e);
    const dx = e.clientX - before.clientX,
      dy = e.clientY - before.clientY;
    if (pointers.size > 1) {
      const d = spread();
      pointers.set(e.pointerId, e);
      if (d < 1) return;
      moved?.('pan');
      rig.pan(dx * 0.5, dy * 0.5);
      rig.zoom(spread() / d);
      return;
    }
    pointers.set(e.pointerId, e);
    if (!drag) return;
    if (
      !drag.moved &&
      !drag.own?.immediate &&
      Math.hypot(drag.x - e.clientX, drag.y - e.clientY) < 3
    )
      return;
    drag.moved = true;
    if (drag.own) drag.own.move(e);
    else if (drag.type === 'pan') {
      moved?.('pan');
      rig.pan(dx, dy);
    } else {
      moved?.('orbit');
      rig.turn(dx, dy);
    }
  };
  canvas.onpointerup = (e) => {
    pointers.delete(e.pointerId);
    finish(e, true);
  };
  canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId);
    finish(e, false);
  };
  canvas.onpointerleave = () => leave?.();
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      moved?.('zoom');
      rig.zoom(Math.exp(-Math.sign(e.deltaY) * Math.min(0.3, Math.abs(e.deltaY) * 0.002)), e);
    },
    { passive: false },
  );
}

/**
 * Draws only when something asked for it. If frames come too slowly while things
 * move, it draws fewer pixels until the picture rests again.
 */
export function painter(renderer, draw) {
  const full = Math.min(devicePixelRatio, 2),
    least = Math.max(0.7, full / 2);
  let request = 0,
    last = 0,
    slow = 0,
    ratio = full,
    rest = 0;
  function scale(next) {
    if (next === ratio) return;
    ratio = next;
    renderer.setPixelRatio(ratio);
  }
  function frame(now) {
    request = 0;
    const gap = now - last;
    last = now;
    if (gap < 400) {
      slow = gap > 30 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow >= 3 && ratio > least) {
        scale(Math.max(least, ratio * 0.7));
        slow = 0;
      }
    } else slow = 0;
    const more = draw();
    if (more) refresh();
    clearTimeout(rest);
    if (ratio < full)
      rest = window.setTimeout(() => {
        scale(full);
        slow = 0;
        last = 0;
        refresh();
      }, 160);
  }
  function refresh() {
    if (!request) request = requestAnimationFrame(frame);
  }
  return {
    refresh,
    /** Draw at once at full resolution, for a picture. */
    still() {
      scale(full);
      draw();
    },
  };
}

/** Draw the directions of the axes on a button. */
export function gizmo(button) {
  const g = button.firstElementChild;
  let last = '';
  return (camera) => {
    const list = [
        ['X', V(1, 0, 0), '#ff5a1f'],
        ['Y', V(0, 0, 1), '#12958a'],
        ['Z', V(0, 1, 0), '#2f6fde'],
      ].map(([label, v, color]) => ({
        label,
        v: v.transformDirection(camera.matrixWorldInverse),
        color,
      })),
      stamp = list.map(({ v }) => v.toArray().map((x) => x.toFixed(3))).join();
    if (stamp === last) return;
    last = stamp;
    if (!g.children.length)
      g.innerHTML = '<g><path/><circle r="6.5"/><text y="3"></text></g>'.repeat(3);
    list
      .sort((a, b) => a.v.z - b.v.z)
      .forEach(({ label, v, color }, i) => {
        const el = g.children[i],
          [path, circle, text] = el.children,
          x = (22 * v.x).toFixed(1),
          y = (-22 * v.y).toFixed(1);
        el.setAttribute('fill', color);
        path.setAttribute('stroke', color);
        path.setAttribute('d', `M0 0L${x} ${y}`);
        circle.setAttribute('cx', x);
        circle.setAttribute('cy', y);
        text.setAttribute('transform', `translate(${x} ${y})`);
        if (text.textContent !== label) text.textContent = label;
      });
  };
}
