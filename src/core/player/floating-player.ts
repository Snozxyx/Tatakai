let active: { stage: HTMLElement; close: () => void; inPlace: boolean } | null = null;
const subscribers = new Set<() => void>();
let returnToRoute: ((after: () => void) => void) | undefined;

export function setFloatingRouteRestorer(restore: (after: () => void) => void) {
  returnToRoute = restore;
  return () => { if (returnToRoute === restore) returnToRoute = undefined; };
}

export function restoreFloatingRoute(after: () => void) {
  if (returnToRoute) returnToRoute(after);
  after();
}

export function subscribeFloatingPlayer(subscriber: () => void) {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}

export function getFloatingPlayer() { return active; }

export function setFloatingPlayer(stage: HTMLElement, close: () => void, inPlace = false) {
  if (active?.stage !== stage) active?.close();
  active = { stage, close, inPlace };
  for (const listener of subscribers) listener();
}

export function clearFloatingPlayer(stage: HTMLElement) {
  if (active?.stage !== stage) return;
  active = null;
  for (const listener of subscribers) listener();
}
