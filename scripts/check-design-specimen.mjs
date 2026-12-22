import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DRIFT_CHECK_LIMITS = [
  'Hand-written typography chips (size, weight, line-height, tracking) are not parsed from CSS.',
  'Prose descriptions, usage notes, and "Worth a look" findings are not checked for factual accuracy.',
  'Visual rendering defects (CSS cascade overrides, z-index layering, WebGL canvas colours, layout) require a real browser check.',
  'Dynamic states (hover, active, disabled, forced-colors) beyond the specimen contrast table are not computed.',
  'Whether Unicode glyphs (for example U+26A0) render as colour emoji depends on the viewer OS and fonts.',
  'SVG comparison normalizes whitespace, quotes, and attribute spacing; it does not compare arbitrary CSS-driven geometry changes.',
  'Non-UI-icon illustration/diagram SVGs (cut diagrams, home table illustration, project card preview) are excluded from the inline icon check.',
];

const NON_ICON_SVG_FILES = new Set([
  'src/components/cutlist/LinearCutDiagram.tsx',
  'src/components/cutlist/SheetCutDiagram.tsx',
  'src/components/HomeTableIllustration.tsx',
  'src/components/ProjectCardPreview.tsx',
]);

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
]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function normalizeSvgInner(svg) {
  const m = /<svg\b[^>]*>([\s\S]*?)<\/svg>/i.exec(svg);
  if (!m) return '';
  return m[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .replace(/\s*\/>/g, '/>')
    .replace(/'/g, '"')
    .trim();
}

function extractSection(html, headingId) {
  const marker = `id="${headingId}"`;
  const start = html.indexOf(marker);
  if (start === -1) return '';
  const after = html.slice(start);
  const nextSection = after.search(/<div class="specimen-section"|<section id=/);
  return nextSection === -1 ? after : after.slice(0, nextSection);
}

function extractFontFamilies(srcFiles, repoRoot) {
  const found = new Map();
  const record = (family, rel) => {
    const cleaned = family.trim().replace(/^['"]|['"]$/g, '').trim();
    if (!cleaned) return;
    if (GENERIC_FONTS.has(cleaned.toLowerCase())) return;
    if (cleaned.startsWith('var(')) return;
    if (cleaned.endsWith(')')) return;
    const files = found.get(cleaned) || new Set();
    files.add(rel);
    found.set(cleaned, files);
  };

  for (const file of srcFiles) {
    if (!/\.(css|tsx?|jsx?)$/.test(file)) continue;
    const rel = toPosix(path.relative(repoRoot, file));
    const text = stripComments(fs.readFileSync(file, 'utf8'));

    if (/\.css$/.test(file)) {
      for (const m of text.matchAll(/\bfont-family\s*:\s*([^;}\n]+)/g)) {
        for (const part of m[1].split(',')) {
          record(part, rel);
        }
      }
    } else {
      for (const m of text.matchAll(/\bfontFamily\s*:\s*(['"`])([^'"`]+)\1/g)) {
        for (const part of m[2].split(',')) {
          record(part, rel);
        }
      }
    }

    // CSS shorthand `font: [weight] [size]/[lh] family, fallback`
    for (const m of text.matchAll(/\bfont\s*:\s*[^;}\n]*?\d+(?:\.\d+)?(?:px|rem|em)(?:\s*\/\s*[\d.]+(?:px|rem|em)?)?\s+([^;}\n]+)/g)) {
      for (const part of m[1].split(',')) {
        record(part, rel);
      }
    }
  }
  return found;
}

function extractIconImports(srcFiles, pkgName) {
  const found = new Map();
  const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`import\\s+(type\\s+)?\\{([^}]+)\\}\\s+from\\s+['"]${escaped}['"]`, 'g');
  for (const file of srcFiles) {
    if (!/\.(tsx?|jsx?)$/.test(file)) continue;
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    for (const m of text.matchAll(re)) {
      if (m[1]) continue;
      for (const raw of m[2].split(',')) {
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('type ')) continue;
        const imported = trimmed.split(/\s+as\s+/)[0].trim();
        if (!imported) continue;
        found.set(imported, (found.get(imported) || 0) + 1);
      }
    }
  }
  return new Set(found.keys());
}

function extractSpecimenCardNames(sectionHtml) {
  const names = new Set();
  for (const m of sectionHtml.matchAll(/<div class="specimen-icon-name">\s*([^<]+)/g)) {
    const name = m[1].trim();
    if (name) names.add(name);
  }
  return names;
}

function extractDesignToolSvgsFromSpecimen(sectionHtml) {
  const map = new Map();
  const cards = sectionHtml.split('<div class="specimen-icon-card">').slice(1);
  for (const card of cards) {
    const fileMatch = /<code>([^<]+\.svg)<\/code>/.exec(card);
    const svgMatch = /<svg\b[^>]*>[\s\S]*?<\/svg>/i.exec(card);
    if (fileMatch && svgMatch) {
      map.set(fileMatch[1].trim(), normalizeSvgInner(svgMatch[0]));
    }
  }
  return map;
}

function extractComponentSvgSignatures(text) {
  const shapes = new Set();
  const strokeWidths = new Set();

  // <path d="..."> and simple ternary d={cond ? 'A' : 'B'}
  for (const m of text.matchAll(/\bd\s*=\s*["']([^"']+)["']/g)) {
    shapes.add(`path:${m[1].trim()}`);
  }
  for (const m of text.matchAll(/\bd\s*=\s*\{[^}]*\?\s*['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]\s*\}/g)) {
    shapes.add(`path:${m[1].trim()}`);
    shapes.add(`path:${m[2].trim()}`);
  }

  // Non-path SVG primitives: rect, circle, ellipse, line, polyline, polygon
  const geomAttrs = ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points'];
  for (const m of text.matchAll(/<(rect|circle|ellipse|line|polyline|polygon)\b([^>]*?)\/?>/gi)) {
    const tag = m[1].toLowerCase();
    const rawAttrs = m[2];
    const parts = [];
    for (const attr of geomAttrs) {
      const am = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']+)["']`, 'i').exec(rawAttrs);
      if (am) parts.push(`${attr}=${am[1].trim()}`);
    }
    if (parts.length > 0) shapes.add(`${tag}:${parts.sort().join(',')}`);
  }

  // Explicit stroke-width / strokeWidth attributes on <svg> or primitives
  for (const m of text.matchAll(/\b(?:stroke-width|strokeWidth)\s*=\s*(?:["']([^"']+)["']|\{([^}]+)\})/g)) {
    const val = (m[1] ?? m[2] ?? '').trim();
    if (val) strokeWidths.add(val);
  }

  return { shapes, strokeWidths };
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractDesignMdFontNames(fontTableText) {
  const names = new Set();
  for (const line of fontTableText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || /^\|[\s-|]+\|$/.test(trimmed)) continue;
    const cols = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 2) continue;
    const fontCol = cols[1];
    for (const m of fontCol.matchAll(/`([^`]+)`/g)) {
      names.add(m[1].trim().toLowerCase());
    }
  }
  return names;
}

function isFontListedInHtml(html, family) {
  // Exact token match so "Inter" does NOT match "Inter Variable".
  const escaped = escapeRegExp(family);
  const re = new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-]|\\s+Variable\\b)`, 'i');
  return re.test(html);
}

function extractListedInlineFiles(inlineSection) {
  const files = new Set();
  for (const m of inlineSection.matchAll(/<code>([^<]+\.(?:tsx|jsx))<\/code>/g)) {
    files.add(path.basename(m[1].trim()));
  }
  return files;
}

function extractCssTokens(cssText) {
  // Remove @media print { ... } blocks so print overrides don't shadow screen tokens.
  const withoutPrint = stripComments(cssText).replace(/@media\s+print\s*\{(?:[^{}]*|\{[^{}]*\})*\}/g, '');
  const light = new Map();
  const dark = new Map();
  for (const m of withoutPrint.matchAll(/(:root|\.dark)\s*\{([^}]+)\}/g)) {
    const target = m[1] === ':root' ? light : dark;
    for (const part of m[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      const key = part.slice(0, colon).trim();
      const value = part.slice(colon + 1).trim();
      if (key.startsWith('--pp-')) target.set(key, value);
    }
  }
  return { light, dark };
}

function extractSpecimenTokens(html) {
  const tableStart = html.indexOf('id="colour-tokens-table"');
  if (tableStart === -1) return null;
  const tableEnd = html.indexOf('</table>', tableStart);
  const tableHtml = tableEnd === -1 ? html.slice(tableStart) : html.slice(tableStart, tableEnd);
  const rows = new Map();
  for (const m of tableHtml.matchAll(/<tr\s+[^>]*data-token="([^"]+)"[^>]*>/g)) {
    const tag = m[0];
    const token = m[1];
    const light = /data-light="([^"]*)"/.exec(tag)?.[1] ?? null;
    const dark = /data-dark="([^"]*)"/.exec(tag)?.[1] ?? null;
    rows.set(token, { light, dark });
  }
  return rows;
}

function normalizeCssValue(v) {
  return v.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function checkDesignSpecimen(repoRoot) {
  const errors = [];
  const specimenPath = path.join(repoRoot, 'docs/design-specimen.html');
  const designMdPath = path.join(repoRoot, 'docs/DESIGN.md');
  const cssPath = path.join(repoRoot, 'src/index.css');
  const srcDir = path.join(repoRoot, 'src');

  if (!fs.existsSync(specimenPath)) {
    return { ok: false, errors: [`Missing ${toPosix(path.relative(repoRoot, specimenPath))}`], limits: DRIFT_CHECK_LIMITS };
  }
  const html = fs.readFileSync(specimenPath, 'utf8');
  const designMd = fs.existsSync(designMdPath) ? fs.readFileSync(designMdPath, 'utf8') : '';
  const fontTableStart = designMd.indexOf('### Font table');
  const fontTableEnd = fontTableStart === -1 ? -1 : designMd.indexOf('\n## ', fontTableStart + 1);
  const fontTableText = fontTableStart === -1
    ? ''
    : designMd.slice(fontTableStart, fontTableEnd === -1 ? designMd.length : fontTableEnd);

  const srcFiles = walk(srcDir).filter(
    (f) => !/\.test\.[jt]sx?$/.test(f) && !f.includes(`${path.sep}test${path.sep}`),
  );

  // 1. Font families (exact matching — "Inter" does not silently match "Inter Variable")
  const fonts = extractFontFamilies(srcFiles, repoRoot);
  const mdFontNames = extractDesignMdFontNames(fontTableText);
  for (const [family, files] of fonts.entries()) {
    const inHtml = isFontListedInHtml(html, family);
    const inMd = mdFontNames.has(family.toLowerCase());
    if (!inHtml) {
      errors.push(`Font family "${family}" (${[...files].join(', ')}) is not listed in docs/design-specimen.html`);
    }
    if (!inMd) {
      errors.push(`Font family "${family}" (${[...files].join(', ')}) is not listed in the docs/DESIGN.md font table`);
    }
  }

  // 2. Phosphor & Lucide icons
  const checkIconLibrary = (pkgName, headingId, label) => {
    const imported = extractIconImports(srcFiles, pkgName);
    const section = extractSection(html, headingId);
    const listed = extractSpecimenCardNames(section);
    for (const icon of [...imported].sort()) {
      if (!listed.has(icon)) {
        errors.push(`${label} icon "${icon}" is imported in src/ but missing from docs/design-specimen.html (#${headingId})`);
      }
    }
    for (const icon of [...listed].sort()) {
      if (!imported.has(icon)) {
        errors.push(`${label} icon "${icon}" is listed in docs/design-specimen.html (#${headingId}) but no longer imported in src/`);
      }
    }
  };
  checkIconLibrary('@phosphor-icons/react', 'sec-icons-phosphor', 'Phosphor');
  checkIconLibrary('lucide-react', 'sec-icons-lucide', 'Lucide');

  // 3. Design tool SVGs
  const toolDir = path.join(repoRoot, 'src/assets/design-tools');
  const toolSection = extractSection(html, 'sec-icons-design-tools');
  const specimenToolSvgs = extractDesignToolSvgsFromSpecimen(toolSection);
  const diskToolFiles = fs.existsSync(toolDir)
    ? fs.readdirSync(toolDir).filter((f) => f.endsWith('.svg')).sort()
    : [];

  for (const file of diskToolFiles) {
    const diskInner = normalizeSvgInner(fs.readFileSync(path.join(toolDir, file), 'utf8'));
    if (!specimenToolSvgs.has(file)) {
      errors.push(`Design tool SVG "src/assets/design-tools/${file}" is missing from docs/design-specimen.html (#sec-icons-design-tools)`);
    } else if (specimenToolSvgs.get(file) !== diskInner) {
      errors.push(`Design tool SVG "src/assets/design-tools/${file}" drawing differs from inline copy in docs/design-specimen.html`);
    }
  }
  for (const file of [...specimenToolSvgs.keys()].sort()) {
    if (!diskToolFiles.includes(file)) {
      errors.push(`Design tool SVG "${file}" is listed in docs/design-specimen.html but missing from src/assets/design-tools/`);
    }
  }

  // 4. Inline component & route SVGs (shapes, non-path primitives, stroke-width, and deletions)
  const inlineSection = extractSection(html, 'sec-icons-inline');
  const specimenSig = extractComponentSvgSignatures(inlineSection);
  const listedInlineFiles = extractListedInlineFiles(inlineSection);
  const activeInlineFiles = new Set();

  for (const file of srcFiles) {
    if (!/\.(tsx|jsx)$/.test(file)) continue;
    const rel = toPosix(path.relative(repoRoot, file));
    if (!rel.startsWith('src/components/') && !rel.startsWith('src/routes/')) continue;
    if (NON_ICON_SVG_FILES.has(rel)) continue;
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    if (!/<svg\b/i.test(text)) continue;

    const base = path.basename(rel);
    activeInlineFiles.add(base);
    if (!listedInlineFiles.has(base) && !inlineSection.includes(base)) {
      errors.push(`Inline SVG in "${rel}" is not listed in docs/design-specimen.html (#sec-icons-inline)`);
      continue;
    }

    const sig = extractComponentSvgSignatures(text);
    for (const shape of [...sig.shapes].sort()) {
      if (!specimenSig.shapes.has(shape)) {
        errors.push(`Inline SVG shape in "${rel}" changed or missing from docs/design-specimen.html (#sec-icons-inline): ${shape}`);
      }
    }
    for (const sw of [...sig.strokeWidths].sort()) {
      if (!specimenSig.strokeWidths.has(sw)) {
        errors.push(`Inline SVG stroke-width="${sw}" in "${rel}" differs or missing from docs/design-specimen.html (#sec-icons-inline)`);
      }
    }
  }

  for (const listed of [...listedInlineFiles].sort()) {
    if (!activeInlineFiles.has(listed)) {
      errors.push(`Inline SVG file "${listed}" is listed in docs/design-specimen.html (#sec-icons-inline) but no longer has an inline <svg> in src/`);
    }
  }

  // 5. Colour tokens (--pp-*)
  if (fs.existsSync(cssPath)) {
    const cssTokens = extractCssTokens(fs.readFileSync(cssPath, 'utf8'));
    const specimenTokens = extractSpecimenTokens(html);
    if (!specimenTokens) {
      errors.push('Missing #colour-tokens-table in docs/design-specimen.html');
    } else {
      const allCssTokens = new Set([...cssTokens.light.keys(), ...cssTokens.dark.keys()]);
      for (const token of [...allCssTokens].sort()) {
        if (!specimenTokens.has(token)) {
          errors.push(`Colour token "${token}" from src/index.css is missing from docs/design-specimen.html (#colour-tokens-table)`);
          continue;
        }
        const entry = specimenTokens.get(token);
        const cssLight = cssTokens.light.get(token);
        const cssDark = cssTokens.dark.get(token);
        if (cssLight !== undefined && normalizeCssValue(entry.light ?? '') !== normalizeCssValue(cssLight)) {
          errors.push(`Colour token "${token}" light value mismatch: specimen has "${entry.light}", src/index.css has "${cssLight}"`);
        }
        if (cssDark !== undefined && normalizeCssValue(entry.dark ?? '') !== normalizeCssValue(cssDark)) {
          errors.push(`Colour token "${token}" dark value mismatch: specimen has "${entry.dark}", src/index.css has "${cssDark}"`);
        }
      }
      for (const token of [...specimenTokens.keys()].sort()) {
        if (!allCssTokens.has(token)) {
          errors.push(`Colour token "${token}" is listed in docs/design-specimen.html but not defined in src/index.css`);
        }
      }
    }
  } else {
    errors.push('Missing src/index.css');
  }

  return { ok: errors.length === 0, errors, limits: DRIFT_CHECK_LIMITS };
}

function main() {
  const args = process.argv.slice(2);
  let repoRoot = process.cwd();
  const rootIdx = args.indexOf('--root');
  if (rootIdx !== -1 && args[rootIdx + 1]) {
    repoRoot = path.resolve(args[rootIdx + 1]);
  }

  const result = checkDesignSpecimen(repoRoot);
  if (result.ok) {
    console.log('design:check PASSED — docs/design-specimen.html matches src/ and docs/DESIGN.md.');
  } else {
    console.error(`design:check FAILED (${result.errors.length} drift item${result.errors.length === 1 ? '' : 's'}):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
  }
  console.log('\nKnown limits (cannot be detected by this script):');
  for (const limit of result.limits) {
    console.log(`  - ${limit}`);
  }
  process.exit(result.ok ? 0 : 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
