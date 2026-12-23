import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let filePath = path.join(rootDir, decodeURIComponent(reqUrl.pathname));

      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        filePath = path.join(rootDir, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, origin: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function readComputed(page, selector, probeHtml) {
  return page.evaluate(({ sel, probe }) => {
    let container = null;
    try {
      if (probe) {
        container = document.createElement('div');
        container.setAttribute('data-specimen-probe', 'true');
        container.style.position = 'fixed';
        container.style.left = '-9999px';
        container.style.top = '0';
        container.style.visibility = 'hidden';
        container.innerHTML = probe;
        document.body.appendChild(container);
      }
      const root = container || document;
      const el = root.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        letterSpacing: cs.letterSpacing,
        fontVariantNumeric: cs.fontVariantNumeric,
        textTransform: cs.textTransform,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
      };
    } finally {
      if (container) container.remove();
    }
  }, { sel: selector, probe: probeHtml || null });
}

async function runSteps(page, origin, steps = []) {
  for (const step of steps) {
    if (step.goto) {
      await page.goto(`${origin}${step.goto}`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
    } else if (step.click) {
      const loc = page.locator(step.click).first();
      await loc.waitFor({ timeout: 15_000 });
      await loc.click();
    } else if (step.waitFor) {
      await page.locator(step.waitFor).first().waitFor({ timeout: 15_000 });
    } else if (step.waitForTimeout) {
      await page.waitForTimeout(step.waitForTimeout);
    }
  }
}

/**
 * Measure computed typography styles in Microsoft Edge against the built app directory.
 * Throws if any non-optional selector cannot be found.
 */
export async function measureTypography(repoRoot, config) {
  const builtDir = path.resolve(repoRoot, config.builtAppDir || 'dist');
  const measureCfg = config.measure;
  if (!measureCfg) return {};

  const scenarios = Array.isArray(measureCfg.scenarios) && measureCfg.scenarios.length > 0
    ? measureCfg.scenarios
    : (Array.isArray(measureCfg.targets) && measureCfg.targets.length > 0
      ? [{ id: 'default', route: '/', targets: measureCfg.targets }]
      : []);

  if (scenarios.length === 0) return {};
  if (!fs.existsSync(builtDir)) {
    throw new Error(`Built app directory not found: ${builtDir}. Run the project build first.`);
  }

  const { server, origin } = await startStaticServer(builtDir);
  let browser;
  const results = {};
  const missing = [];

  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({
      viewport: measureCfg.viewport || { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });

    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === origin || ['data:', 'blob:'].includes(url.protocol)
        ? route.continue()
        : route.abort();
    });

    let page = await context.newPage();
    page.setDefaultNavigationTimeout(60_000);
    page.setDefaultTimeout(15_000);

    for (const scenario of scenarios) {
      if (!scenario.continueFrom) {
        await page.close();
        page = await context.newPage();
        page.setDefaultNavigationTimeout(60_000);
        page.setDefaultTimeout(15_000);
        if (scenario.route) {
          await page.goto(`${origin}${scenario.route}`, { waitUntil: 'domcontentloaded' });
          await page.evaluate(() => document.fonts.ready);
        }
      }

      if (scenario.waitFor) {
        await page.locator(scenario.waitFor).first().waitFor({ timeout: 15_000 });
      }
      if (scenario.steps) {
        await runSteps(page, origin, scenario.steps);
        await page.evaluate(() => document.fonts.ready);
      }

      for (const target of scenario.targets || []) {
        if (target.waitFor && !target.optional && !target.probe) {
          await page.locator(target.waitFor).first().waitFor({ timeout: 15_000 });
        }
        const style = await readComputed(page, target.selector, target.probe);
        if (style) {
          results[target.id] = {
            ...style,
            found: true,
            scenario: scenario.id,
            selector: target.selector,
            probed: Boolean(target.probe),
          };
        } else if (target.optional) {
          results[target.id] = { found: false, optional: true, scenario: scenario.id, selector: target.selector };
        } else {
          missing.push(`${scenario.id}: target "${target.id}" (${target.selector})`);
        }
      }
    }

    await context.close();
  } finally {
    try {
      await browser?.close();
    } finally {
      await closeServer(server);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Measurement failed — required selector(s) not found in Edge:\n  - ${missing.join('\n  - ')}`);
  }

  return results;
}

/**
 * Measure rendered icon SVG sizes (rounded px width) in Microsoft Edge against the built app.
 * Returns { [iconName]: number[] } with sorted unique measured pixel sizes.
 */
export async function measureIconSizes(repoRoot, config) {
  const iconTargets = config.measure?.iconSizes || [];
  if (!Array.isArray(iconTargets) || iconTargets.length === 0) return {};

  const builtDir = path.resolve(repoRoot, config.builtAppDir || 'dist');
  if (!fs.existsSync(builtDir)) {
    throw new Error(`Built app directory not found: ${builtDir}. Run the project build first.`);
  }

  const { server, origin } = await startStaticServer(builtDir);
  let browser;
  const rawSizes = new Map();

  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });

    // Group icon targets by viewport so we only open one context per viewport size.
    const byViewport = new Map();
    for (const target of iconTargets) {
      const vp = target.viewport || config.measure?.viewport || { width: 1440, height: 900 };
      const key = `${vp.width}x${vp.height}`;
      const entry = byViewport.get(key) || { vp, targets: [] };
      entry.targets.push(target);
      byViewport.set(key, entry);
    }

    for (const { vp, targets } of byViewport.values()) {
      const context = await browser.newContext({
        viewport: vp,
        deviceScaleFactor: 1,
        colorScheme: 'light',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin || ['data:', 'blob:'].includes(url.protocol)
          ? route.continue()
          : route.abort();
      });

      const page = await context.newPage();
      page.setDefaultNavigationTimeout(60_000);
      page.setDefaultTimeout(15_000);
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);

      for (const target of targets) {
        if (!target.probe) {
          try {
            await page.locator(target.waitFor || target.selector).first().waitFor({ timeout: target.optional ? 3_000 : 10_000 });
          } catch {
            // Optional or absent selector; evaluate below will return null.
          }
        }
        const sizePx = await page.evaluate(({ sel, probe }) => {
          let container = null;
          try {
            if (probe) {
              container = document.createElement('div');
              container.setAttribute('data-specimen-icon-probe', 'true');
              container.style.position = 'fixed';
              container.style.left = '-9999px';
              container.style.top = '0';
              container.style.visibility = 'hidden';
              container.innerHTML = probe;
              document.body.appendChild(container);
            }
            const root = container || document;
            const el = root.querySelector(sel);
            if (!el) return null;
            const rect = el.getBoundingClientRect();
            const px = Math.round(rect.width);
            return px > 0 ? px : null;
          } finally {
            if (container) container.remove();
          }
        }, { sel: target.selector, probe: target.probe || null });

        if (sizePx !== null) {
          for (const iconName of target.icons || []) {
            const set = rawSizes.get(iconName) || new Set();
            set.add(sizePx);
            rawSizes.set(iconName, set);
          }
        }
      }

      await context.close();
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await closeServer(server);
    }
  }

  const out = {};
  for (const [name, set] of rawSizes.entries()) {
    out[name] = Array.from(set).sort((a, b) => a - b);
  }
  return out;
}
