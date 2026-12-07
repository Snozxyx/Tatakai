import { isIncognitoEnabled } from './incognito';

const KEY = 'tatakai_recent_title_visits';
const CHANGE_EVENT = 'tatakai:recent-title-visits-change';
const VISIT_LIMIT = 20;
const TITLE_PATH = /^\/(?:adult\/)?(?:anime|manga|novel)\/[^/?#\\]+\/?$|^\/x\/[^/?#\\]+\/[^/?#\\]+\/info\/[^/?#\\]+\/?$/;

export interface RecentTitleVisit {
  path: string;
  title: string;
  poster?: string;
  adult: boolean;
}

export function readRecentTitleVisits(): string {
  try {
    return localStorage.getItem(KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

export function parseRecentTitleVisits(raw: string): RecentTitleVisit[] {
  try {
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return [];
    return entries.filter((entry): entry is RecentTitleVisit =>
      typeof entry?.path === 'string' && TITLE_PATH.test(entry.path) &&
      typeof entry.title === 'string' && !!entry.title.trim() &&
      typeof entry.adult === 'boolean' &&
      (entry.poster === undefined || typeof entry.poster === 'string'),
    ).slice(0, VISIT_LIMIT);
  } catch {
    return [];
  }
}

export function rememberTitleVisit(visit: RecentTitleVisit) {
  if (isIncognitoEnabled() || !visit.title.trim() || !TITLE_PATH.test(visit.path)) return;
  const path = visit.path.replace(/\/$/, '');
  const previous = parseRecentTitleVisits(readRecentTitleVisits());
  const next = [{ ...visit, path }, ...previous.filter(entry => entry.path !== path)].slice(0, VISIT_LIMIT);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage can be unavailable without preventing navigation.
  }
}

export function clearRecentTitleVisits() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeRecentTitleVisits(notify: () => void) {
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
