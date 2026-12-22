// Binary glTF 2.0. All coordinates and vertex colors are linear, with Y up.
import { coats } from './studio.js';
/** Material of every finish, in the order of the model code. */
const finishes = Object.entries(coats).map(([key, [roughness, metalness, glow]]) => ({
  key: [roughness, metalness, glow].join(),
  material: {
    name: key[0].toUpperCase() + key.slice(1),
    pbrMetallicRoughness: { metallicFactor: metalness, roughnessFactor: roughness },
    ...(glow ? { emissiveFactor: [1, 0.88, 0.73] } : {}),
  },
}));

/** Pick the triangles of one finish out of a range and renumber their corners. */
function part(geometry, start, end, key) {
  const { position, normal, color, finish } = geometry.attributes,
    order = geometry.index.array,
    lookup = new Map(),
    indices = [];
  for (let i = start; i < end; i++) {
    const v = order[i];
    if (Array.from(finish.array.subarray(4 * v, 4 * v + 3), (x) => +x.toFixed(4)).join() !== key)
      continue;
    if (!lookup.has(v)) lookup.set(v, lookup.size);
    indices.push(lookup.get(v));
  }
  const corners = [...lookup.keys()],
    pick = ({ array }) => corners.flatMap((v) => Array.from(array.subarray(3 * v, 3 * v + 3)));
  return {
    positions: new Float32Array(pick(position)),
    normals: new Float32Array(pick(normal)),
    colors: new Uint8Array(
      corners.flatMap((v) =>
        [0, 1, 2, 3].map((k) => (k < 3 ? Math.round(color.array[3 * v + k] * 255) : 255)),
      ),
    ),
    indices: new Uint16Array(indices),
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
    materials: [],
    buffers: [],
    bufferViews: [],
    accessors: [],
  };
  const cache = new Map(),
    chunks = [],
    materials = new Map();
  function material({ key, material }) {
    if (!materials.has(key)) materials.set(key, doc.materials.push(material) - 1);
    return materials.get(key);
  }
  // Repeated housings may have different colors but identical corners.
  // Share only byte-identical attributes.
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
      const split = geometry.userData.shared,
        end = geometry.index.count,
        primitives = [];
      for (const [from, to] of split
        ? [
            [0, split],
            [split, end],
          ]
        : [[0, end]])
        for (const finish of finishes) {
          const g = part(geometry, from, to, finish.key);
          if (!g.indices.length) continue;
          const attributes = {
            POSITION: reuse(g.positions, 3, 34962, true),
            NORMAL: reuse(g.normals, 3, 34962),
            COLOR_0: reuse(g.colors, 4, 34962),
          };
          primitives.push({
            attributes,
            indices: reuse(g.indices, 1, 34963),
            material: material(finish),
          });
        }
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
