import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
/**
 * The home page's continue-reading row.
 *
 * The card anatomy now comes from `ResumeCard`, shared with the torrent session
 * row — the two were separately written and had drifted into different paddings,
 * poster sizes and bar heights, and this one carried a hover shadow hardcoded to
 * the primary hue's literal RGB. The reading maths (which chapter, which page,
 * how far through) stays here, because only this section knows it.
 */
import { Link } from 'react-router-dom';
import { BookMarked, BookOpen, History, Layers } from 'lucide-react';
import { HomeSectionHeading } from '@/components/home/HomeSectionHeading';
import {
  RESUME_GRID_CLASS,
  ResumeCard,
  ResumeCardSkeleton,
} from '@/components/shared/ResumeCard';
import { useMangaContinueReading, useRemoveReadingHistory } from '@/hooks/user/useMangaReadlist';
import { useAuth } from '@/contexts/AuthContext';
import { getProxiedImageUrl } from '@/lib/api';
import { ResumeHistoryCard } from '@/components/shared/ResumeHistoryCard';
import { peekFromManga } from '@/components/media/quickPeekStore';
import { buildMangaReaderQuery } from '@/lib/reader/mangaResume';

const LIMIT = 6;

export function LastReadMangaSection() {
  useUiTranslation();
  const { user } = useAuth();
  const { data: continueRows = [], isLoading } = useMangaContinueReading(LIMIT);
  const { mutateAsync: removeHistory } = useRemoveReadingHistory('manga');

  return (
    <section className="mb-12 space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <HomeSectionHeading
        icon={<BookMarked className="w-5 h-5 text-primary" />}
        title={uiI18n.t('app.last_read_manga_388a4686')}
        subtitle={
          continueRows.length > 0
            ? uiI18n.language?.startsWith('es')
              ? `${continueRows.length} ${continueRows.length === 1 ? 'título' : 'títulos'} en curso`
              : uiI18n.t('app.i18n_value_0_i18n_value_1_in_progress_36edb6ba', { value0: continueRows.length, value1: continueRows.length === 1 ? 'title' : 'titles' })
            : undefined
        }
        action={
          <Link
            to="/favorites?tab=history"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            aria-label={uiI18n.t('app.view_full_manga_reading_history_0fbb4991')}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            {uiI18n.t('app.history_90ccd649')}
          </Link>
        }
      />

      {isLoading ? (
        <div data-mobile-home-rail="resume" className={RESUME_GRID_CLASS}>
          {Array.from({ length: 3 }).map((_, index) => (
            <ResumeCardSkeleton key={index} />
          ))}
        </div>
      ) : continueRows.length > 0 ? (
        <div data-mobile-home-rail="resume" className={RESUME_GRID_CLASS}>
          {continueRows.map(({ item, next }) => {
            const chapterNumber = next ? next.chapter.chapterNumber : item.last_chapter_number;
            const chapterTitle = next ? next.chapter.chapterTitle : item.last_chapter_title;
            const chapterLabel =
              chapterNumber != null
                ? uiI18n.t('app.chapter_i18n_value_0_e0f6e591', { value0: chapterNumber })
                : chapterTitle || uiI18n.t(next ? 'app.reader_next_chapter' : 'app.last_chapter_c965c810');
            const lastPage = next ? 0 : Math.max(0, Number(item.last_page_index || 0));
            const totalPages = next ? 0 : Number(item.total_pages || 0);
            const pageLabel = totalPages > 0 ? uiI18n.t('app.i18n_value_0_i18n_value_1_68ff458e', { value0: lastPage + 1, value1: totalPages }) : uiI18n.t('app.i18n_value_0_f0862f54', { value0: lastPage + 1 });
            const progressPercent =
              totalPages > 0 ? Math.min(100, Math.round(((lastPage + 1) / totalPages) * 100)) : 0;
            const resumeParams = buildMangaReaderQuery({
              chapterKey: next?.source.chapterKey ?? item.last_chapter_key ?? '',
              provider: next?.source.provider ?? item.last_provider,
              providerChapterId: next?.source.providerChapterId,
              language: next?.source.language ?? item.last_language,
              chapterNumber,
              chapterTitle,
              page: lastPage,
            });
            const resumeHref = `/manga/read/${encodeURIComponent(item.manga_id)}?${resumeParams}`;

            return (
              <ResumeHistoryCard
                key={item.manga_id}
                title={item.manga_title}
                onRemove={() => removeHistory(item.manga_id)}
                media={peekFromManga(
                  { id: item.manga_id, name: item.manga_title, poster: item.manga_poster },
                  `/manga/${item.manga_id}`,
                )}
              >
              <ResumeCard
                className="pr-12"
                href={resumeHref}
                titleHref={`/manga/${item.manga_id}`}
                poster={item.manga_poster ? getProxiedImageUrl(item.manga_poster) : undefined}
                title={item.manga_title}
                primaryMeta={
                  <span className="flex items-center gap-1.5 font-medium text-card-foreground">
                    <BookOpen className="h-3.5 w-3.5 text-primary" />
                    <span className="truncate">{chapterLabel}</span>
                  </span>
                }
                secondaryMeta={
                  <span className="flex items-center gap-1.5 text-card-foreground/75">
                    <Layers className="h-3 w-3" />
                    {uiI18n.t('app.page_fb06270f')} {pageLabel}
                  </span>
                }
                progress={next ? undefined : progressPercent}
                resumed={(progressPercent ?? 0) > 0}
                progressNote={
                  totalPages > 0 ? (
                    <span className="tabular-nums text-card-foreground/75">{totalPages} {uiI18n.t('app.pages_eec6542d')}</span>
                  ) : undefined
                }
                overlayIcon={BookOpen}
                fallbackIcon={BookMarked}
              />
              </ResumeHistoryCard>
            );
          })}
        </div>
      ) : (
        <div className="reading-empty-state grid grid-cols-[40px_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-5 sm:grid-cols-[40px_minmax(0,1fr)_auto] sm:items-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <BookMarked className="h-[18px] w-[18px]" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-medium text-foreground">
              {user ? uiI18n.t('app.no_reading_history_f0999143') : uiI18n.t('app.track_your_reading_8b2bfc61')}
            </h3>
            <p className="mt-1 max-w-[56ch] text-sm leading-5 text-muted-foreground">
              {user ? uiI18n.t('app.open_a_manga_chapter_and_your_progress_will_auto_f0bac235') : uiI18n.t('app.sign_in_to_automatically_track_and_resume_your_m_5441fc66')}
            </p>
          </div>
          {!user && (
            <Link to="/auth" className="col-span-2 inline-flex h-11 items-center justify-center rounded-lg border border-border bg-muted px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1">
              {uiI18n.t('app.sign_in_or_register_bdd855e8')}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
