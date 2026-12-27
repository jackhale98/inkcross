/** Life states of a plugin, from the SDK. */
const IN_FRONT = 2;
const HIDDEN = 3;

let hidden = false;
let listener: (() => void) | null = null;

/** Called from index.js. Listeners hear only of a return, not of the first time. The view can come back without its components being made again. */
export function viewState(state: unknown): void {
  if (state === HIDDEN) {
    hidden = true;
  } else if (state === IN_FRONT && hidden) {
    hidden = false;
    listener?.();
  }
}

export function onShown(run: () => void): () => void {
  listener = run;
  return () => {
    if (listener === run) {
      listener = null;
    }
  };
}
