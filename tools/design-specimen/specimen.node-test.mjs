import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  extractTokens,
  extractAllDefinedVars,
  extractRuntimeDefinedVars,
  extractUndefinedVars,
  extractHardcodedColors,
  extractLoadedFontFaces,
  extractLinkedFonts,
  hasOpaqueFontLinks,
  extractImportedFontPackages,
  extractDeclaredFonts,
  extractWeightsUsed,
  extractSvgCssRules,
  resolveThemeFallbacks,
  findUnreferencedAssets,
  parseCssRules,
  extractCssPropertyValue,
  splitCssDeclarations,
  expandCssImports,
  applyLayerOrder,
} from './css-extract.mjs';
import { contrastRatio, evaluateContrastPairs, parseColor, resolveColorValue } from './contrast.mjs';
import {
  extractPackageIconImports,
  extractSvgFiles,
  extractStaticInlineSvgs,
  findAncestorClassNames,
  renderPackageIcons,
} from './icons-extract.mjs';
import { diffLines } from './diff.mjs';
import { buildSpecimen, verifySpecimen, parseCliArgs } from './index.mjs';
import { renderSpecimenHtml, swapIcon } from './render.mjs';
import {
  checkBuiltAppFreshness,
  launchOptions,
  measureIconSizes,
  measureTypography,
  scenarioChain,
} from './measure.mjs';

const toolsDir = path.dirname(fileURLToPath(import.meta.url));

function makeSecondProjectFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acme-specimen-'));
  fs.mkdirSync(path.join(dir, 'src/assets/icons'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src/components'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'design'), { recursive: true });

  fs.writeFileSync(
    path.join(dir, 'src/theme.css'),
    `@font-face { font-family: 'Acme Sans'; src: url(acme.woff2); }
:root {
  --acme-canvas: #f8f9fb;
  --acme-surface: #ffffff;
  --acme-text: #14181f;
  --acme-accent: #1d4ed8;
}
.dark {
  --acme-canvas: #0f172a;
  --acme-surface: #1e293b;
  --acme-text: #f1f5f9;
  --acme-accent: #93c5fd;
}
@media print {
  :root { --acme-canvas: #000000; }
}
body {
  font-family: 'Acme Sans', sans-serif;
  color: var(--acme-text);
  background: #fafafa;
  border-color: var(--acme-missing);
}
.acme-btn svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.acme-err { color: #b91c1c; }
.acme-heading { font: 700 24px/1.2 'Acme Sans', sans-serif; }
p { font-weight: 400; }
`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'src/assets/icons/cube.svg'),
    `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18"/></svg>`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'src/components/WrappedIcons.tsx'),
    `const Svg = ({ children }: { children: any }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
export const StarIcon = () => <Svg><path d="M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z" /></Svg>;
export const DotIcon = () => <Svg><circle cx="12" cy="12" r="4" /></Svg>;
`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'src/components/Sample.tsx'),
    `import { Foo, Bar as Baz } from 'fake-icons';
export function Sample() {
  const err = false;
  return (
    <button className="acme-btn" style={{ color: '#ff00aa', fontWeight: 600, borderColor: \`var(--acme-\${err ? 'a' : 'b'})\` }}>
      <Foo weight="bold" size={18} />
      <Baz size={14} />
      <svg viewBox="0 0 16 16"><path d="M2 8h12"/></svg>
    </button>
  );
}
`,
    'utf8',
  );

  fs.writeFileSync(path.join(dir, 'public/unused-starter.svg'), '<svg></svg>', 'utf8');

  fs.writeFileSync(
    path.join(dir, 'design/specimen.config.json'),
    JSON.stringify({
      output: 'docs/specimen.generated.html',
      storagePrefix: 'acme-specimen',
      brand: { title: 'Acme Docs', htmlBrand: 'Acme <b>Docs</b>' },
      specimenThemeMap: {
        '--spec-canvas': 'var(--acme-canvas)',
        '--spec-surface': 'var(--acme-surface)',
        '--spec-text': 'var(--acme-text)',
        '--spec-accent': 'var(--acme-accent)',
      },
      sources: {
        rootDir: 'src',
        excludePatterns: [],
        cssFiles: ['src/theme.css'],
        codeDirs: ['src'],
        inlineSvgDirs: ['src/components'],
        nonIconSvgFiles: [],
        candidateUnusedAssets: ['public/unused-starter.svg'],
      },
      css: {
        tokenFile: 'src/theme.css',
        tokenPrefix: '--acme-',
        specimenLinks: ['../src/theme.css'],
        fontCssFiles: [],
        primaryFontLabel: 'Acme Sans',
        ignoredUndefinedVarPrefixes: ['--radix-'],
      },
      icons: {
        libraries: [],
        svgDirectories: [
          { id: 'tools', sectionId: 'sec-icons-tools', title: 'Tool Icons', dir: 'src/assets/icons', displaySize: 20 },
        ],
        inlineAutoExtractFiles: [
          'src/components/Sample.tsx',
          'src/components/WrappedIcons.tsx',
        ],
      },
      colours: {
        tokenTableId: 'colour-tokens-table',
        contrastTableId: 'contrast-table',
        contrastPairs: [
          { id: 'body', label: 'Body on canvas', lightFg: 'var(--acme-text)', lightBg: 'var(--acme-canvas)', darkFg: 'var(--acme-text)', darkBg: 'var(--acme-canvas)', kind: 'normal' },
          { id: 'err', label: 'Error text', lightFg: { selector: '.acme-err', prop: 'color' }, lightBg: 'var(--acme-surface)', darkFg: { selector: '.acme-err', prop: 'color' }, darkBg: 'var(--acme-surface)', kind: 'normal' },
        ],
      },
    }, null, 2),
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'design/specimen-content.json'),
    JSON.stringify({
      title: 'Acme Specimen',
      lead: 'Second fixture project.',
      checkedDate: '2026-12-22',
      nav: [
        { href: '#decisions', label: 'Decisions' },
        { href: '#typography', label: 'Typography' },
        { href: '#colours', label: 'Colours' },
        { href: '#icons', label: 'Icons' },
      ],
      findings: [
        {
          group: 'Broken',
          items: [
            { when: 'counts.undefinedVars > 0', href: '#sec-colours-hardcoded', title: '{{counts.undefinedVars}} undefined', detail: '{{lists.undefinedVarNames}}' },
            { when: 'counts.unloadedFontRefs > 0', href: '#typography', title: 'Hidden when 0', detail: 'Should not render' },
            { when: 'counts.unreferencedAssets > 0', href: '#sec-icons-notes', title: '{{counts.unreferencedAssets}} unused', detail: '{{lists.unreferencedAssetNames}}' },
          ],
        },
      ],
      decisions: { heading: 'Decisions', lead: 'Pick one.', items: [] },
      typography: {
        heading: 'Typography',
        lead: 'Type.',
        sections: [
          { sectionId: 'sec-display', title: 'Display', rows: [] },
        ],
        weights: { sectionId: 'sec-weights', title: 'Weights', sampleText: 'Aa' },
      },
      colours: { heading: 'Colours', lead: 'Palette.' },
      icons: { heading: 'Icons', lead: 'Icon set.', inlineHandListed: [], glyphs: [], brandCards: [] },
    }, null, 2),
    'utf8',
  );

  return dir;
}

test('tools/design-specimen contains zero PlankPlan-specific names or selectors', () => {
  const forbidden = [
    /plankplan/i,
    /--pp-/,
    /planning-scope/,
    /design-viewport/,
    /design-move-axis/,
    /home-popover/,
    /cutlist/i,
    /stock-mix/i,
    /Inter Variable/,
    /\bDado\b/,
    /design:check/,
    /design-specimen\.html/,
    /\.hero\b/,
    /\.panel\b/,
    /startsWith\(['"]rot/,
  ];

  const files = fs.readdirSync(toolsDir).filter((f) => f.endsWith('.mjs') && !f.endsWith('.node-test.mjs'));
  assert.ok(files.length > 0, 'Expected generator source files');

  for (const file of files) {
    const content = fs.readFileSync(path.join(toolsDir, file), 'utf8');
    for (const pattern of forbidden) {
      assert.doesNotMatch(content, pattern, `Project-specific pattern ${pattern} leaked into tools/design-specimen/${file}`);
    }
  }
});

test('extractSvgFiles preserves stroke-width without corrupting attributes', () => {
  const dir = makeSecondProjectFixture();
  try {
    const files = extractSvgFiles(dir, { dir: 'src/assets/icons', displaySize: 20 });
    assert.equal(files.length, 1);
    assert.equal(files[0].strokeWidth, '1.8');
    assert.match(files[0].svg, /stroke-width="1\.8"/);
    assert.doesNotMatch(files[0].svg, /stroke-\s/);
    assert.match(files[0].svg, /width="20" height="20"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extractStaticInlineSvgs expands local wrappers and merges CSS presentation attrs', () => {
  const dir = makeSecondProjectFixture();
  try {
    const cssText = fs.readFileSync(path.join(dir, 'src/theme.css'), 'utf8');
    const svgCssRules = extractSvgCssRules([cssText]);
    const res = extractStaticInlineSvgs(
      dir,
      ['src/components/Sample.tsx', 'src/components/WrappedIcons.tsx'],
      {},
      svgCssRules,
    );
    assert.equal(res.extracted.length, 3);

    const sample = res.extracted.find((i) => i.name === 'Sample');
    assert.ok(sample);
    assert.match(sample.svg, /fill="none"/);
    assert.match(sample.svg, /stroke="currentColor"/);
    assert.match(sample.svg, /stroke-width="2"/);
    assert.match(sample.svg, /stroke-linecap="round"/);

    const star = res.extracted.find((i) => i.name === 'StarIcon');
    assert.ok(star);
    assert.match(star.svg, /viewBox="0 0 24 24"/);
    assert.match(star.svg, /fill="none"/);
    assert.match(star.svg, /stroke-width="1\.8"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extractTokens, undefined vars, hardcoded colors, weights, and theme fallback resolution', () => {
  const dir = makeSecondProjectFixture();
  try {
    const cssPath = path.join(dir, 'src/theme.css');
    const tsxPath = path.join(dir, 'src/components/Sample.tsx');
    const cssText = fs.readFileSync(cssPath, 'utf8');

    const tokens = extractTokens(cssText, '--acme-');
    assert.equal(tokens.length, 4);
    assert.deepEqual(tokens[1], { name: '--acme-canvas', light: '#f8f9fb', dark: '#0f172a' });

    const defined = extractAllDefinedVars([cssText]);
    const undef = extractUndefinedVars(
      [
        { absPath: cssPath, relPath: 'src/theme.css' },
        { absPath: tsxPath, relPath: 'src/components/Sample.tsx' },
      ],
      defined,
      ['--radix-'],
    );
    assert.deepEqual(undef.map((u) => u.name), ['--acme-missing']);

    const hc = extractHardcodedColors(
      [{ absPath: cssPath, relPath: 'src/theme.css' }],
      [{ absPath: tsxPath, relPath: 'src/components/Sample.tsx' }],
    );
    assert.ok(hc.cssLiterals.includes('#fafafa'));
    assert.deepEqual(hc.tsHexes, ['#ff00aa']);

    const weights = extractWeightsUsed([cssText], [{ absPath: tsxPath, relPath: 'src/components/Sample.tsx' }]);
    assert.deepEqual(weights, [400, 600, 700]);

    const fonts = extractDeclaredFonts([{ absPath: cssPath, relPath: 'src/theme.css' }]);
    assert.deepEqual(fonts.map((f) => f.family), ['Acme Sans']);
    assert.deepEqual(extractLoadedFontFaces([`@font-face { font-family: 'Acme Sans'; src: url(x.woff2); }`]), ['Acme Sans']);

    const rules = parseCssRules([cssText]);
    assert.equal(extractCssPropertyValue(rules, '.acme-err', 'color'), '#b91c1c');

    assert.equal(
      resolveThemeFallbacks('font-family: --theme(--default-mono-font-family, ui-monospace, monospace);'),
      'font-family: ui-monospace, monospace;',
    );

    const unref = findUnreferencedAssets(dir, ['public/unused-starter.svg'], [{ absPath: tsxPath, relPath: 'src/components/Sample.tsx' }]);
    assert.deepEqual(unref, ['public/unused-starter.svg']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extractPackageIconImports collects weights and sizes across JSX', () => {
  const dir = makeSecondProjectFixture();
  try {
    const tsxPath = path.join(dir, 'src/components/Sample.tsx');
    const imports = extractPackageIconImports([{ absPath: tsxPath, relPath: 'src/components/Sample.tsx' }], 'fake-icons');
    assert.deepEqual(imports.map((i) => i.name), ['Bar', 'Foo']);
    assert.deepEqual(imports[0].sizes, [14]);
    assert.deepEqual(imports[1].weights, ['bold']);
    assert.deepEqual(imports[1].sizes, [18]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('contrastRatio and evaluateContrastPairs compute exact WCAG ratios', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01);
  const res = evaluateContrastPairs(
    [{ id: 'bw', label: 'B on W', lightFg: '#000', lightBg: '#fff', darkFg: '#777', darkBg: '#888', kind: 'normal' }],
    { light: {}, dark: {} },
  );
  assert.equal(res[0].lightPass, true);
  assert.equal(res[0].darkPass, false);
});

test('second fixture builds deterministically, respects when-conditions, and verify catches drift', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const first = await buildSpecimen(dir, { skipMeasure: true });
    const second = await buildSpecimen(dir, { skipMeasure: true });
    assert.equal(first.html, second.html, 'Output must be byte-identical across repeated builds');
    assert.match(first.html, /Acme Specimen/);
    assert.match(first.html, /1 undefined/);
    assert.match(first.html, /1 unused/);
    assert.doesNotMatch(first.html, /Hidden when 0/);
    assert.match(first.html, /#b91c1c/);

    fs.mkdirSync(path.dirname(first.outputPath), { recursive: true });
    fs.writeFileSync(first.outputPath, first.html, 'utf8');

    const okRes = await verifySpecimen(dir, { skipMeasure: true });
    assert.equal(okRes.ok, true);

    fs.writeFileSync(first.outputPath, first.html.replace('Acme Specimen', 'Drifted Specimen'), 'utf8');
    const failRes = await verifySpecimen(dir, { skipMeasure: true });
    assert.equal(failRes.ok, false);
    assert.match(failRes.diff, /differing line/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('parseCliArgs handles positional command after flags', () => {
  const parsed = parseCliArgs(['--root', '/some/dir', 'verify', '--dry-run']);
  assert.equal(parsed.command, 'verify');
  assert.equal(parsed.flags.root, '/some/dir');
  assert.equal(parsed.dryRun, true);
});

test('diffLines returns empty string on equal content', () => {
  assert.equal(diffLines('a\nb', 'a\nb'), '');
  assert.match(diffLines('a\nb', 'a\nc'), /Found 1 differing line/);
});

test('render resolves lowWeightHeadingNames, applies is-full-width, and uses glyph caption', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.findings[0].items.push({
      when: 'counts.lowWeightHeadings > 0',
      href: '#sec-display',
      title: '{{counts.lowWeightHeadings}} low-weight headings',
      detail: '{{lists.lowWeightHeadingNames}}',
    });
    content.typography.sections[0].rows.push({
      role: 'Page Banner Title',
      classes: ['.banner h1'],
      measureId: 'banner-h1',
      sampleHtml: '<h1>Banner</h1>',
    });
    content.decisions.items.push({
      key: 'wide',
      title: 'Wide decision',
      heading: 'Wide decision',
      meta: 'full width',
      currentLabel: 'Current',
      proposedLabel: 'Proposed',
      sampleHtml: '<p>A</p>',
      fullWidth: true,
    });
    content.icons.glyphs.push({
      name: 'Test glyph',
      glyphs: ['★'],
      chips: ['U+2605', '14px'],
      caption: '14px',
      usage: 'test',
    });
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const res = await buildSpecimen(dir, {
      measurements: {
        'banner-h1': { found: true, selector: '.banner h1', fontSize: '32px', fontWeight: '400', lineHeight: '40px' },
      },
      measuredIconSizes: {},
    });
    assert.match(res.html, /1 low-weight headings/);
    assert.match(res.html, /Page Banner Title/);
    assert.doesNotMatch(res.html, />banner-h1</);
    assert.match(res.html, /specimen-decision is-full-width/);
    assert.match(res.html, /<span class="specimen-icon-size-caption">14px<\/span>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verifySpecimen catches hand-listed SVG path drift and CSS width overrides on auto-extracted SVGs', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.icons.inlineHandListed.push({
      name: 'Sample hand-listed',
      sourceFile: 'src/components/Sample.tsx',
      size: 16,
      viewBox: '0 0 16 16',
      svg: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 8h12"/></svg>',
    });
    content.icons.inlineAutoMeta = {
      Sample: { size: 99, cssClass: 'acme-btn' },
    };
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    // CSS `.acme-btn svg { width: 22px; }` must win over meta.size: 99
    assert.match(built.html, /<svg width="22" height="22" viewBox="0 0 16 16"/);
    fs.mkdirSync(path.dirname(built.outputPath), { recursive: true });
    fs.writeFileSync(built.outputPath, built.html, 'utf8');

    const ok = await verifySpecimen(dir, { skipMeasure: true });
    assert.equal(ok.ok, true);

    // Mutate `<path d="...">` in source file — verifySpecimen must fail
    const samplePath = path.join(dir, 'src/components/Sample.tsx');
    fs.writeFileSync(samplePath, fs.readFileSync(samplePath, 'utf8').replace('M2 8h12', 'M2 4h12'), 'utf8');
    const fail = await verifySpecimen(dir, { skipMeasure: true });
    assert.equal(fail.ok, false);
    assert.match(fail.diff, /path d="M2 8h12" no longer matches/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('darkHardcodedFailureDetails follows partial CSS fixes and ignores other groups', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const cssPath = path.join(dir, 'src/theme.css');
    fs.appendFileSync(cssPath, '\n.bad-a { color: #1e293b; }\n.bad-b { color: #1e293b; }\n.other-fail { color: #1e293b; }\n', 'utf8');

    const configPath = path.join(dir, 'design/specimen.config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.colours.contrastPairs.push(
      { id: 'badA', findingGroup: 'dark-hardcoded', label: 'Bad A', lightFg: { selector: '.bad-a', prop: 'color' }, lightBg: '#ffffff', darkFg: { selector: '.bad-a', prop: 'color' }, darkBg: 'var(--acme-surface)', kind: 'normal' },
      { id: 'badB', findingGroup: 'dark-hardcoded', label: 'Bad B', lightFg: { selector: '.bad-b', prop: 'color' }, lightBg: '#ffffff', darkFg: { selector: '.bad-b', prop: 'color' }, darkBg: 'var(--acme-surface)', kind: 'normal' },
      { id: 'other', label: 'Other Fail', lightFg: { selector: '.other-fail', prop: 'color' }, lightBg: '#ffffff', darkFg: { selector: '.other-fail', prop: 'color' }, darkBg: 'var(--acme-surface)', kind: 'normal' },
    );
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.findings[0].items.push({
      when: 'counts.darkHardcodedFailures > 0',
      href: '#sec-colours-contrast',
      title: '{{counts.darkHardcodedFailures}} dark hardcoded',
      detail: '{{lists.darkHardcodedFailureDetails}}',
    });
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const first = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(first.html, /2 dark hardcoded/);
    assert.match(first.html, /Bad A \(1\.00:1\), Bad B \(1\.00:1\)/);
    assert.doesNotMatch(first.html, /Other Fail \(1\.00:1\)<\/span>/);

    // Fix only Bad A — Bad A must drop out of the finding detail while Bad B remains
    fs.writeFileSync(cssPath, fs.readFileSync(cssPath, 'utf8').replace('.bad-a { color: #1e293b; }', '.bad-a { color: #ffffff; }'), 'utf8');
    const second = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(second.html, /1 dark hardcoded/);
    assert.match(second.html, /<span>Bad B \(1\.00:1\)<\/span>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dynamic typography flags/notes clear when CSS fixes issues and glyph cards use previewSizes', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const cssPath = path.join(dir, 'src/theme.css');
    fs.appendFileSync(cssPath, '\n.bad-font { font-family: MissingSans, sans-serif; font-size: 12px; }\n.hero-title { font-weight: 400; }\n', 'utf8');

    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.typography.sections[0].rows.push(
      { role: 'Hero Role', flagIfLowWeight: true, classes: ['.hero-title'], measureId: 'hero-title', sampleHtml: '<h1>H</h1>' },
      {
        role: 'Bad Font Role',
        flagIfFontMismatch: true,
        classes: ['.bad-font'],
        measureId: 'bad-font',
        noteIfFontSizeMismatch: 'declared {{raw}} rendered {{renderedPx}}px',
        noteIfUnloadedFont: 'unloaded {{fonts}}',
        sampleHtml: '<span>B</span>',
      },
    );
    content.icons.glyphs.push({
      name: 'Dual Grip',
      glyphs: ['⠿'],
      caption: '14px · 17px',
      previewSizes: [14, 17],
      color: 'var(--acme-accent)',
      chips: ['U+283F'],
      usage: 'dual',
    });
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const configPath = path.join(dir, 'design/specimen.config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const fontCssPath = path.join(dir, 'src/font.css');
    fs.writeFileSync(fontCssPath, "@font-face { font-family: 'Acme Sans'; src: url(x.woff2); }", 'utf8');
    config.css.fontCssFiles = ['src/font.css'];
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

    const bad = await buildSpecimen(dir, {
      measurements: {
        'hero-title': { found: true, selector: '.hero-title', fontSize: '32px', fontWeight: '400', lineHeight: '40px' },
        'bad-font': { found: true, selector: '.bad-font', fontSize: '16px', fontWeight: '400', lineHeight: '20px' },
      },
      measuredIconSizes: {},
    });
    assert.match(bad.html, /Hero Role <em class="specimen-flag">400<\/em>/);
    assert.match(bad.html, /Bad Font Role <em class="specimen-flag">check<\/em>/);
    assert.match(bad.html, /declared 12px rendered 16px/);
    assert.match(bad.html, /unloaded MissingSans/);
    assert.match(bad.html, /style="font-size: 14px; color: var\(--acme-accent\);">⠿/);
    assert.match(bad.html, /style="font-size: 17px; color: var\(--acme-accent\);">⠿/);

    // Fix CSS and measurements — both dynamic flags and notes must disappear
    fs.writeFileSync(cssPath, fs.readFileSync(cssPath, 'utf8').replace('MissingSans', 'Acme Sans'), 'utf8');
    const good = await buildSpecimen(dir, {
      measurements: {
        'hero-title': { found: true, selector: '.hero-title', fontSize: '32px', fontWeight: '650', lineHeight: '40px' },
        'bad-font': { found: true, selector: '.bad-font', fontSize: '12px', fontWeight: '400', lineHeight: '16px' },
      },
      measuredIconSizes: {},
    });
    assert.doesNotMatch(good.html, /Hero Role <em class="specimen-flag">400<\/em>/);
    assert.doesNotMatch(good.html, /Bad Font Role <em class="specimen-flag">check<\/em>/);
    assert.doesNotMatch(good.html, /unloaded MissingSans/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runtime-defined CSS vars are ignored and undefined vars separate fallback vs no fallback', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const cssPath = path.join(dir, 'src/theme.css');
    fs.appendFileSync(
      cssPath,
      '\n.rt { left: var(--rt-prop); top: var(--rt-obj); width: var(--rt-inline); background: var(--missing-no-fb); color: var(--missing-fb, red); }\n',
      'utf8',
    );
    const tsxPath = path.join(dir, 'src/components/RuntimeVars.tsx');
    fs.writeFileSync(
      tsxPath,
      `export function Demo(el: HTMLElement) {
        const s: Record<string, string> = {};
        s['--rt-bracket'] = '40px';
        el.style.setProperty('--rt-prop', '10px');
        return <div style={{ ...s, '--rt-obj': '20px' }}><span style="--rt-inline: 30px;" /></div>;
      }`,
      'utf8',
    );
    const cssFiles = [{ absPath: cssPath, relPath: 'src/theme.css' }];
    const codeFiles = [{ absPath: tsxPath, relPath: 'src/components/RuntimeVars.tsx' }];
    const defined = extractAllDefinedVars([fs.readFileSync(cssPath, 'utf8')]);
    const runtime = extractRuntimeDefinedVars(codeFiles);
    assert.ok(runtime.has('--rt-prop'));
    assert.ok(runtime.has('--rt-obj'));
    assert.ok(runtime.has('--rt-inline'));
    assert.ok(runtime.has('--rt-bracket'));

    const undef = extractUndefinedVars([...cssFiles, ...codeFiles], defined, [], runtime);
    assert.deepEqual(
      undef.map((u) => ({ name: u.name, hasFallback: u.hasFallback })),
      [
        { name: '--acme-missing', hasFallback: false },
        { name: '--missing-fb', hasFallback: true },
        { name: '--missing-no-fb', hasFallback: false },
      ],
    );

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /No fallback \(2\)/);
    assert.match(built.html, /With fallback \(1\)/);
    assert.doesNotMatch(built.html, /--rt-prop/);
    assert.doesNotMatch(built.html, /--rt-obj/);
    assert.doesNotMatch(built.html, /--rt-inline/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('empty icon sections are hidden and all-passing contrast shows explicit summary text', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.icons.glyphs = [];
    content.icons.brandCards = [];
    content.icons.compareGroups = [];
    content.icons.inlineHandListed = [];
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const configPath = path.join(dir, 'design/specimen.config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.icons.svgDirectories = [];
    config.icons.inlineAutoExtractFiles = [];
    config.colours.contrastPairs = [
      { id: 'bodyText', label: 'Body on canvas', lightFg: 'var(--acme-text)', lightBg: 'var(--acme-canvas)', darkFg: 'var(--acme-text)', darkBg: 'var(--acme-canvas)', kind: 'normal' },
    ];
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.doesNotMatch(built.html, /Same job, different icons/);
    assert.doesNotMatch(built.html, /Text &amp; Unicode Glyphs Used as Icons/);
    assert.doesNotMatch(built.html, /Inline Component SVGs/);
    assert.doesNotMatch(built.html, /App &amp; Brand Icons/);
    assert.match(built.html, /All 1 contrast pair pass WCAG AA in light and dark themes\./);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('unloaded webfonts are auto-reported as Broken without firing for system stacks or linked fonts', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const cssPath = path.join(dir, 'src/theme.css');
    fs.appendFileSync(
      cssPath,
      "\n.sys { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; }\n.miss { font-family: 'Ghost Sans', sans-serif; }\n.linked { font-family: 'Linked Mono', monospace; }\n",
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Linked+Mono:wght@400;600&amp;display=swap" /></head><body></body></html>',
      'utf8',
    );
    const linked = extractLinkedFonts(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
    assert.deepEqual(linked, ['Linked Mono']);

    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.findings = [];
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /<h2>Broken <span>1<\/span><\/h2>/);
    assert.match(built.html, /1 declared webfont not loaded/);
    assert.match(built.html, /Ghost Sans/);
    assert.doesNotMatch(built.html, /Ghost Sans.*Linked Mono/);
    assert.doesNotMatch(built.html, /Segoe UI — no @font-face/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('icon package and svg directory headings fall back to label when title is omitted', () => {
  const html = renderSpecimenHtml({
    config: { brand: { title: 'Acme' }, colours: { contrastPairs: [] } },
    content: {
      findings: [],
      decisions: { items: [] },
      typography: { sections: [] },
      colours: {},
      icons: { glyphs: [], brandCards: [] },
    },
    data: {
      tokens: [],
      undefinedVars: [],
      hardcoded: { cssLiterals: [], tsHexes: [] },
      weightsUsed: [400],
      loadedFonts: [],
      declaredFonts: [],
      unloadedFonts: [],
      unreferencedAssets: [],
      contrastResults: [],
      resolvedPairs: [],
      packageIcons: [
        {
          id: 'pkg',
          packageName: 'acme-icons',
          sectionId: 'sec-pkg-icons',
          label: 'Acme Package Label',
          icons: [{ name: 'Star', files: ['a.tsx'], weights: [], sizes: [16], size: 16, sizeUnverified: false, svg: '<svg></svg>', svgs: ['<svg></svg>'] }],
        },
      ],
      svgFileGroups: [
        {
          id: 'dir',
          dir: 'src/icons',
          sectionId: 'sec-dir-icons',
          label: 'Acme Directory Label',
          icons: [{ key: 'cube', file: 'cube.svg', size: 16, viewBox: '0 0 16 16', svg: '<svg></svg>' }],
        },
      ],
      inlineIcons: [],
      measurements: {},
      fontSizeMismatches: [],
      unloadedFontsByTarget: {},
    },
  });
  assert.match(html, /<h3 id="sec-pkg-icons">Acme Package Label<\/h3>/);
  assert.match(html, /<h3 id="sec-dir-icons">Acme Directory Label<\/h3>/);
  assert.doesNotMatch(html, /<h3 id="sec-(?:pkg|dir)-icons">\s*<\/h3>/);
});

test('contrast table wrapper hides while folded when zero contrast pairs fail', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const configPath = path.join(dir, 'design/specimen.config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.colours.contrastPairs = [
      { id: 'bodyText', label: 'Body on canvas', lightFg: 'var(--acme-text)', lightBg: 'var(--acme-canvas)', darkFg: 'var(--acme-text)', darkBg: 'var(--acme-canvas)', kind: 'normal' },
    ];
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /\.specimen-colour-table-wrap\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
    assert.match(built.html, /table\.parentElement\.hidden\s*=\s*folded\s*&&\s*failing\s*===\s*0/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('missing fontCssFiles and preflightPath are reported and fail verifySpecimen', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const configPath = path.join(dir, 'design/specimen.config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.css.fontCssFiles = ['node_modules/missing-font-pkg/index.css'];
    config.css.preflightPath = 'node_modules/missing-tailwind/preflight.css';
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.deepEqual(built.stats.missingFiles, [
      'node_modules/missing-font-pkg/index.css',
      'node_modules/missing-tailwind/preflight.css',
    ]);
    fs.mkdirSync(path.dirname(built.outputPath), { recursive: true });
    fs.writeFileSync(built.outputPath, built.html, 'utf8');

    const ver = await verifySpecimen(dir, { skipMeasure: true });
    assert.equal(ver.ok, false);
    assert.match(ver.diff, /Configured file not found: node_modules\/missing-font-pkg\/index\.css/);
    assert.match(ver.diff, /Configured file not found: node_modules\/missing-tailwind\/preflight\.css/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extractStaticInlineSvgs numbers multiple SVGs in one component, matches distant parent CSS, and converts child JSX attrs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-multi-'));
  try {
    fs.mkdirSync(path.join(dir, 'src/components'), { recursive: true });
    const file = 'src/components/Stepper.tsx';
    const padding = ' '.repeat(260);
    fs.writeFileSync(
      path.join(dir, file),
      `export function Stepper() {
  return (
    <span className="stepper-controls">
      <button type="button" aria-label="Up">${padding}
        <svg viewBox="0 0 12 8"><path d="m2 6 4-4 4 4" fillRule="evenodd" clipRule="evenodd" strokeWidth={1.25} /></svg>
      </button>
      <button type="button" aria-label="Down">${padding}
        <svg viewBox="0 0 12 8"><path d="m2 2 4 4 4-4" strokeLinecap="round" /></svg>
      </button>
    </span>
  );
}`,
      'utf8',
    );
    const svgCssRules = new Map([
      ['stepper-controls', { width: '9', height: '6', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' }],
    ]);
    const res = extractStaticInlineSvgs(dir, [file], {
      'Stepper (1)': { name: 'Stepper Up', flags: ['dup'] },
      'Stepper (2)': { name: 'Stepper Down', flags: ['dup'] },
    }, svgCssRules);

    assert.equal(res.extracted.length, 2);
    assert.equal(res.extracted[0].name, 'Stepper Up');
    assert.equal(res.extracted[1].name, 'Stepper Down');
    assert.equal(res.extracted[0].size, 9);
    assert.equal(res.extracted[1].size, 9);
    assert.match(res.extracted[0].svg, /fill="none"/);
    assert.match(res.extracted[0].svg, /stroke="currentColor"/);
    assert.match(res.extracted[0].svg, /fill-rule="evenodd"/);
    assert.match(res.extracted[0].svg, /clip-rule="evenodd"/);
    assert.match(res.extracted[0].svg, /stroke-width="1\.25"/);
    assert.match(res.extracted[1].svg, /stroke-linecap="round"/);
    assert.doesNotMatch(res.extracted[0].svg, /fillRule|clipRule|strokeWidth/);
    assert.doesNotMatch(res.extracted[1].svg, /strokeLinecap/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkBuiltAppFreshness flags dist older than source', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-dist-'));
  try {
    fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const distFile = path.join(dir, 'dist/index.html');
    const srcFile = path.join(dir, 'src/main.ts');
    fs.writeFileSync(distFile, '<!doctype html>', 'utf8');
    fs.writeFileSync(srcFile, 'export {};', 'utf8');
    const older = new Date(Date.now() - 60_000);
    const newer = new Date(Date.now());
    fs.utimesSync(distFile, older, older);
    fs.utimesSync(srcFile, newer, newer);

    const stale = checkBuiltAppFreshness(dir, { builtAppDir: 'dist', sources: { codeDirs: ['src'], cssFiles: [] } });
    assert.equal(stale.fresh, false);
    assert.match(stale.reason, /older than source file src\/main\.ts/);

    fs.utimesSync(distFile, newer, newer);
    fs.utimesSync(srcFile, older, older);
    const fresh = checkBuiltAppFreshness(dir, { builtAppDir: 'dist', sources: { codeDirs: ['src'], cssFiles: [] } });
    assert.equal(fresh.fresh, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('renderSpecimenHtml avoids empty id/aria-labelledby and buildSpecimen reports unknown content keys', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.typography.sections = [
      { id: 'sec-alpha', title: 'Alpha', rows: [] },
      { title: 'Beta', rows: [] },
    ];
    content.colours.bogusKey = 'ignored';
    content.unknownTopLevel = true;
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /aria-labelledby="sec-alpha"/);
    assert.match(built.html, /<h3 id="sec-alpha">Alpha<\/h3>/);
    assert.match(built.html, /aria-labelledby="sec-typo-2"/);
    assert.match(built.html, /<h3 id="sec-typo-2">Beta<\/h3>/);
    assert.doesNotMatch(built.html, /\bid=""/);
    assert.doesNotMatch(built.html, /aria-labelledby=""/);
    assert.ok(built.stats.unknownContentKeys.includes('unknownTopLevel'));
    assert.ok(built.stats.unknownContentKeys.includes('colours.bogusKey'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('point 1: samples use the built app CSS when useBuiltCss is true', async () => {
  const dir = makeSecondProjectFixture();
  try {
    fs.mkdirSync(path.join(dir, 'dist/assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'dist/assets/index-abc123.css'), '.built { color: #000; }', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'dist/index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-abc123.css" /></head><body></body></html>',
      'utf8',
    );
    const configPath = path.join(dir, 'design/specimen.config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.css.useBuiltCss = true;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /<style data-built-css>\n\.built \{ color: #000; \}/);
    assert.doesNotMatch(built.html, /dist\/assets/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('point 2: CSS reading follows local @import, unwraps @layer, keeps data: URI semicolons, and separates prefers-color-scheme dark tokens', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'css-parse-'));
  try {
    fs.writeFileSync(path.join(dir, 'imported.css'), ':root { --imp-bg: #112233; }', 'utf8');
    const css = `
      @import "./imported.css";
      @layer tokens {
        :root { --bg: #fafafa; --grain: url("data:image/svg+xml;utf8,<svg/>"); }
      }
      @media (prefers-color-scheme: dark) {
        :root { --bg: #101010; }
      }
    `;
    const expanded = expandCssImports(css, dir);
    assert.match(expanded, /--imp-bg:\s*#112233/);
    const decls = splitCssDeclarations('--bg: #fafafa; --grain: url("data:image/svg+xml;utf8,<svg/>"); --fg: #111');
    assert.equal(decls.length, 3);
    assert.match(decls[1], /data:image\/svg\+xml;utf8/);

    const tokens = extractTokens(css, '--', { baseDir: dir });
    const bg = tokens.find((t) => t.name === '--bg');
    assert.deepEqual(bg, { name: '--bg', light: '#fafafa', dark: '#101010' });
    const imp = tokens.find((t) => t.name === '--imp-bg');
    assert.deepEqual(imp, { name: '--imp-bg', light: '#112233', dark: '' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('point 3: font detection handles @fontsource imports, Bunny/Fontshare links, and opaque links as unconfirmed', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const jsPath = path.join(dir, 'src/main.ts');
    fs.writeFileSync(jsPath, "import '@fontsource-variable/inter';\nimport '@fontsource/jetbrains-mono';", 'utf8');
    const imported = extractImportedFontPackages([{ absPath: jsPath, relPath: 'src/main.ts' }], []);
    assert.ok(!imported.includes('Inter'));
    assert.ok(imported.includes('Inter Variable'));
    assert.ok(imported.includes('Jetbrains Mono'));

    const bunny = extractLinkedFonts('<link rel="stylesheet" href="https://fonts.bunny.net/css?family=Nunito:400,700" />');
    assert.deepEqual(bunny, ['Nunito']);
    assert.equal(hasOpaqueFontLinks('<link rel="stylesheet" href="https://use.typekit.net/abc123.css" />'), true);

    fs.appendFileSync(path.join(dir, 'src/theme.css'), "\n.tk { font-family: 'Kit Display', serif; }\n", 'utf8');
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="https://use.typekit.net/abc123.css" /></head><body></body></html>',
      'utf8',
    );
    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.findings = [];
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');

    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.deepEqual(built.stats.unloadedFonts, []);
    assert.ok(built.stats.unconfirmedFonts.includes('Kit Display'));
    assert.match(built.html, /Cannot confirm 1 webfont/);
    assert.doesNotMatch(built.html, /<h2>Broken/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('point 4: contrast resolves chained vars, named colors, hsl, oklch, semi-transparent bg, and marks uncomputable pairs unknown', () => {
  const tokenMap = { '--a': 'var(--b)', '--b': 'var(--c)', '--c': '#111111' };
  assert.equal(resolveColorValue('var(--a)', tokenMap), '#111111');
  assert.deepEqual(parseColor('white'), { r: 255, g: 255, b: 255, a: 1 });
  assert.ok(parseColor('hsl(210 50% 40%)'));
  assert.ok(parseColor('oklch(0.62 0.15 240 / 0.8)'));

  const semiBgRatio = contrastRatio('#000000', 'rgba(0, 0, 0, 0.2)', '#ffffff');
  assert.ok(semiBgRatio !== null && semiBgRatio > 10);

  const evald = evaluateContrastPairs([
    { id: 'bad', label: 'Uncomputable', lightFg: 'color-mix(in srgb, red 50%, blue)', lightBg: '#fff', darkFg: '#fff', darkBg: '#000', kind: 'normal' },
  ], { light: {}, dark: {} });
  assert.equal(evald[0].lightComputable, false);
  assert.equal(evald[0].lightPass, false);
  assert.equal(evald[0].lightFail, false);
  assert.equal(evald[0].unknown, true);
});

test('point 5: the measurement browser channel is configurable and defaults to msedge', () => {
  assert.deepEqual(launchOptions({}), { channel: 'msedge', headless: true });
  assert.deepEqual(launchOptions({ measure: { channel: 'chrome-beta' } }), { channel: 'chrome-beta', headless: true });
  assert.deepEqual(launchOptions({ measure: { channel: null } }), { headless: true });
});

test('point 6: primaryFontLabel takes precedence, and compound/invalid when expressions behave strictly', async () => {
  const dir = makeSecondProjectFixture();
  try {
    const first = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(first.html, /<dt>Family<\/dt><dd>Acme Sans<\/dd>/);
    const contentPath = path.join(dir, 'design/specimen-content.json');
    const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    content.findings = [{
      group: 'Broken',
      items: [{ when: 'counts.undefinedVars > 0 && !counts.unloadedFontRefs', href: '#sec-colours-hardcoded', title: 'Compound OK', detail: 'ok' }],
    }];
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');
    const okBuilt = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(okBuilt.html, /Compound OK/);

    content.findings[0].items[0].when = 'counts.undefinedVars === ???';
    fs.writeFileSync(contentPath, JSON.stringify(content, null, 2), 'utf8');
    await assert.rejects(() => buildSpecimen(dir, { skipMeasure: true }), /Unsupported "when" expression syntax/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeFiles(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specimen-case-'));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof text === 'string' ? text : JSON.stringify(text), 'utf8');
  }
  return dir;
}

function makeProject({ config = {}, content = {}, files = {} } = {}) {
  return makeFiles({
    'package.json': { name: 'case', version: '1.0.0' },
    'src/index.css': ':root { --ink: #111111; }',
    'design/specimen.config.json': {
      output: 'docs/s.html',
      sources: { cssFiles: ['src/index.css'], codeDirs: ['src'] },
      css: { tokenFile: 'src/index.css', specimenLinks: ['../src/index.css'] },
      ...config,
    },
    'design/specimen-content.json': { title: 'Case', ...content },
    ...files,
  });
}

/** Browser tests borrow whatever Playwright is installed around the tool, if any. */
async function findBrowser() {
  try {
    const entry = createRequire(import.meta.url).resolve('playwright');
    const mod = await import(pathToFileURL(entry).href);
    const chromium = mod.chromium || mod.default.chromium;
    await (await chromium.launch(launchOptions({}))).close();
    return { entry, chromium };
  } catch {
    return null;
  }
}

const usePlaywright = (entry) => ({
  'node_modules/playwright/package.json': { name: 'playwright', version: '0.0.0', main: 'index.js' },
  'node_modules/playwright/index.js': `module.exports = require(${JSON.stringify(entry)});`,
});

const contrastProject = () => makeProject({
  config: {
    colours: {
      contrastPairs: [
        { label: 'Grey on white', lightFg: 'var(--grey)', lightBg: 'white', darkFg: 'var(--grey)', darkBg: 'white', kind: 'normal' },
        { label: 'Unknown mix', lightFg: 'color-mix(in srgb, red 50%, blue)', lightBg: '#fff', darkFg: '#000', darkBg: '#fff', kind: 'normal' },
      ],
    },
  },
  files: { 'src/index.css': ':root { --grey: hsl(0 0% 70%); }' },
});

test('the page shows the build-time contrast results and never counts an unknown pair as passing', async () => {
  const dir = contrastProject();
  try {
    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.equal(built.stats.contrastFailuresLight, 1);
    assert.deepEqual(built.stats.contrastUnknown, ['Unknown mix']);
    const rows = built.html.split('\n').filter((line) => /<tr( class="passes")?><td>(Grey on white|Unknown mix)/.test(line));
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => !row.includes('class="passes"')), 'neither row may be folded away as passing');
    assert.match(rows[0], /2\.\d\d:1<\/span><span class="specimen-contrast-badge is-fail">FAIL/);
    assert.match(rows[1], /n\/a<\/span><span class="specimen-contrast-badge is-unknown">N\/A/);
    assert.match(built.html, /1 contrast pair could not be computed and is not counted as passing\./);
    assert.doesNotMatch(built.html, /contrast pairs? pass WCAG AA/);
    assert.doesNotMatch(built.html, /parseColor/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('stylesheet links are read whatever order their attributes are in', () => {
  const google = '<link href="https://fonts.googleapis.com/css2?family=Roboto&amp;family=Open+Sans:wght@400" rel="stylesheet">';
  assert.deepEqual(extractLinkedFonts(google), ['Open Sans', 'Roboto']);
  assert.equal(hasOpaqueFontLinks('<link href="https://use.typekit.net/abc.css" rel="stylesheet">'), true);
  assert.deepEqual(extractLinkedFonts('<link href="https://fonts.googleapis.com" rel="preconnect">'), []);
  assert.deepEqual(extractLinkedFonts(`<!-- ${google} -->`), []);
});

test('the CLI still runs when it is reached through a symlink or junction', () => {
  const dir = makeProject({ files: { 'docs/s.html': 'stale' } });
  const linkRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'specimen-link-'));
  const link = path.join(linkRoot, 'tool');
  fs.symlinkSync(toolsDir, link, 'junction');
  try {
    const run = spawnSync(process.execPath, [path.join(link, 'index.mjs'), 'verify', '--root', dir, '--skip-measure'], { encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /design:verify FAILED/);
  } finally {
    fs.unlinkSync(link);
    fs.rmdirSync(linkRoot);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('swapIcon rotates each svg of an icon by its own amount', () => {
  const svg = (size) => ({
    attrs: { width: size, height: size },
    style: {},
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = value; },
    cloneNode() { return svg(this.attrs.width); },
  });
  const target = svg('24');
  const up = swapIcon(svg('16'), target, [180, 0], 0);
  assert.equal(up.style.transform, 'rotate(180deg)');
  assert.equal(up.attrs.width, '16');
  assert.equal(swapIcon(svg('16'), target, [180, 0], 1).style.transform, undefined);
  assert.equal(swapIcon(svg('16'), target, 90, 1).style.transform, 'rotate(90deg)');
  assert.equal(swapIcon(svg('16'), null, [180, 0], 0).attrs.width, '16');
});

test('in the browser the chevron preview rotates and a failing pair stays visible', async (t) => {
  const browserInfo = await findBrowser();
  if (!browserInfo) return t.skip('no Playwright browser available');
  const chevron = (d) => `<svg width="16" height="16" viewBox="0 0 16 16"><path d="${d}"/></svg>`;
  const dir = contrastProject();
  const contentPath = path.join(dir, 'design/specimen-content.json');
  fs.writeFileSync(contentPath, JSON.stringify({
    title: 'Case',
    icons: {
      inlineHandListed: [
        { name: 'Pair', size: 16, svgs: [chevron('M1 9l4-4'), chevron('M1 5l4 4')] },
        { name: 'Caret', size: 16, svg: chevron('M2 2l2 2') },
      ],
    },
    decisions: {
      items: [{ key: 'c', title: 'Chevrons', heading: 'Chevrons', sampleHtml: '<div data-icon-swap="proposed"></div>' }],
      proposalIconSwap: { targetIcon: 'Caret', rows: [['Scroll', 'Pair', [180, 0]]] },
    },
  }));
  const browser = await browserInfo.chromium.launch(launchOptions({}));
  try {
    const built = await buildSpecimen(dir, { skipMeasure: true });
    const file = path.join(dir, 'docs/s.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, built.html);
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(file).href);
    const transforms = await page.$$eval('.specimen-proposed [data-icon-swap] svg', (all) => all.map((el) => el.style.transform));
    assert.deepEqual(transforms, ['rotate(180deg)', '']);
    assert.equal(await page.locator('#contrast-table tr', { hasText: 'Grey on white' }).isVisible(), true);
    assert.equal(await page.locator('#contrast-table tr', { hasText: 'Unknown mix' }).isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cascade layers lose to unlayered rules and keep their declared order', () => {
  const value = (css) => extractCssPropertyValue(parseCssRules([css]), '.x', 'color');
  assert.equal(value('@layer base { .x { color: #f00 } } .x { color: #000 }'), '#000');
  assert.equal(value('@layer a, b; @layer b { .x { color: #00f } } @layer a { .x { color: #0f0 } }'), '#00f');
  assert.equal(value('@layer a { .x { color: #f00 } @layer deep { .x { color: #0f0 } } }'), '#f00');
  assert.equal(extractCssPropertyValue(parseCssRules(['@layer base { .x { color: red } }', '.x { color: blue }']), '.x', 'color'), 'blue');
  assert.equal(extractTokens('@layer base { :root { --a: red } } :root { --a: blue }', '--')[0].light, 'blue');
  assert.match(applyLayerOrder('.y { content: "}" } @layer a { .z { content: "{" } }'), /\.z[\s\S]*\.y/);
});

test('dark-scheme queries stay dark whatever their media type, layer or root selector', () => {
  const token = (dark) => extractTokens(`:root { --a: white; }\n${dark}`, '--')[0];
  const expected = { name: '--a', light: 'white', dark: 'black' };
  assert.deepEqual(token('@media screen and (prefers-color-scheme: dark) {\n  :root { --a: black; }\n}'), expected);
  assert.deepEqual(token('@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --a: black; } }'), expected);
  assert.deepEqual(token('@layer base { @media (prefers-color-scheme: dark) { :root { --a: black; } } }'), expected);
  assert.deepEqual(token('@media (prefers-color-scheme: dark) { :root { --a: grey; } } .dark { --a: black; }'), expected);
});

test('local @imports are read for variables, fonts, tokens and rules', async () => {
  const dir = makeProject({
    config: { colours: { contrastPairs: [{ label: 'Body', lightFg: { selector: '.body', prop: 'color' }, lightBg: '#fff', darkFg: '#fff', darkBg: '#000', kind: 'normal' }] } },
    files: {
      'src/index.css': '@import \'./theme.css\';\n@import "fonts.css" layer(base);\n@import "tailwindcss";\nbody { color: var(--brand); font-family: \'Imported Face\', sans-serif; }\n',
      'src/theme.css': ':root { --brand: #123456; }\n.body { color: var(--brand); }\n.gap { color: var(--nope); }\n',
      'src/fonts.css': '@font-face { font-family: \'Imported Face\'; src: url(a.woff2); }\n',
    },
  });
  try {
    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.equal(built.stats.tokens, 1);
    assert.equal(built.stats.undefinedVars, 1);
    assert.match(built.html, /--nope<\/code> \(<code>src\/theme\.css:3/);
    assert.deepEqual(built.stats.unloadedFonts, []);
    assert.equal(built.stats.contrastFailuresLight, 0);
    assert.deepEqual(built.stats.contrastUnknown, []);
    assert.deepEqual(built.stats.missingFiles, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('missing configured and imported CSS files are reported', async () => {
  const dir = makeProject({
    config: { sources: { cssFiles: ['src/index.css', 'src/gone.css'], codeDirs: ['src'] }, css: { tokenFile: 'src/tokens.css', specimenLinks: ['../src/index.css'] } },
    files: { 'src/index.css': '@import "./also-gone.css";' },
  });
  try {
    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.deepEqual(built.stats.missingFiles, ['src/gone.css', './also-gone.css (imported from src/index.css)', 'src/tokens.css']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verify needs no build when nothing reads the built app', async () => {
  const dir = makeProject();
  try {
    const built = await buildSpecimen(dir);
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs/s.html'), built.html);
    const result = await verifySpecimen(dir);
    assert.equal(result.ok, true, result.diff);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('built CSS is inlined so the page needs nothing from the build folder', async () => {
  const dir = makeProject({
    config: { css: { tokenFile: 'src/index.css', useBuiltCss: true } },
    files: {
      'public/grain.svg': '<svg/>',
      'dist/grain.svg': '<svg/>',
      'dist/index.html': '<link href="/app/assets/index-AAAAAAAA.css" rel="stylesheet">',
      'dist/assets/index-AAAAAAAA.css': '.a { src: url(/app/assets/face-BBBBBBBB.woff2); background: url("/app/grain.svg"); }',
      'dist/assets/route-CCCCCCCC.css': '.lazy { color: red }',
      'dist/assets/face-BBBBBBBB.woff2': 'font',
    },
  });
  try {
    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /url\("data:font\/woff2;base64,Zm9udA=="\)/);
    assert.match(built.html, /url\("\.\.\/public\/grain\.svg"\)/);
    assert.ok(built.html.indexOf('.a {') < built.html.indexOf('.lazy {'));
    assert.doesNotMatch(built.html, /dist\/|\/app\/assets/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('token swatches show the dark value of a media-query theme', async () => {
  const dir = makeProject({
    files: { 'src/index.css': ':root { --a: #ffffff; --b: var(--a); }\n@media (prefers-color-scheme: dark) { :root { --a: #000000; } }\n' },
  });
  try {
    const built = await buildSpecimen(dir, { skipMeasure: true });
    assert.match(built.html, /<td data-cell="light">[^\n]*?<code>#ffffff<\/code>[^\n]*?<td data-cell="dark">[^\n]*?<code>#000000<\/code>/);
    assert.match(built.html, /data-token="--b"[^\n]*?<td data-cell="dark">[^\n]*?<code>#000000<\/code>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('only enclosing elements lend their class names to an inline svg', () => {
  const text = `
function Toolbar() { return <div className="tiny"><i className="x" /></div>; }
function Logo() {
  const [n] = useState<string>('');
  return (
    <div className="outer">
      <span className="sibling">a</span>
      <button onClick={() => n > 1} className={\`inner \${n}\`}>
        <img className="self" />
        <svg viewBox="0 0 4 4" />
      </button>
    </div>
  );
}`;
  const classes = findAncestorClassNames(text, text.indexOf('<svg'));
  assert.equal(classes[0], 'outer');
  assert.equal(classes[1], 'inner');
  for (const other of ['tiny', 'x', 'sibling', 'self']) assert.ok(!classes.includes(other), other);
});

test('camelCase SVG attributes and negative numbers are converted', () => {
  const dir = makeFiles({
    'src/G.tsx': 'export const G = () => <svg viewBox="0 0 4 4"><stop stopColor="red" stopOpacity={0.5} /><path strokeDashoffset={-2} textAnchor="middle" /></svg>;',
  });
  try {
    const [icon] = extractStaticInlineSvgs(dir, ['src/G.tsx']).extracted;
    assert.match(icon.svg, /stop-color="red" stop-opacity="0\.5"/);
    assert.match(icon.svg, /stroke-dashoffset="-2" text-anchor="middle"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('package icons are rendered with the target repo\'s React and icon package', async () => {
  const dir = makeFiles({
    'package.json': { name: 'case' },
    'node_modules/react/index.js': 'exports.createElement = (component, props) => component(props);',
    'node_modules/react-dom/server.js': 'exports.renderToStaticMarkup = (markup) => markup;',
    'node_modules/fake-icons/package.json': { name: 'fake-icons', version: '9.9.9', main: 'index.js' },
    'node_modules/fake-icons/index.js': 'exports.Foo = (p) => `<svg data-from="target" width="${p.size}"></svg>`;',
  });
  try {
    const result = await renderPackageIcons(dir, { packageName: 'fake-icons', defaultSize: 14 }, [{ name: 'Foo', sizes: [], weights: [], files: [] }]);
    assert.equal(result.version, 'v9.9.9');
    assert.equal(result.icons[0].svg, '<svg data-from="target" width="14"></svg>');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an icon target scenario includes the scenarios it continues from', async () => {
  const scenarios = [{ id: 'a' }, { id: 'b' }, { id: 'c', continueFrom: 'b' }, { id: 'd', continueFrom: 'c' }];
  assert.deepEqual(scenarioChain(scenarios, 'd').map((s) => s.id), ['b', 'c', 'd']);
  assert.throws(() => scenarioChain(scenarios, 'typo'), /Unknown scenario "typo"/);
  const dir = makeFiles({ 'dist/index.html': '' });
  try {
    await assert.rejects(
      () => measureIconSizes(dir, { measure: { scenarios, iconSizes: [{ scenario: 'typo', selector: 'svg' }] } }),
      /Unknown scenario "typo"/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('measurement in the browser runs scenario chains and records dark differences', async (t) => {
  const browserInfo = await findBrowser();
  if (!browserInfo) return t.skip('no Playwright browser available');
  const dir = makeFiles({
    'package.json': { name: 'case' },
    ...usePlaywright(browserInfo.entry),
    'dist/index.html': `<!doctype html><style>p { font-size: 12px; color: #000 } .dark p { font-size: 15px; color: #fff } svg { width: 22px }</style>
<p>Text</p><button onclick="document.body.insertAdjacentHTML('beforeend', '<svg id=late></svg>')">Add</button>`,
  });
  const config = {
    measure: {
      measureDark: true,
      scenarios: [
        { id: 'open', route: '/', steps: [{ click: 'button' }], targets: [{ id: 'p', selector: 'p' }] },
        { id: 'after', continueFrom: 'open', targets: [] },
      ],
      iconSizes: [{ scenario: 'after', selector: '#late', icons: ['Late'] }],
    },
  };
  try {
    assert.deepEqual(await measureIconSizes(dir, config), { Late: [22] });
    const measured = await measureTypography(dir, config);
    assert.equal(measured.p.fontSize, '12px');
    assert.equal(measured.p.dark.fontSize, '15px');
    const built = renderSpecimenHtml({
      config: {},
      content: { typography: { sections: [{ title: 'T', rows: [{ role: 'Body', measureId: 'p', sampleHtml: '' }] }] } },
      data: {
        tokens: [], undefinedVars: [], hardcoded: { cssLiterals: [], tsHexes: [] }, weightsUsed: [], loadedFonts: [],
        contrastResults: [], packageIcons: [], svgFileGroups: [], inlineIcons: [], measurements: measured,
      },
    });
    assert.match(built, /<span>dark size 15px<\/span>/);
    assert.match(built, /<span>dark text rgb\(255, 255, 255\)<\/span>/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
