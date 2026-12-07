import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { SUBTITLE_FILE_TYPES } from '@/core/player/subtitle-service';
import { importAssFonts } from '@/core/player/ass-fonts';
import { toast } from 'sonner';
import { useRef } from "react";
import { Subtitles, Upload, Type } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getSubtitleSelectionKey } from "@/core/player/subtitle-utils";
import { isSupplementalSubtitle } from '@/lib/mediaLanguage';
import type { ExternalSubtitle, CustomSubtitle, InternalSubtitleTrack, SubtitleSize, SubtitleFont, SubtitleBackground } from "../VideoPlayer.types";
import { useVideoSettings } from "@/hooks/media/useVideoSettings";

const SIZE_OPTIONS: { value: SubtitleSize; label: string }[] = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
  { value: "xlarge", get label() { return uiI18n.t('app.xl_a2f9d0d1'); } },
];

const FONT_OPTIONS: { value: SubtitleFont; label: string }[] = [
  { value: "default", get label() { return uiI18n.t('app.default_808d7dca'); } },
  { value: "serif", get label() { return uiI18n.t('app.serif_a5c78a86'); } },
  { value: "mono", get label() { return uiI18n.t('app.mono_c5c55338'); } },
];

const BG_OPTIONS: { value: SubtitleBackground; label: string }[] = [
  { value: "none", get label() { return uiI18n.t('app.none_6eef6648'); } },
  { value: "semi", get label() { return uiI18n.t('app.semi_3210d8fe'); } },
  { value: "solid", get label() { return uiI18n.t('app.solid_d0063586'); } },
];

interface SubtitleSelectorProps {
  subtitles: ExternalSubtitle[];
  customSubtitles: CustomSubtitle[];
  internalSubtitles: InternalSubtitleTrack[];
  currentSubtitle: string;
  currentInternalSubtitleTrackId: number | null;
  subtitleBlobs: Record<string, string>;
  visibleSubtitleOptions: Array<{ sub: ExternalSubtitle; index: number }>;
  showSubtitleMenu: boolean;
  onToggleMenu: () => void;
  onSubtitleChange: (lang: string) => void;
  onInternalSubtitleChange: (trackId: number) => void;
  onCustomUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function SubtitleSelector({
  subtitles,
  customSubtitles,
  internalSubtitles,
  currentSubtitle,
  currentInternalSubtitleTrackId,
  subtitleBlobs,
  visibleSubtitleOptions,
  showSubtitleMenu,
  onToggleMenu,
  onSubtitleChange,
  onInternalSubtitleChange,
  onCustomUpload,
}: SubtitleSelectorProps) {
  useUiTranslation();
  const { t } = useTranslation();
  const { settings, updateSetting } = useVideoSettings();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extraTracks = visibleSubtitleOptions.filter(({ sub }) => isSupplementalSubtitle(sub));
  const extraInternal = internalSubtitles.filter(isSupplementalSubtitle);

  const optionClass = (selected: boolean) =>
    `w-full px-3 py-1.5 text-left text-xs md:text-sm rounded-lg hover:bg-muted transition-colors ${selected ? 'text-primary font-medium bg-primary/10' : 'text-foreground'}`;
  const renderExternal = ({ sub, index }: { sub: ExternalSubtitle; index: number }) => {
    const key = getSubtitleSelectionKey(sub, index);
    return <button key={key} type="button" onClick={() => onSubtitleChange(key)} className={optionClass(currentSubtitle === key)}>
      <span className="truncate block max-w-[150px]">{sub.label || sub.lang}</span>
    </button>;
  };
  const renderInternal = (sub: InternalSubtitleTrack) =>
    <button key={sub.id} type="button" onClick={() => onInternalSubtitleChange(sub.id)} className={optionClass(currentInternalSubtitleTrackId === sub.id)}>
      <span className="truncate block max-w-[150px]">{sub.label || sub.lang}</span>
    </button>;


  return (
    <div className="relative" data-player-quick-menu="subtitles">
      <button
        type="button"
        aria-expanded={showSubtitleMenu}
        onClick={onToggleMenu}
        className={`p-2 rounded-lg hover:bg-white/10 transition-colors pointer-events-auto ${currentSubtitle !== "off" ? "text-primary" : ""}`}
        title={t('player.subtitles')}
      >
        <Subtitles className="w-4 h-4 md:w-5 md:h-5" />
      </button>

      {showSubtitleMenu && (
        <div className="absolute bottom-full right-0 mb-2 bg-background/95 backdrop-blur-md border border-border rounded-xl p-3 min-w-[180px] md:min-w-[220px] max-h-[450px] overflow-y-auto pointer-events-auto shadow-2xl">
          <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
            {t('player.subtitles')}
          </div>
          <div className="space-y-1 mb-3">
            <button
              onClick={() => {
                onSubtitleChange("off");
              }}
              className={`w-full px-3 py-1.5 text-left text-xs md:text-sm rounded-lg hover:bg-muted transition-colors ${currentSubtitle === "off" ? "text-primary font-medium bg-primary/10" : "text-foreground"}`}
            >
              {t('player.subtitlesOff')}
            </button>

            {internalSubtitles.length > 0 && (
              <div className="pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('player.internalTracks')}
              </div>
            )}

            {internalSubtitles.filter(sub => !isSupplementalSubtitle(sub)).map(renderInternal)}
            {visibleSubtitleOptions.filter(({ sub }) => !isSupplementalSubtitle(sub)).map(renderExternal)}
            {(extraTracks.length > 0 || extraInternal.length > 0) && <details className="rounded-lg py-1">
              <summary className="cursor-pointer px-3 text-xs text-muted-foreground">{t('player.moreSubtitleTracks', 'More tracks')}</summary>
              {extraInternal.map(renderInternal)}
              {extraTracks.map(renderExternal)}
            </details>}
          </div>

          <div className="h-px bg-border my-2" />

          {/* Subtitle Style Options */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
              <Type className="w-3 h-3" />
              <span>{t('player.subtitleStyle')}</span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted-foreground">{t('player.subtitleSize')}</span>
                <div className="flex gap-1">
                  {SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => updateSetting("subtitleSize", opt.value)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-all ${settings.subtitleSize === opt.value ? "bg-primary border-primary text-primary-foreground" : "bg-muted/30 border-transparent text-muted-foreground hover:bg-muted/50"}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted-foreground">{t('player.subtitleFont')}</span>
                <div className="flex gap-1">
                  {FONT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => updateSetting("subtitleFont", opt.value)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-all ${settings.subtitleFont === opt.value ? "bg-primary border-primary text-primary-foreground" : "bg-muted/30 border-transparent text-muted-foreground hover:bg-muted/50"}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted-foreground">{t('player.subtitleBackground')}</span>
                <div className="flex gap-1">
                  {BG_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => updateSetting("subtitleBackground", opt.value)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-all ${settings.subtitleBackground === opt.value ? "bg-primary border-primary text-primary-foreground" : "bg-muted/30 border-transparent text-muted-foreground hover:bg-muted/50"}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="h-px bg-border my-2" />

          <label className="w-full px-3 py-1.5 text-left text-xs md:text-sm rounded-lg hover:bg-muted transition-colors text-foreground flex items-center gap-2 cursor-pointer group">
            <Upload className="w-3 h-3 group-hover:text-primary transition-colors" />
            <span>{t('player.addCustomSubtitle')}</span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={SUBTITLE_FILE_TYPES}
              className="hidden"
              onChange={onCustomUpload}
            />
          </label>
          <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-foreground hover:bg-muted md:text-sm">
            <Type className="size-3" /><span>Add ASS fonts</span>
            <input type="file" multiple accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={async event => {
              const input=event.currentTarget;if(!input.files)return;
              try { const count=await importAssFonts(input.files);toast.success(count+' subtitle fonts loaded'); } catch(error){toast.error(String(error));}finally{input.value='';}
            }} />
          </label>
        </div>
      )}
    </div>
  );
}
