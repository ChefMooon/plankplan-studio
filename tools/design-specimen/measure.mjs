import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

async function loadChromium(repoRoot) {
  const pkgPath = path.join(repoRoot, 'package.json');
  const requireFromRepo = createRequire(pkgPath);
  let resolved;
  try {
    resolved = requireFromRepo.resolve('playwright');
  } catch {
    throw new Error(`Could not resolve "playwright" from target repo (${repoRoot}). Install playwright in the target repo before running measurements.`);
  }
  try {
    const mod = await import(pathToFileURL(resolved).href);
    if (mod?.chromium) return mod.chromium;
  } catch {
    // Fall back to CommonJS require below.
  }
  const mod = requireFromRepo('playwright');
  if (!mod?.chromium) {
    throw new Error(`Resolved "playwright" from ${repoRoot} but could not find chromium export.`);
  }
  return mod.chromium;
}

function newestMtimeMs(absPath, ignoreRe) {
  if (!fs.existsSync(absPath)) return 0;
  const stat = fs.statSync(absPath);
  if (stat.isFile()) return stat.mtimeMs;
  let newest = 0;
  for (const entry of fs.readdirSync(absPath, { withFileTypes: true })) {
    const child = path.join(absPath, entry.name);
    if (ignoreRe && ignoreRe.test(child.replace(/\\/g, '/'))) continue;
    const m = newestMtimeMs(child, ignoreRe);
    if (m > newest) newest = m;
  }
  return newest;
}

/** Whether generating the page would read the built app, so that a stale build matters. */
export function needsBuiltApp(repoRoot, config, options = {}) {
  if (config.css?.useBuiltCss === true) return true;
  const builtDir = path.resolve(repoRoot, config.builtAppDir || 'dist');
  if (!config.css?.specimenLinks?.length && fs.existsSync(builtDir)) return true;
  if (options.skipMeasure) return false;
  const measure = config.measure || {};
  const typography = !options.measurements
    && Boolean(measure.scenarios?.length || measure.targets?.length);
  const icons = !options.measuredIconSizes && Boolean(measure.iconSizes?.length);
  return typography || icons;
}

/**
 * Check whether the built app directory (`config.builtAppDir`) is older than
 * `index.html`, configured CSS files, or source files in `config.sources.codeDirs`.
 */
export function checkBuiltAppFreshness(repoRoot, config) {
  const builtDir = path.resolve(repoRoot, config.builtAppDir || 'dist');
  if (!fs.existsSync(builtDir)) {
    return { fresh: false, reason: `Built app directory not found: ${builtDir}. Run the project build first.` };
  }
  const builtMtime = newestMtimeMs(builtDir, null);
  const excludes = (config.sources?.excludePatterns || []).map((p) => new RegExp(p));
  const shouldIgnore = (p) => excludes.some((re) => re.test(p));

  const candidates = [
    path.join(repoRoot, 'index.html'),
    ...(config.sources?.cssFiles || []).map((f) => path.join(repoRoot, f)),
    ...(config.sources?.codeDirs || ['src']).map((d) => path.join(repoRoot, d)),
  ];

  let newestSrcPath = null;
  let newestSrcMtime = 0;
  const scan = (absPath) => {
    if (!fs.existsSync(absPath)) return;
    const rel = path.relative(repoRoot, absPath).replace(/\\/g, '/');
    if (shouldIgnore(rel)) return;
    const st = fs.statSync(absPath);
    if (st.isFile()) {
      if (st.mtimeMs > newestSrcMtime) {
        newestSrcMtime = st.mtimeMs;
        newestSrcPath = rel;
      }
      return;
    }
    for (const entry of fs.readdirSync(absPath, { withFileTypes: true })) {
      scan(path.join(absPath, entry.name));
    }
  };
  for (const c of candidates) scan(c);

  if (newestSrcPath && newestSrcMtime > builtMtime + 1000) {
    return {
      fresh: false,
      newestSource: newestSrcPath,
      reason: `Built app directory (${config.builtAppDir || 'dist'}) is older than source file ${newestSrcPath}. Run the project build first.`,
    };
  }
  return { fresh: true, newestSource: newestSrcPath };
}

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

export function launchOptions(config) {
  const channel = config.measure?.channel === undefined ? 'msedge' : config.measure.channel;
  return channel ? { channel, headless: true } : { headless: true };
}

/** A scenario plus the earlier ones it continues from, in the order they must run. */
export function scenarioChain(scenarios, id) {
  const index = scenarios.findIndex((s) => s.id === id);
  if (index < 0) throw new Error(`Unknown scenario "${id}" in measure.iconSizes.`);
  let start = index;
  while (start > 0 && scenarios[start].continueFrom) start -= 1;
  return scenarios.slice(start, index + 1);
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
    const chromium = await loadChromium(repoRoot);
    browser = await chromium.launch(launchOptions(config));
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

    if (config.measure?.measureDark) {
      const darkCtx = await browser.newContext({
        viewport: measureCfg.viewport || { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await darkCtx.route('**/*', (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin || ['data:', 'blob:'].includes(url.protocol)
          ? route.continue()
          : route.abort();
      });
      let darkPage = await darkCtx.newPage();
      darkPage.setDefaultNavigationTimeout(60_000);
      darkPage.setDefaultTimeout(15_000);
      const themeCfg = config.theme || { mode: 'class', className: 'dark' };
      const applyDark = async (p) => {
        // Colour transitions would otherwise still be running when styles are read.
        await p.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
        await p.evaluate((cfg) => {
          if (cfg.mode === 'attribute' && cfg.attribute) {
            document.documentElement.setAttribute(cfg.attribute, cfg.darkValue ?? 'dark');
          } else {
            document.documentElement.classList.add(cfg.className || 'dark');
          }
        }, themeCfg);
      };
      for (const scenario of scenarios) {
        if (!scenario.continueFrom) {
          await darkPage.close();
          darkPage = await darkCtx.newPage();
          darkPage.setDefaultNavigationTimeout(60_000);
          darkPage.setDefaultTimeout(15_000);
          if (scenario.route) {
            await darkPage.goto(`${origin}${scenario.route}`, { waitUntil: 'domcontentloaded' });
            await darkPage.evaluate(() => document.fonts.ready);
          }
        }
        await applyDark(darkPage);
        if (scenario.waitFor) {
          await darkPage.locator(scenario.waitFor).first().waitFor({ timeout: 15_000 });
        }
        if (scenario.steps) {
          await runSteps(darkPage, origin, scenario.steps);
          await applyDark(darkPage);
          await darkPage.evaluate(() => document.fonts.ready);
        }
        for (const target of scenario.targets || []) {
          const darkStyle = await readComputed(darkPage, target.selector, target.probe);
          if (darkStyle && results[target.id]) {
            results[target.id].dark = darkStyle;
          }
        }
      }
      await darkCtx.close();
    }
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

  const scenarios = config.measure?.scenarios || [];
  for (const target of iconTargets) {
    if (target.scenario) scenarioChain(scenarios, target.scenario);
  }

  const { server, origin } = await startStaticServer(builtDir);
  let browser;
  const rawSizes = new Map();

  try {
    const chromium = await loadChromium(repoRoot);
    browser = await chromium.launch(launchOptions(config));

    // Group icon targets by viewport + route/scenario so we minimize page navigations.
    const byGroup = new Map();
    for (const target of iconTargets) {
      const vp = target.viewport || config.measure?.viewport || { width: 1440, height: 900 };
      const scenarioKey = target.scenario ? `scenario:${target.scenario}` : `route:${target.route || '/'}`;
      const key = `${vp.width}x${vp.height}|${scenarioKey}`;
      const entry = byGroup.get(key) || {
        vp,
        route: target.route || '/',
        chain: target.scenario ? scenarioChain(scenarios, target.scenario) : [],
        targets: [],
      };
      entry.targets.push(target);
      byGroup.set(key, entry);
    }

    for (const { vp, route, chain, targets } of byGroup.values()) {
      const context = await browser.newContext({
        viewport: vp,
        deviceScaleFactor: 1,
        colorScheme: 'light',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await context.route('**/*', (routeObj) => {
        const url = new URL(routeObj.request().url());
        return url.origin === origin || ['data:', 'blob:'].includes(url.protocol)
          ? routeObj.continue()
          : routeObj.abort();
      });

      const page = await context.newPage();
      page.setDefaultNavigationTimeout(60_000);
      page.setDefaultTimeout(15_000);
      await page.goto(`${origin}${chain[0]?.route || route}`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      for (const scenario of chain) {
        if (scenario.waitFor) {
          await page.locator(scenario.waitFor).first().waitFor({ timeout: 15_000 });
        }
        if (scenario.steps) {
          await runSteps(page, origin, scenario.steps);
          await page.evaluate(() => document.fonts.ready);
        }
      }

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
