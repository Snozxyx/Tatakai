type ImageLayer = {
  x: number;
  y: number;
  width: number;
  height: number;
  rgba: () => Uint8ClampedArray;
};
export type BitmapCue = { start: number; end: number; width: number; height: number; layers: ImageLayer[] };

const MAX_DIMENSION = 4096;
const u16 = (bytes: Uint8Array, offset: number) => bytes[offset] * 256 + bytes[offset + 1];
const u24 = (bytes: Uint8Array, offset: number) => bytes[offset] * 65536 + u16(bytes, offset + 1);
const u32 = (bytes: Uint8Array, offset: number) => u16(bytes, offset) * 65536 + u16(bytes, offset + 2);
const validSize = (width: number, height: number) => width > 0 && height > 0 && width <= MAX_DIMENSION && height <= MAX_DIMENSION;

function paintRun(target: Uint8ClampedArray, offset: number, count: number, palette: Uint8ClampedArray, color: number) {
  const index = color * 4;
  for (let pixel = 0; pixel < count; pixel++) {
    target[offset++] = palette[index];
    target[offset++] = palette[index + 1];
    target[offset++] = palette[index + 2];
    target[offset++] = palette[index + 3];
  }
}

function pgsPixels(width: number, height: number, parts: Uint8Array[], palette: Uint8ClampedArray) {
  const output = new Uint8ClampedArray(width * height * 4);
  let part = 0;
  let cursor = 0;
  const next = () => {
    while (part < parts.length && cursor >= parts[part].length) { part++; cursor = 0; }
    return parts[part]?.[cursor++];
  };
  let x = 0;
  let y = 0;
  while (y < height) {
    const first = next();
    if (first === undefined) break;
    let count = 1;
    let color = first;
    if (!first) {
      const flags = next();
      if (flags === undefined) break;
      if (!flags) { y++; x = 0; continue; }
      count = flags & 63;
      if (flags & 64) count = count * 256 + (next() ?? 0);
      color = flags & 128 ? next() ?? 0 : 0;
    }
    count = Math.min(width - x, count);
    paintRun(output, (y * width + x) * 4, count, palette, color);
    x += count;
  }
  return output;
}

export function decodePgs(bytes: Uint8Array): BitmapCue[] {
  const objects = new Map<number, { width: number; height: number; parts: Uint8Array[] }>();
  const palettes = new Map<number, Uint8ClampedArray>();
  const cues: BitmapCue[] = [];
  let presentation: { start: number; width: number; height: number; palette: number; objects: { id: number; x: number; y: number }[] } | undefined;

  for (let offset = 0; offset + 13 <= bytes.length;) {
    if (bytes[offset] !== 80 || bytes[offset + 1] !== 71) throw new Error('Invalid PGS packet.');
    const time = u32(bytes, offset + 2) / 90_000;
    const type = bytes[offset + 10];
    const end = offset + 13 + u16(bytes, offset + 11);
    if (end > bytes.length) throw new Error('Truncated PGS packet.');
    const data = bytes.subarray(offset + 13, end);
    offset = end;

    if (type === 0x16 && data.length >= 11) {
      const width = u16(data, 0), height = u16(data, 2);
      if (!validSize(width, height)) throw new Error('Invalid PGS canvas size.');
      if (data[7] === 0x80) { objects.clear(); palettes.clear(); }
      presentation = { start: time, width, height, palette: data[9], objects: [] };
      for (let i = 0, p = 11; i < data[10] && p + 8 <= data.length; i++) {
        presentation.objects.push({ id: u16(data, p), x: u16(data, p + 4), y: u16(data, p + 6) });
        p += data[p + 3] & 0x80 ? 16 : 8;
      }
    } else if (type === 0x14 && data.length >= 2) {
      const existing = palettes.get(data[0]);
      const palette = existing ? existing.slice() : new Uint8ClampedArray(1024);
      for (let j = 2; j + 4 < data.length; j += 5) {
        const y = 1.164 * (data[j + 1] - 16), cr = data[j + 2] - 128, cb = data[j + 3] - 128;
        palette.set(new Uint8ClampedArray([y + 1.793 * cr, y - 0.213 * cb - 0.533 * cr, y + 2.112 * cb, data[j + 4]]), data[j] * 4);
      }
      palettes.set(data[0], palette);
    } else if (type === 0x15 && data.length >= 4) {
      const id = u16(data, 0);
      if (data[3] & 0x80) {
        if (data.length < 11) continue;
        const width = u16(data, 7), height = u16(data, 9);
        if (validSize(width, height)) objects.set(id, { width, height, parts: [data.subarray(11)] });
      } else {
        objects.get(id)?.parts.push(data.subarray(4));
      }
    } else if (type === 0x80 && presentation) {
      const current = presentation;
      const previous = cues.at(-1);
      if (previous && previous.end > current.start) previous.end = current.start;
      const palette = palettes.get(current.palette);
      const layers = palette ? current.objects.flatMap(({ id, x, y }) => {
        const object = objects.get(id);
        if (!object) return [];
        const { width, height } = object;
        const parts = object.parts.slice();
        return [{ x, y, width, height, rgba: () => pgsPixels(width, height, parts, palette) }];
      }) : [];
      if (layers.length) cues.push({ ...current, end: Infinity, layers });
      presentation = undefined;
    }
  }
  return cues;
}

function dvdPixels(bytes: Uint8Array, width: number, height: number, fields: number[], palette: Uint8ClampedArray) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let field = 0; field < 2; field++) {
    let nibble = fields[field] * 2;
    const read = () => {
      const high = (nibble & 1) === 0;
      const byte = bytes[nibble++ >> 1];
      return high ? byte >> 4 : byte & 15;
    };
    for (let y = field; y < height && nibble < bytes.length * 2; y += 2) {
      let x = 0;
      while (x < width && nibble < bytes.length * 2) {
        let run = read();
        if (run < 4) {
          run = run * 16 + read();
          if (run < 16) run = run * 16 + read();
          if (run < 64) run = run * 16 + read();
        }
        const count = Math.min(run >> 2 || width - x, width - x);
        paintRun(rgba, (y * width + x) * 4, count, palette, run & 3);
        x += count;
      }
      nibble += nibble & 1;
    }
  }
  return rgba;
}

function dvdPicture(bytes: Uint8Array, colors: number[], start: number, end: number, width: number, height: number) {
  if (bytes.length < 10) return;
  let control = u16(bytes, 2);
  const rleEnd = control;
  let paletteIds = 0x0123, alpha = 0xfff0;
  let x = 0, y = 0, imageWidth = 0, imageHeight = 0, shown = start;
  let fields = [0, 0];
  while (control >= 4 && control + 4 < bytes.length) {
    const at = start + u16(bytes, control) * 1024 / 90_000;
    const next = u16(bytes, control + 2);
    let stop = false;
    for (let cursor = control + 4; cursor < bytes.length && !stop;) {
      switch (bytes[cursor++]) {
        case 0: case 1: shown = at; break;
        case 2: if (at > shown) end = Math.min(end, at); break;
        case 3: paletteIds = u16(bytes, cursor); cursor += 2; break;
        case 4: alpha = u16(bytes, cursor); cursor += 2; break;
        case 5:
          x = u16(bytes, cursor) >> 4;
          imageWidth = (u16(bytes, cursor + 1) & 4095) - x + 1;
          y = u16(bytes, cursor + 3) >> 4;
          imageHeight = (u16(bytes, cursor + 4) & 4095) - y + 1;
          cursor += 6;
          break;
        case 6: fields = [u16(bytes, cursor), u16(bytes, cursor + 2)]; cursor += 4; break;
        case 7: cursor += u16(bytes, cursor); stop = true; break;
        default: stop = true;
      }
    }
    if (next <= control) break;
    control = next;
  }
  if (!validSize(imageWidth, imageHeight) || fields.some(offset => offset < 4 || offset >= rleEnd) || shown >= end) return;
  const palette = new Uint8ClampedArray(16);
  for (let i = 0; i < 4; i++) {
    const color = colors[(paletteIds >> (i * 4)) & 15] ?? 0xffffff;
    palette.set([(color >> 16) & 255, (color >> 8) & 255, color & 255, ((alpha >> (i * 4)) & 15) * 17], i * 4);
  }
  const layer = { x, y, width: imageWidth, height: imageHeight, rgba: () => dvdPixels(bytes.subarray(0, rleEnd), imageWidth, imageHeight, fields, palette) };
  return { start: shown, end, width, height, layers: [layer] } satisfies BitmapCue;
}

function dvdPacket(bytes: Uint8Array, start: number, limit: number, stream: number) {
  const packet = new Uint8Array(65_535);
  let total = 0;
  for (let offset = start; offset + 10 < limit;) {
    if (u32(bytes, offset) !== 0x1bd) { offset++; continue; }
    const end = offset + 6 + u16(bytes, offset + 4);
    const data = offset + 9 + bytes[offset + 8];
    if (end > limit || data >= end) break;
    if (bytes[data] === 0x20 + stream) {
      const part = bytes.subarray(data + 1, Math.min(end, data + 1 + packet.length - total));
      packet.set(part, total);
      total += part.length;
      if (total >= 2 && total >= u16(packet, 0)) return packet.slice(0, u16(packet, 0));
    }
    offset = end;
  }
  return null;
}

function dvdProperties(index: string) {
  const size = /^size:\s*(\d+)\s*x\s*(\d+)/mi.exec(index);
  const width = Number(size?.[1] || 720), height = Number(size?.[2] || 480);
  if (!validSize(width, height)) throw new Error('Invalid VobSub canvas size.');
  const colors = (/^palette:\s*(.+)$/mi.exec(index)?.[1] || '').split(',').map(color => parseInt(color.trim(), 16));
  return { width, height, colors };
}

export function decodeMatroskaBitmaps(bytes: Uint8Array): BitmapCue[] {
  function vint(offset: number, keepMarker = false) {
    const first = bytes[offset];
    if (!first) throw new Error('Invalid Matroska element.');
    const length = Math.clz32(first) - 23;
    if (offset + length > bytes.length) throw new Error('Truncated Matroska element.');
    let value = keepMarker ? first : first & ((128 >> (length - 1)) - 1);
    for (let i = 1; i < length; i++) value = value * 256 + bytes[offset + i];
    return { value, length, unknown: length === 8 && value >= 2 ** 56 - 1 };
  }
  function* elements(from: number, limit: number) {
    while (from < limit) {
      const type = vint(from, true);
      const length = vint(from + type.length);
      const start = from + type.length + length.length;
      const end = length.unknown ? limit : start + length.value;
      if (end > limit || end < start) throw new Error('Truncated Matroska subtitle.');
      yield { type: type.value, start, end };
      from = end;
    }
  }
  const integer = (start: number, end: number) => {
    let value = 0;
    for (let p = start; p < end; p++) value = value * 256 + bytes[p];
    return value;
  };
  const text = (start: number, end: number) => new TextDecoder().decode(bytes.subarray(start, end));
  let codec = '', privateData = '', track = 1, scale = 1_000_000;
  const packets: Array<{ time: number; duration?: number; bytes: Uint8Array }> = [];
  for (const segment of elements(0, bytes.length)) {
    if (segment.type !== 0x18538067) continue;
    for (const section of elements(segment.start, segment.end)) {
      if (section.type === 0x1549a966) {
        for (const field of elements(section.start, section.end)) if (field.type === 0x2ad7b1) scale = integer(field.start, field.end);
      }
      if (section.type === 0x1654ae6b) for (const item of elements(section.start, section.end)) {
        if (item.type !== 0xae) continue;
        for (const field of elements(item.start, item.end)) {
          if (field.type === 0x86) codec = text(field.start, field.end);
          if (field.type === 0xd7) track = integer(field.start, field.end);
          if (field.type === 0x63a2) privateData = text(field.start, field.end);
        }
      }
      if (section.type !== 0x1f43b675) continue;
      let cluster = 0;
      const readBlock = (start: number, end: number, duration?: number) => {
        const number = vint(start);
        const position = start + number.length;
        if (number.value !== track || position + 3 > end || bytes[position + 2] & 6) return;
        const relative = (u16(bytes, position) << 16) >> 16;
        packets.push({ time: (cluster + relative) * scale / 1e9, duration: duration === undefined ? undefined : duration * scale / 1e9,
          bytes: bytes.subarray(position + 3, end) });
      };
      for (const field of elements(section.start, section.end)) {
        if (field.type === 0xe7) cluster = integer(field.start, field.end);
        if (field.type === 0xa3) readBlock(field.start, field.end);
        if (field.type === 0xa0) {
          const fields = [...elements(field.start, field.end)];
          const block = fields.find(value => value.type === 0xa1);
          const duration = fields.find(value => value.type === 0x9b);
          if (block) readBlock(block.start, block.end, duration ? integer(duration.start, duration.end) : undefined);
        }
      }
    }
  }
  if (codec === 'S_VOBSUB') {
    const { width, height, colors } = dvdProperties(privateData);
    return packets.flatMap((packet, i) => {
      const end = packet.duration ? packet.time + packet.duration : packets[i + 1]?.time ?? packet.time + 8;
      const cue = dvdPicture(packet.bytes, colors, packet.time, end, width, height);
      return cue ? [cue] : [];
    });
  }
  if (codec === 'S_HDMV/PGS') {
    const segments: Uint8Array[] = [];
    let size = 0;
    for (const packet of packets) for (let start = 0; start + 3 <= packet.bytes.length;) {
      const end = start + 3 + u16(packet.bytes, start + 1);
      if (end > packet.bytes.length) break;
      const segment = new Uint8Array(10 + end - start);
      segment.set([80, 71]);
      new DataView(segment.buffer).setUint32(2, Math.max(0, Math.round(packet.time * 90_000)));
      segment.set(packet.bytes.subarray(start, end), 10);
      segments.push(segment);
      size += segment.length;
      start = end;
    }
    const pgs = new Uint8Array(size);
    let offset = 0;
    for (const segment of segments) { pgs.set(segment, offset); offset += segment.length; }
    return decodePgs(pgs);
  }
  return [];
}

export function decodeVobSub(bytes: Uint8Array, index: string): BitmapCue[] {
  const { width, height, colors } = dvdProperties(index);
  const preferredStream = Number(/^langidx:\s*(\d+)/mi.exec(index)?.[1] || 0);
  let stream = preferredStream;
  const entries = [];
  for (const line of index.split(/\r?\n/)) {
    const language = /^id:\s*[^,]+,\s*index:\s*(\d+)/i.exec(line.trim());
    if (language) stream = Number(language[1]);
    const match = /^timestamp:\s*(\d+):(\d+):(\d+):(\d+),\s*filepos:\s*([0-9a-f]+)/i.exec(line.trim());
    if (match) entries.push({ stream, position: parseInt(match[5], 16), time: Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000 });
  }
  const positions = [...new Set(entries.map(entry => entry.position))].sort((a, b) => a - b);
  const limits = new Map(positions.map((position, i) => [position, positions[i + 1] ?? bytes.length]));
  const selected = entries.filter(entry => entry.stream === preferredStream);
  return selected.flatMap((entry, i) => {
    if (entry.position >= bytes.length) return [];
    const packet = dvdPacket(bytes, entry.position, Math.min(bytes.length, limits.get(entry.position)!, entry.position + 512 * 1024), entry.stream);
    if (!packet) return [];
    const cue = dvdPicture(packet, colors, entry.time, selected[i + 1]?.time ?? entry.time + 8, width, height);
    return cue ? [cue] : [];
  });
}
