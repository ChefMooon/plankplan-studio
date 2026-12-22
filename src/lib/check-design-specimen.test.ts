import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error ESM check script has no .d.ts declaration
import { checkDesignSpecimen, DRIFT_CHECK_LIMITS } from '../../scripts/check-design-specimen.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tempDirs: string[] = [];

function writeFixtureFiles(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-design-check-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

function baseFixture(overrides: Record<string, string> = {}) {
  return writeFixtureFiles({
    'docs/DESIGN.md': [
      '# Design',
      '',
      '### Font table',
      '| Role | Font |',
      '| --- | --- |',
      '| Body | `Inter Variable` |',
      '',
      '## Next section',
    ].join('\n'),
    'docs/design-specimen.html': `<!doctype html><html><body>
      <table id="colour-tokens-table"><tbody>
        <tr data-token="--pp-canvas" data-light="#eff4f7" data-dark="#111a20"></tr>
      </tbody></table>
      <p>Inter Variable</p>
      <div class="specimen-section">
        <h3 id="sec-icons-phosphor">Phosphor</h3>
        <div class="specimen-icon-card"><div class="specimen-icon-name">Plus</div></div>
      </div>
      <div class="specimen-section">
        <h3 id="sec-icons-lucide">Lucide</h3>
        <div class="specimen-icon-card"><div class="specimen-icon-name">ChevronDown</div></div>
      </div>
      <div class="specimen-section">
        <h3 id="sec-icons-design-tools">Design tools</h3>
        <div class="specimen-icon-card">
          <svg viewBox="0 0 24 24"><path d="M1 1h22"/></svg>
          <code>line.svg</code>
        </div>
      </div>
      <div class="specimen-section">
        <h3 id="sec-icons-inline">Inline</h3>
        <div class="specimen-icon-card">
          <svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg>
          <code>Chevron.tsx</code>
        </div>
      </div>
    </body></html>`,
    'src/index.css': `:root { --pp-canvas: #eff4f7; }\n.dark { --pp-canvas: #111a20; }\nbody { font-family: 'Inter Variable', sans-serif; }`,
    'src/assets/design-tools/line.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h22"/></svg>`,
    'src/components/App.tsx': `import { Plus } from '@phosphor-icons/react';\nimport { ChevronDown } from 'lucide-react';\nexport const App = () => <>{Plus}{ChevronDown}</>;`,
    'src/components/Chevron.tsx': `export const Chevron = () => <svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg>;`,
    ...overrides,
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('check-design-specimen', () => {
  it('passes on the real repository and declares its limits', () => {
    const result = checkDesignSpecimen(projectRoot);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(DRIFT_CHECK_LIMITS.length).toBeGreaterThan(0);
  });

  it('passes on a minimal consistent fixture', () => {
    const root = baseFixture();
    const result = checkDesignSpecimen(root);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('fails when a CSS font family is missing from the page and DESIGN.md', () => {
    const root = baseFixture({
      'src/index.css': `:root { --pp-canvas: #eff4f7; }\n.dark { --pp-canvas: #111a20; }\nbody { font-family: 'Mystery Sans', sans-serif; }`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Mystery Sans') && e.includes('design-specimen.html'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('Mystery Sans') && e.includes('DESIGN.md'))).toBe(true);
  });

  it('fails when an inline TSX fontFamily is missing from docs', () => {
    const root = baseFixture({
      'src/components/Label.tsx': `export const Label = () => <span style={{ fontFamily: 'Inline Mono', fontSize: 12 }}>x</span>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Inline Mono'))).toBe(true);
  });

  it('fails when a Phosphor icon is imported but missing, or listed but unused', () => {
    const root = baseFixture({
      'src/components/App.tsx': `import { Trash } from '@phosphor-icons/react';\nimport { ChevronDown } from 'lucide-react';\nexport const App = () => <>{Trash}{ChevronDown}</>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Phosphor icon "Trash"') && e.includes('missing'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('Phosphor icon "Plus"') && e.includes('no longer imported'))).toBe(true);
  });

  it('fails when a Lucide icon import drifts from the specimen', () => {
    const root = baseFixture({
      'src/components/App.tsx': `import { Plus } from '@phosphor-icons/react';\nimport { ChevronUp } from 'lucide-react';\nexport const App = () => <>{Plus}{ChevronUp}</>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Lucide icon "ChevronUp"') && e.includes('missing'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('Lucide icon "ChevronDown"') && e.includes('no longer imported'))).toBe(true);
  });

  it('fails when a design-tool SVG is missing from the page', () => {
    const root = baseFixture({
      'src/assets/design-tools/extra.svg': `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('extra.svg') && e.includes('missing'))).toBe(true);
  });

  it('fails when a design-tool SVG drawing differs from its inline copy', () => {
    const root = baseFixture({
      'src/assets/design-tools/line.svg': `<svg viewBox="0 0 24 24"><path d="M2 2h20"/></svg>`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('line.svg') && e.includes('differs'))).toBe(true);
  });

  it('fails when a new inline SVG component is added', () => {
    const root = baseFixture({
      'src/components/NewIcon.tsx': `export const NewIcon = () => <svg viewBox="0 0 16 16"><path d="M1 1h10"/></svg>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('NewIcon.tsx'))).toBe(true);
  });

  it('fails when an existing inline SVG path changes', () => {
    const root = baseFixture({
      'src/components/Chevron.tsx': `export const Chevron = () => <svg viewBox="0 0 16 16"><path d="m2 4 6 8 6-8" /></svg>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Chevron.tsx') && e.includes('changed or missing'))).toBe(true);
  });

  it('fails when a colour token value differs from src/index.css', () => {
    const root = baseFixture({
      'src/index.css': `:root { --pp-canvas: #ffffff; }\n.dark { --pp-canvas: #000000; }\nbody { font-family: 'Inter Variable', sans-serif; }`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('--pp-canvas') && e.includes('light value mismatch'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('--pp-canvas') && e.includes('dark value mismatch'))).toBe(true);
  });

  it('fails when an inline SVG non-path primitive changes or is missing', () => {
    const root = baseFixture({
      'src/components/Chevron.tsx': `export const Chevron = () => <svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /><circle cx="8" cy="8" r="3" /></svg>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('circle:cx=8,cy=8,r=3'))).toBe(true);
  });

  it('fails when an inline SVG stroke-width attribute changes', () => {
    const root = baseFixture({
      'src/components/Chevron.tsx': `export const Chevron = () => <svg viewBox="0 0 16 16" strokeWidth="2.5"><path d="m4 6 4 4 4-4" /></svg>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('stroke-width="2.5"'))).toBe(true);
  });

  it('fails when a new inline SVG is added under src/routes/', () => {
    const root = baseFixture({
      'src/routes/example.tsx': `export const Example = () => <svg viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" /></svg>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('src/routes/example.tsx'))).toBe(true);
  });

  it('fails when an inline SVG is deleted from code but still listed on the page', () => {
    const root = baseFixture({
      'src/components/Chevron.tsx': `export const Chevron = () => <span>v</span>;`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Chevron.tsx') && e.includes('no longer has an inline <svg>'))).toBe(true);
  });

  it('uses exact font-family matching so Inter does not match Inter Variable', () => {
    const root = baseFixture({
      'src/index.css': `:root { --pp-canvas: #eff4f7; }\n.dark { --pp-canvas: #111a20; }\n.badge { font-family: Inter, sans-serif; }`,
    });
    const result = checkDesignSpecimen(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e: string) => e.includes('Font family "Inter"') && e.includes('design-specimen.html'))).toBe(true);
    expect(result.errors.some((e: string) => e.includes('Font family "Inter"') && e.includes('DESIGN.md'))).toBe(true);
  });
});

describe('design-specimen.html inline scripts', () => {
  it('has valid syntax, no duplicates, and no head script touching body tables', () => {
    const html = fs.readFileSync(path.join(projectRoot, 'docs/design-specimen.html'), 'utf8');
    const headEnd = html.indexOf('</head>');
    const head = headEnd === -1 ? '' : html.slice(0, headEnd);
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim());
    const seen = new Set<string>();

    expect(scripts.length).toBeGreaterThan(0);
    for (const code of scripts) {
      expect(() => new Function(code)).not.toThrow();
      expect(seen.has(code), 'duplicate inline <script> block found').toBe(false);
      seen.add(code);
    }

    expect(head).not.toMatch(/#contrast-table|#colour-tokens-table/);
  });
});
