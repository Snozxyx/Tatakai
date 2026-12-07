import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const origin = process.argv[2] || 'http://127.0.0.1:8096';
const output = path.resolve('artifacts/foldable-support');
await mkdir(output, { recursive: true });
const results = [];
const rect = element => { const r = element.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true, ...(engine === chromium ? { channel: process.env.TATAKAI_FOLDABLE_BROWSER_CHANNEL || 'chromium' } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const cdp = engine === chromium ? await context.newCDPSession(page) : null;
    const send = async (method, parameters) => {
      let timer;
      try { return await Promise.race([cdp.send(method, parameters), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${method} timed out`)), 10000); })]); }
      finally { clearTimeout(timer); }
    };
    const screenshot = async filename => {
      // Playwright's mobile screenshot path resets device metrics and drops the hinge.
      if (cdp) {
        const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
        await writeFile(path.join(output, filename), Buffer.from(data, 'base64'));
      } else await page.screenshot({ path: path.join(output, filename) });
    };
    const metrics = async (width, height, feature) => {
      await page.setViewportSize({ width, height });
      if (cdp) {
        await send('Emulation.setDeviceMetricsOverride', {
          width, height, screenWidth: width, screenHeight: height, mobile: true, deviceScaleFactor: 1,
          ...(feature ? { displayFeature: feature } : {}), devicePosture: { type: feature ? 'folded' : 'continuous' },
        });
      }
    };
    const load = async mode => {
      await page.goto(`${origin}/tests/fixtures/foldable-layout.html?mode=${mode}`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-test-fold]').waitFor({ state: 'attached' });
    };
    await load('watch');
    for (const [width, height] of [[360, 800], [390, 844], [428, 926], [767, 900], [768, 900], [820, 1180], [1024, 768], [844, 390]]) {
      await metrics(width, height);
      await page.waitForFunction(expected => document.querySelector('[data-test-navigation]')?.textContent === expected, width < 768 ? 'Phone navigation' : 'Sidebar navigation');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${engine.name()} overflow at ${width}`);
      results.push({ engine: engine.name(), mode: 'flat', width, height, passed: true });
    }
    await metrics(390, 844);
    if (cdp) {
      await load('watch');
      await page.waitForFunction(() => document.querySelector('video').currentTime > 0.3);
      const start = await page.evaluate(() => { window.fixtureVideo = document.querySelector('video'); return window.fixtureVideo.currentTime; });
      await metrics(1114, 720, { orientation: 'vertical', offset: 540, maskLength: 34 });
      await page.waitForFunction(() => document.querySelector('[data-foldable-watch]')?.dataset.foldableWatch === 'split');
      const player = await page.locator('[data-test-player]').evaluate(rect), episodes = await page.locator('.foldable-watch-episodes').evaluate(rect);
      assert(player.right <= 540 && episodes.left >= 574 && episodes.right <= 1114);
      assert(await page.evaluate(start => window.fixtureVideo === document.querySelector('video') && window.fixtureVideo.currentTime >= start, start));
      await screenshot('watch-book.png');
      results.push({ engine: engine.name(), mode: 'book-watch', player, episodes, preservedVideo: true });
      await metrics(390, 844);
      await page.waitForFunction(() => document.querySelector('[data-test-fold]').textContent === 'flat');
      assert(await page.evaluate(() => window.fixtureVideo === document.querySelector('video')));
      await metrics(854, 720, { orientation: 'vertical', offset: 300, maskLength: 34 });
      await page.waitForFunction(() => document.querySelector('[data-foldable-watch]')?.dataset.foldableWatch === 'stacked');
      assert((await page.locator('[data-test-player]').evaluate(rect)).right <= 300);
      results.push({ engine: engine.name(), mode: 'narrow-book-watch', passed: true });
      await metrics(720, 1114, { orientation: 'horizontal', offset: 540, maskLength: 34 });
      await load('reader');
      await page.waitForFunction(() => document.querySelector('[data-reader-segment]')?.dataset.readerSegment === 'vertical');
      const scroll = await page.locator('[data-reader-scroll]').evaluate(rect), toolbar = await page.locator('.reader-tools').evaluate(rect);
      assert(scroll.bottom <= 540 && toolbar.bottom <= 540 && toolbar.top >= 0);
      await screenshot('reader-tabletop.png');
      results.push({ engine: engine.name(), mode: 'tabletop-reader', scroll, toolbar });
      await metrics(820, 900);
      await page.waitForFunction(() => document.querySelector('[data-test-fold]').textContent === 'flat');
      await page.locator('[data-reader-scroll]').evaluate(el => { el.scrollTop = 2000; });
      await page.waitForTimeout(100);
      const point = () => { const el = document.querySelector('[data-reader-scroll]'); return (el.scrollTop + el.clientHeight * 0.4) / el.querySelector('[data-page]').getBoundingClientRect().height; };
      const before = await page.evaluate(point);
      await metrics(1114, 720, { orientation: 'vertical', offset: 540, maskLength: 34 });
      await page.waitForFunction(() => document.querySelector('[data-test-fold]').textContent === 'horizontal');
      await page.waitForTimeout(100);
      assert(Math.abs(await page.evaluate(point) - before) < 0.005, 'Reader anchor changed across fold');
      const tools = await page.locator('.reader-tools').evaluate(rect);
      assert(tools.left >= 0 && tools.right <= 540 && tools.bottom <= 720);
      await page.locator('[data-test-sheet]').evaluate(el => { el.style.display = 'block'; });
      const sheet = await page.locator('[data-test-sheet]').evaluate(rect);
      assert(sheet.left >= 0 && sheet.right <= 540 && sheet.bottom <= 720);
      results.push({ engine: engine.name(), mode: 'book-reader', preservedPoint: true, tools, sheet });
      await page.evaluate(() => {
        for (const [name, value] of Object.entries({ sat: 44, sab: 34, sal: 24, sar: 16 })) document.documentElement.style.setProperty(`--${name}`, `${value}px`);
      });
      const safeSheet = await page.locator('[data-test-sheet]').evaluate(rect);
      assert(safeSheet.left >= 24 && safeSheet.top >= 44 && safeSheet.right <= 524 && safeSheet.bottom <= 686);
      await page.evaluate(() => { for (const name of ['sat', 'sab', 'sal', 'sar']) document.documentElement.style.removeProperty(`--${name}`); });
      results.push({ engine: engine.name(), mode: 'book-reader-safe-area', safeSheet });
      await page.locator('[data-test-sheet]').evaluate(el => { el.style.display = 'none'; });
      await page.getByRole('button', { name: 'Fullscreen', exact: true }).click();
      await page.waitForFunction(() => !!document.fullscreenElement);
      const readerFullscreen = await page.locator('[data-test-reader]').evaluate(rect);
      assert(readerFullscreen.right <= 540 && readerFullscreen.bottom <= 720);
      await page.evaluate(() => document.exitFullscreen());
      results.push({ engine: engine.name(), mode: 'book-reader-fullscreen', readerFullscreen });
      await load('fullscreen');
      const fullscreen = await page.locator('[data-test-fullscreen]').evaluate(rect);
      assert(fullscreen.right <= 540 && fullscreen.bottom <= 720);
      const controls = await page.locator('.mobile-player-bottom').evaluate(rect);
      assert(controls.left >= 0 && controls.right <= 540);
      assert.equal(await page.locator('.mobile-player-bottom > div').evaluate(el => getComputedStyle(el).flexDirection), 'column');
      await screenshot('fullscreen-book.png');
      results.push({ engine: engine.name(), mode: 'book-fullscreen', fullscreen, controls });
      await metrics(720, 1114, { orientation: 'horizontal', offset: 540, maskLength: 34 });
      await page.waitForFunction(() => document.querySelector('[data-test-fold]').textContent === 'vertical');
      assert((await page.locator('[data-test-fullscreen]').evaluate(rect)).bottom <= 540);
      results.push({ engine: engine.name(), mode: 'tabletop-fullscreen', passed: true });
    } else {
      await load('reader');
      assert.equal(await page.locator('[data-test-fold]').textContent(), 'flat');
      await screenshot('reader-webkit-phone.png');
      results.push({ engine: engine.name(), mode: 'unsupported-api-reader', passed: true });
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally { await browser.close(); }
}
await writeFile(path.join(output, 'browser-results.json'), JSON.stringify(results, null, 2));
console.log(`${results.length} browser checks passed in Chromium and WebKit.`);
