const KEY = 'tatakai_incognito';
const CHANGE_EVENT = 'tatakai:incognito-change';
let temporaryValue: boolean | undefined;

export function isIncognitoEnabled(): boolean {
  if (temporaryValue !== undefined) return temporaryValue;
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

export function requireTrackerAccess() {
  if (isIncognitoEnabled()) throw new Error('Tracker access is paused in Incognito mode.');
}

export function setIncognitoEnabled(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(KEY, 'true');
    else localStorage.removeItem(KEY);
    temporaryValue = undefined;
  } catch {
    temporaryValue = enabled;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeIncognito(notify: () => void) {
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
