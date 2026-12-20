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

type Control<K extends string> = string extends K
  ? any
  : K extends
        | 'advanceStroke'
        | 'axes'
        | 'back'
        | 'bench'
        | 'cancel'
        | 'change'
        | 'close'
        | 'compare'
        | 'curve'
        | 'defaultWeights'
        | 'dismiss'
        | 'enlarge'
        | 'expand'
        | 'export'
        | 'fit'
        | 'focus'
        | 'gallery'
        | 'guide'
        | 'jump'
        | 'load'
        | 'mapPhoto'
        | 'midpoint'
        | 'minus'
        | 'next'
        | 'nominal'
        | 'play'
        | 'plus'
        | 'prev'
        | 'projection'
        | 'race'
        | 'redo'
        | 'reset'
        | 'retry'
        | 'save'
        | 'saveModel'
        | 'saveMotion'
        | 'savePhoto'
        | 'solve'
        | 'stopComparison'
        | 'studio'
        | 'swapBody'
        | 'theme'
        | 'track'
        | 'undo'
    ? HTMLButtonElement
    : K extends
          | 'yaw' | 'skidLoads'
          | 'dynamic'
          | 'battery'
          | 'budget'
          | 'envelope'
          | 'failure'
          | 'file'
          | 'ids'
          | 'jam'
          | 'lighting'
          | 'limit'
          | 'locked'
          | 'n'
          | 'phase'
          | 'photoLabels'
          | 'plumb'
          | 'pricey'
          | 'route'
          | 'separate'
          | 'shutter'
          | 'stable'
          | 'step'
          | 'stroke'
          | 'timeline'
          | 'truth'
          | 'vectors'
          | 'xray'
      ? HTMLInputElement
      : K extends 'detail' | 'grid' | 'modelView' | 'speedPlot'
        ? HTMLCanvasElement
        : K extends
              | 'clock' | 'anchors' | 'traces'
              | 'friction'
              | 'acceleration'
              | 'rating'
              | 'anglePick'
              | 'group'
              | 'initial'
              | 'layer'
              | 'library'
              | 'massRatio'
              | 'model'
              | 'pad'
              | 'physics'
              | 'policy'
              | 'posePick'
              | 'profile'
              | 'scenario'
              | 'seed'
              | 'sensing'
              | 'speed'
              | 'subset'
              | 'variant'
              | 'view'
              | 'vision'
          ? HTMLSelectElement
          : K extends 'advanced' | 'display' | 'loads' | 'tuning'
            ? HTMLDetailsElement
            : K extends 'modal'
              ? HTMLDialogElement
              : K extends 'cap' | 'margin' | 'strokePercent'
                ? HTMLOutputElement
                : K extends 'plate'
                  ? HTMLImageElement
                  : K extends 'cases' | 'ranking' | 'rows'
                    ? HTMLTableSectionElement
                    : HTMLElement;
