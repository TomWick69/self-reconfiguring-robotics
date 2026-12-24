/* Binary glTF 2.0. Every module is one node, and all of them share one mesh. Coordinates and
 * vertex colors are linear, and y points up. */

/** Width of a cell in meters. It only matters to programs that show real sizes. */
const pitch = 0.05;
/** Roughness and metalness of the finishes that the model code names. */
const finishes = { shell: [0.6, 0.2], groove: [0.8, 0.1], steel: [0.35, 0.85] };

/**
 * @param {any} geometry a mesh whose parts tell which triangles have which finish
 * @param {number[][]} places center of every module
 * @param {{ times: number[], points: number[][] }[] | null} [motion] for every module the moments in
 *   seconds at which it sets off or turns, and where it is then
 */
export function modelGLB(geometry, places, motion = null) {
  const doc = {
      asset: { version: '2.0', generator: 'Shaper', extras: { pitchMeters: pitch, concept: true } },
      scene: 0,
      scenes: [{ name: 'Swarm', nodes: places.map((_, i) => i) }],
      nodes: places.map((at, i) => ({
        name: 'Module ' + i,
        mesh: 0,
        translation: at.map((x) => x * pitch),
        scale: [pitch, pitch, pitch],
      })),
      meshes: [{ name: 'Module', primitives: [] }],
      materials: [],
      buffers: [],
      bufferViews: [],
      accessors: [],
    },
    chunks = [];
  let offset = 0;
  /** Store numbers and return the number of their view. */
  function view(data, target) {
    const padding = (4 - (data.byteLength % 4)) % 4;
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: data.byteLength,
      ...(target ? { target } : {}),
    });
    chunks.push(data, new Uint8Array(padding));
    offset += data.byteLength + padding;
    return doc.bufferViews.length - 1;
  }
  const accessor = (entry) => doc.accessors.push(entry) - 1,
    limits = (data, size) => {
      const min = Array(size).fill(Infinity),
        max = Array(size).fill(-Infinity);
      data.forEach((x, i) => {
        min[i % size] = Math.min(min[i % size], x);
        max[i % size] = Math.max(max[i % size], x);
      });
      return { min, max };
    };

  const { position, normal, color } = geometry.attributes,
    vector = (data, bounds = false) =>
      accessor({
        bufferView: view(data, 34962),
        componentType: 5126,
        count: data.length / 3,
        type: 'VEC3',
        ...(bounds ? limits(data, 3) : {}),
      }),
    attributes = {
      POSITION: vector(position.array, true),
      NORMAL: vector(normal.array),
      COLOR_0: vector(color.array),
    },
    order = view(geometry.index.array, 34963),
    names = [...new Set(geometry.userData.parts.map((p) => p.name))];
  for (const name of names) {
    const [roughnessFactor, metallicFactor] = finishes[name];
    doc.materials.push({
      name: name[0].toUpperCase() + name.slice(1),
      pbrMetallicRoughness: { metallicFactor, roughnessFactor },
    });
  }
  for (const { name, start, count } of geometry.userData.parts)
    doc.meshes[0].primitives.push({
      attributes,
      indices: accessor({
        bufferView: order,
        byteOffset: 2 * start,
        componentType: 5123,
        count,
        type: 'SCALAR',
      }),
      material: names.indexOf(name),
    });

  /** @type {[{ times: number[], points: number[][] }, number][]} */
  const moving = [];
  motion?.forEach((path, i) => {
    if (path.times.length > 1) moving.push([path, i]);
  });
  if (moving.length) {
    const times = new Float32Array(moving.flatMap(([p]) => p.times)),
      points = new Float32Array(moving.flatMap(([p]) => p.points.flat().map((x) => x * pitch))),
      clock = view(times),
      track = view(points),
      channels = [],
      samplers = [];
    let first = 0;
    for (const [{ times: list }, node] of moving) {
      const input = accessor({
          bufferView: clock,
          byteOffset: 4 * first,
          componentType: 5126,
          count: list.length,
          type: 'SCALAR',
          ...limits(times.subarray(first, first + list.length), 1),
        }),
        output = accessor({
          bufferView: track,
          byteOffset: 12 * first,
          componentType: 5126,
          count: list.length,
          type: 'VEC3',
        });
      channels.push({ sampler: samplers.length, target: { node, path: 'translation' } });
      samplers.push({ input, output, interpolation: 'LINEAR' });
      first += list.length;
    }
    doc.animations = [{ name: 'Change', channels, samplers }];
  }

  doc.buffers.push({ byteLength: offset });
  const json = new TextEncoder().encode(JSON.stringify(doc)),
    length = (json.length + 3) & ~3,
    bytes = new Uint8Array(length).fill(32);
  bytes.set(json);
  return new Blob(
    [
      new Uint32Array([0x46546c67, 2, 28 + length + offset, length, 0x4e4f534a]),
      bytes,
      new Uint32Array([offset, 0x004e4942]),
      ...chunks,
    ],
    { type: 'model/gltf-binary' },
  );
}
