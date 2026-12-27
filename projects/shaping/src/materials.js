/* What the scene is made of: graphite modules, the floor, glow, trails and thin lines.
 * All details of a module are drawn by its shader, so a module costs only 44 triangles and
 * its marks stay crisp from any distance. */
import { V, half, sculpt, plate, circle } from './studio.js';
const T = Kit;

/** Half the width of a module. Its cell is one unit wide, so a thin seam stays open. */
export const reach = 0.485;
const bevel = 0.062;

/** A cube with softened edges. The normals of its sides blend across every edge. */
export function buildModule() {
  const s = sculpt(),
    ids = new Map(),
    ways = [-1, 1],
    inner = reach - bevel;
  for (let axis = 0; axis < 3; axis++)
    for (const way of ways) {
      const normal = [0, 0, 0];
      normal[axis] = way;
      const ring = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const signs = [0, 0, 0];
        signs[axis] = way;
        signs[(axis + 1) % 3] = a;
        signs[(axis + 2) % 3] = b;
        const id = s.vertex(
          signs.map((x, k) => x * (k === axis ? reach : inner)),
          normal,
        );
        ids.set(axis + '/' + signs, id);
        return id;
      });
      s.quad(ring[0], ring[1], ring[2], ring[3]);
    }
  const at = (axis, signs) => ids.get(axis + '/' + signs);
  for (let c = 0; c < 3; c++) {
    const a = (c + 1) % 3,
      b = (c + 2) % 3;
    for (const p of ways)
      for (const q of ways) {
        const ends = ways.map((way) => {
          const signs = [0, 0, 0];
          signs[a] = p;
          signs[b] = q;
          signs[c] = way;
          return signs;
        });
        s.quad(at(a, ends[0]), at(a, ends[1]), at(b, ends[1]), at(b, ends[0]));
      }
  }
  for (const x of ways)
    for (const y of ways)
      for (const z of ways) s.triangle(at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z]));
  return s.build();
}
/** The same module with real grooves and couplings, for 3D files. */
export function buildSolidModule(tint, dark, steel) {
  const s = sculpt(),
    out = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ],
    side = (draw) => {
      for (const way of out)
        s.within(
          way.map((x) => x * reach),
          way,
          way[1] ? [0, 0, 1] : [0, 1, 0],
          draw,
        );
    };
  s.slab(plate(2 * reach, 2 * reach, 0.08, 4), -reach, reach, tint, {
    foot: 0.07,
    top: 0.07,
    steps: 3,
    base: true,
  });
  s.finish('shell');
  side(() => s.slab(circle(0.245, 32), -0.02, 0.0015, dark));
  s.finish('groove');
  side(() => {
    s.slab(circle(0.225, 32), -0.02, 0.006, steel, { top: 0.004, steps: 1 });
    s.slab(circle(0.055, 16), -0.02, 0.009, steel, { top: 0.004, steps: 1 });
  });
  s.finish('steel');
  side(() => s.slab(circle(0.165, 32), -0.02, 0.0075, tint));
  s.finish('shell');
  return s.build();
}

/**
 * The space around the modules: how full every cell is, and how much glow reaches it. All
 * surfaces look this up, so corners get darker and a moving module lights up its neighbors.
 */
export function createAir(largest) {
  const uniforms = {
    air: { value: null },
    airLow: { value: V() },
    airSize: { value: V(1, 1, 1) },
    ground: { value: null },
    /** Strength of the glow on other surfaces. */
    spill: { value: 1 },
  };
  let low = [0, 0, 0],
    size = [1, 1, 1],
    data = new Uint8Array(2),
    under = new Uint8Array(2);
  const setup = (texture) => {
    texture.format = T.RGFormat;
    texture.minFilter = texture.magFilter = T.LinearFilter;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    return texture;
  };
  /** Make room for all cells between two corners, in scene axes. */
  function fit(from, to) {
    // Four free cells on every side, so nothing reaches the end of the texture.
    low = from.map((x, k) => Math.floor(x) - (k === 1 ? 1 : 4));
    size = to.map((x, k) => Math.min(largest, Math.ceil(x) + 5 - low[k]));
    data = new Uint8Array(2 * size[0] * size[1] * size[2]);
    under = new Uint8Array(2 * size[0] * size[2]);
    uniforms.air.value?.dispose();
    uniforms.ground.value?.dispose();
    uniforms.air.value = setup(new T.Data3DTexture(data, size[0], size[1], size[2]));
    uniforms.ground.value = setup(new T.DataTexture(under, size[0], size[2]));
    uniforms.airLow.value.set(low[0] - 0.5, low[1], low[2] - 0.5);
    uniforms.airSize.value.set(size[0], size[1], size[2]);
  }
  function clear() {
    data.fill(0);
    under.fill(0);
  }
  const put = (list, i, value) => {
    const sum = list[i] + value;
    list[i] = sum > 255 ? 255 : sum;
  };
  /** Soft round spot on the floor. */
  function spread(X, Z, wide, strength, channel) {
    const r = Math.min(4, Math.ceil(wide)),
      a = Math.round(X),
      c = Math.round(Z);
    for (let k = -r; k <= r; k++)
      for (let i = -r; i <= r; i++) {
        const p = a + i,
          q = c + k;
        if (p < 0 || q < 0 || p >= size[0] || q >= size[2]) continue;
        const d = ((p - X) ** 2 + (q - Z) ** 2) / (wide * wide);
        if (d < 1) put(under, 2 * (p + size[0] * q) + channel, strength * (1 - d) ** 2);
      }
  }
  /** A module between cells fills up to two of them in part. Heights are those of its center. */
  function fill(x, y, z) {
    const X = x - low[0],
      Y = y - 0.5 - low[1],
      Z = z - low[2],
      a = Math.floor(X),
      b = Math.floor(Y),
      c = Math.floor(Z),
      u = X - a,
      v = Y - b,
      w = Z - c;
    for (let k = 0; k < 2; k++)
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 2; i++) {
          const part = (i ? u : 1 - u) * (j ? v : 1 - v) * (k ? w : 1 - w),
            p = a + i,
            q = b + j,
            r = c + k;
          if (part < 0.004 || p < 0 || q < 0 || r < 0) continue;
          if (p < size[0] && q < size[1] && r < size[2])
            put(data, 2 * (p + size[0] * (q + size[1] * r)), 255 * part);
        }
    // The higher a module is, the wider and weaker is its shade on the floor.
    if (y < 5) spread(X, Z, 1.9 + 0.45 * y, 110 / (1 + 1.1 * y), 0);
  }
  /** Light from a glowing module on the cells around it. */
  function warm(x, y, z, heat) {
    const X = x - low[0],
      Y = y - 0.5 - low[1],
      Z = z - low[2],
      a = Math.round(X),
      b = Math.round(Y),
      c = Math.round(Z);
    for (let k = -2; k <= 2; k++)
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const p = a + i,
            q = b + j,
            r = c + k;
          if (p < 0 || q < 0 || r < 0 || p >= size[0] || q >= size[1] || r >= size[2]) continue;
          const d = ((p - X) ** 2 + (q - Y) ** 2 + (r - Z) ** 2) / 6.2;
          if (d < 1)
            put(data, 2 * (p + size[0] * (q + size[1] * r)) + 1, 150 * heat * (1 - d) ** 3);
        }
    if (y < 5) spread(X, Z, 2.3 + 0.35 * y, (120 * heat) / (1 + 0.8 * y * y), 1);
  }
  return {
    uniforms,
    fit,
    clear,
    fill,
    warm,
    done() {
      if (uniforms.air.value)
        uniforms.air.value.needsUpdate = uniforms.ground.value.needsUpdate = true;
    },
  };
}

/** Light of a module that glows: orange while it warms up, then amber. */
const ember = `
  vec3 ember( float heat ) {
    return mix( vec3( 1.0, 0.13, 0.01 ), vec3( 1.0, 0.32, 0.022 ), heat );
  }`;

/**
 * Matte graphite with a round coupling and a fine seam on every side.
 * @param {ReturnType<typeof createAir>} air
 */
export function bodyMaterial(air) {
  const material = new T.MeshStandardMaterial({ roughness: 0.58, metalness: 0.22 }),
    uniforms = {
      ...air.uniforms,
      /** How much brighter the coupling is than the rest. */
      mark: { value: 1 },
      power: { value: 1 },
      serials: { value: null },
      numbered: { value: 0 },
    };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 state;
        varying vec3 vPart;
        varying vec3 vOut;
        varying vec3 vSpot;
        flat varying vec3 vState;
        flat varying vec3 vHome;
        flat varying mat3 vTurn;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vPart = position;
        vOut = normal;
        vState = state;
        // Where the cube is and how it is turned. It may also be smaller than its cell.
        mat4 body = modelMatrix * instanceMatrix;
        vSpot = ( body * vec4( transformed, 1.0 ) ).xyz;
        vHome = body[3].xyz;
        vTurn = mat3( normalize( body[0].xyz ), normalize( body[1].xyz ), normalize( body[2].xyz ) );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        precision highp sampler3D;
        uniform sampler3D air;
        uniform vec3 airLow;
        uniform vec3 airSize;
        uniform float spill;
        uniform float mark;
        uniform float power;
        uniform float numbered;
        uniform sampler2D serials;
        varying vec3 vPart;
        varying vec3 vOut;
        varying vec3 vSpot;
        flat varying vec3 vState;
        flat varying vec3 vHome;
        flat varying mat3 vTurn;
        ${ember}
        // Share of a pixel that lies within a band around a line. A thin band never fills a large pixel.
        float band( float d, float width, float pixel ) {
          return clamp( min( ( width - abs( d ) ) / pixel + 0.5, 2.0 * width / pixel ), 0.0, 1.0 );
        }
        float random( vec2 p ) {
          return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        }
        // Fine scratches along one direction, as a brush leaves them on metal.
        float brushed( vec2 p ) {
          vec2 q = vec2( p.x * 2.5, p.y * 70.0 ), c = floor( q ), f = fract( q );
          f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( random( c ), random( c + vec2( 1.0, 0.0 ) ), f.x ),
            mix( random( c + vec2( 0.0, 1.0 ) ), random( c + 1.0 ), f.x ), f.y ) - 0.5;
        }
        // How full a cell of the air is.
        float full( vec3 p ) { return texture( air, ( p - airLow ) / airSize ).r; }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 side = abs( vOut );
        float pixel = max( length( dFdx( vPart ) ), length( dFdy( vPart ) ) ) + 1e-5,
          level = step( 0.999, max( side.x, max( side.y, side.z ) ) ),
          clear = level * ( 1.0 - smoothstep( 0.1, 0.28, pixel ) );
        vec2 at = side.x > 0.9 ? vec2( -vPart.z * sign( vOut.x ), vPart.y )
          : side.y > 0.9 ? vec2( vPart.x, -vPart.z * sign( vOut.y ) )
          : vec2( vPart.x * sign( vOut.z ), vPart.y );
        // Seen from far away, a module is only some pixels wide. Then its rims get as wide as a pixel, so that
        // every single one still catches the light.
        float distant = level * smoothstep( 0.035, 0.11, pixel ) * ( 1.0 - smoothstep( 0.55, 1.2, pixel ) );
        vec2 wide_ = abs( at );
        float rimmed = distant * clamp( 1.0 - ( 0.43 - max( wide_.x, wide_.y ) ) / max( 0.07, 1.1 * pixel ), 0.0, 1.0 ),
          one = random( vec2( vState.y, 7.0 ) ) - 0.5,
          fine = level * ( 1.0 - smoothstep( 0.004, 0.012, pixel ) ) * brushed( at + 3.0 * vState.y );
        float r = length( at ), heat = vState.x, flash = vState.z,
          ring = band( r - 0.195, 0.03, pixel ),
          hub = band( r, 0.05, pixel ),
          groove = max( band( r - 0.236, 0.011, pixel ), band( r - 0.158, 0.007, pixel ) );
        vec2 q = abs( at ) - 0.33;
        float edge = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - 0.045,
          seam = band( edge, 0.0065, pixel ),
          pins = band( length( abs( at ) - 0.305 ), 0.02, pixel );
        if ( numbered > 0.5 ) {
          // The number replaces the coupling. Every one has its own field in the picture.
          vec2 field = vec2( mod( vState.y, 64.0 ), floor( vState.y / 64.0 ) ),
            p = at / vec2( 0.74, 0.37 ) + 0.5;
          ring = vState.y >= 0.0 && vState.y < 2048.0
            && all( greaterThan( p, vec2( 0.0 ) ) ) && all( lessThan( p, vec2( 1.0 ) ) )
            ? texture2D( serials, ( field + vec2( p.x, 1.0 - p.y ) ) / vec2( 64.0, 32.0 ) ).a : 0.0;
          hub = groove = 0.0;
        }
        ring = max( ring, hub ) * clear;
        groove = max( max( groove, 0.7 * seam ), pins ) * clear;
        diffuseColor.rgb *= ( 1.0 + mark * ring ) * ( 1.0 - 0.55 * groove ) * ( 1.0 + 0.09 * fine )
          * ( 1.0 + 0.5 * mark * rimmed + 0.12 * distant * one );
        // The coupling and the edges light up first, then the heat covers the graphite.
        float lit = smoothstep( 0.0, 0.5, heat ), hot = smoothstep( 0.3, 1.0, heat );
        vec3 fire = ember( heat );
        diffuseColor.rgb = mix( diffuseColor.rgb, fire * ( 0.72 + 0.28 * ring ), 0.94 * hot );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor + 0.2 * fine + 0.14 * one, 0.34, max( ring, 0.75 * rimmed ) );`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix( metalnessFactor, 0.55, max( ring, 0.5 * rimmed ) ) * ( 1.0 - hot );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if ( rimmed > 0.0 ) {
          vec2 lean = wide_.x > wide_.y ? vec2( sign( at.x ), 0.0 ) : vec2( 0.0, sign( at.y ) );
          lean *= 0.85 * rimmed;
          vec3 tilt = side.x > 0.9 ? vec3( 0.0, lean.y, -lean.x * sign( vOut.x ) )
            : side.y > 0.9 ? vec3( lean.x, 0.0, -lean.y * sign( vOut.y ) )
            : vec3( lean.x * sign( vOut.z ), lean.y, 0.0 );
          normal = normalize( normal + ( viewMatrix * vec4( vTurn * tilt, 0.0 ) ).xyz );
        }
        if ( clear > 0.0 && numbered < 0.5 ) {
          // The rims of the coupling catch the light.
          float rim = band( r - 0.226, 0.012, pixel ) - band( r - 0.166, 0.01, pixel )
            + band( r - 0.05, 0.014, pixel );
          vec2 away = at / max( r, 1e-4 ) * rim * 0.55 * clear;
          vec3 tilt = side.x > 0.9 ? vec3( 0.0, away.y, -away.x * sign( vOut.x ) )
            : side.y > 0.9 ? vec3( away.x, 0.0, -away.y * sign( vOut.y ) )
            : vec3( away.x * sign( vOut.z ), away.y, 0.0 );
          normal = normalize( normal + ( viewMatrix * vec4( vTurn * tilt, 0.0 ) ).xyz );
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 outward = vTurn * normalize( vOut );
        vec2 close = texture( air, ( vSpot + outward * 0.5 - airLow ) / airSize ).rg,
          wide = texture( air, ( vSpot + outward * 1.45 - airLow ) / airSize ).rg;
        // Every cell around the one before this face is a wall, one unit high. The closer a point is to it, the
        // less light reaches the point: half of it is gone in the corner. All of this happens in the world, because
        // a cube can be small or turned.
        vec3 facing = side.x > side.y && side.x > side.z ? vec3( sign( vOut.x ), 0.0, 0.0 )
          : side.y > side.z ? vec3( 0.0, sign( vOut.y ), 0.0 ) : vec3( 0.0, 0.0, sign( vOut.z ) );
        vec3 along = vTurn * abs( facing.zxy ), across = vTurn * abs( facing.yzx ),
          front = vHome + vTurn * facing, off = vSpot - vHome;
        vec2 spot = vec2( dot( off, along ), dot( off, across ) );
        vec4 wall = vec4( full( front + along ), full( front - along ), full( front + across ), full( front - across ) ),
          gap = max( vec4( 0.5 - spot.x, 0.5 + spot.x, 0.5 - spot.y, 0.5 + spot.y ), 0.0 );
        // The floor is a bright wall.
        if ( front.y < 1.0 )
          wall = max( wall, 0.45 * vec4( -along.y, along.y, -across.y, across.y ) );
        float corner = dot( wall, 0.5 * ( 1.0 - gap / sqrt( gap * gap + 1.0 ) ) + 0.2 * exp( -16.0 * gap ) ),
          open = ( 1.0 - 0.95 * full( front ) ) * ( 1.0 - 0.3 * wide.r ) * ( 1.0 - min( 0.88, corner ) );
        // A rounded edge looks between two faces, so it asks the air right before it.
        open = max( mix( 1.0 - 0.95 * close.r - 0.3 * wide.r, open, level ), 0.08 );
        totalEmissiveRadiance += power * fire
          * ( hot * ( 0.3 + 0.25 * ring ) + lit * ( 0.55 * ring + 0.3 * ( 1.0 - level ) ) );
        // The couplings flash when they let go and when they close.
        totalEmissiveRadiance += power * flash * vec3( 1.0, 0.62, 0.22 )
          * ( 1.5 * ring + 0.35 * rimmed + 0.5 * ( 1.0 - level ) );
        // Light from glowing neighbors.
        totalEmissiveRadiance += spill * ( 1.0 - hot ) * ( 0.06 + diffuseColor.rgb )
          * vec3( 1.0, 0.24, 0.03 ) * ( 1.6 * close.g + 0.7 * wide.g );`,
      )
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= open;
        reflectedLight.directDiffuse *= mix( 1.0, open, 0.4 );
        reflectedLight.indirectSpecular *= open * open;
        reflectedLight.directSpecular *= 0.4 + 0.6 * open;`,
      );
  };
  return { material, uniforms };
}

/**
 * The floor: a fine grid between the cells, soft contact shade and pools of light.
 * @param {ReturnType<typeof createAir>} air
 */
export function floorMaterial(air) {
  const material = new T.MeshLambertMaterial({ toneMapped: false }),
    uniforms = {
      ...air.uniforms,
      lineColor: { value: new T.Color() },
      shade: { value: 0.5 },
      /** Middle of the floor, and the radius at which the grid has faded. */
      hall: { value: V(0, 0, 10) },
    };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying float vUp;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPlace = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\nvUp = normal.y;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlace;
        varying float vUp;
        uniform vec3 lineColor;
        uniform vec3 airLow;
        uniform vec3 airSize;
        uniform vec3 hall;
        uniform float shade;
        uniform float spill;
        uniform sampler2D ground;
        float grid( vec2 p ) {
          vec2 w = fwidth( p );
          vec2 l = clamp( 1.0 - abs( fract( p ) - 0.5 ) / max( w, vec2( 1e-6 ) ), 0.0, 1.0 );
          return max( l.x, l.y ) * ( 1.0 - smoothstep( 0.12, 0.45, max( w.x, w.y ) ) );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 spot = vec2( 0.0 );
        if ( vUp > 0.99 ) {
          float far = smoothstep( 0.55, 1.0, length( vPlace.xz - hall.xy ) / hall.z );
          diffuseColor.rgb = mix( diffuseColor.rgb, lineColor, grid( vPlace.xz ) * ( 1.0 - 0.85 * far ) );
          spot = texture2D( ground, ( vPlace.xz - airLow.xz ) / airSize.xz ).rg;
          diffuseColor.rgb *= 1.0 - shade * spot.r;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += spill * spot.g * ( 0.05 + 0.5 * diffuseColor.rgb ) * vec3( 1.0, 0.27, 0.035 );`,
      );
  };
  return { material, uniforms };
}

/* Light and lines without a surface */
/** One flat piece, drawn once for every entry of the attributes. */
const pieces = (attributes) => {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3),
    );
    geometry.setIndex(new T.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
    for (const [name, [data, size]] of Object.entries(attributes))
      geometry.setAttribute(name, new T.InstancedBufferAttribute(data, size));
    geometry.instanceCount = 0;
    return geometry;
  },
  /** Colors arrive multiplied by their opacity. Cover 0 only adds light, 1 also hides what is behind. */
  overlay = (options) =>
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      ...options,
    }),
  screen = `
  vec3 onScreen( vec3 c ) {
    return mix( 1.055 * pow( c, vec3( 0.41666 ) ) - 0.055, c * 12.92, step( c, vec3( 0.0031308 ) ) );
  }`;

/** Colors for the load on a module, from none to the most, in the light and the dark theme. The style sheet has them too. */
const LOAD = [
  [0xf8ecd2, 0xf5b45f, 0xdc4f2a, 0x6f0f1f],
  [0x43363c, 0xa23b30, 0xf0913f, 0xffe9a8],
].map((list) => list.map((hex) => new T.Color(hex)));
/**
 * The color of a load. A quarter of the most is already in the middle, so that small loads can be told apart too.
 * @param {any} out a color
 * @param {number} share of the largest load, from 0 to 1
 */
export function loadColor(out, share, dark) {
  const list = LOAD[+dark],
    at = 3 * Math.sqrt(Math.max(0, Math.min(1, share))),
    i = Math.min(2, Math.floor(at));
  return out.copy(list[i]).lerp(list[i + 1], at - i);
}

/**
 * Lines in screen space.
 * @param {{ hidden?: boolean, width?: number, cut?: { value: any } }} options cut leaves out what lies beyond a plane
 */
export function buildLines({ hidden = false, width = 1.2, cut = { value: [0, 0, 0, 1] } } = {}) {
  let room = 0,
    from,
    to;
  const uniforms = {
      color: { value: new T.Color() },
      opacity: { value: 1 },
      width: { value: width },
      view: { value: new T.Vector2(1, 1) },
      cut,
    },
    mesh = new T.Mesh(
      new T.InstancedBufferGeometry(),
      overlay({
        uniforms,
        ...(hidden ? { depthFunc: T.GreaterDepth } : {}),
        vertexShader: `
          attribute vec3 from;
          attribute vec3 to;
          uniform float width;
          uniform vec2 view;
          uniform vec4 cut;
          varying float vBeyond;
          void main() {
            vBeyond = dot( position.x < 0.5 ? from : to, cut.xyz ) - cut.w;
            vec4 a = projectionMatrix * modelViewMatrix * vec4( from, 1.0 ),
              b = projectionMatrix * modelViewMatrix * vec4( to, 1.0 ),
              p = position.x < 0.5 ? a : b;
            vec2 d = ( b.xy / b.w - a.xy / a.w ) * view;
            d = length( d ) > 1e-6 ? normalize( d ) : vec2( 1.0, 0.0 );
            p.xy += ( vec2( -d.y, d.x ) * position.y + d * ( 2.0 * position.x - 1.0 ) ) * width / view * p.w;
            p.z -= 0.00025 * p.w;
            gl_Position = p;
          }`,
        fragmentShader: `
          uniform vec3 color;
          uniform float opacity;
          varying float vBeyond;
          ${screen}
          void main() {
            if ( vBeyond > 0.001 ) discard;
            gl_FragColor = vec4( onScreen( color ) * opacity, opacity );
          }`,
      }),
    );
  mesh.frustumCulled = false;
  mesh.renderOrder = hidden ? 2 : 3;
  /** @param {number[][]} list start and end of every line in scene axes, six numbers */
  function set(list) {
    if (list.length > room) {
      room = Math.max(64, list.length);
      from = new Float32Array(3 * room);
      to = new Float32Array(3 * room);
      mesh.geometry.dispose();
      mesh.geometry = pieces({ from: [from, 3], to: [to, 3] });
    }
    list.forEach((l, i) => {
      from.set(l.slice(0, 3), 3 * i);
      to.set(l.slice(3, 6), 3 * i);
    });
    const { attributes } = mesh.geometry;
    if (list.length) attributes.from.needsUpdate = attributes.to.needsUpdate = true;
    /** @type {any} */ (mesh.geometry).instanceCount = list.length;
    mesh.visible = list.length > 0;
  }
  set([]);
  return { mesh, uniforms, set };
}

/**
 * Soft round lights that always face the viewer. They are drawn after the floor and before the
 * modules, so they fill the air around the swarm and never cut into it.
 */
export function buildHalos(most) {
  const at = new Float32Array(4 * most),
    uniforms = { strength: { value: 0.5 }, cover: { value: 1 }, size: { value: 2.1 } },
    mesh = new T.Mesh(
      pieces({ at: [at, 4] }),
      overlay({
        uniforms,
        transparent: false,
        depthTest: false,
        vertexShader: `
          attribute vec4 at;
          uniform float size;
          varying vec2 vPlace;
          varying float vHeat;
          void main() {
            vPlace = vec2( 2.0 * position.x - 1.0, position.y );
            vHeat = at.w;
            vec4 p = modelViewMatrix * vec4( at.xyz, 1.0 );
            p.xy += vPlace * size;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: `
          uniform float strength;
          uniform float cover;
          varying vec2 vPlace;
          varying float vHeat;
          ${screen}
          ${ember}
          void main() {
            float d = dot( vPlace, vPlace );
            if ( d > 1.0 ) discard;
            float a = strength * vHeat * pow( 1.0 - d, 3.0 );
            gl_FragColor = vec4( onScreen( ember( vHeat ) ) * a, a * cover );
          }`,
      }),
    );
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return { mesh, uniforms, at };
}

/** Fading light along the last part of a path. */
export function buildTrails(most) {
  const from = new Float32Array(4 * most),
    to = new Float32Array(4 * most),
    heat = new Float32Array(most),
    uniforms = { strength: { value: 0.5 }, width: { value: 0.42 } },
    mesh = new T.Mesh(
      pieces({ from: [from, 4], to: [to, 4], heat: [heat, 1] }),
      overlay({
        uniforms,
        vertexShader: `
          attribute vec4 from;
          attribute vec4 to;
          attribute float heat;
          uniform float width;
          varying float vAge;
          varying float vAcross;
          varying float vHeat;
          void main() {
            vec4 a = modelViewMatrix * vec4( from.xyz, 1.0 ), b = modelViewMatrix * vec4( to.xyz, 1.0 );
            bool deep = projectionMatrix[ 2 ][ 3 ] < 0.0;
            vec2 d = deep ? b.xy / -b.z - a.xy / -a.z : b.xy - a.xy;
            d = length( d ) > 1e-5 ? normalize( d ) : vec2( 1.0, 0.0 );
            vAge = mix( from.w, to.w, position.x );
            vAcross = position.y;
            // Nobody sees a flat ribbon from its end.
            vec3 line = normalize( b.xyz - a.xyz + 1e-6 ), eye = deep ? normalize( a.xyz + b.xyz ) : vec3( 0.0, 0.0, 1.0 );
            vHeat = heat * smoothstep( 0.2, 0.75, length( cross( line, eye ) ) );
            // The tail gets thinner with age.
            float w = width * ( 1.0 - 0.6 * vAge );
            vec4 p = mix( a, b, position.x );
            p.xy += vec2( -d.y, d.x ) * position.y * w;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: `
          uniform float strength;
          varying float vAge;
          varying float vAcross;
          varying float vHeat;
          ${screen}
          ${ember}
          void main() {
            float c = 1.0 - vAcross * vAcross, f = 1.0 - clamp( vAge, 0.0, 1.0 ),
              a = strength * vHeat * c * c * pow( f, 1.35 );
            gl_FragColor = vec4( onScreen( ember( 0.35 + 0.65 * f ) ) * a, a );
          }`,
      }),
    );
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return { mesh, uniforms, from, to, heat, most };
}

/** Soft dark area under the floor plate, a rectangle with round corners. */
export function buildShade() {
  const uniforms = {
      /** Half of the width and depth, and the radius of the corners. */
      box: { value: V(1, 1, 1) },
      blur: { value: 1 },
      strength: { value: 0.3 },
    },
    mesh = new T.Mesh(
      new T.PlaneGeometry(2, 2).rotateX(-half),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms,
        vertexShader: `
          uniform vec3 box;
          uniform float blur;
          varying vec2 vAt;
          void main() {
            vAt = position.xz * ( box.xy + blur );
            gl_Position = projectionMatrix * modelViewMatrix * vec4( vAt.x, 0.0, vAt.y, 1.0 );
          }`,
        fragmentShader: `
          uniform vec3 box;
          uniform float blur;
          uniform float strength;
          varying vec2 vAt;
          void main() {
            vec2 q = abs( vAt ) - box.xy + box.z;
            float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - box.z;
            gl_FragColor = vec4( 0.03, 0.04, 0.06, strength * pow( smoothstep( blur, -blur, d ), 1.6 ) );
          }`,
      }),
    );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}

/** A picture with the numbers 0 to 2047, 64 in a row. */
export function buildSerials(font) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  canvas.width = 4096;
  canvas.height = 1024;
  ctx.font = '600 24px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 2048; i++) ctx.fillText(String(i), 64 * (i % 64) + 32, 32 * (i >> 6) + 17);
  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}
