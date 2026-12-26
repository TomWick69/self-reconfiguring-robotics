// Local renderer bundle and the kernel, both loaded before the page code.
declare const ShapeKernel: typeof import('./kernel.mjs');
declare const Kit: typeof import('./vendor/entry.mjs');

// The element behind each id in the page templates and dialogs.
interface Elements {
  button:
    | 'addChain' | 'adopt' | 'axes' | 'back' | 'cancel' | 'clear' | 'close' | 'closePanel' | 'compare'
    | 'dismiss' | 'done' | 'expand' | 'fit' | 'go' | 'guide' | 'lapse' | 'leave' | 'load' | 'minus' | 'mirror'
    | 'next' | 'panelToggle' | 'photo' | 'record' | 'play' | 'playChain' | 'plus' | 'plusChain' | 'projection'
    | 'redo' | 'reset' | 'restore' | 'save' | 'saveModel' | 'saveMotion' | 'theme' | 'undo' | 'ways';
  input:
    | 'count' | 'cutAt' | 'file' | 'ghost' | 'layer' | 'lighting' | 'numbered' | 'spin' | 'match' | 'support' | 'timeline'
    | 'trails' | 'wish';
  select: 'colors' | 'origin' | 'speed' | 'startPick' | 'target' | 'targetPick' | 'view';
  canvas: 'grid';
  dialog: 'modal';
  form: 'ask';
  output: 'countValue' | 'layerValue';
  tbody: 'rows';
}
type Control<K extends string> = string extends K
  ? any
  : { [T in keyof Elements]: K extends Elements[T] ? HTMLElementTagNameMap[T] : never }[keyof Elements] extends infer E
    ? [E] extends [never]
      ? HTMLElement
      : E
    : never;
