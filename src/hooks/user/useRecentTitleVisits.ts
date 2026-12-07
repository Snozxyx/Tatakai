import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import {
  parseRecentTitleVisits,
  readRecentTitleVisits,
  rememberTitleVisit,
  subscribeRecentTitleVisits,
} from '@/lib/recentTitleVisits';

export function useRecordTitleVisit(title?: string, poster?: string, adult = false) {
  const { pathname, key } = useLocation();
  useEffect(() => {
    if (!title) return;
    rememberTitleVisit({ path: pathname, title, poster, adult: adult || pathname.startsWith('/adult/') });
  }, [pathname, key, title, poster, adult]);
}

export function useRecentTitleVisits() {
  const snapshot = useSyncExternalStore(subscribeRecentTitleVisits, readRecentTitleVisits, () => '[]');
  return useMemo(() => parseRecentTitleVisits(snapshot), [snapshot]);
}
