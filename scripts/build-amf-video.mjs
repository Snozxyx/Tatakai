import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('The AMF benchmark requires Windows x64.');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sdk = path.resolve(process.env.AMF_SDK || path.join(root, '.cache/amf-sdk'));
const headers = path.join(sdk, 'amf/public/include');
await fs.access(path.join(headers, 'components/HQScaler.h')).catch(() => {
  throw new Error('Set AMF_SDK to an AMD AMF SDK checkout containing amf/public/include.');
});
const out = path.join(root, '.cache/amf-video');
const sharedInclude = path.join(root, '.cache/rtx-video-build/include');
const header = path.join(sharedInclude, 'nlohmann/json.hpp');
await fs.mkdir(path.dirname(header), { recursive: true });
await fs.access(header).catch(async () => {
  const response = await fetch('https://raw.githubusercontent.com/nlohmann/json/v3.11.3/single_include/nlohmann/json.hpp');
  if (!response.ok) throw new Error('Could not acquire the pinned JSON header.');
  await fs.writeFile(header, Buffer.from(await response.arrayBuffer()));
});
if (createHash('sha256').update(await fs.readFile(header)).digest('hex') !== '9bea4c8066ef4a1c206b2be5a36302f8926f7fdc6087af5d20b417d0cf103ea6') {
  throw new Error('Pinned JSON header checksum mismatch.');
}
await fs.mkdir(out, { recursive: true });
const args = ['/nologo', '/std:c++17', '/EHsc', '/MT', '/O2', '/DTATAKAI_AMF', `/I${headers}`, `/I${sharedInclude}`,
  path.join(root, 'desktop/runtime/rtx-video/native/main.cpp'), `/Fo${path.join(out, 'main.obj')}`, `/Fe${path.join(out, 'tatakai-amf-video.exe')}`,
  '/link', 'd3d11.lib', 'dxgi.lib', 'dxguid.lib', 'ole32.lib'];
await new Promise((resolve, reject) => {
  const child = spawn('cl.exe', args, { cwd: out, windowsHide: true, stdio: 'inherit' });
  child.on('error', reject);
  child.on('close', code => code === 0 ? resolve() : reject(new Error(`AMF helper compilation failed (${code}). Use an x64 Developer shell.`)));
});
