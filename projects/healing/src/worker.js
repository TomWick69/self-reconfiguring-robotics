/** @type {typeof import('./kernel.mjs')} */
const { serve, buffers } = SwarmKernel;
const answer = serve();
self.onmessage = ({ data }) => {
  try {
    const result = answer(data);
    self.postMessage({ result }, { transfer: result?.frame ? buffers(result) : [] });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
