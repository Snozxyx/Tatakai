import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('custom theme loading, editor drafts, saves, and profile recovery stay consistent', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/profile-theme-editor.tsx', import.meta.url))], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8', timeout: 25000,
  });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
  expect(result.stdout).toContain('PROFILE_THEME_EDITOR_OK');
}, 30000);

test('iframe previews update in place, keep valid CSS, and authenticate editor actions', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/profile-theme-frame.tsx', import.meta.url))], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8', timeout: 25000,
  });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
  expect(result.stdout).toContain('PROFILE_THEME_FRAME_OK');
}, 30000);
