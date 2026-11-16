// Scaffolded by the asset-setup skill. Guards the generated brand PNGs, the web
// manifest, and the index.html icon tags against drifting apart.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicDir = path.join(projectRoot, 'public');
const brandDir = path.join(projectRoot, 'public/brand');
const manifestPath = path.join(projectRoot, 'public/site.webmanifest');

/** Generated files that are shared or documented but not referenced by a manifest or tag. */
const sharingOnly = new Set(['logo-1024.png']);

type Manifest = { icons: Array<{ src: string; sizes: string; type: string; purpose?: string }> };

async function readManifest(): Promise<Manifest> {
  return JSON.parse(await readFile(manifestPath, 'utf8')) as Manifest;
}

async function readIndexHtml(): Promise<string> {
  return readFile(path.join(projectRoot, 'index.html'), 'utf8');
}

/** The apple touch icon is referenced from index.html rather than the manifest. */
async function readAppleTouchIcon(): Promise<string> {
  const match = /rel="apple-touch-icon"\s+href="([^"]+)"/.exec(await readIndexHtml());
  if (!match) throw new Error('index.html is missing an apple-touch-icon link');
  return match[1];
}

/** The Open Graph image is referenced from index.html rather than the manifest. */
async function readOgImage(): Promise<string> {
  const match = /property="og:image"\s+content="([^"]+)"/.exec(await readIndexHtml());
  if (!match) throw new Error('index.html is missing an og:image meta tag');
  return match[1];
}

/** Resolves a root-relative or absolute URL to its file under the public directory. */
function publicPath(url: string) {
  return path.join(publicDir, new URL(url, 'https://example.invalid').pathname);
}

async function hasTransparentPixels(file: string) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let index = 3; index < data.length; index += info.channels) {
    if (data[index] < 255) return true;
  }
  return false;
}

describe('brand assets', () => {
  it('accounts for every committed brand PNG', async () => {
    const manifest = await readManifest();
    const accountedFor = new Set([
      ...manifest.icons.map((icon) => path.basename(icon.src)),
      path.basename(await readAppleTouchIcon()),
      path.basename(await readOgImage()),
      ...sharingOnly,
    ]);
    const committed = (await readdir(brandDir)).filter((entry) => entry.endsWith('.png'));

    expect(committed.length).toBeGreaterThan(0);
    for (const file of committed) {
      expect(accountedFor, `${file} is committed but no manifest or link references it`).toContain(file);
    }
  });

  it('points the apple touch icon at a committed 180x180 PNG', async () => {
    const metadata = await sharp(publicPath(await readAppleTouchIcon())).metadata();

    expect(`${metadata.width}x${metadata.height}`).toBe('180x180');
  });

  it('points og:image at an absolute URL for a 1200x630 PNG', async () => {
    const url = await readOgImage();
    const metadata = await sharp(publicPath(url)).metadata();

    expect(url).toMatch(/^https:\/\//);
    expect(`${metadata.width}x${metadata.height}`).toBe('1200x630');
  });

  it('points every manifest icon at a PNG of its declared size', async () => {
    const manifest = await readManifest();

    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png');
      const metadata = await sharp(publicPath(icon.src)).metadata();
      expect(`${metadata.width}x${metadata.height}`).toBe(icon.sizes);
    }
  });

  it('ships an opaque apple touch icon, because iOS renders transparency as black', async () => {
    const file = publicPath(await readAppleTouchIcon());

    await expect(hasTransparentPixels(file)).resolves.toBe(false);
  });

  it('keeps the maskable icon opaque and inset inside the launcher safe zone', async () => {
    const file = path.join(brandDir, 'icon-512-maskable.png');
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

    await expect(hasTransparentPixels(file)).resolves.toBe(false);

    // Artwork is any pixel that differs from the backplate color in the corner.
    const [br, bg, bb] = data;
    const center = info.width / 2;
    const safeRadius = info.width * 0.4;
    let farthest = 0;
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        const offset = (y * info.width + x) * info.channels;
        const isArtwork = data[offset] !== br || data[offset + 1] !== bg || data[offset + 2] !== bb;
        if (!isArtwork) continue;
        farthest = Math.max(farthest, Math.hypot(x + 0.5 - center, y + 0.5 - center));
      }
    }

    expect(farthest).toBeLessThanOrEqual(safeRadius);
  });
});
