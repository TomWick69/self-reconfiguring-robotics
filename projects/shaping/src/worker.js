/** @type {typeof import('./kernel.mjs')} */
const { compute } = ShapeKernel;
self.onmessage = ({ data }) => {
  try {
    const result = compute(data, (expanded, label) => self.postMessage({ expanded, label }));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
