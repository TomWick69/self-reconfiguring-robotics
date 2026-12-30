/* A line to a worker that keeps its state. Questions are answered one after the other. If the browser
 * blocks workers, the same code runs on the page. */

/** @param {() => (job: any) => any} serve makes something that answers, for use on the page */
export function createLink(serve) {
  /** @type {Worker | null} */
  let worker = null,
    /** @type {((job: any) => any) | null} */
    local = null,
    url = '',
    busy = 0;
  /** @type {{ job: any, done: (answer: any) => void, failed: (error: Error) => void }[]} */
  const waiting = [];
  const settle = ({ result, error }) => {
    const next = waiting.shift();
    if (!next) return;
    busy--;
    if (error) next.failed(Error(error));
    else next.done(result);
  };
  function answer(job) {
    try {
      settle({ result: job.brief ? null : local(job), error: null });
    } catch (error) {
      settle({ result: null, error: error.message });
    }
  }
  /** Without a worker everything that waits is asked again here. */
  function fallback() {
    if (local) return;
    worker?.terminate();
    worker = null;
    local = serve();
    for (const { job } of [...waiting]) setTimeout(() => answer(job), 0);
  }
  try {
    url = URL.createObjectURL(
      new Blob(
        [
          document.getElementById('workerSource').textContent,
          document.getElementById('workerHandler').textContent,
        ],
        { type: 'text/javascript' },
      ),
    );
    worker = new Worker(url);
    worker.onmessage = ({ data }) => settle(data);
    worker.onerror = (event) => {
      event.preventDefault();
      fallback();
    };
  } catch {
    fallback();
  }
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return;
    worker?.terminate();
    if (url) URL.revokeObjectURL(url);
  });
  return {
    /** @returns {Promise<any>} */
    ask: (job) =>
      new Promise((done, failed) => {
        waiting.push({ job, done, failed });
        busy++;
        if (worker) worker.postMessage(job);
        else setTimeout(() => answer(job), 0);
      }),
    /** Something that makes later answers faster. Nobody waits for it, so the page itself never does it. */
    prepare(job) {
      if (worker) void this.ask({ ...job, brief: true });
    },
    get busy() {
      return busy > 0;
    },
  };
}
