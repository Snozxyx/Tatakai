import { describe, expect, it } from 'bun:test';
import { prepareSubtitle, uploadSubtitleSelection } from '../src/core/player/subtitle-service';
import { applyAssPreferences, subtitleScript } from '../src/core/player/ass-style';
import { decodePgs, decodeVobSub } from '../src/core/player/bitmap-subtitles';

describe('extra subtitle formats', () => {
  it('uses the MicroDVD header and asks for an explicit FPS when needed', async () => {
    const sub = prepareSubtitle('{1}{1}25.000\n{25}{50}First|Second', 'show.sub');
    expect(sub.vtt).toContain('00:00:01.000 --> 00:00:02.000\nFirst\nSecond');
    const requested = await uploadSubtitleSelection([new File(['{24}{48}Line'], 'manual.sub')], { requestFrameRate: () => 24 });
    expect(requested?.vtt).toContain('00:00:01.000 --> 00:00:02.000');
    requested?.dispose();
  });

  it('reads SubViewer and timestamped text with a timed last cue', () => {
    expect(prepareSubtitle('[SUBTITLE]\n00:00:01.20,00:00:02.50\nLine[br]Two', 'sidecar.sub').vtt)
      .toContain('00:00:01.200 --> 00:00:02.500\nLine\nTwo');
    expect(prepareSubtitle('[00:15] First\n[00:18] Last', 'sidecar.txt').vtt)
      .toContain('00:00:18.000 --> 00:00:21.000\nLast');
  });

  it('changes the selected ASS style while retaining signs and timed positioning', () => {
    const original = '[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour\nStyle: Default,Old,20,&H00FFFFFF\nStyle: Sign,Special,20,Color\n' +
      '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n' +
      'Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\pos(40,80)\\fnOld}字幕';
    const updated = applyAssPreferences(original, { overrideDialogueStyle: true, overrideSubtitleFont: true,
      assDialogueStyle: 'Default', subtitleFont: 'default', subtitleSize: 'large', subtitleColor: '#12ff33',
      subtitleOutline: true, subtitleBackground: 'none', subtitleOpacity: 1 }, 'Noto Sans CJK TC');
    expect(updated).toContain('Default,Noto Sans CJK TC,25,&H0033FF12');
    expect(updated).toContain('Sign,Special,20,Color');
    expect(updated).toContain('{\\pos(40,80)\\fnNoto Sans CJK TC}');
    expect(subtitleScript('zh-Hant', '字幕')).toBe('zh-hant');
  });

  it('opens a paired VobSub file and paints its DVD palette', async () => {
    const controls = [0, 0, 0, 6, 1, 3, 0, 0x10, 4, 0, 0xf0, 5, 0, 0x10, 2, 0, 0x30, 4, 6, 0, 4, 0, 5, 255];
    const picture = [0, 6 + controls.length, 0, 6, 0x90, 0x90, ...controls];
    const packet = Uint8Array.from([0, 0, 1, 186, 0, 0, 1, 189, 0, picture.length + 4, 0x80, 0, 0, 0x20, ...picture]);
    const index = 'size: 720x480\npalette: 000000, ff0000\nid: ja, index: 0\ntimestamp: 00:00:01:000, filepos: 000000000';
    const selection = await uploadSubtitleSelection([new File([packet], 'fixture.sub'), new File([index], 'fixture.idx')]);
    expect(selection?.bitmap?.format).toBe('vobsub');
    const [cue] = decodeVobSub(packet, index);
    expect(cue.layers[0]).toMatchObject({ x: 1, y: 3, width: 2, height: 2 });
    expect(Array.from(cue.layers[0].rgba().subarray(0, 4))).toEqual([255, 0, 0, 255]);
    selection?.dispose();
  });

  it('decodes a positioned PGS image and clears it at the next presentation', () => {
    function packet(type: number, time: number, data: number[]) {
      const result = new Uint8Array(13 + data.length);
      result.set([80, 71]);
      new DataView(result.buffer).setUint32(2, time * 90_000);
      result.set([type, data.length >> 8, data.length & 255, ...data], 10);
      return [...result];
    }
    const pcs = [0, 16, 0, 16, 0, 0, 0, 0x80, 0, 0, 1, 0, 1, 0, 0, 0, 3, 0, 4];
    const cues = decodePgs(Uint8Array.from([
      ...packet(0x16, 1, pcs),
      ...packet(0x14, 1, [0, 0, 1, 235, 128, 128, 255]),
      ...packet(0x15, 1, [0, 1, 0, 0xc0, 0, 0, 7, 0, 1, 0, 1, 1, 0, 0]),
      ...packet(0x80, 1, []),
      ...packet(0x16, 3, [0, 16, 0, 16, 0, 0, 1, 0, 0, 0, 0]),
      ...packet(0x80, 3, []),
    ]));
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ start: 1, end: 3, width: 16, height: 16 });
    expect(cues[0].layers[0]).toMatchObject({ x: 3, y: 4, width: 1, height: 1 });
    expect(Array.from(cues[0].layers[0].rgba())).toEqual([255, 255, 255, 255]);
  });
});
