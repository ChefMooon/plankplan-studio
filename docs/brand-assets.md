# Brand assets

The Stock Mix mark has one editable source and one generated PNG set. The SVG is
the source of truth; the PNGs are build artifacts that are committed because
non-bundler consumers (app icons, installers, READMEs, sharing previews) cannot
run the generator.

## Source

| Asset | Path | Notes |
| --- | --- | --- |
| Current mark | [`src/assets/brand/stock-mix-v02.svg`](../src/assets/brand/stock-mix-v02.svg) | Editable, versioned source |
| Prior mark | [`src/assets/brand/stock-mix-v01.svg`](../src/assets/brand/stock-mix-v01.svg) | Preserved warm-color original |

Components import the current mark from
[`src/assets/brand/index.ts`](../src/assets/brand/index.ts) as `brandLogoSrc`
rather than writing a versioned path, so a future version bump changes one
import. The browser favicon references the SVG directly from `index.html` and
Vite emits it with a content hash at build time.

## Generated PNGs

`scripts/generate-brand-pngs.mjs` renders every file below from the current
SVG. Do not edit these by hand; their names and sizes are declared once in the
script's `OUTPUTS` manifest.

| Output | Size | Background | Used by |
| --- | --- | --- | --- |
| [`public/brand/icon-192.png`](../public/brand/icon-192.png) | 192 | Transparent | Web app manifest, `purpose: any` |
| [`public/brand/icon-512.png`](../public/brand/icon-512.png) | 512 | Transparent | Web app manifest, `purpose: any` |
| [`public/brand/icon-512-maskable.png`](../public/brand/icon-512-maskable.png) | 512 | White backplate | Web app manifest, `purpose: maskable` |
| [`public/brand/apple-touch-icon.png`](../public/brand/apple-touch-icon.png) | 180 | White backplate | iOS home screen |
| [`public/brand/logo-1024.png`](../public/brand/logo-1024.png) | 1024 | Transparent | README, docs |
| [`public/brand/og-image.png`](../public/brand/og-image.png) | 1200x630 | Light canvas (`#EFF4F7`) | `og:image` link previews |

The `og:image`, `og:url`, and canonical URLs in `index.html` are absolute
(`https://plankplan-studio.pages.dev`), because link-preview crawlers do not
resolve relative URLs. `index.html` is the only place the origin is written;
when the production domain changes, update those three tags there. Favicon,
touch icon, and manifest icons stay root-relative.

## Commands

- `npm run brand:png` regenerates the PNG set after an SVG change.
- `npm run brand:check` fails if a committed PNG does not match the SVG, is
  missing, or is not declared in the manifest.

Run `brand:png`, then review the diff before committing. `brand:check` compares
re-encoded bytes, so a `sharp` major upgrade can rewrite the files without any
visual change; regenerate and commit when that happens.

## Rules

- Keep the artwork's shapes and colors unchanged. `DESIGN.md` owns the palette;
  `--color-logo-backplate` is the only permitted addition, and it is baked into
  the backplated variants only.
- Render at the target size from the vector. Never upscale an existing PNG, and
  never derive one output from another.
- A maskable icon must keep its content inside a centered circle 80% of the icon
  wide, because launchers crop to circles, squircles, and rounded squares. The
  stock artwork reaches `53%` of the icon half-width, so the script insets it to
  about 75% on the backplate. Re-check this whenever the artwork changes; the
  script measures it from pixels and prints the result.
- Icons that sit on an unknown background use the backplated variants. iOS in
  particular renders transparent `apple-touch-icon` pixels as black.
- Do not add a wordmark, shadow, gradient, outline, or per-shape recolor to the
  source SVG.

## Shipping a new mark version

1. Add `stock-mix-vNN.svg` beside the current file; keep the old version on disk
   rather than deleting it.
2. Point `src/assets/brand/index.ts` and the favicon `<link>` in `index.html`
   at the new file.
3. Update `SOURCE` in `scripts/generate-brand-pngs.mjs`, run `npm run brand:png`,
   and inspect the maskable inset it reports.
4. Update the tables above and the mark references in `DESIGN.md`.
