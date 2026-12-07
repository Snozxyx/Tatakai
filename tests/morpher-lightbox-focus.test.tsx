import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';

test('Media loading and zoom retain toolbar focus, and dismissal restores the opener', () => {
  const result = spawnSync(process.execPath, ['tests/fixtures/morpher-lightbox-focus.tsx'], { cwd: process.cwd(), encoding: 'utf8', timeout: 25000 });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
  expect(result.stdout).toContain('MORPHER_LIGHTBOX_FOCUS_OK');
}, 30000);
