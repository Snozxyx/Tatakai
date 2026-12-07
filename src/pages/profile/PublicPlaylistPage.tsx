import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Loader2, Share2 } from 'lucide-react';
import { getProxiedImageUrl } from '@/lib/api';
import { resolveBackendOrigin } from '@/lib/api/backendOrigin';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useRecordPlaylistView } from '@/hooks/user/usePlaylistSocial';
import { Seo } from '@/components/seo/Seo';

function normalizeOwnerName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed);
  return isUuid ? null : trimmed;
}

function extractOwnerId(payload: any): string | null {
  const candidate =
    payload?.user_id ||
    payload?.profiles?.user_id ||
    payload?.profiles?.id ||
    payload?.owner?.user_id ||
    payload?.owner?.id;

  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveOwnerFromPayload(payload: any): string | null {
  return (
    normalizeOwnerName(payload?.profiles?.display_name) ||
    normalizeOwnerName(payload?.profiles?.username) ||
    normalizeOwnerName(payload?.owner?.display_name) ||
    normalizeOwnerName(payload?.owner?.username)
  );
}

type PlaylistMediaKind = 'anime' | 'manga';

function parsePlaylistMediaRef(value: string): { kind: PlaylistMediaKind; id: string } {
  const raw = String(value || '').trim();
  if (raw.toLowerCase().startsWith('manga:')) {
    return { kind: 'manga', id: raw.slice(6) };
  }
  if (raw.toLowerCase().startsWith('anime:')) {
    return { kind: 'anime', id: raw.slice(6) };
  }
  return { kind: 'anime', id: raw };
}

function getPlaylistItemHref(mediaRef: string): string {
  const media = parsePlaylistMediaRef(mediaRef);
  if (!media.id) return '#';
  return media.kind === 'manga'
    ? `/manga/${encodeURIComponent(media.id)}`
    : `/anime/${encodeURIComponent(media.id)}`;
}

export default function PublicPlaylistPage() {
  useUiTranslation();
  const { shareSlug } = useParams<{ shareSlug: string }>();
  const [searchParams] = useSearchParams();
  const [playlist, setPlaylist] = useState<any | null>(null);
  const [ownerName, setOwnerName] = useState('Unknown');
  const [loading, setLoading] = useState(true);
  const embed = searchParams.get('embed') === '1';
  useRecordPlaylistView(!loading && !embed ? playlist?.id : undefined);

  useEffect(() => {
    if (!shareSlug) return;

    let active = true;

    const loadPlaylist = async () => {
      setLoading(true);
      setOwnerName('Unknown');

      try {
        const response = await fetch(`${resolveBackendOrigin()}/api/public/playlists/${encodeURIComponent(shareSlug)}`);
        const data = await response.json();
        const nextPlaylist = data?.data ?? null;

        if (!active) return;
        setPlaylist(nextPlaylist);

        if (!nextPlaylist) return;

        const ownerFromPayload = resolveOwnerFromPayload(nextPlaylist);
        if (ownerFromPayload) {
          setOwnerName(ownerFromPayload);
          return;
        }

        const ownerId = extractOwnerId(nextPlaylist);
        if (!ownerId) return;

        const { data: profile } = await supabase
          .from('profiles')
          .select('display_name, username')
          .eq('user_id', ownerId)
          .maybeSingle();

        if (!active) return;

        const ownerFromProfile =
          normalizeOwnerName(profile?.display_name) ||
          normalizeOwnerName(profile?.username);

        if (ownerFromProfile) {
          setOwnerName(ownerFromProfile);
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadPlaylist();

    return () => {
      active = false;
    };
  }, [shareSlug]);

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  if (!playlist) return <div className="min-h-screen flex items-center justify-center">{uiI18n.t('app.playlist_not_found_38ca712b')}</div>;

  const { name, share_description, playlist_items = [] } = playlist;

  const shareUrl = `${window.location.origin}/p/${shareSlug}`;
  const embedCode = `<iframe src="${shareUrl}?embed=1" width="600" height="400" frameborder="0" scrolling="no"></iframe>`;

  return (
    <div className={embed ? 'bg-transparent p-4' : 'min-h-screen bg-background text-foreground p-6'}>
      {!embed && (
        <Seo
          title={name || uiI18n.t('app.playlist_cd95b41f')}
          description={share_description || uiI18n.t('app.a_playlist_with_i18n_value_0_titles_on_tatakai_d1560bb7', { value0: playlist_items.length })}
          image={playlist_items[0]?.anime_poster || undefined}
          canonicalPath={`/p/${shareSlug}`}
          kind="website"
          suffix=" — Tatakai Playlist"
        />
      )}
      <div className={embed ? 'max-w-full' : 'max-w-4xl mx-auto'}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold">{name}</h1>
            <p className="text-sm text-muted-foreground">{uiI18n.t('app.by_cfadbd7a')} {ownerName}</p>
            {share_description && <p className="mt-2 text-sm text-muted-foreground">{share_description}</p>}
            <p className="mt-1 text-xs text-muted-foreground">{playlist_items.length} {uiI18n.t('app.item_s_c0e2ec82')}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => { navigator.clipboard.writeText(shareUrl); toast.success(uiI18n.t('app.link_copied_c2e98476')); }} className="gap-2">
              <Share2 className="w-4 h-4" />
              {uiI18n.t('app.copy_link_672d82d0')}
            </Button>
            {!embed && playlist.embed_allowed && (
              <Button variant="outline" onClick={() => { navigator.clipboard.writeText(embedCode); toast.success(uiI18n.t('app.embed_code_copied_4eeede71')); }} className="gap-2">
                {uiI18n.t('app.copy_embed_979abded')}
              </Button>
            )}
          </div>
        </div>

        {playlist_items.length > 0 ? (
          <div className="space-y-2">
            {playlist_items.map((item: any) => (
              <div key={item.id} className="flex items-center justify-between gap-4 p-3 rounded-xl bg-muted/10">
                <Link to={getPlaylistItemHref(item.anime_id)} className="min-w-0 flex items-center gap-4 hover:opacity-90 transition-opacity">
                  <div className="w-16 h-20 rounded overflow-hidden">
                    <img src={getProxiedImageUrl(item.anime_poster || '/placeholder.svg')} alt={item.anime_name} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold line-clamp-1">{item.anime_name}</div>
                    <div className="text-sm text-muted-foreground">{parsePlaylistMediaRef(item.anime_id).kind === 'manga' ? uiI18n.t('app.manga_87db0f99') : uiI18n.t('app.anime_f1b32a19')} {uiI18n.t('app.added_837d593c')} {new Date(item.added_at).toLocaleDateString(uiI18n.language)}</div>
                  </div>
                </Link>
                <Link to={getPlaylistItemHref(item.anime_id)} className="text-xs font-bold uppercase tracking-wider text-primary hover:underline">
                  {uiI18n.t('app.open_cf9b7706')}
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12 text-muted-foreground">{uiI18n.t('app.this_playlist_is_empty_9edd94fc')}</div>
        )}
      </div>
    </div>
  );
}
