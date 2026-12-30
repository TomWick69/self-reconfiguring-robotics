/* Work in the background. A worker stays warm between two jobs, because it remembers what it has found out.
 * If a newer job comes, it is terminated, which also interrupts any search inside its current job. Only a brief
 * job is left alone: that is faster than to start a new worker. The newest job waits until it is done. */
export function solver(compute) {
  let worker,
    url,
    blocked = false,
    /** What the page waits for: a job and what to do with its answers. */
    wanted = null,
    /** What the worker has in hand. The page may have lost interest in it. */
    current = null;
  function dispose() {
    worker?.terminate();
    worker = current = null;
  }
  function cancel() {
    wanted = null;
    if (current && !current.job.brief) dispose();
  }
  function release() {
    cancel();
    dispose();
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) release();
  });
  function finish({ result, error }) {
    const task = wanted;
    wanted = null;
    if (error) task.failed(error);
    else task.complete(result);
  }
  function receive(data) {
    const task = current;
    if (data.expanded !== undefined) {
      if (task && task === wanted) task.progress(data.expanded, data.label);
      return;
    }
    current = null;
    if (!wanted) return;
    if (task === wanted) finish(data);
    else send(wanted);
  }
  function send(task) {
    current = task;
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
      if (!worker) {
        worker = new Worker(url);
        worker.onmessage = (event) => receive(event.data);
        worker.onerror = (event) => {
          event.preventDefault();
          fallback();
        };
      }
      worker.postMessage(task.job);
    } catch {
      fallback();
    }
  }
  /** Some browsers block workers. Then the same code runs on the page. */
  function fallback() {
    dispose();
    blocked = true;
    const task = wanted;
    if (!task) return;
    task.progress(0, 'Local search · worker unavailable');
    setTimeout(() => {
      if (task !== wanted) return;
      const answer = { result: null, error: null };
      try {
        answer.result = compute(task.job, () => {});
      } catch (error) {
        answer.error = error.message;
      }
      finish(answer);
    }, 0);
  }
  return {
    start(job, complete, failed, progress) {
      cancel();
      wanted = { job, complete, failed, progress };
      if (blocked) fallback();
      else if (!current) send(wanted);
    },
    cancel,
    /** Something for an idle worker that makes later jobs faster. Nobody waits for it. */
    prepare(job) {
      if (!blocked && !current) send({ job: { ...job, brief: true } });
    },
    get busy() {
      return wanted !== null;
    },
  };
}
