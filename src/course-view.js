// Instances stay on the board while the robot moves. Replaying or scrubbing
// sets the indicators from that exact frame, without an independent timer.
const violet = 0x7a5bd0,
  green = 0x12a37a,
  red = 0xf0384f,
  graphite = 0x2b2f36,
  bone = 0xf3f3f0;
export function buildEquipment(
  frame,
  level,
  { parent, dark, mat, instances, box, cyl, point, readout, roof },
) {
  const { map, course, ground } = frame;
  if (!course) return null;
  const { W, H, walls, D = 1 } = map,
    hex = map.key === 'hex',
    show = (z) => level === null || z === level,
    base = (x, y) => ground?.[x + W * y] ?? 0;
  // Sensors are mapped in advance. Under local sensing, unknown masonry
  // must not be disclosed by a gap in the strip or by a floating lamp.
  const fog = frame.visible && !frame.reveal,
    blocked = (x, y, z) => z >= D || (!fog && walls[x + W * (y + H * z)]);
  const bar = box(1, 1, 1),
    disc = cyl(0.5, 1, 32),
    solid = [],
    discs = [],
    marks = [];
  /** Cells of the canals. The water carries no robot, and only the deck crosses it. */
  const water = new Set(),
    deck = new Set();
  const glow = (geometry, points, color) => instances(parent, geometry, mat(color, true), points);
  const slats = [],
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
        deck.add(p);
        const v = point([x, y]);
        solid.push([v.x, -0.035, v.z, 0.88, 0.09, 1, 0, x % 2 ? 0xe9b65b : 0xf0c273]);
        for (const side of [-1, 1]) edges.push([v.x + side * 0.38, 0.014, v.z, 0.05, 0.012, 1]);
      }
      slats.push({ x, r, mesh: glow(bar, edges, bone) });
    }
  }
  for (const r of course.belts) {
    const chevrons = [];
    for (let x = r.x; x <= r.end; x++)
      for (let y = r.top; y <= r.bottom; y++) {
        const h = base(x, y);
        if (!show(h) || blocked(x, y, h)) continue;
        const v = point([x, y]);
        solid.push([v.x, h + 0.012, v.z, 1, 0.024, 1, 0, dark ? 0x101216 : graphite]);
        for (const side of [-1, 1]) {
          chevrons.push([v.x, h + 0.028, v.z + side * 0.1, 0.3, 0.008, 0.055, side * r.dir * 0.86]);
          if (!hex && y === (side < 0 ? r.top : r.bottom))
            marks.push([x, h + 0.03, y + side * 0.44, 1, 0.012, 0.05, 0, bone]);
        }
      }
    arrows.push({ dir: r.dir, mesh: glow(bar, chevrons, bone) });
  }
  const gates = course.locks.map(({ x, pads }) => {
    const beams = [],
      rings = [],
      lamps = [];
    for (let y = 0; y < H; y++) {
      const h = base(x, y);
      if (!show(h) || blocked(x, y, h)) continue;
      const v = point([x, y]);
      beams.push([v.x, h + 0.014, v.z, 0.09, 0.012, 1.02, hex ? Math.PI / 6 : 0]);
      // Put a lamp on the bank at each end of the line.
      for (const side of [-1, 1]) {
        if (level !== null || y + side < 0 || y + side >= H) continue;
        if (!blocked(x, y + side, h) || !blocked(x, y + side, D - 1)) continue;
        const bank = point([x, y + side]);
        discs.push([bank.x, roof + 0.06, bank.z, 0.62, 0.12, 0.62, 0, graphite]);
        lamps.push([bank.x, roof + 0.2, bank.z, 0.4, 0.2, 0.4]);
      }
    }
    for (const pad of pads) {
      const [x, y, z] = pad;
      if (!show(z) || blocked(x, y, z)) continue;
      const v = point(pad);
      // A dotted line shows how high a raised ring floats.
      if (z > base(x, y) && level === null)
        for (let j = 0; j < 4; j++)
          marks.push([v.x, 0.2 + j * 0.21, v.z, 0.06, 0.1, 0.06, 0, violet]);
      rings.push([v.x, z + 0.03, v.z, 0.86, 0.02, 0.86]);
      discs.push([v.x, z + 0.036, v.z, 0.66, 0.02, 0.66, 0, dark ? 0x26292f : 0xf6f7f8]);
      marks.push([v.x, z + 0.05, v.z, 0.12, 0.01, 0.12, 0, violet]);
    }
    return {
      x,
      pads,
      lights: [glow(bar, beams, violet), glow(disc, lamps, violet), glow(disc, rings, violet)],
    };
  });
  const planks = instances(parent, bar, mat(0xffffff), solid),
    knobs = instances(parent, disc, mat(0xffffff), discs);
  for (const m of [planks, knobs]) if (m) m.receiveShadow = true;
  instances(parent, bar, mat(0xffffff, true), marks);
  function update({ parts, anchorX, progress }) {
    const body = parts.map(({ at }) => at.map(Math.round));
    let text = '';
    if (slats.length) {
      let peak = 0;
      for (const { x, r, mesh } of slats) {
        const load = body.filter(([u, v]) => u === x && v >= r.top && v <= r.bottom).length;
        peak = Math.max(peak, load);
        if (mesh) mesh.material = mat(load > r.limit ? red : load ? green : bone, true);
      }
      text = 'Slat load  ' + peak + ' / ' + slats[0].r.limit;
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
          ).length,
          open = Math.round(anchorX) === gate.x && count === gate.pads.length;
        for (const m of gate.lights) if (m) m.material = mat(open ? green : violet, true);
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
  update(frame);
  return { update, water, deck, describe };
}
