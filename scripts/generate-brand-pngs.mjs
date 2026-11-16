#!/usr/bin/env node
/**
 * Generates the PNG exports of the brand mark from its single SVG source.
 * Run `npm run brand:png` after changing the SVG; `npm run brand:check`
 * verifies the committed PNGs still match the source.
 *
 * The SVG is the source of truth. Never hand-edit the generated PNGs.
 * Scaffolded by the asset-setup skill; the values marked "setup" were filled in
 * from its options and are safe to edit.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(root, 'src/assets/brand/stock-mix-v02.svg'); // setup
const OUT_DIR = resolve(root, 'public/brand'); // setup

const hex = (value) => {
  const n = Number.parseInt(value.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, alpha: 1 };
};

/** Matches --color-logo-backplate for light surfaces: a solid tile behind the mark. */
const BACKPLATE = hex('#FFFFFF'); // setup

/** Matches --color-canvas (light) in DESIGN.md; the sharing card's page color. */
const CARD_BACKGROUND = hex('#EFF4F7'); // setup

/** Link-preview card size; 1200x630 is the common Open Graph recommendation. */
const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;
const CARD_MARK_SIZE = 400;

/**
 * A maskable icon must keep its content inside a centered circle whose
 * diameter is 80% of the icon, because launchers crop to arbitrary shapes.
 */
const MASKABLE_SAFE_RADIUS = 0.4;

/**
 * Leaves a hairline of slack so sub-pixel rounding and antialiased edges cannot
 * push the artwork past the safe-zone boundary.
 */
const MASKABLE_MARGIN = 0.99;

/** Rasterize at 4x and downsample, so edge antialiasing stays clean at small sizes. */
const RENDER_SCALE = 4;

/**
 * Single manifest of generated files. Names and sizes are declared only here.
 * @type {Array<{file: string, size: number, background: typeof BACKPLATE | null, maskable?: boolean, card?: boolean}>}
 */
const OUTPUTS = [
  { file: 'icon-192.png', size: 192, background: null },
  { file: 'icon-512.png', size: 512, background: null },
  { file: 'icon-512-maskable.png', size: 512, background: BACKPLATE, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, background: BACKPLATE },
  { file: 'logo-1024.png', size: 1024, background: null },
  { file: 'og-image.png', size: CARD_WIDTH, background: CARD_BACKGROUND, card: true },
];

const checkOnly = process.argv.includes('--check');
const outLabel = relative(root, OUT_DIR).replaceAll('\\', '/');

/** Renders the whole SVG canvas at an exact pixel size, preserving transparency. */
async function renderMark(svg, size) {
  return sharp(svg, { density: 72 * RENDER_SCALE })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

/**
 * Measures how far the artwork reaches from the canvas center, as a fraction of
 * the icon width. Measured from pixels rather than assumed from the viewBox so
 * a future artwork change cannot silently break the maskable safe zone.
 */
async function measureContentRadius(svg) {
  const size = 1024;
  const { data, info } = await sharp(await renderMark(svg, size))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let squared = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * channels + 3] > 8) {
        const dx = x + 0.5 - width / 2;
        const dy = y + 0.5 - height / 2;
        squared = Math.max(squared, dx * dx + dy * dy);
      }
    }
  }
  return Math.sqrt(squared) / width;
}

async function renderOutput(svg, output, maskableScale) {
  const { size, background } = output;

  if (output.maskable) {
    const artSize = Math.floor(size * maskableScale);
    const offset = Math.round((size - artSize) / 2);
    return sharp({ create: { width: size, height: size, channels: 4, background } })
      .composite([{ input: await renderMark(svg, artSize), left: offset, top: offset }])
      .png({ compressionLevel: 9 })
      .toBuffer();
  }

  if (output.card) {
    return sharp({ create: { width: CARD_WIDTH, height: CARD_HEIGHT, channels: 4, background } })
      .composite([
        {
          input: await renderMark(svg, CARD_MARK_SIZE),
          left: Math.round((CARD_WIDTH - CARD_MARK_SIZE) / 2),
          top: Math.round((CARD_HEIGHT - CARD_MARK_SIZE) / 2),
        },
      ])
      .png({ compressionLevel: 9 })
      .toBuffer();
  }

  const art = await renderMark(svg, size);
  if (!background) {
    return sharp(art).png({ compressionLevel: 9 }).toBuffer();
  }
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: art }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

async function main() {
  const svg = await readFile(SOURCE);
  const contentRadius = await measureContentRadius(svg);
  const maskableScale = Math.min(1, (MASKABLE_SAFE_RADIUS / contentRadius) * MASKABLE_MARGIN);

  const failures = [];
  await mkdir(OUT_DIR, { recursive: true });

  for (const output of OUTPUTS) {
    const target = resolve(OUT_DIR, output.file);
    const generated = await renderOutput(svg, output, maskableScale);

    if (checkOnly) {
      let existing = null;
      try {
        existing = await readFile(target);
      } catch {
        failures.push(`${output.file}: missing`);
        continue;
      }
      if (sha256(existing) !== sha256(generated)) {
        failures.push(`${output.file}: out of date with the SVG source`);
      }
      continue;
    }

    await writeFile(target, generated);
    const dims = output.card ? `${CARD_WIDTH}x${CARD_HEIGHT}` : `${output.size}x${output.size}`;
    console.log(`wrote ${outLabel}/${output.file} (${dims})`);
  }

  const expected = new Set(OUTPUTS.map((output) => output.file));
  for (const entry of await readdir(OUT_DIR)) {
    if (!expected.has(entry)) {
      failures.push(`${entry}: not declared in the generation manifest`);
    }
  }

  if (maskableScale < 0.999) {
    console.log(
      `maskable artwork inset to ${(maskableScale * 100).toFixed(1)}% to clear the safe zone` +
        ` (content reaches ${(contentRadius * 100).toFixed(1)}% of the icon half-width)`,
    );
  }

  if (failures.length > 0) {
    console.error('\nBrand PNG check failed:');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error('\nRun `npm run brand:png` and commit the result.');
    process.exitCode = 1;
  } else if (checkOnly) {
    console.log('Brand PNGs match the SVG source.');
  }
}

await main();
