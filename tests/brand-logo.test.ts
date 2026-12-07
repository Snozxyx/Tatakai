import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';

test('logo previews, committed app logos, and favicons honor choices across content modes', () => {
  const result = spawnSync(process.execPath, ['tests/fixtures/brand-logo.tsx'], { cwd: process.cwd(), encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
  expect(result.stdout).toContain('BRAND_LOGO_PREVIEW_SAVE_MODE_RELOAD_OK');
}, 35000);
