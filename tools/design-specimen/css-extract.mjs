import fs from 'node:fs';
import path from 'node:path';

export function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

export function removeMediaPrint(css) {
  let out = '';
  let i = 0;
  const re = /@media\s+print\s*\{/g;
  while (i < css.length) {
    re.lastIndex = i;
    const m = re.exec(css);
    if (!m) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, m.index);
    let depth = 1;
    let j = m.index + m[0].length;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    i = j;
  }
  return out;
}

/**
 * Split CSS declarations on `;` while ignoring semicolons inside quotes or parentheses
 * (e.g. `url("data:image/svg+xml;utf8,...")`).
 */
export function splitCssDeclarations(block) {
  const parts = [];
  let cur = '';
  let quote = null;
  let parenDepth = 0;
  for (let i = 0; i < block.length; i += 1) {
    const ch = block[i];
    if (quote) {
      cur += ch;
      if (ch === quote && block[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '(') {
      parenDepth += 1;
      cur += ch;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      cur += ch;
    } else if (ch === ';' && parenDepth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/**
 * Recursively inline local `@import` rules (skips remote, data and package imports, and cycles).
 * `options.rootDir` resolves root-absolute targets, `options.onFile(absPath)` is called for
 * each inlined file (imports before their importer) and `options.onMissing(target)` for
 * relative imports that do not exist.
 */
export function expandCssImports(cssText, baseDir, seen = new Set(), options = {}) {
  if (!baseDir) return cssText;
  const importRe = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi;
  return stripCssComments(cssText).replace(importRe, (full, _q1, u1, _q2, u2, rest) => {
    const target = (u1 || u2 || '').trim();
    if (!target || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return full;
    const rooted = target.startsWith('/');
    const abs = rooted && options.rootDir
      ? path.join(options.rootDir, target)
      : path.resolve(baseDir, target);
    const isFile = fs.existsSync(abs) && fs.statSync(abs).isFile();
    if (!isFile) {
      // A bare specifier that is not a sibling file is a package import; leave it alone.
      if (!rooted && !target.startsWith('.')) return full;
      options.onMissing?.(target);
      return '';
    }
    if (seen.has(abs)) return '';
    seen.add(abs);
    const inlined = expandCssImports(fs.readFileSync(abs, 'utf8'), path.dirname(abs), seen, options);
    options.onFile?.(abs);
    return wrapImport(inlined, rest);
  });
}

function wrapImport(css, conditions = '') {
  let rest = conditions.trim();
  if (!rest) return css;
  const layer = /^layer(?:\(\s*([^)]*?)\s*\))?(?=\s|$)/i.exec(rest);
  if (layer) rest = rest.slice(layer[0].length).trim();
  const supports = /^supports\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/i.exec(rest);
  if (supports) rest = rest.slice(supports[0].length).trim();
  let out = css;
  if (rest) out = `@media ${rest} {\n${out}\n}`;
  if (supports) out = `@supports (${supports[1]}) {\n${out}\n}`;
  if (layer) out = `@layer ${layer[1] || ''} {\n${out}\n}`;
  return out;
}

/**
 * Expand a list of CSS files and everything they import. Returns the cascade-ordered
 * expanded `texts`, the `files` to analyse (imported files included, each once) and
 * the relative imports that were `missing`.
 */
export function loadCssWithImports(repoRoot, cssFiles) {
  const seen = new Set();
  const files = new Map();
  const missing = [];
  const toRel = (abs) => path.relative(repoRoot, abs).replace(/\\/g, '/');
  const texts = [];
  for (const file of cssFiles) {
    const abs = path.resolve(file.absPath);
    if (seen.has(abs)) {
      files.set(abs, file);
      continue;
    }
    seen.add(abs);
    texts.push(expandCssImports(fs.readFileSync(abs, 'utf8'), path.dirname(abs), seen, {
      rootDir: repoRoot,
      onFile: (imported) => files.set(imported, { absPath: imported, relPath: toRel(imported) }),
      onMissing: (target) => missing.push(`${target} (imported from ${file.relPath})`),
    }));
    files.set(abs, file);
  }
  return { texts, files: Array.from(files.values()), missing };
}

function extractMatchingBlocks(css, headerRe) {
  const blocks = [];
  let rest = '';
  let i = 0;
  const re = new RegExp(headerRe.source, headerRe.flags.includes('g') ? headerRe.flags : `${headerRe.flags}g`);
  while (i < css.length) {
    re.lastIndex = i;
    const m = re.exec(css);
    if (!m) {
      rest += css.slice(i);
      break;
    }
    rest += css.slice(i, m.index);
    let depth = 1;
    let j = m.index + m[0].length;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    blocks.push(css.slice(m.index + m[0].length, j - 1));
    i = j;
  }
  return { blocks, rest };
}

function findBlockEnd(css, openIndex) {
  let depth = 1;
  let quote = null;
  for (let i = openIndex + 1; i < css.length; i += 1) {
    const ch = css[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return css.length;
}

/**
 * Unwrap `@layer` blocks and reorder them by cascade priority, lowest first: layers in
 * first-declared order, each layer's sublayers before its own rules, unlayered rules last.
 * The result can then be read as "the last declaration wins".
 */
export function applyLayerOrder(css) {
  const makeNode = () => ({ layers: new Map(), own: '' });
  const root = makeNode();
  let anonymous = 0;
  const child = (node, name) => name.split('.').map((part) => part.trim()).reduce((cur, part) => {
    if (!cur.layers.has(part)) cur.layers.set(part, makeNode());
    return cur.layers.get(part);
  }, node);

  const read = (text, node) => {
    const re = /@layer\b([^{};]*)([{;])/gi;
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      node.own += text.slice(last, m.index);
      const names = m[1].trim();
      if (m[2] === ';') {
        for (const name of names.split(',')) if (name.trim()) child(node, name.trim());
        last = re.lastIndex;
      } else {
        const end = findBlockEnd(text, re.lastIndex - 1);
        anonymous += 1;
        read(text.slice(re.lastIndex, end), child(node, names || `(anonymous ${anonymous})`));
        last = end + 1;
        re.lastIndex = last;
      }
    }
    node.own += text.slice(last);
  };
  const emit = (node) => [...Array.from(node.layers.values(), emit), node.own].join('\n');

  read(css, root);
  return emit(root);
}

/**
 * Extract theme tokens matching `tokenPrefix` from configured light and dark selector blocks,
 * plus `:root` inside `@media (prefers-color-scheme: dark)`.
 * Defaults to `:root` (light) and `.dark` (dark).
 */
export function extractTokens(cssText, tokenPrefix = '--', options = {}) {
  const expanded = options.baseDir
    ? expandCssImports(cssText, options.baseDir, new Set(), { rootDir: options.rootDir })
    : cssText;
  // Pull dark-scheme queries out before reordering layers, so a layered query stays dark.
  const { blocks, rest } = extractMatchingBlocks(
    removeMediaPrint(stripCssComments(expanded)),
    /@media(?![^{};]*\bnot\b)[^{};]*\(\s*prefers-color-scheme\s*:\s*dark\s*\)[^{};]*\{/gi,
  );
  const cleaned = applyLayerOrder(rest);
  const prefersDarkBlocks = blocks.map(applyLayerOrder);
  const light = new Map();
  const dark = new Map();

  const toList = (v, fallback) => (Array.isArray(v) ? v : (v ? [v] : fallback));
  const lightSels = toList(options.lightSelector, [':root']);
  const darkSels = toList(options.darkSelector, ['.dark']);
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const applySelectorMap = (sourceCss, selectors, target, suffix = '') => {
    for (const sel of selectors) {
      const re = new RegExp(`(?:^|[{}\\s,;])${escapeRe(sel)}${suffix}\\s*\\{([^}]+)\\}`, 'g');
      for (const m of sourceCss.matchAll(re)) {
        for (const part of splitCssDeclarations(m[1])) {
          const colon = part.indexOf(':');
          if (colon === -1) continue;
          const key = part.slice(0, colon).trim();
          const value = part.slice(colon + 1).trim();
          if (key.startsWith(tokenPrefix)) {
            target.set(key, value);
          }
        }
      }
    }
  };

  applySelectorMap(cleaned, lightSels, light);
  // Explicit dark selectors are applied after the queries: they win on specificity.
  for (const block of prefersDarkBlocks) {
    applySelectorMap(
      block,
      Array.from(new Set([':root', 'html', ...lightSels, ...darkSels])),
      dark,
      '(?::(?:not|where|is)\\([^)]*\\))*',
    );
  }
  applySelectorMap(cleaned, darkSels, dark);

  const keys = Array.from(new Set([...light.keys(), ...dark.keys()])).sort();
  return keys.map((name) => ({
    name,
    light: light.get(name) ?? '',
    dark: dark.get(name) ?? '',
  }));
}

/**
 * Collect every CSS custom property defined anywhere in CSS texts.
 */
export function extractAllDefinedVars(cssTexts) {
  const defined = new Set();
  for (const css of cssTexts) {
    const cleaned = stripCssComments(css);
    for (const m of cleaned.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
      defined.add(m[1]);
    }
  }
  return defined;
}

/**
 * Collect CSS custom properties set dynamically at run time in JS/TS/JSX source:
 * - `.setProperty('--name', ...)`
 * - style object literal keys (`'--name': ...` or `"--name": ...`)
 * - inline style attributes (`style="...--name: ..."`)
 */
export function extractRuntimeDefinedVars(codeFiles = []) {
  const defined = new Set();
  for (const file of codeFiles) {
    if (!/\.(tsx?|jsx?|mjs|cjs)$/.test(file.relPath)) continue;
    const cleaned = stripComments(fs.readFileSync(file.absPath, 'utf8'));
    for (const m of cleaned.matchAll(/\.setProperty\s*\(\s*['"`](--[a-zA-Z0-9_-]+)['"`]/g)) {
      defined.add(m[1]);
    }
    for (const m of cleaned.matchAll(/['"](--[a-zA-Z0-9_-]+)['"]\s*:/g)) {
      defined.add(m[1]);
    }
    for (const m of cleaned.matchAll(/\[\s*['"`](--[a-zA-Z0-9_-]+)['"`]\s*\]\s*=/g)) {
      defined.add(m[1]);
    }
    for (const m of cleaned.matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const styleText = m[1] ?? m[2] ?? '';
      for (const sm of styleText.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
        defined.add(sm[1]);
      }
    }
  }
  return defined;
}

/**
 * Find `var(--foo)` references that have no definition in `definedVars` or `runtimeDefinedVars`.
 * Records whether each reference includes a fallback (`var(--foo, fallback)`).
 * Ignores incomplete template literal prefixes like `var(--prefix-${...})`.
 */
export function extractUndefinedVars(files, definedVars, ignoredPrefixes = [], runtimeDefinedVars = new Set()) {
  const found = new Map();
  for (const file of files) {
    const raw = fs.readFileSync(file.absPath, 'utf8');
    const lines = raw.split('\n');
    let inBlockComment = false;
    for (let idx = 0; idx < lines.length; idx += 1) {
      let line = lines[idx];
      if (inBlockComment) {
        const end = line.indexOf('*/');
        if (end === -1) continue;
        line = line.slice(end + 2);
        inBlockComment = false;
      }
      line = line.replace(/\/\*[\s\S]*?\*\//g, '');
      const open = line.indexOf('/*');
      if (open !== -1) {
        inBlockComment = true;
        line = line.slice(0, open);
      }
      line = line.replace(/(^|[^:\\])\/\/.*$/, '$1');

      for (const m of line.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*([,)])/g)) {
        const name = m[1];
        const hasFallback = m[2] === ',';
        if (definedVars.has(name)) continue;
        if (runtimeDefinedVars.has(name)) continue;
        if (ignoredPrefixes.some((p) => name.startsWith(p))) continue;
        const refs = found.get(name) || [];
        refs.push({ file: file.relPath, line: idx + 1, hasFallback });
        found.set(name, refs);
      }
    }
  }

  return Array.from(found.keys())
    .sort()
    .map((name) => {
      const refs = found.get(name);
      return {
        name,
        refs,
        hasFallback: refs.every((r) => r.hasFallback),
      };
    });
}

const COLOR_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\)/g;
const HEX_ONLY_RE = /#[0-9a-fA-F]{3,8}\b/g;

/**
 * Count unique hard-coded colour literals in CSS (outside custom property definitions)
 * and unique hex colours in TS/TSX source files.
 */
export function extractHardcodedColors(cssFiles, codeFiles) {
  const cssLiterals = new Set();
  for (const file of cssFiles) {
    const cleaned = stripCssComments(fs.readFileSync(file.absPath, 'utf8'));
    const withoutVarDecls = cleaned.replace(/--[a-zA-Z0-9_-]+\s*:[^;{}]+;?/g, '');
    for (const m of withoutVarDecls.matchAll(COLOR_LITERAL_RE)) {
      cssLiterals.add(m[0].toLowerCase().replace(/\s+/g, ' '));
    }
  }

  const tsHexes = new Set();
  for (const file of codeFiles) {
    const cleaned = stripComments(fs.readFileSync(file.absPath, 'utf8'));
    for (const m of cleaned.matchAll(HEX_ONLY_RE)) {
      const hex = m[0].toLowerCase();
      if (hex.length === 4 || hex.length === 5 || hex.length === 7 || hex.length === 9) {
        tsHexes.add(hex);
      }
    }
  }

  return {
    cssLiterals: Array.from(cssLiterals).sort(),
    tsHexes: Array.from(tsHexes).sort(),
  };
}

const GENERIC_FONTS = new Set([
  'inherit',
  'initial',
  'unset',
  'revert',
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'apple-system',
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
  'sf pro',
  'sf pro text',
  'sf pro display',
  'sf mono',
  'arial',
  'helvetica',
  'helvetica neue',
  'verdana',
  'tahoma',
  'trebuchet ms',
  'georgia',
  'times',
  'times new roman',
  'courier',
  'courier new',
  'consolas',
  'menlo',
  'monaco',
  'liberation mono',
  'liberation sans',
  'dejavu sans',
  'apple color emoji',
  'segoe ui emoji',
  'segoe ui symbol',
  'noto color emoji',
]);

/**
 * Return the hrefs of stylesheet `<link>` tags, whatever order their attributes are in.
 */
export function extractStylesheetHrefs(htmlText = '') {
  const hrefs = [];
  const html = htmlText.replace(/<!--[\s\S]*?-->/g, '');
  for (const tag of html.matchAll(/<link\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    const attrs = new Map();
    for (const a of tag[1].matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g)) {
      attrs.set(a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? '');
    }
    const rel = (attrs.get('rel') || '').toLowerCase().split(/\s+/);
    if (rel.includes('stylesheet') && attrs.get('href')) {
      hrefs.push(attrs.get('href').replace(/&amp;/g, '&'));
    }
  }
  return hrefs;
}

/**
 * Extract font family names loaded via stylesheet `<link>` tags in HTML
 * (Google Fonts, Bunny Fonts, Fontshare, or any external stylesheet with `family=`).
 */
export function extractLinkedFonts(htmlText = '') {
  const loaded = new Set();
  for (const href of extractStylesheetHrefs(htmlText)) {
    if (!/fonts\.googleapis\.com|fonts\.bunny\.net|api\.fontshare\.com|[?&]family=/i.test(href)) continue;
    try {
      const url = new URL(href);
      for (const rawFamily of url.searchParams.getAll('family')) {
        for (const family of rawFamily.split('|')) {
          const name = family.split(':')[0].replace(/\+/g, ' ').trim();
          if (name) loaded.add(name);
        }
      }
      for (const rawF of url.searchParams.getAll('f[]')) {
        const name = rawF.split('@')[0].replace(/[-+]/g, ' ').trim();
        if (name) loaded.add(name);
      }
    } catch {
      for (const fm of href.matchAll(/[?&]family=([^:&"']+)/g)) {
        const name = decodeURIComponent(fm[1].replace(/\+/g, ' ')).trim();
        if (name) loaded.add(name);
      }
    }
  }
  return Array.from(loaded).sort();
}

/** External font stylesheets (e.g. Typekit) whose family names cannot be read statically. */
export function hasOpaqueFontLinks(htmlText = '') {
  return extractStylesheetHrefs(htmlText).some((href) =>
    /use\.typekit\.net|fonts\.adobe\.com|fast\.fonts\.net|cloud\.typography\.com/i.test(href));
}

/**
 * Extract font families imported via `@fontsource/*` or `@fontsource-variable/*`
 * in JS/TS/CSS source files.
 */
export function extractImportedFontPackages(codeFiles = [], cssTexts = []) {
  const loaded = new Set();
  const recordPkg = (pkg) => {
    const m = /^@fontsource(-variable)?\/([a-z0-9-]+)(?:\/|$)/i.exec(pkg.trim());
    if (!m) return;
    const isVar = Boolean(m[1]);
    const words = m[2].split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    if (words) {
      loaded.add(isVar ? `${words} Variable` : words);
    }
  };
  for (const file of codeFiles) {
    if (!/\.(tsx?|jsx?|mjs|cjs)$/.test(file.relPath)) continue;
    const text = stripComments(fs.readFileSync(file.absPath, 'utf8'));
    for (const m of text.matchAll(/\bimport\s+(?:[^'"]+\s+from\s+)?['"](@fontsource(?:-variable)?\/[^'"]+)['"]/g)) {
      recordPkg(m[1]);
    }
  }
  for (const css of cssTexts) {
    const cleaned = stripCssComments(css);
    for (const m of cleaned.matchAll(/@import\s+(?:url\(\s*)?['"](@fontsource(?:-variable)?\/[^'"]+)['"]/g)) {
      recordPkg(m[1]);
    }
  }
  return Array.from(loaded).sort();
}

export function extractLoadedFontFaces(fontCssTexts) {
  const loaded = new Set();
  for (const css of fontCssTexts) {
    const cleaned = stripCssComments(css);
    for (const block of cleaned.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
      const fm = /font-family\s*:\s*([^;]+)/.exec(block[1]);
      if (fm) {
        const name = fm[1].trim().replace(/^['"]|['"]$/g, '').trim();
        if (name) loaded.add(name);
      }
    }
  }
  return Array.from(loaded).sort();
}

export function extractDeclaredFonts(files) {
  const found = new Map();
  const record = (raw, rel) => {
    const cleaned = raw.trim().replace(/^['"]|['"]$/g, '').trim();
    if (!cleaned) return;
    if (GENERIC_FONTS.has(cleaned.toLowerCase())) return;
    if (cleaned.startsWith('var(') || cleaned.endsWith(')')) return;
    const set = found.get(cleaned) || new Set();
    set.add(rel);
    found.set(cleaned, set);
  };

  for (const file of files) {
    const text = stripComments(fs.readFileSync(file.absPath, 'utf8'));
    if (file.relPath.endsWith('.css')) {
      for (const m of text.matchAll(/\bfont-family\s*:\s*([^;}\n]+)/g)) {
        for (const part of m[1].split(',')) record(part, file.relPath);
      }
    } else {
      for (const m of text.matchAll(/\bfontFamily\s*:\s*(['"`])([^'"`]+)\1/g)) {
        for (const part of m[2].split(',')) record(part, file.relPath);
      }
    }
    for (const m of text.matchAll(/\bfont\s*:\s*[^;}\n]*?\d+(?:\.\d+)?(?:px|rem|em)(?:\s*\/\s*[\d.]+(?:px|rem|em)?)?\s+([^;}\n]+)/g)) {
      for (const part of m[1].split(',')) record(part, file.relPath);
    }
  }

  return Array.from(found.keys())
    .sort()
    .map((family) => ({ family, files: Array.from(found.get(family)).sort() }));
}

export function findUnloadedFonts(declaredFonts, loadedFonts) {
  const loadedLower = new Set(loadedFonts.map((f) => f.toLowerCase()));
  return declaredFonts.filter((d) => !loadedLower.has(d.family.toLowerCase()));
}

/**
 * Extract numeric font weights from CSS `font-weight`, CSS `font:` shorthand,
 * and optionally TSX `fontWeight` props.
 */
export function extractWeightsUsed(cssTexts, codeFiles = []) {
  const weights = new Set();
  for (const css of cssTexts) {
    const cleaned = stripCssComments(css);
    for (const m of cleaned.matchAll(/\bfont-weight\s*:\s*(\d{3})\b/g)) {
      weights.add(Number(m[1]));
    }
    // CSS shorthand `font: 700 11px/1 ...`
    for (const m of cleaned.matchAll(/\bfont\s*:\s*(?:italic\s+|normal\s+)*(\d{3})\s+\d+(?:\.\d+)?(?:px|rem|em)/g)) {
      weights.add(Number(m[1]));
    }
  }
  for (const file of codeFiles) {
    if (!/\.(tsx?|jsx?)$/.test(file.relPath)) continue;
    const text = stripComments(fs.readFileSync(file.absPath, 'utf8'));
    for (const m of text.matchAll(/\bfontWeight\s*:\s*(?:['"](\d{3})['"]|\{?\s*(\d{3})\s*\}?)/g)) {
      weights.add(Number(m[1] || m[2]));
    }
  }
  return Array.from(weights).sort((a, b) => a - b);
}

export function removeMediaBlocks(css) {
  let out = '';
  let i = 0;
  const re = /@media\b[^{]*\{/g;
  while (i < css.length) {
    re.lastIndex = i;
    const m = re.exec(css);
    if (!m) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, m.index);
    let depth = 1;
    let j = m.index + m[0].length;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    i = j;
  }
  return out;
}

/**
 * Parse simple top-level CSS rule blocks from CSS texts (skipping `@media` blocks
 * so print/mobile overrides don't shadow base desktop declarations).
 * Returns array of `{ selectorList: string[], decls: Record<string, string> }`.
 */
export function parseCssRules(cssTexts) {
  const rules = [];
  // Layer priority spans files, so order the whole stylesheet at once.
  const joined = cssTexts.map((css) => removeMediaBlocks(stripCssComments(css))).join('\n');
  const atStatementRe = /@(?:import|charset|namespace|custom-variant|source|plugin|config|reference)\b(?:"[^"]*"|'[^']*'|\((?:"[^"]*"|'[^']*'|[^()"']|\([^()]*\))*\)|[^;{}"'()])*;/gi;
  for (const cleaned of [applyLayerOrder(joined).replace(atStatementRe, '')]) {
    for (const m of cleaned.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
      const rawSel = m[1].trim();
      if (!rawSel) continue;
      const selectorList = rawSel.split(',').map((s) => s.trim()).filter(Boolean);
      const decls = {};
      for (const part of splitCssDeclarations(m[2])) {
        const colon = part.indexOf(':');
        if (colon === -1) continue;
        const prop = part.slice(0, colon).trim().toLowerCase();
        const val = part.slice(colon + 1).trim();
        if (prop && val) decls[prop] = val;
      }
      rules.push({ selectorList, decls });
    }
  }
  return rules;
}

/**
 * Look up a specific property declaration for an exact selector (e.g. `.my-err`, `color`)
 * in parsed CSS rules. Returns the last matching value (cascade order) or null.
 */
export function extractCssPropertyValue(rules, selector, property) {
  const targetSel = selector.trim().replace(/\s+/g, ' ');
  const targetProp = property.trim().toLowerCase();
  let found = null;
  for (const rule of rules) {
    if (rule.selectorList.some((s) => s.replace(/\s+/g, ' ') === targetSel)) {
      if (Object.prototype.hasOwnProperty.call(rule.decls, targetProp)) {
        found = rule.decls[targetProp];
      }
    }
  }
  return found;
}

/**
 * Extract declared non-generic font families for an exact selector from `font-family` or `font:` shorthand.
 */
export function extractDeclaredFontFamiliesForSelector(rules, selector) {
  const families = new Set();
  const record = (raw) => {
    const cleaned = raw.trim().replace(/^['"]|['"]$/g, '').trim();
    if (!cleaned) return;
    if (GENERIC_FONTS.has(cleaned.toLowerCase())) return;
    if (cleaned.startsWith('var(') || cleaned.endsWith(')')) return;
    families.add(cleaned);
  };
  const ffDecl = extractCssPropertyValue(rules, selector, 'font-family');
  if (ffDecl) {
    for (const part of ffDecl.split(',')) record(part);
  }
  const fontDecl = extractCssPropertyValue(rules, selector, 'font');
  if (fontDecl) {
    const m = /\b\d+(?:\.\d+)?(?:px|rem|em)(?:\s*\/\s*[\d.]+(?:px|rem|em)?)?\s+([^;}\n]+)/i.exec(fontDecl);
    if (m) {
      for (const part of m[1].split(',')) record(part);
    }
  }
  return Array.from(families);
}

/**
 * Extract the declared pixel font-size for a selector from `font-size` or `font:` shorthand.
 * Returns { declaredPx, raw } or null if no explicit px size is declared.
 */
export function extractDeclaredFontSizePx(rules, selector) {
  const fsDecl = extractCssPropertyValue(rules, selector, 'font-size');
  if (fsDecl) {
    const m = /^(\d+(?:\.\d+)?)px$/i.exec(fsDecl.trim());
    if (m) return { declaredPx: Number(m[1]), raw: fsDecl.trim() };
  }
  const fontDecl = extractCssPropertyValue(rules, selector, 'font');
  if (fontDecl) {
    const m = /\b(\d+(?:\.\d+)?)px(?:\s*\/\s*[\d.]+(?:px|rem|em)?)?\b/i.exec(fontDecl);
    if (m) return { declaredPx: Number(m[1]), raw: fontDecl.trim() };
  }
  return null;
}

/**
 * Extract SVG presentation attributes declared in CSS rules targeting `.className svg`.
 * Returns Map<className, Record<svgAttr, value>>.
 */
export function extractSvgCssRules(cssTexts) {
  const rules = parseCssRules(cssTexts);
  const propMap = {
    width: 'width',
    height: 'height',
    fill: 'fill',
    stroke: 'stroke',
    'stroke-width': 'stroke-width',
    'stroke-linecap': 'stroke-linecap',
    'stroke-linejoin': 'stroke-linejoin',
  };
  const byClass = new Map();

  for (const rule of rules) {
    for (const sel of rule.selectorList) {
      const m = /^\.([a-zA-Z0-9_-]+)(?:\s*>\s*|\s+)svg$/.exec(sel);
      if (!m) continue;
      const cls = m[1];
      const existing = byClass.get(cls) || {};
      for (const [cssProp, svgAttr] of Object.entries(propMap)) {
        if (rule.decls[cssProp] !== undefined) {
          existing[svgAttr] = rule.decls[cssProp].replace(/px$/i, '');
        }
      }
      byClass.set(cls, existing);
    }
  }
  return byClass;
}

/**
 * Resolve bundler-only `--theme(--var-name, fallback)` expressions in Tailwind v4 preflight.css
 * so browsers render `<code>`, `<kbd>`, `<pre>`, etc. cleanly from disk via `file://`.
 */
export function resolveThemeFallbacks(css) {
  let out = css;
  let safety = 0;
  while (out.includes('--theme(') && safety < 20) {
    safety += 1;
    const idx = out.indexOf('--theme(');
    let depth = 0;
    let commaIdx = -1;
    let endIdx = -1;
    for (let i = idx + '--theme('.length - 1; i < out.length; i += 1) {
      const ch = out[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      } else if (ch === ',' && depth === 1 && commaIdx === -1) {
        commaIdx = i;
      }
    }
    if (endIdx === -1) break;
    const fallback = commaIdx !== -1 ? out.slice(commaIdx + 1, endIdx).trim() : 'initial';
    out = out.slice(0, idx) + fallback + out.slice(endIdx + 1);
  }
  return out;
}

/**
 * Read preflight CSS and resolve bundler-only `--theme()` calls so it works over `file://`.
 */
export function extractPreflightTypography(preflightAbsPath) {
  if (!preflightAbsPath || !fs.existsSync(preflightAbsPath)) return '';
  const raw = fs.readFileSync(preflightAbsPath, 'utf8').trim();
  return resolveThemeFallbacks(raw);
}

/**
 * Check configured candidate unused asset paths: returns those that exist on disk
 * and are not referenced in any source file or HTML entrypoint.
 */
export function findUnreferencedAssets(repoRoot, candidateRelPaths, searchFiles) {
  const corpus = searchFiles
    .map((f) => fs.readFileSync(f.absPath, 'utf8'))
    .join('\n');
  const unreferenced = [];
  for (const rel of candidateRelPaths || []) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const base = path.basename(rel);
    if (!corpus.includes(base)) {
      unreferenced.push(rel);
    }
  }
  return unreferenced.sort();
}

export function resolveTokenMap(tokens) {
  const light = {};
  const dark = {};
  for (const t of tokens) {
    light[t.name] = t.light;
    dark[t.name] = t.dark || t.light;
  }
  return { light, dark };
}

export function listSourceFiles(repoRoot, dirs, excludePatterns = [], extensions = ['.ts', '.tsx', '.js', '.jsx', '.css']) {
  const excludes = excludePatterns.map((p) => new RegExp(p));
  const out = [];

  const walk = (absDir) => {
    if (!fs.existsSync(absDir)) return;
    const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const absPath = path.join(absDir, entry.name);
      const relPath = path.relative(repoRoot, absPath).replace(/\\/g, '/');
      if (excludes.some((re) => re.test(relPath))) continue;
      if (entry.isDirectory()) {
        walk(absPath);
      } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
        out.push({ absPath, relPath });
      }
    }
  };

  for (const dir of dirs) {
    walk(path.join(repoRoot, dir));
  }
  out.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return out;
}
