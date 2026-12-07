import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BookOpen, Clapperboard, Image, ScanText, SlidersHorizontal } from 'lucide-react';
import { useEpisodes } from '@/hooks/api/useAnimeData';
import { apiDiscoverySearch, discoveryMatchPath, type DiscoveryMatch, type DiscoveryMode } from '@/core/content/discovery-client';
import { contentModePath, getAdultMode } from '@/lib/adultMode';

const tools = [
  { id: 'manga-image', label: 'Manga image', icon: Image, provider: 'SauceNAO', url: 'https://saucenao.com/' },
  { id: 'manga-panel', label: 'Describe a panel', icon: ScanText, provider: 'PanelsDesu', url: 'https://panelsdesu.com/' },
  { id: 'story', label: 'Describe a story', icon: BookOpen, provider: 'Anime Akashic Records', url: 'https://aarecords.tech/' },
  { id: 'scene', label: 'Find a scene', icon: Clapperboard, provider: 'Anime Akashic Records', url: 'https://aarecords.tech/' },
] as const;

const IMAGE_LIMIT = 8 * 1024 * 1024;

function EpisodeLink({ match }: { match: DiscoveryMatch }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [requested, setRequested] = useState(false);
  const { data, isError, refetch } = useEpisodes(requested && match.anilistId ? String(match.anilistId) : undefined);
  const episode = data?.episodes.find(item => item.number === match.episode && !item.isFiller) ??
    data?.episodes.find(item => item.number === match.episode);
  const episodeId = episode?.episodeId;
  return (
    <>
      {episodeId ? (
        <Button size="sm" type="button" onClick={() => navigate(contentModePath(`/watch/${encodeURIComponent(episodeId)}?t=${Math.floor(match.seconds ?? 0)}`))}>
          {t('discovery.openEpisode', 'Open episode')}
        </Button>
      ) : !requested || isError ? (
        <Button size="sm" type="button" variant="outline" onClick={() => requested ? void refetch() : setRequested(true)}>
          {isError ? t('discovery.retryEpisode', 'Retry episode lookup') : t('discovery.findEpisode', 'Find episode')}
        </Button>
      ) : (
        <span role="status" className="text-sm text-muted-foreground">
          {data ? t('discovery.episodeUnavailable', 'Episode unavailable') : t('discovery.loadingEpisode', 'Looking up episode…')}
        </span>
      )}
    </>
  );
}

function displayTime(seconds: number) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

function Result({ match, mode }: { match: DiscoveryMatch; mode: DiscoveryMode }) {
  const { t } = useTranslation();
  const adult = getAdultMode() === 'adult';
  const path = discoveryMatchPath(match, adult);
  return (
    <article className={match.image ? 'overflow-hidden rounded-xl border bg-card' : 'border-b border-border py-4'}>
      {match.image && <img src={match.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-72 w-full bg-muted object-contain" />}
      <div className={match.image ? 'space-y-2 p-4' : 'space-y-2'}>
        <h2 className="font-medium">{path ? <Link className="hover:underline" to={path}>{match.title}</Link> : match.title}</h2>
        <div className="flex flex-wrap gap-x-3 text-sm tabular-nums text-muted-foreground">
          {match.similarity !== undefined && <span>{match.similarity}% {t('discovery.similarity', 'similarity')}</span>}
          {match.chapter !== undefined && <span>{t('discovery.chapter', 'Chapter {{number}}', { number: match.chapter })}</span>}
          {match.page !== undefined && <span>{t('discovery.page', 'Page {{number}}', { number: match.page })}</span>}
          {match.episode !== undefined && <span>{t('discovery.episode', 'Episode {{number}}', { number: match.episode })}</span>}
          {match.seconds !== undefined && <span>{displayTime(match.seconds)}</span>}
        </div>
        {match.excerpt && (mode === 'scene' ? (
          <details className="text-sm">
            <summary className="cursor-pointer">{t('discovery.revealScene', 'Reveal scene description')}</summary>
            <p className="mt-2 text-muted-foreground">{match.excerpt}</p>
          </details>
        ) : <p className="line-clamp-3 text-sm text-muted-foreground">{match.excerpt}</p>)}
        <div className="flex flex-wrap gap-2">
          {mode === 'scene' && match.anilistId && match.episode && <EpisodeLink match={match} />}
          {match.url && <Button asChild size="sm" variant="outline">
            <a href={match.url} target="_blank" rel="noreferrer">{t('discovery.openSource', 'Open source')}</a>
          </Button>}
        </div>
      </div>
    </article>
  );
}

function DiscoverySearch({ mode }: { mode: DiscoveryMode }) {
  const { t } = useTranslation();
  const imageInputId = useId();
  const tool = tools.find(item => item.id === mode)!;
  const [query, setQuery] = useState('');
  const [file, setFile] = useState<File>();
  const [type, setType] = useState<'anime' | 'manga'>('anime');
  const [animeId, setAnimeId] = useState('');
  const [results, setResults] = useState<DiscoveryMatch[]>();
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const active = useRef<AbortController>();
  const isImage = mode === 'manga-image';
  useEffect(() => () => active.current?.abort(), []);

  function chooseImage(image?: File) {
    if (!image) return;
    active.current?.abort();
    setSearching(false);
    setResults(undefined);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size > IMAGE_LIMIT) {
      setFile(undefined);
      setError(t('discovery.imageFormat', 'Choose a PNG, JPEG, or WebP image up to 8 MB.'));
      return;
    }
    setFile(image);
    setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isImage ? !file : !query.trim()) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setSearching(true);
    setError('');
    setResults(undefined);
    try {
      const matches = await apiDiscoverySearch(mode, { file, query, type, animeId }, controller.signal);
      if (!controller.signal.aborted) setResults(matches);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : t('discovery.error', 'Search unavailable.'));
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }

  const prompt = mode === 'manga-panel' ? t('discovery.panelPrompt', 'Describe the manga panel') :
    mode === 'scene' ? t('discovery.scenePrompt', 'Describe the scene or enter a quote') :
    t('discovery.storyPrompt', 'Describe the plot, theme, or mood');
  return (
    <>
      <form onSubmit={submit} className="max-w-3xl space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        {isImage ? (
          <div className="space-y-2 rounded-lg border border-dashed p-4"
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); chooseImage(event.dataTransfer.files[0]); }}
            onPaste={event => {
              const image = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'));
              if (image) { event.preventDefault(); chooseImage(image); }
            }}>
            <label className="block" htmlFor={imageInputId}>{t('discovery.imagePrompt', 'Choose, paste, or drop a manga image')}</label>
            <Input id={imageInputId} type="file" accept="image/png,image/jpeg,image/webp"
              onChange={event => { chooseImage(event.target.files?.[0]); event.target.value = ''; }} />
            {file && <p className="break-all text-sm">{file.name}</p>}
          </div>
        ) : (
          <label className="block space-y-2">
            <span>{prompt}</span>
            <Input value={query} onChange={event => setQuery(event.target.value)} maxLength={500} required />
          </label>
        )}
        {mode === 'story' && <label className="flex flex-wrap items-center gap-2 text-sm">
          {t('discovery.mediaType', 'Media type')}
          <select className="rounded border bg-background px-2 py-1" value={type} onChange={event => setType(event.target.value === 'manga' ? 'manga' : 'anime')}>
            <option value="anime">{t('discovery.anime', 'Anime')}</option>
            <option value="manga">{t('discovery.manga', 'Manga')}</option>
          </select>
        </label>}
        {mode === 'scene' && <label className="block max-w-xs space-y-2 text-sm">
          <span>{t('discovery.animeId', 'AniList anime ID (optional)')}</span>
          <Input type="number" inputMode="numeric" min={1} step={1} value={animeId} onChange={event => setAnimeId(event.target.value)} />
        </label>}
        {isImage && <p className="text-sm text-muted-foreground">
          {t('discovery.imageNotice', 'Your image is sent to SauceNAO when you search.')}
        </p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={searching || (isImage ? !file : !query.trim())}>
            {searching ? t('discovery.searching', 'Searching…') : t('discovery.search', 'Search')}
          </Button>
          <a className="text-sm text-muted-foreground underline" href={tool.url} target="_blank" rel="noreferrer">{tool.provider}</a>
        </div>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {results?.length === 0 && <p role="status" className="text-muted-foreground">{t('discovery.empty', 'No matches found.')}</p>}
      {results && results.length > 0 && <div className={mode === 'manga-panel' || mode === 'manga-image'
        ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'
        : 'max-w-3xl'}>
        {results.map((match, index) => <Result key={`${match.id}:${index}`} match={match} mode={mode} />)}
      </div>}
    </>
  );
}

export function DiscoverySearchDialog({ mangaOnly = false }: { mangaOnly?: boolean }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<DiscoveryMode>('manga-image');
  const available = mangaOnly ? tools.slice(0, 2) : tools;
  const title = mangaOnly ? t('discovery.searchMangaBy', 'Search manga by') : t('discovery.searchBy', 'Search by');

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-10 shrink-0 gap-2 rounded-lg bg-card px-3 font-medium sm:h-12">
          <SlidersHorizontal size={16} strokeWidth={1.5} className="text-muted-foreground" aria-hidden />
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl p-4 sm:p-6">
        <DialogHeader className="pr-10 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('discovery.dialogDescription', 'Choose a search mode to find manga, anime, or scenes.')}
          </DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={value => setMode(value as DiscoveryMode)} className="min-w-0">
          <TabsList aria-label={t('discovery.searchModes', 'Search modes')}
            className={`grid h-auto w-full grid-cols-2 gap-1 ${mangaOnly ? '' : 'sm:grid-cols-4'}`}>
            {available.map(tool => (
              <TabsTrigger key={tool.id} value={tool.id} className="min-h-10 min-w-0 whitespace-normal px-2 text-xs sm:text-sm">
                <tool.icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden />
                {t(`discovery.modes.${tool.id}`, { defaultValue: tool.label })}
              </TabsTrigger>
            ))}
          </TabsList>
          {available.map(tool => (
            <TabsContent key={tool.id} value={tool.id} className="mt-4 space-y-4">
              {mode === tool.id && <DiscoverySearch mode={tool.id} />}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
