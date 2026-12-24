import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const appCss = read('src/index.css');
const managerCss = read('src/components/cutlist/cutlist-manager.css');
const rule = (selector: string) => appCss.match(new RegExp(`^\\${selector} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';

describe('stylesheets', () => {
  it('only reference theme variables that are defined', () => {
    const defined = new Set([...appCss.matchAll(/(--(?:pp|color)-[\w-]+)\s*:/g)].map(match => match[1]));
    const used = [...`${appCss}\n${managerCss}`.matchAll(/var\(\s*(--(?:pp|color)-[\w-]+)/g)].map(match => match[1]);
    expect([...new Set(used.filter(name => !defined.has(name)))]).toEqual([]);
  });

  it('sizes 3D annotation labels with a declaration the browser accepts', () => {
    expect(rule('.design-annotation-label')).toContain('font-size:12px; line-height:1.3;');
  });

  it('asks for the installed Inter family on the move-axis badge', () => {
    expect(rule('.design-move-axis-label')).toContain("font:700 11px/1 'Inter Variable', sans-serif;");
  });
});
