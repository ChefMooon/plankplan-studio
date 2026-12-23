import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { stripComments } from './css-extract.mjs';

async function loadFromRepo(requireFromRepo, pkgName, repoRoot) {
  let pkgJsonPath = null;
  try {
    pkgJsonPath = requireFromRepo.resolve(`${pkgName}/package.json`);
  } catch {
    pkgJsonPath = null;
  }
  if (pkgJsonPath) {
    try {
      const pkgDir = path.dirname(pkgJsonPath);
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const exp = pkg.exports?.['.'];
      const esmRel = exp && typeof exp === 'object'
        ? (typeof exp.import === 'string' ? exp.import : exp.import?.default)
        : null;
      const candidate = esmRel || pkg.module;
      if (candidate) {
        const esmAbs = path.resolve(pkgDir, candidate);
        if (fs.existsSync(esmAbs)) return await import(pathToFileURL(esmAbs).href);
      }
    } catch {
      // Fall through to resolve/require below.
    }
  }
  let resolved;
  try {
    resolved = requireFromRepo.resolve(pkgName);
  } catch {
    throw new Error(`Could not resolve "${pkgName}" from target repo (${repoRoot}).`);
  }
  try {
    return await import(pathToFileURL(resolved).href);
  } catch {
    return requireFromRepo(pkgName);
  }
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Scan source files for named imports from `packageName`.
 * Collects files, weights, and numeric sizes used across JSX call sites.
 */
export function extractPackageIconImports(srcFiles, packageName) {
  const escaped = escapeRegExp(packageName);
  const importRe = new RegExp(`import\\s+(type\\s+)?\\{([^}]+)\\}\\s+from\\s+['"]${escaped}['"]`, 'g');
  const map = new Map();

  for (const file of srcFiles) {
    if (!/\.(tsx?|jsx?)$/.test(file.relPath)) continue;
    const text = stripComments(fs.readFileSync(file.absPath, 'utf8'));
    const localNames = [];

    for (const m of text.matchAll(importRe)) {
      if (m[1]) continue;
      for (const raw of m[2].split(',')) {
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('type ')) continue;
        const [importedRaw, aliasRaw] = trimmed.split(/\s+as\s+/);
        const imported = importedRaw.trim();
        const local = (aliasRaw ?? importedRaw).trim();
        if (!imported) continue;
        localNames.push({ imported, local });
        const entry = map.get(imported) || {
          name: imported,
          files: new Set(),
          weights: new Set(),
          sizes: new Set(),
        };
        entry.files.add(file.relPath);
        map.set(imported, entry);
      }
    }

    for (const { imported, local } of localNames) {
      const entry = map.get(imported);
      const usageRe = new RegExp(`<${escapeRegExp(local)}\\b([^>]*)>`, 'g');
      for (const um of text.matchAll(usageRe)) {
        const attrs = um[1];
        const wm = /\bweight\s*=\s*["']([^"']+)["']/.exec(attrs);
        if (wm) entry.weights.add(wm[1]);
        const sm = /\bsize\s*=\s*(?:\{\s*(\d+(?:\.\d+)?)\s*\}|["'](\d+(?:\.\d+)?)["'])/.exec(attrs);
        if (sm) entry.sizes.add(Number(sm[1] ?? sm[2]));
      }
    }
  }

  return Array.from(map.keys())
    .sort((a, b) => a.localeCompare(b))
    .map((name) => {
      const entry = map.get(name);
      return {
        name,
        files: Array.from(entry.files).sort(),
        weights: Array.from(entry.weights).sort(),
        sizes: Array.from(entry.sizes).sort((a, b) => a - b),
      };
    });
}

/**
 * Render icons from an installed React icon package to static inline SVG markup,
 * preserving each icon's measured Edge size(s) (or explicit JSX size prop) and weight(s).
 * Never silently defaults unmeasured/unsized icons to 16px.
 */
export async function renderPackageIcons(repoRoot, libraryConfig, imports, measuredIconSizes = {}) {
  const pkgPath = path.join(repoRoot, 'package.json');
  const requireFromRepo = createRequire(pkgPath);
  const ReactMod = await loadFromRepo(requireFromRepo, 'react', repoRoot);
  const React = ReactMod?.default?.createElement ? ReactMod.default : ReactMod;
  const ReactDomServer = await loadFromRepo(requireFromRepo, 'react-dom/server', repoRoot);
  const renderToStaticMarkup = ReactDomServer.renderToStaticMarkup || ReactDomServer.default?.renderToStaticMarkup;
  if (!renderToStaticMarkup) {
    throw new Error(`Resolved "react-dom/server" from ${repoRoot} but could not find renderToStaticMarkup.`);
  }

  const mod = await loadFromRepo(requireFromRepo, libraryConfig.packageName, repoRoot);

  let version = '';
  try {
    const iconPkgJson = requireFromRepo(`${libraryConfig.packageName}/package.json`);
    version = iconPkgJson.version ? `v${iconPkgJson.version}` : '';
  } catch {
    version = '';
  }

  const icons = imports.map((item) => {
    const Comp = mod[item.name];
    const measured = measuredIconSizes[item.name];
    const hasMeasured = Array.isArray(measured) && measured.length > 0;
    const hasJsxSizes = item.sizes && item.sizes.length > 0;
    const sizeUnverified = !hasMeasured && !hasJsxSizes;
    const sizes = hasMeasured
      ? measured
      : (hasJsxSizes ? item.sizes : [libraryConfig.previewSize ?? libraryConfig.defaultSize ?? 16]);
    const effectiveWeights = item.weights && item.weights.length > 0
      ? item.weights
      : (libraryConfig.defaultWeight ? [libraryConfig.defaultWeight] : []);
    const renderWeight = effectiveWeights[0];

    const svgs = [];
    if (Comp) {
      for (const size of sizes) {
        const props = { size, 'aria-hidden': true };
        if (renderWeight) props.weight = renderWeight;
        svgs.push(renderToStaticMarkup(React.createElement(Comp, props)));
      }
    }

    return {
      ...item,
      sizes,
      size: sizes[0],
      sizeUnverified,
      sizeSource: hasMeasured ? 'measured' : (hasJsxSizes ? 'jsx' : 'unverified'),
      weights: effectiveWeights,
      svg: svgs[0] || '',
      svgs,
    };
  });

  return { version, icons };
}

/**
 * Read all SVG files from a directory and extract clean inline SVG markup + metadata.
 * Only strips standalone `width`, `height`, `class`, and `aria-hidden` attributes
 * (never matching inside hyphenated names like `stroke-width`).
 */
export function extractSvgFiles(repoRoot, dirConfig) {
  const absDir = path.join(repoRoot, dirConfig.dir);
  if (!fs.existsSync(absDir)) return [];

  const files = fs.readdirSync(absDir)
    .filter((f) => f.endsWith('.svg'))
    .sort((a, b) => a.localeCompare(b));

  const displaySize = dirConfig.displaySize ?? 20;

  return files.map((file) => {
    const raw = fs.readFileSync(path.join(absDir, file), 'utf8');
    const cleaned = raw
      .replace(/<\?xml[\s\S]*?\?>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim();

    const viewBox = /\bviewBox\s*=\s*["']([^"']+)["']/i.exec(cleaned)?.[1] ?? '0 0 24 24';
    const strokeWidth = /(?:^|\s)stroke-width\s*=\s*["']([^"']+)["']/i.exec(cleaned)?.[1] ?? '';

    const normalized = cleaned.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
      const stripped = attrs
        .replace(/(?:^|\s)(?:width|height|class|aria-hidden)\s*=\s*["'][^"']*["']/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return `<svg width="${displaySize}" height="${displaySize}" ${stripped} aria-hidden="true">`.replace(/\s+/g, ' ');
    });

    return {
      file,
      key: file.replace(/\.svg$/i, ''),
      size: displaySize,
      viewBox,
      strokeWidth,
      svg: normalized,
    };
  });
}

function normalizeJsxAttrs(rawAttrs) {
  const jsxAttrMap = {
    strokeWidth: 'stroke-width',
    strokeLinecap: 'stroke-linecap',
    strokeLinejoin: 'stroke-linejoin',
    strokeDasharray: 'stroke-dasharray',
    strokeMiterlimit: 'stroke-miterlimit',
    fillRule: 'fill-rule',
    clipRule: 'clip-rule',
    fillOpacity: 'fill-opacity',
    strokeOpacity: 'stroke-opacity',
    strokeDashoffset: 'stroke-dashoffset',
    stopColor: 'stop-color',
    stopOpacity: 'stop-opacity',
    floodColor: 'flood-color',
    floodOpacity: 'flood-opacity',
    lightingColor: 'lighting-color',
    clipPath: 'clip-path',
    textAnchor: 'text-anchor',
    dominantBaseline: 'dominant-baseline',
    alignmentBaseline: 'alignment-baseline',
    fontFamily: 'font-family',
    fontSize: 'font-size',
    fontWeight: 'font-weight',
    letterSpacing: 'letter-spacing',
    vectorEffect: 'vector-effect',
    shapeRendering: 'shape-rendering',
    paintOrder: 'paint-order',
    markerStart: 'marker-start',
    markerMid: 'marker-mid',
    markerEnd: 'marker-end',
    pointerEvents: 'pointer-events',
    colorInterpolationFilters: 'color-interpolation-filters',
    xlinkHref: 'xlink:href',
  };

  let out = rawAttrs;
  for (const [jsx, html] of Object.entries(jsxAttrMap)) {
    out = out.replace(new RegExp(`(?<=^|\\s)${jsx}=`, 'g'), `${html}=`);
  }
  out = out
    .replace(/(?:^|\s)className\s*=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\})/g, ' ')
    .replace(/(?:^|\s)aria-hidden\s*=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\})/g, ' ')
    .replace(/(?:^|\s)focusable\s*=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\})/g, ' ')
    .replace(/=\{\s*(-?[\d.]+)\s*\}/g, '="$1"')
    .replace(/=\{\s*['"]([^'"]+)['"]\s*\}/g, '="$1"')
    .replace(/(?:^|\s)(?:width|height)\s*=\s*\{[^}]*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

function mergeSvgAttrs(baseAttrsStr, cssAttrs = {}, defaultSize = 20) {
  const attrMap = new Map();
  for (const m of baseAttrsStr.matchAll(/([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*["']([^"']*)["']/g)) {
    attrMap.set(m[1], m[2]);
  }
  // Apply CSS-derived presentation attributes when not already present on the SVG.
  for (const [k, v] of Object.entries(cssAttrs)) {
    if (!attrMap.has(k)) attrMap.set(k, v);
  }
  if (!attrMap.has('width')) attrMap.set('width', String(cssAttrs.width ?? defaultSize));
  if (!attrMap.has('height')) attrMap.set('height', String(cssAttrs.height ?? defaultSize));
  attrMap.set('aria-hidden', 'true');

  const preferredOrder = [
    'width',
    'height',
    'viewBox',
    'fill',
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
  ];
  const ordered = [];
  for (const k of preferredOrder) {
    if (attrMap.has(k)) {
      ordered.push(`${k}="${attrMap.get(k)}"`);
      attrMap.delete(k);
    }
  }
  for (const [k, v] of attrMap.entries()) {
    ordered.push(`${k}="${v}"`);
  }
  return ordered.join(' ');
}

function normalizeJsxSvg(rawSvg, cssAttrs = {}, defaultSize = 20) {
  const m = /^<svg\b([^>]*)>([\s\S]*)<\/svg>$/.exec(rawSvg.trim());
  if (!m) return rawSvg.trim();
  const baseAttrs = normalizeJsxAttrs(m[1]);
  const inner = m[2]
    .replace(/<([a-zA-Z0-9:-]+)\b([^>]*?)(\/?)>/g, (_, tag, attrs, slash) => {
      const normalized = normalizeJsxAttrs(attrs);
      return `<${tag}${normalized ? ` ${normalized}` : ''}${slash}>`;
    })
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .trim();
  const merged = mergeSvgAttrs(baseAttrs, cssAttrs, defaultSize);
  return `<svg ${merged}>${inner}</svg>`;
}

/** Index of the `>` that closes the JSX tag whose attributes start at `from`, or -1. */
function findTagEnd(text, from, limit) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < limit; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
    } else if (ch === '>' && depth === 0) {
      return i;
    }
  }
  return -1;
}

/** Class names of the JSX elements that enclose `pos`, outermost first. */
export function findAncestorClassNames(text, pos) {
  const stack = [];
  const classRe = /(?:^|\s)className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:`([^`]*)`|"([^"]*)"|'([^']*)'))/;
  const tagRe = /<(\/?)([A-Za-z][A-Za-z0-9_.:-]*|(?=>))/g;
  let m;
  while ((m = tagRe.exec(text)) && m.index < pos) {
    const [, closing, name] = m;
    if (closing) {
      const open = stack.map((el) => el.name).lastIndexOf(name);
      if (open >= 0) stack.length = open;
      continue;
    }
    // `useState<string>` and `a<b` are not elements.
    if (/[A-Za-z0-9_$\])]/.test(text[m.index - 1] || '')) continue;
    const end = findTagEnd(text, tagRe.lastIndex, pos);
    if (end < 0) continue;
    const attrs = text.slice(tagRe.lastIndex, end);
    tagRe.lastIndex = end + 1;
    if (attrs.trimEnd().endsWith('/')) continue;
    const found = classRe.exec(attrs);
    const value = found ? found.slice(1).find((v) => v !== undefined) : '';
    stack.push({ name, classes: value.split(/\s+/).filter(Boolean) });
  }
  return stack.flatMap((el) => el.classes);
}

/**
 * Automatically extract static inline `<svg>` elements from configured component files.
 * - Matches `<svg>` case-sensitively so custom `<Svg>` wrappers aren't misparsed.
 * - Expands local single-wrapper components like `const Svg = ({ children }) => <svg ...>{children}</svg>`.
 * - Resolves CSS-defined presentation attributes (`fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`)
 *   from the parent element's `className` using `svgCssRules`.
 */
export function extractStaticInlineSvgs(repoRoot, relFiles, metaByName = {}, svgCssRules = new Map()) {
  const extracted = [];
  const skippedDynamic = [];

  for (const rel of relFiles) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const text = stripComments(fs.readFileSync(abs, 'utf8'));
    const baseName = path.basename(rel, path.extname(rel));

    // 1. Detect a local `<Svg>` wrapper component if present.
    const wrapperMatch = /(?:const|function)\s+([A-Z][A-Za-z0-9_]*)\b[\s\S]{0,160}?<svg\b([^>]*)>\s*\{children\}\s*<\/svg>/.exec(text);
    if (wrapperMatch) {
      const wrapperName = wrapperMatch[1];
      const wrapperAttrs = normalizeJsxAttrs(wrapperMatch[2]);
      const exportRe = new RegExp(`export\\s+(?:const|function)\\s+([A-Z][A-Za-z0-9_]*)\\b[\\s\\S]{0,100}?<${wrapperName}\\b([^>]*)>([\\s\\S]*?)<\\/${wrapperName}>`, 'g');
      let foundWrapped = 0;
      for (const em of text.matchAll(exportRe)) {
        const compName = em[1];
        const inner = em[3].trim();
        if (/\{/.test(inner)) {
          skippedDynamic.push(rel);
          continue;
        }
        const meta = metaByName[compName] ?? metaByName[baseName] ?? {};
        const cssAttrs = meta.cssClass ? (svgCssRules.get(meta.cssClass) || {}) : {};
        const size = cssAttrs.width ? Number(cssAttrs.width) : (meta.size ?? 18);
        const merged = mergeSvgAttrs(wrapperAttrs, cssAttrs, size);
        const svg = `<svg ${merged}>${inner.replace(/\s+/g, ' ').replace(/>\s+</g, '><')}</svg>`;
        const viewBox = /\bviewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 24 24';
        const strokeWidth = /(?:^|\s)stroke-width="([^"]+)"/.exec(svg)?.[1] ?? '';

        extracted.push({
          name: meta.name ?? compName,
          sourceFile: rel,
          size,
          viewBox,
          strokeWidth,
          flags: meta.flags ?? [],
          usage: meta.usage ?? `<code>${path.basename(rel)}</code>`,
          svg,
          autoExtracted: true,
        });
        foundWrapped += 1;
      }
      if (foundWrapped > 0) continue;
    }

    // 2. Direct case-sensitive `<svg>...</svg>` elements.
    const svgs = [...text.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)];
    if (svgs.length === 0) continue;

    const declMatches = [...text.matchAll(/(?:function|const)\s+([A-Z][A-Za-z0-9_]*)\s*[=(]/g)];
    const rawNames = svgs.map((m, index) => {
      const pos = m.index ?? 0;
      if (svgs.length === 1) return baseName;
      const before = declMatches.filter((fn) => (fn.index ?? 0) < pos);
      return before.length > 0 ? before[before.length - 1][1] : `${baseName} (${index + 1})`;
    });
    const nameTotals = new Map();
    for (const n of rawNames) nameTotals.set(n, (nameTotals.get(n) || 0) + 1);
    const nameSeen = new Map();

    svgs.forEach((m, index) => {
      const raw = m[0];
      const inner = m[2];
      const pos = m.index ?? 0;

      const normalizedInnerCheck = inner.replace(/=\{\s*(?:-?[\d.]+|['"][^'"]*['"])\s*\}/g, '=""');
      if (/\{/.test(normalizedInnerCheck)) {
        skippedDynamic.push(rel);
        return;
      }

      const rawName = rawNames[index];
      let name = rawName;
      if ((nameTotals.get(rawName) || 0) > 1) {
        const nextIdx = (nameSeen.get(rawName) || 0) + 1;
        nameSeen.set(rawName, nextIdx);
        name = `${rawName} (${nextIdx})`;
      }

      // Only elements that actually enclose the svg can style it through `.name svg`.
      const parentClasses = findAncestorClassNames(text, pos);

      const meta = metaByName[name] ?? metaByName[baseName] ?? {};
      let cssAttrs = {};
      for (const cls of parentClasses) {
        if (svgCssRules.has(cls)) cssAttrs = { ...cssAttrs, ...svgCssRules.get(cls) };
      }
      if (meta.cssClass && svgCssRules.has(meta.cssClass)) {
        cssAttrs = { ...cssAttrs, ...svgCssRules.get(meta.cssClass) };
      }

      const size = cssAttrs.width ? Number(cssAttrs.width) : (meta.size ?? 20);
      const svg = normalizeJsxSvg(raw, cssAttrs, size);
      const viewBox = /\bviewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 24 24';
      const strokeWidth = /(?:^|\s)stroke-width="([^"]+)"/.exec(svg)?.[1] ?? '';

      extracted.push({
        name: meta.name ?? name,
        sourceFile: rel,
        size,
        viewBox,
        strokeWidth,
        flags: meta.flags ?? [],
        usage: meta.usage ?? `<code>${path.basename(rel)}</code>`,
        svg,
        autoExtracted: true,
      });
    });
  }

  return { extracted, skippedDynamic };
}
