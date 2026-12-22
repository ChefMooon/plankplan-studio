import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractTokens,
  extractAllDefinedVars,
  extractUndefinedVars,
  extractHardcodedColors,
  extractLoadedFontFaces,
  extractDeclaredFonts,
  extractWeightsUsed,
  extractSvgCssRules,
  resolveThemeFallbacks,
  findUnreferencedAssets,
  parseCssRules,
  extractCssPropertyValue,
} from './css-extract.mjs';
import { contrastRatio, evaluateContrastPairs } from './contrast.mjs';
import {
  extractPackageIconImports,
  extractSvgFiles,
  extractStaticInlineSvgs,
} from './icons-extract.mjs';
import { diffLines } from './diff.mjs';
import { buildSpecimen, verifySpecimen, parseCliArgs } from './index.mjs';

const toolsDir = path.dirname(fileURLToPath(import.meta.url));

function makeSecondProjectFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acme-specimen-'));
  fs.mkdirSync(path.join(dir, 'src/assets/icons'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src/components'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'design'), { recursive: true });

  fs.writeFileSync(
    path.join(dir, 'src/theme.css'),
    `:root {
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
  ];

  const files = fs.readdirSync(toolsDir).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));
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
