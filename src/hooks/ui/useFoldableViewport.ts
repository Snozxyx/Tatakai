import { useSyncExternalStore } from 'react';
import { onViewportSegmentsChange, readFoldableViewport, type FoldableViewport } from '../../lib/viewportSegments';

const listeners = new Set<() => void>();
let snapshot: FoldableViewport | null = null;
let disconnect: (() => void) | undefined;

function getSnapshot() {
  const next = readFoldableViewport();
  if (JSON.stringify(next) !== JSON.stringify(snapshot)) snapshot = next;
  return snapshot;
}

function subscribe(listener: () => void) {
  if (!listeners.size) disconnect = onViewportSegmentsChange(() => listeners.forEach(notify => notify()));
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { disconnect?.(); disconnect = undefined; snapshot = null; }
  };
}

/** Capability detection: a device name never determines its layout. */
export function useFoldableViewport() {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
