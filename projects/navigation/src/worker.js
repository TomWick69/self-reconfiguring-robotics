/** @type {typeof import('./planning.js')} */
const { compute } = MorphKernel;
self.onmessage = ({ data }) => {
  try {
    const result = compute(data, (expanded, label) => self.postMessage({ expanded, label }));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
