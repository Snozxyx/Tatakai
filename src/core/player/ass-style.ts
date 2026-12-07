import type { VideoSettings } from '@/hooks/media/useVideoSettings';

type Preferences = Pick<VideoSettings, 'overrideDialogueStyle' | 'overrideSubtitleFont' | 'assDialogueStyle' | 'subtitleFont' | 'subtitleSize' | 'subtitleColor' | 'subtitleOutline' | 'subtitleBackground' | 'subtitleOpacity'>;
const families: Record<VideoSettings['subtitleFont'], string> = {
  default: 'Liberation Sans',
  serif: 'Noto Serif',
  mono: 'DejaVu Sans Mono',
  comic: 'Comic Sans MS',
  custom: 'Liberation Sans',
};

export const CJK_FAMILIES = { ja: 'Noto Sans CJK JP', ko: 'Noto Sans CJK KR', 'zh-hans': 'Noto Sans CJK SC', 'zh-hant': 'Noto Sans CJK TC' } as const;

export function subtitleScript(language: string, text = ''): keyof typeof CJK_FAMILIES | undefined {
  const lang = language.toLowerCase().replace(/_/g, '-');
  if (/^(jpn|ja)(-|$)/.test(lang) || /[\u3040-\u30ff]/.test(text)) return 'ja';
  if (/^(kor|ko)(-|$)/.test(lang) || /[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/^zh-(hant|tw|hk|mo)/.test(lang)) return 'zh-hant';
  if (/^(zho|chi|zh)(-|$)/.test(lang) || /[\u3400-\u9fff]/.test(text)) return 'zh-hans';
  return undefined;
}

function assColor(hex: string) {
  return '&H00' + (hex.match(/[a-f0-9]{2}/gi) || ['ff','ff','ff']).reverse().join('').toUpperCase();
}

export function applyAssPreferences(content: string, preferences: Preferences, fontFamily: string) {
  if (!preferences.overrideDialogueStyle && !preferences.overrideSubtitleFont) return content;
  const target = (preferences.assDialogueStyle || 'Default').toLowerCase();
  let section = '';
  let fields: string[] = [];
  const face = fontFamily.replace(/[,{}\r\n\\]/g, '').trim();
  const alpha = Math.round(255 * (1 - preferences.subtitleOpacity)).toString(16).padStart(2, '0');
  const sizeFactor = { small: 0.8, medium: 1, large: 1.25, xlarge: 1.5 }[preferences.subtitleSize];
  return content.split('\n').map(line => {
    const heading = /^\s*\[([^\]]+)\]/.exec(line);
    if (heading) { section = heading[1].toLowerCase(); fields = []; }
    const format = /^\s*Format:\s*(.*)$/i.exec(line);
    if (format) fields = format[1].split(',').map(field => field.trim().toLowerCase());
    const style = /^\s*Style:\s*(.*)$/i.exec(line);
    if (style && /^v4\+?\s+styles$/.test(section)) {
      const values = style[1].split(',');
      const columns = fields.length ? fields : ['name', 'fontname', 'fontsize', 'primarycolour'];
      if (values[columns.indexOf('name')]?.trim().toLowerCase() !== target) return line;
      const put = (field: string, value: string) => {
        const index = columns.indexOf(field);
        if (index >= 0 && index < values.length) values[index] = value;
      };
      if (preferences.overrideSubtitleFont && face) put('fontname', face);
      if (preferences.overrideDialogueStyle) {
        put('primarycolour', assColor(preferences.subtitleColor));
        const size = Number(values[columns.indexOf('fontsize')]);
        if (size > 0) put('fontsize', String(Math.round(size * sizeFactor)));
        put('outline', preferences.subtitleOutline ? '2' : '0');
        if (preferences.subtitleBackground !== 'none') {
          put('borderstyle', '3');
          put('outlinecolour', '&H' + alpha + '000000');
          put('backcolour', '&H' + alpha + '000000');
        } else {
          put('borderstyle', '1');
          put('outlinecolour', '&H00000000');
        }
      }
      return 'Style: ' + values.join(',');
    }
    if (section !== 'events' || !preferences.overrideSubtitleFont || !face) return line;
    const dialogue = /^(\s*Dialogue:\s*)(.*)$/i.exec(line);
    if (!dialogue) return line;
    const values = dialogue[2].split(',');
    const styleIndex = fields.length ? fields.indexOf('style') : 3;
    const textIndex = fields.length ? fields.indexOf('text') : 9;
    if (values[styleIndex]?.trim().toLowerCase() !== target || textIndex < 0) return line;
    const body = values.slice(textIndex).join(',').replace(/\{[^}]*\}/g,
      tags => tags.replace(/\\fn[^\\}()]*/gi, () => '\\fn' + face));
    return dialogue[1] + [...values.slice(0, textIndex), body].join(',');
  }).join('\n');
}

export function resolveAssFont(settings: Preferences, script?: keyof typeof CJK_FAMILIES, uploadedFamily?: string) {
  if (settings.subtitleFont === 'custom' && uploadedFamily) return uploadedFamily;
  if (settings.subtitleFont === 'default' && script) return CJK_FAMILIES[script];
  return families[settings.subtitleFont];
}

export const CJK_FONT_ASSETS: Record<keyof typeof CJK_FAMILIES, string> = {
  ja: 'NotoSansCJKjp-Regular.otf',
  ko: 'NotoSansCJKkr-Regular.otf',
  'zh-hans': 'NotoSansCJKsc-Regular.otf',
  'zh-hant': 'NotoSansCJKtc-Regular.otf',
};
