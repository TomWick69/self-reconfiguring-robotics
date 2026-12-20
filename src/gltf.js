// Binary glTF 2.0. All coordinates and vertex colors are linear, with Y up.
// Keep hard seams by welding only vertices with equal position, normal and tint.
function indexed(geometry, start, end) {
  const { position, normal, color } = geometry.attributes;
  const lookup = new Map(),
    positions = [],
    normals = [],
    colors = [],
    indices = [];
  for (let i = start; i < end; i++) {
    const xyz = [position.getX(i), position.getY(i), position.getZ(i)];
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    const rgb = [color.getX(i), color.getY(i), color.getZ(i)].map((v) => Math.round(v * 255));
    const key = [...xyz, ...n]
      .map((v) => Math.round(v * 1e6))
      .concat(rgb)
      .join(',');
    if (!lookup.has(key)) {
      lookup.set(key, lookup.size);
      positions.push(...xyz);
      normals.push(...n);
      colors.push(...rgb, 255);
    }
    indices.push(lookup.get(key));
    if ((i - start) % 3 === 2) {
      const [a, b, c] = indices.slice(-3);
      if (a === b || a === c || b === c) indices.length -= 3;
    }
  }
  const Index = lookup.size >= 65535 ? Uint32Array : Uint16Array;
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Uint8Array(colors),
    indices: new Index(indices),
  };
}

const rotation = (angle) => [0, Math.sin(-angle / 2), 0, Math.cos(angle / 2)];
export function assemblyGLB(units, pitch = 0.12, animation = null) {
  const doc = {
    asset: {
      version: '2.0',
      generator: 'Morph Lab',
      extras: { pitchMeters: pitch, conceptModel: true },
    },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [
      { name: 'Molded shell', pbrMetallicRoughness: { metallicFactor: 0.12, roughnessFactor: 0.55 } },
    ],
    buffers: [],
    bufferViews: [],
    accessors: [],
  };
  const cache = new Map(),
    chunks = [];
  // Repeated shells may have different colors but identical vertex
  // positions, normals and indices. Share only byte-identical attributes.
  const shared = new Map();
  function reuse(data, size, target, bounds = false) {
    const key = [data.length, data.BYTES_PER_ELEMENT, size, target, bounds].join('/');
    if (!shared.has(key)) shared.set(key, []);
    const candidates = shared.get(key);
    const match = candidates.find((c) => data.every((value, i) => Object.is(value, c.data[i])));
    if (match) return match.index;
    const index = attribute(data, size, target, bounds);
    candidates.push({ data, index });
    return index;
  }
  let offset = 0;
  function attribute(data, size, target, bounds = false) {
    const componentType =
      data instanceof Float32Array
        ? 5126
        : data instanceof Uint32Array
          ? 5125
          : data instanceof Uint16Array
            ? 5123
            : 5121;
    const entry = {
      bufferView: doc.bufferViews.length,
      componentType,
      count: data.length / size,
      type: size === 1 ? 'SCALAR' : 'VEC' + size,
    };
    if (componentType === 5121) entry.normalized = true;
    if (bounds) {
      entry.min = Array(size).fill(Infinity);
      entry.max = Array(size).fill(-Infinity);
      for (let i = 0; i < data.length; i++) {
        entry.min[i % size] = Math.min(entry.min[i % size], data[i]);
        entry.max[i % size] = Math.max(entry.max[i % size], data[i]);
      }
    }
    doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target });
    const padding = (4 - (data.byteLength % 4)) % 4;
    chunks.push(data, new Uint8Array(padding));
    offset += data.byteLength + padding;
    return doc.accessors.push(entry) - 1;
  }
  for (const { geometry, name, point, angle } of units) {
    if (!cache.has(geometry)) {
      cache.set(geometry, doc.meshes.length);
      const { shellCount } = geometry.userData;
      const length = geometry.attributes.position.count;
      const ranges = shellCount
        ? [
            [0, shellCount],
            [shellCount, length],
          ]
        : [[0, length]];
      const primitives = ranges.map(([start, end]) => {
        const g = indexed(geometry, start, end);
        const attributes = {
          POSITION: reuse(g.positions, 3, 34962, true),
          NORMAL: reuse(g.normals, 3, 34962),
          COLOR_0: reuse(g.colors, 4, 34962),
        };
        return { attributes, indices: reuse(g.indices, 1, 34963), material: 0 };
      });
      doc.meshes.push({ primitives });
    }
    doc.scenes[0].nodes.push(doc.nodes.length);
    doc.nodes.push({
      name,
      mesh: cache.get(geometry),
      translation: point.map((v) => v * pitch),
      rotation: rotation(angle),
      scale: [pitch, pitch, pitch],
    });
  }
  if (animation) {
    const channels = [],
      samplers = [];
    const input = attribute(new Float32Array(animation.times), 1, undefined, true);
    for (const [node, unit] of units.entries()) {
      const track = animation.tracks.get(unit.id);
      function channel(path, samples, size) {
        if (samples.every((v, i) => v === samples[i % size])) return;
        const output = attribute(new Float32Array(samples), size, undefined);
        channels.push({ sampler: samplers.length, target: { node, path } });
        samplers.push({ input, output, interpolation: 'LINEAR' });
      }
      channel(
        'translation',
        track.points.map((v) => v * pitch),
        3,
      );
      channel('rotation', track.angles.flatMap(rotation), 4);
    }
    doc.animations = [{ name: 'Mission', channels, samplers }];
  }
  doc.buffers.push({ byteLength: offset });
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const length = (json.length + 3) & ~3,
    bytes = new Uint8Array(length).fill(32);
  bytes.set(json);
  const header = new Uint32Array([0x46546c67, 2, 28 + length + offset, length, 0x4e4f534a]);
  return new Blob([header, bytes, new Uint32Array([offset, 0x004e4942]), ...chunks], {
    type: 'model/gltf-binary',
  });
}
