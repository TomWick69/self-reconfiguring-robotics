/* Run many independent jobs on a few worker threads and keep their order. */
'use strict';
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { Worker, isMainThread, parentPort } = require('node:worker_threads');
/** Call this at the top of a study file. It serves jobs there when the file runs as a worker. */
function serve(work) {
  if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(work(job)));
  return isMainThread;
}
/**
 * @param {string} file study file whose workers call serve()
 * @param {any[]} jobs
 * @param {(done: number) => void} [tick]
 * @returns {Promise<any[]>}
 */
function spread(file, jobs, tick = () => {}) {
  const results = Array(jobs.length),
    // Long jobs first keeps the threads busy until the end.
    order = jobs.map((job, i) => [job.cost ?? 1, i]).sort((a, b) => b[0] - a[0]);
  let done = 0;
  return new Promise((finish, fail) => {
    if (!jobs.length) return finish(results);
    const crew = Array.from(
      { length: Math.min(jobs.length, os.availableParallelism()) },
      () => new Worker(file),
    );
    for (const worker of crew) {
      let current;
      const next = () => {
        const item = order.shift();
        if (!item) return;
        current = item[1];
        worker.postMessage(jobs[current]);
      };
      worker.on('error', (error) => {
        crew.forEach((w) => w.terminate());
        fail(error);
      });
      worker.on('message', (value) => {
        results[current] = value;
        tick(++done);
        if (done === jobs.length) {
          crew.forEach((w) => w.terminate());
          finish(results);
        } else next();
      });
      next();
    }
  });
}
/** Plain comma separated text. Numbers get at most six significant digits. */
function csv(rows) {
  if (rows.some((r) => Object.values(r).some(Number.isNaN)))
    throw Error('A result is not a number');
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))],
    cell = (v) =>
      v === undefined || v === null
        ? ''
        : typeof v === 'number'
          ? Number.isInteger(v)
            ? String(v)
            : Number.isFinite(v)
              ? String(Number(v.toPrecision(6)))
              : v > 0
                ? 'inf'
                : '-inf'
          : /[",\n]/.test(String(v))
            ? '"' + String(v).replaceAll('"', '""') + '"'
            : String(v);
  return (
    [columns.join(), ...rows.map((r) => columns.map((c) => cell(r[c])).join())].join('\n') + '\n'
  );
}
/**
 * A file and everything that it loads, as paths from the root of a project.
 * @param {string} root
 * @param {string} file
 * @param {Set<string>} [all]
 */
function needs(root, file, all = new Set()) {
  if (all.has(file)) return all;
  all.add(file);
  if (file.endsWith('.js'))
    for (const [, name] of fs
      .readFileSync(path.join(root, file), 'utf8')
      .matchAll(/require(?:\.resolve)?\('(\.[^']+)'\)/g))
      needs(
        root,
        path
          .relative(root, require.resolve(path.resolve(root, path.dirname(file), name)))
          .split(path.sep)
          .join('/'),
        all,
      );
  return all;
}
module.exports = { serve, spread, csv, needs };
