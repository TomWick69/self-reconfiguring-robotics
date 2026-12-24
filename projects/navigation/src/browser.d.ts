// Local renderer bundle and study data injected at build time.
declare const MorphKernel: typeof import('./planning.js');
declare const Kit: typeof import('./vendor/entry.mjs');
declare const __BENCHMARK__: Array<{
  kind: string;
  seed: number;
  scores: Record<string, (number | null)[]>;
}>;
interface Window {
  prepare(map: object): object;
}

// The element behind each id in the page templates and dialogs.
interface Elements {
  button:
    | 'advanceStroke' | 'axes' | 'back' | 'bench' | 'cancel' | 'change' | 'close' | 'closePanel'
    | 'compare' | 'curve' | 'defaultWeights' | 'dismiss' | 'editMap' | 'expand' | 'export' | 'fit'
    | 'focus' | 'gallery' | 'guide' | 'jump' | 'load' | 'mapPhoto' | 'midpoint' | 'minus' | 'next'
    | 'nominal' | 'panelToggle' | 'play' | 'plus' | 'prev' | 'projection' | 'race' | 'redo' | 'regen'
    | 'reset' | 'restore' | 'retry' | 'save' | 'saveModel' | 'saveMotion' | 'savePhoto' | 'solve'
    | 'remedy' | 'stopComparison' | 'studio' | 'swapBody' | 'theme' | 'track' | 'tune' | 'undo';
  input:
    | 'battery' | 'bound' | 'budget' | 'count' | 'delay' | 'dynamic' | 'envelope' | 'failure' | 'file'
    | 'flexible' | 'ids'
    | 'jam' | 'lanes' | 'lighting' | 'limit' | 'locked' | 'n' | 'panning' | 'phase' | 'photoLabels'
    | 'plumb' | 'pricey' | 'route' | 'separate' | 'share' | 'shutter' | 'siphon' | 'skidLoads'
    | 'sight' | 'stable' | 'step' | 'stroke' | 'timeline' | 'tinted' | 'truth' | 'vectors' | 'watch'
    | 'xray' | 'yaw';
  select:
    | 'acceleration' | 'anchors' | 'anglePick' | 'clock' | 'friction' | 'group' | 'initial'
    | 'layer' | 'library' | 'massRatio' | 'mind' | 'model' | 'pad' | 'physics' | 'policy' | 'posePick'
    | 'profile' | 'rating' | 'scenario' | 'seed' | 'sensing' | 'solid' | 'speed' | 'stance' | 'subset'
    | 'traces' | 'variant' | 'view' | 'vision';
  canvas: 'detail' | 'grid' | 'modelView' | 'speedPlot';
  details: 'advanced' | 'loads' | 'tuning';
  dialog: 'modal';
  img: 'plate';
  output:
    | 'boundValue' | 'cap' | 'countValue' | 'delayValue' | 'lanesValue' | 'margin' | 'sensor'
    | 'shareValue' | 'sightValue' | 'strokePercent' | 'watchValue';
  tbody: 'cases' | 'ranking' | 'rows';
}
type Control<K extends string> = string extends K
  ? any
  : { [T in keyof Elements]: K extends Elements[T] ? HTMLElementTagNameMap[T] : never }[keyof Elements] extends infer E
    ? [E] extends [never]
      ? HTMLElement
      : E
    : never;
