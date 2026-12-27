import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AarClient, AarError, type AarResult } from './client';

export function AarDiscovery() {
  const { t } = useTranslation();
  const prefix = useId();
  const [key, setKey] = useState('');
  const [mode, setMode] = useState('search');
  const [query, setQuery] = useState('');
  const [seeds, setSeeds] = useState('');
  const [results, setResults] = useState<AarResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const active = useRef<AbortController | null>(null);
  const client = useRef<{ key: string; value: AarClient } | null>(null);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
    client.current = null;
  }, []);

  function cancel(): void {
    active.current?.abort();
    active.current = null;
    setBusy(false);
  }
  function reset(): void {
    cancel();
    setResults([]);
    setError('');
    setSearched(false);
  }
  function forget(): void {
    reset();
    setKey('');
    client.current = null;
  }
  async function run(seed?: string): Promise<void> {
    if (active.current) return;
    const normalizedKey = key.trim();
    if (client.current?.key !== normalizedKey) client.current = { key: normalizedKey, value: new AarClient(normalizedKey) };
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setSearched(true);
    setError('');
    setResults([]);
    try {
      const items = seed || mode === 'recommend'
        ? await client.current.value.recommend(seed ? [seed] : seeds.split(',').map(s => s.trim()), controller.signal)
        : await client.current.value.search(query, controller.signal);
      if (active.current === controller) setResults(items);
    } catch (cause) {
      if (active.current === controller) setError(t(`aar.errors.${cause instanceof AarError ? cause.code : 'unavailable'}`));
    } finally {
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  }
  function submit(event: FormEvent): void {
    event.preventDefault();
    void run();
  }
  function similar(seed: string): void {
    setMode('recommend');
    setSeeds(seed);
    void run(seed);
  }
  const control = 'w-full rounded-md border border-border bg-background p-2 text-foreground disabled:opacity-50';
  const button = 'rounded-md border border-border px-3 py-2 text-sm hover:bg-muted disabled:cursor-default disabled:opacity-50';

  return (
    <details className="mb-6 rounded-xl border border-border bg-card p-4 text-foreground" onToggle={event => { if (!event.currentTarget.open) cancel(); }}>
      <summary className="cursor-pointer font-semibold">{t('aar.title')}</summary>
      <p className="my-3 text-sm text-muted-foreground">{t('aar.intro')}</p>
      <p className="mb-3 flex flex-wrap gap-3 text-sm underline">
        <a href="https://aarecords.tech/signup" target="_blank" rel="noopener noreferrer">{t('aar.signup')}</a>
        <a href="https://aarecords.tech/pricing" target="_blank" rel="noopener noreferrer">{t('aar.quotas')}</a>
        <a href="https://aarecords.tech/privacy" target="_blank" rel="noopener noreferrer">{t('aar.privacy')}</a>
      </p>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <label htmlFor={`${prefix}-key`}>{t('aar.key')}</label>
        <input id={`${prefix}-key`} type="password" className={control} value={key} autoComplete="off" spellCheck={false} required onChange={event => { reset(); setKey(event.target.value); }} />
        <label htmlFor={`${prefix}-mode`}>{t('aar.mode')}</label>
        <select id={`${prefix}-mode`} className={control} value={mode} disabled={busy} onChange={event => { reset(); setMode(event.target.value); }}>
          <option value="search">{t('aar.searchMode')}</option><option value="recommend">{t('aar.recommendMode')}</option>
        </select>
        {mode === 'search' ? <>
          <label htmlFor={`${prefix}-query`}>{t('aar.query')}</label>
          <textarea id={`${prefix}-query`} className={control} rows={3} maxLength={2000} value={query} required disabled={busy} onChange={event => setQuery(event.target.value)} />
        </> : <>
          <label htmlFor={`${prefix}-seeds`}>{t('aar.seeds')}</label>
          <input id={`${prefix}-seeds`} className={control} value={seeds} required disabled={busy} onChange={event => setSeeds(event.target.value)} />
        </>}
        <div className="flex flex-wrap gap-2">
          <button className={button} type="submit" disabled={busy || !key.trim()}>{busy ? t('aar.loading') : mode === 'search' ? t('aar.submit') : t('aar.recommend')}</button>
          {busy && <button className={button} type="button" onClick={cancel}>{t('aar.cancel')}</button>}
          {key && <button className={button} type="button" onClick={forget}>{t('aar.forget')}</button>}
        </div>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {searched && !busy && !error && !results.length && <p role="status" className="mt-3">{t('aar.empty')}</p>}
      {!!results.length && <ul aria-label={t('aar.results')} className="mt-3 divide-y divide-border">
        {results.map(result => <li key={result.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <Link className="underline" to={`/anime/mal:${result.id}`}>{result.title}{result.year ? ` (${result.year})` : ''}</Link>
          <button className={button} type="button" disabled={busy} onClick={() => similar(result.workId)}>{t('aar.similar')}</button>
        </li>)}
      </ul>}
    </details>
  );
}
