/* Videos of the scene. Every picture is drawn, encoded and given its own time, so a clip is smooth even if the
 * computer needs longer for a picture than it lasts. A small WebM file is written around them by hand. Browsers
 * that cannot encode single pictures record the canvas while it plays. */

/** Pictures in a second, and the bits that one pixel gets in a picture. */
export const RATE = 30;
const BITS = 0.14,
  /** A new cluster begins at least every so many milliseconds. */
  CLUSTER = 5000,
  /** The longest side and the most pixels of a video. */
  LONGEST = 1920,
  PIXELS = 1920 * 1080;

/* The file. An element is a number for its kind, its length and its content. */
const bytes = (number) => {
    const out = [];
    for (let x = number; x > 0; x = Math.floor(x / 256)) out.unshift(x % 256);
    return out.length ? out : [0];
  },
  /** The same in five bytes. */
  fixed = (number) =>
    Array.from({ length: 5 }, (_, i) => Math.floor(number / 256 ** (4 - i)) % 256),
  text = (string) => [...new TextEncoder().encode(string)],
  float = (x) => {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, x);
    return [...new Uint8Array(view.buffer)];
  };
/** The length of an element, in eight bytes. */
const length = (n) => [
  1,
  ...Array.from({ length: 7 }, (_, i) => Math.floor(n / 256 ** (6 - i)) % 256),
];
/** @param {number} id @param {(Uint8Array | number[])[]} content */
function element(id, ...content) {
  const size = content.reduce((sum, part) => sum + part.length, 0),
    head = [...bytes(id), ...length(size)],
    out = new Uint8Array(head.length + size);
  let at = head.length;
  out.set(head);
  for (const part of content) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
/**
 * A WebM file with one track of pictures.
 * @param {{ width: number, height: number, codec: string, seconds: number,
 *   frames: { time: number, key: boolean, data: Uint8Array }[] }} clip times in milliseconds
 */
export function webm({ width, height, codec, seconds, frames }) {
  const clusters = [];
  for (const frame of frames) {
    let last = clusters.at(-1);
    if (!last || (frame.key && frame.time - last.time >= CLUSTER) || frame.time - last.time > 30000)
      clusters.push((last = { time: Math.round(frame.time), blocks: [] }));
    const late = Math.round(frame.time) - last.time;
    // Track 1, the time within the cluster, and whether the picture stands for itself
    last.blocks.push(
      element(0xa3, [0x81, (late >> 8) & 255, late & 255, frame.key ? 0x80 : 0], frame.data),
    );
  }
  const info = element(
      0x1549a966,
      element(0x2ad7b1, bytes(1000000)),
      element(0x4489, float(seconds * 1000)),
      element(0x4d80, text('Shaper')),
      element(0x5741, text('Shaper')),
    ),
    tracks = element(
      0x1654ae6b,
      element(
        0xae,
        element(0xd7, [1]),
        element(0x73c5, [1]),
        element(0x83, [1]),
        element(0x86, text(codec)),
        element(0x23e383, bytes(Math.round(1e9 / RATE))),
        element(0xe0, element(0xb0, bytes(width)), element(0xba, bytes(height))),
      ),
    ),
    parts = clusters.map(({ time, blocks }) =>
      element(0x1f43b675, element(0xe7, bytes(time)), ...blocks),
    );
  /** Players find a moment faster if they know where the clusters begin. All entries have the same length. */
  const cues = (first) =>
    element(
      0x1c53bb6b,
      ...clusters.map(({ time }, i) =>
        element(
          0xbb,
          element(0xb3, fixed(time)),
          element(
            0xb7,
            element(0xf7, [1]),
            element(0xf1, fixed(parts.slice(0, i).reduce((sum, part) => sum + part.length, first))),
          ),
        ),
      ),
    );
  return new Blob(
    [
      element(
        0x1a45dfa3,
        element(0x4286, [1]),
        element(0x42f7, [1]),
        element(0x42f2, [4]),
        element(0x42f3, [8]),
        element(0x4282, text('webm')),
        element(0x4287, [4]),
        element(0x4285, [2]),
      ),
      element(
        0x18538067,
        info,
        tracks,
        cues(info.length + tracks.length + cues(0).length),
        ...parts,
      ),
    ],
    { type: 'video/webm' },
  );
}

/** The size of a video that looks like the canvas. Both sides are even. */
export function sizeOf(width, height) {
  const k = Math.min(
      LONGEST / Math.max(width, height),
      Math.sqrt(PIXELS / (width * height)),
      Math.max(2, 1280 / Math.max(width, height)),
    ),
    even = (x) => Math.max(2, 2 * Math.round((k * x) / 2));
  return { width: even(width), height: even(height), scale: k };
}
const breath = () => new Promise((done) => setTimeout(done, 0));

/** What this browser can encode one picture at a time, the best first. */
async function choose(width, height) {
  if (!('VideoEncoder' in window)) return null;
  const config = {
    width,
    height,
    framerate: RATE,
    bitrate: Math.round(BITS * width * height * RATE),
  };
  for (const [codec, name] of [
    ['vp09.00.41.08', 'V_VP9'],
    ['vp8', 'V_VP8'],
  ])
    try {
      const { supported } = await VideoEncoder.isConfigSupported({ codec, ...config });
      if (supported) return { config: { codec, ...config }, name };
    } catch {}
  return null;
}

/**
 * Make a video of something that can be drawn for any moment.
 * @param {{ width: number, height: number, seconds: number,
 *   draw: (paper: CanvasRenderingContext2D, second: number) => void | Promise<void>,
 *   report: (share: number) => void, stopped: () => boolean }} options draw is called for one picture after the other
 * @returns {Promise<Blob | null>} null if it was stopped
 */
export async function record({ width, height, seconds, draw, report, stopped }) {
  const paper = document.createElement('canvas'),
    ctx = paper.getContext('2d', { alpha: false }),
    count = Math.max(1, Math.round(seconds * RATE)),
    chosen = await choose(width, height);
  paper.width = width;
  paper.height = height;
  if (!chosen) return play({ paper, ctx, count, draw, report, stopped });
  const frames = [];
  let trouble = null;
  const encoder = new VideoEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ time: chunk.timestamp / 1000, key: chunk.type === 'key', data });
    },
    error: (error) => (trouble = error),
  });
  encoder.configure(chosen.config);
  try {
    for (let i = 0; i < count; i++) {
      if (stopped()) return null;
      if (trouble) throw trouble;
      await draw(ctx, i / RATE);
      const picture = new VideoFrame(paper, {
        timestamp: Math.round((i * 1e6) / RATE),
        duration: Math.round(1e6 / RATE),
      });
      try {
        encoder.encode(picture, { keyFrame: i % (2 * RATE) === 0 });
      } finally {
        picture.close();
      }
      report(i / count);
      // The page stays alive, and the encoder keeps up.
      do await breath();
      while (encoder.encodeQueueSize > 3);
    }
    await encoder.flush();
    if (trouble) throw trouble;
    return webm({ width, height, codec: chosen.name, seconds: count / RATE, frames });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
/** The way for all other browsers: play it, and let the browser record what is on the paper. */
async function play({ paper, ctx, count, draw, report, stopped }) {
  if (!('MediaRecorder' in window) || !paper.captureStream)
    throw Error('This browser cannot make videos.');
  const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
  if (!type) throw Error('This browser cannot make videos.');
  const stream = paper.captureStream(RATE);
  let trouble = null;
  try {
    const recorder = new MediaRecorder(stream, {
        mimeType: type,
        videoBitsPerSecond: BITS * paper.width * paper.height * RATE,
      }),
      parts = [],
      done = new Promise((ready) => (recorder.onstop = ready));
    recorder.ondataavailable = ({ data }) => parts.push(data);
    recorder.onerror = (event) => {
      trouble = /** @type {any} */ (event).error ?? Error('The browser stopped recording.');
    };
    try {
      await draw(ctx, 0);
      recorder.start();
      const begin = performance.now(),
        end = (count - 1) / RATE;
      // Every picture shows the moment at which it is drawn. A slow browser shows fewer of them, but the whole time.
      for (let second = 0; second < end && !stopped() && !trouble; ) {
        await new Promise((next) => requestAnimationFrame(next));
        second = Math.min(end, (performance.now() - begin) / 1000);
        await draw(ctx, second);
        report(second / end);
      }
      // The last picture needs some time to get into the film.
      await new Promise((next) => setTimeout(next, 2000 / RATE));
    } finally {
      if (recorder.state !== 'inactive') {
        recorder.stop();
        await done;
      }
    }
    if (trouble) throw trouble;
    return stopped() ? null : new Blob(parts, { type: type.split(';')[0] });
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}
