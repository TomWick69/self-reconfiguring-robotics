// Instances stay on the board while the robot moves. Replaying or scrubbing
// sets the indicators from that exact frame, without an independent timer.
export function buildEquipment(frame, level, { parent, mat, instances, box, cyl, point, readout }) {
  const { map, course, ground } = frame;
  if (!course) return null;
  const { W, H, walls, D = 1 } = map;
  const hex = map.key === 'hex';
  const show = (z) => level === null || z === level;
  const base = (x, y) => ground?.[x + W * y] ?? 0;
  // Sensors are mapped in advance. Under local sensing, unknown masonry
  // must not be disclosed by a gap in the strip or by a floating lamp.
  const fog = frame.visible && !frame.reveal;
  const blocked = (x, y, z) => z >= D || (!fog && walls[x + W * (y + H * z)]);
  const tile = hex ? cyl(0.56, 1, 6) : box(1, 1, 1);
  const plates = [],
    trim = [],
    lights = [],
    discs = [],
    water = new Set();
  const bar = box(1, 1, 1);
  const bars = (points, color) => instances(parent, bar, mat(color, true), points);
  const leds = [],
    arrows = [];
  // Keep the entire water column impassable. Once edited, partial columns
  // become ordinary voxels and expose the actual remaining collision mask.
  for (const r of course.decks) {
    for (let x = r.x; x <= r.end; x++) {
      const edges = [];
      for (let y = 0; y < H; y++) {
        const p = x + W * y;
        if (y < r.top || y > r.bottom) {
          let h = 0;
          while (h < D && walls[p + h * W * H]) h++;
          if (h === D) water.add(p);
          continue;
        }
        if (!show(0) || blocked(x, y, 0)) continue;
        const v = point([x, y]);
        plates.push([v.x, 0.019, v.z, 1, 0.04, 1, 0, 0x483728]);
        plates.push([v.x, 0.045, v.z, 0.86, 0.018, 0.97, 0, x % 2 ? 0xf5b653 : 0xffcb78]);
        for (const side of [-1, 1]) {
          edges.push([v.x + side * 0.36, 0.06, v.z, 0.06, 0.012, 0.71]);
          if (y === r.top || y === r.bottom)
            discs.push([v.x + side * 0.23, 0.065, v.z, 0.12, 0.02, 0.12, 0, 0x403e3e]);
        }
      }
      leds.push({ x, r, mesh: bars(edges, 0xffe6a8) });
    }
  }
  for (const r of course.belts) {
    const marks = [];
    const tint = r.dir > 0 ? 0x3ce4e0 : 0xa3b8ff;
    for (let x = r.x; x <= r.end; x++)
      for (let y = r.top; y <= r.bottom; y++) {
        const h = base(x, y);
        if (!show(h) || blocked(x, y, h)) continue;
        const v = point([x, y]);
        plates.push([v.x, h + 0.02, v.z, 1, 0.041, 1, 0, 0x152435]);
        plates.push([v.x, h + 0.048, v.z, 0.9, 0.022, 0.98, 0, r.dir > 0 ? 0x296175 : 0x394d72]);
        for (const side of [-1, 1]) {
          marks.push([v.x, h + 0.071, v.z + side * 0.12, 0.35, 0.018, 0.09, side * r.dir * 0.86]);
          if (!hex && y === (side < 0 ? r.top : r.bottom))
            lights.push([x, h + 0.08, y + side * 0.415, 0.89, 0.04, 0.08, 0, tint]);
        }
      }
    arrows.push({ dir: r.dir, mesh: bars(marks, tint) });
  }
  const gates = course.locks.map(({ x, pads }) => {
    const beams = [],
      targets = [],
      emitters = [];
    for (let y = 0; y < H; y++) {
      const h = base(x, y);
      if (!show(h) || blocked(x, y, h)) continue;
      const v = point([x, y]);
      const angle = hex ? Math.PI / 6 : 0;
      trim.push([v.x, h + 0.015, v.z, 0.36, 0.026, 1, angle, 0x433558]);
      beams.push([v.x, h + 0.036, v.z, 0.15, 0.016, 1, angle]);
      for (const side of [-1, 1]) {
        if (y + side >= 0 && y + side < H && !blocked(x, y + side, h)) continue;
        const end = point([x, y + 0.35 * side]);
        trim.push([end.x, h + 0.06, end.z, 0.95, 0.05, 0.28, angle, 0x433558]);
        beams.push([end.x, h + 0.094, end.z, 0.82, 0.02, 0.14, angle]);
        // Recess the scanner housings in the occupied bank at each end.
        if (level !== null || y + side < 0 || y + side >= H) continue;
        const bank = point([x, y + side]);
        const top = D === 1 ? 1.07 + W * 0.016 : D;
        if (!blocked(x, y + side, D - 1)) continue;
        discs.push([bank.x, top + 0.07, bank.z, 0.79, 0.15, 0.79, 0, 0x26283e]);
        emitters.push([bank.x, top + 0.25, bank.z, 0.56, 0.25, 0.56]);
        discs.push([bank.x, top + 0.4, bank.z, 0.64, 0.09, 0.64, 0, 0x454565]);
        emitters.push([bank.x, top + 0.46, bank.z, 0.36, 0.04, 0.36]);
      }
    }
    for (const pad of pads) {
      const [x, y, z] = pad;
      if (!show(z) || blocked(x, y, z)) continue;
      const v = point(pad);
      if (z > base(x, y) && level === null) {
        for (let j = 0; j < 4; j++)
          lights.push([v.x, 0.22 + j * 0.21, v.z, 0.085, 0.11, 0.085, 0, 0xb086ff]);
      }
      discs.push([v.x, z + 0.05, v.z, 0.92, 0.042, 0.92, 0, 0x302951]);
      targets.push([v.x, z + 0.078, v.z, 0.78, 0.02, 0.78]);
      discs.push([v.x, z + 0.091, v.z, 0.51, 0.015, 0.51, 0, 0x322954]);
      discs.push([v.x, z + 0.102, v.z, 0.21, 0.01, 0.21, 0, 0xe7dcff]);
    }
    return {
      x,
      pads,
      beam: bars(beams, 0xb086ff),
      lamps: instances(parent, cyl(0.5, 1), mat(0xb086ff, true), emitters),
      rings: instances(parent, cyl(0.5, 1), mat(0xb086ff, true), targets),
    };
  });
  instances(parent, tile, mat(0xffffff), plates);
  instances(parent, bar, mat(0xffffff), trim);
  instances(parent, bar, mat(0xffffff, true), lights);
  instances(parent, cyl(0.5, 1), mat(0xffffff), discs);
  function update({ parts, anchorX, progress }) {
    const body = parts.map(({ at }) => at.map(Math.round));
    let text = '';
    if (leds.length) {
      let peak = 0;
      for (const { x, r, mesh } of leds) {
        const load = body.filter(([u, v]) => u === x && v >= r.top && v <= r.bottom).length;
        peak = Math.max(peak, load);
        if (mesh) mesh.material = mat(load > r.limit ? 0xff3355 : load ? 0x00946f : 0xffedbe, true);
      }
      text = 'Slat load  ' + peak + ' / ' + leds[0].r.limit;
    }
    if (arrows.length) {
      for (const { dir, mesh } of arrows)
        if (mesh) mesh.position.x = dir * ((progress % 1) - 0.5) * 0.54;
      const xs = body.map(([x]) => x);
      text = xs.length ? 'Span  ' + (Math.max(...xs) - Math.min(...xs) + 1) + ' columns' : '';
    }
    if (gates.length) {
      const focus = gates.find((gate) => gate.x >= Math.round(anchorX));
      if (!focus) text = 'Beyond last lock';
      for (const gate of gates) {
        const count = gate.pads.filter(([x, y, z]) =>
          body.some(([u, v, h]) => x === u && y === v && z === h),
        ).length;
        const open = Math.round(anchorX) === gate.x && count === gate.pads.length;
        const color = open ? 0x14d794 : 0xb086ff;
        if (gate.beam) gate.beam.material = mat(color, true);
        if (gate.rings) gate.rings.material = mat(color, true);
        if (gate.lamps) gate.lamps.material = mat(color, true);
        if (gate === focus)
          text =
            'Lock ' +
            (gates.indexOf(gate) + 1) +
            ' · ' +
            (open ? 'Matched' : count + ' / ' + gate.pads.length + ' rings');
      }
    }
    if (readout.textContent !== text) readout.textContent = text;
  }
  function describe([x, y, z]) {
    const inside = (r) => r.x <= x && x <= r.end && r.top <= y && y <= r.bottom;
    if (water.has(x + W * y)) return 'Water';
    const slat = course.decks.find(inside);
    if (slat) return 'Bridge slat · limit ' + slat.limit;
    const belt = course.belts.find(inside);
    if (belt) return (belt.dir > 0 ? 'Eastbound' : 'Westbound') + ' belt · span ' + belt.span;
    for (const [i, gate] of course.locks.entries()) {
      const pad = gate.pads.find(([u, v, h]) => x === u && y === v && (level === null || z === h));
      if (pad) return 'Lock ' + (i + 1) + ' · sensor ring';
      if (x === gate.x && !blocked(x, y, z)) return 'Lock ' + (i + 1) + ' · scanner';
    }
    return '';
  }
  return { update, water, describe };
}
