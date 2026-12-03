/**
 * Captures the empty, first-run Projects page in explicit light and dark modes.
 * Run: npm run capture:readme-screenshots
 * Output: docs/images/home-light.png and docs/images/home-dark.png
 * Edit SHOWCASE below to change the route, viewport, or expected content.
 * Uses fresh browser storage; never reads existing projects or external services.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOWCASE = {
  route: '/',
  viewport: { width: 1440, height: 900 },
  heading: 'Make a plan. Make the cut.',
  emptyMessage: 'No projects yet',
};
const captures = new Map();
let mainText;
const started = performance.now();
let server;
let browser;

try {
  server = await createServer({
    root,
    configFile: path.join(root, 'vite.config.ts'),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  // Vite 8's server.listen() treats 0 as its default port. Its HTTP server
  // retains Node's port-0 semantics and Vite's initialization wrapper.
  const listening = once(server.httpServer, 'listening');
  server.httpServer.listen(0, '127.0.0.1');
  await listening;
  const address = server.httpServer.address();
  assert(address && typeof address !== 'string', 'Vite must expose a local port');
  const origin = `http://127.0.0.1:${address.port}`;
  console.log(`Capture server: ${origin}; node PID: ${process.pid}`);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({
    viewport: SHOWCASE.viewport,
    deviceScaleFactor: 1,
    colorScheme: theme,
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin || ['data:', 'blob:'].includes(url.protocol)
      ? route.continue()
      : route.abort();
  });
  const page = await context.newPage();
  // A cold Vite transform includes the optional 3D workspace dependencies.
  page.setDefaultNavigationTimeout(120_000);
  page.setDefaultTimeout(60_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'));
  await page.goto(`${origin}${SHOWCASE.route}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: SHOWCASE.heading }).waitFor();
  await page.getByText(SHOWCASE.emptyMessage, { exact: true }).waitFor();
  await page.getByRole('radio', { name: `${theme === 'light' ? 'Light' : 'Dark'} theme`, exact: true }).click();
  await page.mouse.move(0, 0);
  await page.waitForFunction(theme =>
    document.documentElement.classList.contains('dark') === (theme === 'dark') &&
    document.documentElement.style.colorScheme === theme &&
    localStorage.getItem('plankplan-studio-theme') === theme, theme);
  // Consent is currently absent; reject it through its control if introduced.
  const reject = page.getByRole('button', { name: /^Reject( all)?$/i });
  if (await reject.isVisible()) await reject.click();
  // Capture-only styling: never alter app source to remove development UI.
  await page.addStyleTag({ content: `
    [data-tanstack-router-devtools], .tsr-devtools-container,
    #react-query-devtools, vite-error-overlay { display: none !important; }
  ` });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  assert.equal(await page.getByRole('dialog').count(), 0, 'Unexpected dialog');
  assert.equal(await page.getByRole('alert').count(), 0, 'Unexpected alert');
  assert.deepEqual(errors, [], 'Browser runtime errors');
  const text = await page.locator('main').innerText();
  if (mainText === undefined) mainText = text;
  else assert.equal(text, mainText, 'Visible main text differs between themes');
  captures.set(theme, await page.screenshot({ fullPage: false, animations: 'disabled' }));
  await context.close();
  }
  const light = captures.get('light');
  const dark = captures.get('dark');
  assert.equal(light.readUInt32BE(16), dark.readUInt32BE(16), 'PNG widths differ');
  assert.equal(light.readUInt32BE(20), dark.readUInt32BE(20), 'PNG heights differ');
  console.log(`Matching main text; PNG dimensions: ${light.readUInt32BE(16)}x${light.readUInt32BE(20)}`);
} finally {
  try {
    await browser?.close();
  } finally {
    await server?.close();
  }
  console.log(`Capture and cleanup: ${((performance.now() - started) / 1000).toFixed(1)}s`);
}

await mkdir(path.join(root, 'docs/images'), { recursive: true });
for (const [theme, buffer] of captures) {
  await writeFile(path.join(root, `docs/images/home-${theme}.png`), buffer);
}
