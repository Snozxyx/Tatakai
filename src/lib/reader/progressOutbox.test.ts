import { expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';

test('replays the newest offline position only for its owner and preserves newer remote progress', async () => {
  const dom = new JSDOM('', { url:'https://fixture.test' });
  const originalStorage = globalThis.localStorage;
  Object.assign(globalThis, { localStorage:dom.window.localStorage });
  const { supabase } = await import('../../integrations/supabase/client');
  const { queueReadingProgress, acknowledgeReadingProgress, flushReadingProgress } = await import('./progressOutbox');
  const originalFrom = supabase.from, originalSession = supabase.auth.getSession;
  let owner = 'reader', remoteDate = '2026-10-01T00:00:00Z';
  const writes: unknown[] = [];
  (supabase.auth as any).getSession = async () => ({ data:{ session:{ user:{ id:owner } } } });
  (supabase as any).from = () => {
    const query = { select:()=>query, eq:()=>query, maybeSingle:async()=>({ data:{ updated_at:remoteDate }, error:null }), upsert:(payload:unknown)=>{ writes.push(payload); return { select:()=>({ abortSignal:()=>({ single:async()=>({data:payload,error:null}) }) }) }; } };
    return query;
  };
  const first = { manga_id:'42', user_id:'reader', updated_at:'2026-10-10T00:00:00Z', last_page_index:4 };
  const latest = { ...first, updated_at:'2026-10-11T00:00:00Z', last_page_index:9 };
  try {
    queueReadingProgress(first); queueReadingProgress(latest); acknowledgeReadingProgress(first);
    owner = 'another-account'; await flushReadingProgress('reader'); expect(writes).toHaveLength(0);
    owner = 'reader'; await flushReadingProgress('reader'); expect(writes).toEqual([latest]);
    expect(localStorage.getItem('tatakai-reading-outbox:reader')).toBe('{}');
    queueReadingProgress(first); remoteDate = '2026-10-20T00:00:00Z';
    await flushReadingProgress('reader'); expect(writes).toHaveLength(1);
    expect(localStorage.getItem('tatakai-reading-outbox:reader')).toBe('{}');
  } finally {
    supabase.from = originalFrom; supabase.auth.getSession = originalSession;
    Object.assign(globalThis,{ localStorage:originalStorage }); dom.window.close();
  }
});

test('clearing reading history waits for an in-flight save and discards only older queued progress', async () => {
  const dom = new JSDOM('', { url: 'https://fixture.test' });
  const originalStorage = globalThis.localStorage;
  Object.assign(globalThis, { localStorage: dom.window.localStorage });
  const { supabase } = await import('../../integrations/supabase/client');
  const { queueReadingProgress, writeReadingProgress, clearReadingProgress } = await import('./progressOutbox');
  const originalFrom = supabase.from;
  const previous = { user_id: 'reader', manga_id: '42', updated_at: '2026-10-10T00:00:00Z', last_page_index: 4 };
  const reopened = { ...previous, updated_at: '2026-10-11T00:00:00Z', last_page_index: 1 };
  const events: string[] = [];
  let finishSave!: () => void;
  let finishClear!: () => void;
  let reportSaveStarted!: () => void;
  let reportClearStarted!: () => void;
  const saveStarted = new Promise<void>(resolve => { reportSaveStarted = resolve; });
  const clearStarted = new Promise<void>(resolve => { reportClearStarted = resolve; });
  const saveGate = new Promise<void>(resolve => { finishSave = resolve; });
  const clearGate = new Promise<void>(resolve => { finishClear = resolve; });
  (supabase as any).from = () => ({
    upsert: (payload: typeof previous) => ({
      select: () => ({
        abortSignal: () => ({
          single: async () => {
            events.push('save:' + payload.last_page_index);
            if (payload.last_page_index === previous.last_page_index) {
              reportSaveStarted();
              await saveGate;
            }
            return { data: payload, error: null };
          },
        }),
      }),
    }),
    update: (fields: Record<string, unknown>) => {
      expect(fields).toMatchObject({ last_chapter_key: null, last_chapter_number: null, last_page_index: 0 });
      expect(fields).not.toHaveProperty('status');
      const request = {
        eq: () => request,
        or: () => request,
        abortSignal: async () => {
          events.push('clear');
          reportClearStarted();
          await clearGate;
          return { error: null };
        },
      };
      return request;
    },
  });

  try {
    queueReadingProgress(previous);
    const saving = writeReadingProgress(previous);
    await saveStarted;
    const clearing = clearReadingProgress('reader', '42', 'manga');
    expect(events).toEqual(['save:4']);
    finishSave();
    await clearStarted;
    queueReadingProgress(reopened);
    const savingAgain = writeReadingProgress(reopened);
    finishClear();
    await Promise.all([saving, clearing, savingAgain]);
    expect(events).toEqual(['save:4', 'clear', 'save:1']);

    queueReadingProgress(previous);
    await clearReadingProgress('reader', '42', 'manga');
    expect(localStorage.getItem('tatakai-reading-outbox:reader')).toBe('{}');
  } finally {
    finishSave();
    finishClear();
    supabase.from = originalFrom;
    Object.assign(globalThis, { localStorage: originalStorage });
    dom.window.close();
  }
});
