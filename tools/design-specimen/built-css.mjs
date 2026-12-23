import fs from 'node:fs';
import path from 'node:path';

// The build output is normally not committed and its file names are hashed, so the built CSS
// is copied into the generated page instead of being linked.

const ASSET_MIME = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

function isFile(absPath) {
  return fs.existsSync(absPath) && fs.statSync(absPath).isFile();
}

/** Find a root-absolute URL under `rootDir`, dropping leading segments added by a base path. */
function findUnder(rootDir, urlPath) {
  const parts = urlPath.split('/').filter((part) => part && part !== '.' && part !== '..');
  for (let i = 0; i < parts.length; i += 1) {
    const candidate = path.join(rootDir, ...parts.slice(i));
    if (isFile(candidate)) return candidate;
  }
  return null;
}

function listCssFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) return listCssFiles(abs);
    return entry.name.endsWith('.css') ? [abs] : [];
  });
}

function rewriteUrls(css, cssFile, { builtDir, publicDir, outputDir }) {
  return css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/g, (full, q1, q2, bare) => {
    const url = q1 ?? q2 ?? bare ?? '';
    if (!url || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return full;
    const clean = url.replace(/[?#].*$/, '');
    const sibling = path.resolve(path.dirname(cssFile), clean);
    const abs = clean.startsWith('/') ? findUnder(builtDir, clean) : (isFile(sibling) ? sibling : null);
    if (!abs) return full;

    // Files copied from public/ keep their names, so they can be referenced where they live.
    const source = path.join(publicDir, path.relative(builtDir, abs));
    if (isFile(source)) return `url("${path.relative(outputDir, source).replace(/\\/g, '/')}")`;

    const mime = ASSET_MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
    return `url("data:${mime};base64,${fs.readFileSync(abs).toString('base64')}")`;
  });
}

/**
 * Read the built app's CSS: the stylesheets `index.html` links, in order, then the lazily
 * loaded ones. Returns external `links` to keep and `styles` to inline.
 */
export function readBuiltCss(repoRoot, config, outputPath, extractStylesheetHrefs) {
  const builtDir = path.resolve(repoRoot, config.builtAppDir || 'dist');
  const builtIndex = path.join(builtDir, 'index.html');
  const links = [];
  const styles = [];
  if (!fs.existsSync(builtIndex)) return { links, styles };

  const files = [];
  for (const href of extractStylesheetHrefs(fs.readFileSync(builtIndex, 'utf8'))) {
    if (/^(?:https?:)?\/\//i.test(href)) {
      links.push(href);
      continue;
    }
    const abs = findUnder(builtDir, href.replace(/[?#].*$/, ''));
    if (abs) files.push(abs);
  }
  // Sort by name without the content hash, so a rebuild does not reorder the chunks.
  const unhashed = (file) => path.basename(file).replace(/-[A-Za-z0-9_-]{8}(?=\.css$)/, '');
  const lazy = listCssFiles(builtDir)
    .filter((file) => !files.includes(file))
    .sort((a, b) => unhashed(a).localeCompare(unhashed(b)) || a.localeCompare(b));

  const dirs = {
    builtDir,
    publicDir: path.join(repoRoot, 'public'),
    outputDir: path.dirname(outputPath),
  };
  for (const file of [...files, ...lazy]) {
    const css = rewriteUrls(fs.readFileSync(file, 'utf8'), file, dirs).replace(/\r\n/g, '\n').trim();
    if (css) styles.push(css.replace(/<\/style/gi, '<\\/style'));
  }
  return { links, styles };
}
