type ReloadFn = () => void;

let currentReload: ReloadFn | null = null;

export function registerReload(fn: ReloadFn | null) {
  currentReload = fn;
}

export function triggerReload() {
  currentReload?.();
}