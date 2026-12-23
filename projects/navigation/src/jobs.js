// Keep the worker warm between requests. Terminating a busy worker also
// interrupts compilation and any synchronous search inside its current job.
export function solver(compute) {
  let worker,
    url,
    blocked = false,
    active = false,
    generation = 0;
  function dispose() {
    worker?.terminate();
    worker = null;
  }
  function release() {
    cancel();
    dispose();
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  function cancel() {
    generation++;
    if (active) dispose();
    active = false;
  }
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) release();
  });
  function start(job, complete, failed, progress) {
    cancel();
    const ticket = generation;
    active = true;
    function receive(data) {
      if (generation !== ticket || !active) return;
      if (data.expanded !== undefined) return progress(data.expanded, data.label);
      active = false;
      if (data.error) failed(data.error);
      else complete(data.result);
    }
    function fallback() {
      if (generation !== ticket || !active) return;
      dispose();
      blocked = true;
      progress(0, 'Local search · worker unavailable');
      setTimeout(() => {
        if (generation !== ticket || !active) return;
        let result;
        try {
          result = compute(job, () => {});
        } catch (error) {
          receive({ error: error.message });
          return;
        }
        receive({ result });
      }, 0);
    }
    if (blocked) return fallback();
    try {
      url ??= URL.createObjectURL(
        new Blob(
          [
            document.getElementById('workerSource').textContent,
            document.getElementById('workerHandler').textContent,
          ],
          { type: 'text/javascript' },
        ),
      );
      worker ??= new Worker(url);
      worker.onmessage = (event) => receive(event.data);
      worker.onerror = (event) => {
        event.preventDefault();
        fallback();
      };
      worker.postMessage(job);
    } catch {
      fallback();
    }
  }
  return {
    start,
    cancel,
    get busy() {
      return active;
    },
  };
}
