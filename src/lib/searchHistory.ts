import { useMemo, useSyncExternalStore } from 'react';
import { isIncognitoEnabled } from './incognito';

const KEY = 'tatakai_search_history';
const CHANGE_EVENT = 'tatakai:search-history-change';

function readHistory() {
  try {
    return localStorage.getItem(KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

function parseHistory(raw: string): string[] {
  try {
    const entries = JSON.parse(raw);
    return Array.isArray(entries) ? entries.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function writeHistory(entries: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Search works without storage.
  }
}

export function rememberSearch(term: string) {
  if (!term || isIncognitoEnabled()) return;
  writeHistory([term, ...parseHistory(readHistory()).filter(entry => entry !== term)].slice(0, 20));
}

export function removeSearch(term: string) {
  writeHistory(parseHistory(readHistory()).filter(entry => entry !== term));
}

export function clearSearchHistory() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) notify();
  };
  window.addEventListener(CHANGE_EVENT, notify);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSearchHistory() {
  const snapshot = useSyncExternalStore(subscribe, readHistory, () => '[]');
  return useMemo(() => parseHistory(snapshot), [snapshot]);
}
