// Local renderer bundle and the kernel, both loaded before the page code.
declare const SwarmKernel: typeof import('./kernel.mjs');
declare const Kit: typeof import('../../shaping/src/vendor/entry.mjs');

// The element behind each id in the page templates and dialogs.
interface Elements {
  button:
    | 'axes' | 'back' | 'cancel' | 'close' | 'closePanel' | 'dismiss' | 'expand' | 'fit' | 'go' | 'guide'
    | 'lapse' | 'minus' | 'next' | 'panelToggle' | 'photo' | 'play' | 'plus' | 'projection' | 'record' | 'reset'
    | 'restore' | 'theme' | 'ways' | 'doSmash' | 'doCut' | 'doFeed' | 'finish' | 'other' | 'live';
  input:
    | 'count' | 'cutAt' | 'ghost' | 'lighting' | 'loss' | 'numbered' | 'reach' | 'spin' | 'storm' | 'talk'
    | 'timeline' | 'trails' | 'wish';
  select: 'colors' | 'speed' | 'startPick' | 'target' | 'view';
  canvas: 'grid';
  dialog: 'modal';
  form: 'ask';
  output: 'countValue' | 'lossValue' | 'reachValue' | 'talkValue';
  ol: 'story';
}
type Control<K extends string> = string extends K
  ? any
  : { [T in keyof Elements]: K extends Elements[T] ? HTMLElementTagNameMap[T] : never }[keyof Elements] extends infer E
    ? [E] extends [never]
      ? HTMLElement
      : E
    : never;
