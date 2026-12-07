export const OPEN_GLOBAL_SEARCH = 'tatakai-open-global-search';

export function openGlobalSearch() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_GLOBAL_SEARCH));
}
