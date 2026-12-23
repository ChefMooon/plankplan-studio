const NAMED_COLORS = {
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  transparent: [0, 0, 0, 0],
  red: [255, 0, 0, 1],
  green: [0, 128, 0, 1],
  lime: [0, 255, 0, 1],
  blue: [0, 0, 255, 1],
  yellow: [255, 255, 0, 1],
  cyan: [0, 255, 255, 1],
  aqua: [0, 255, 255, 1],
  magenta: [255, 0, 255, 1],
  fuchsia: [255, 0, 255, 1],
  silver: [192, 192, 192, 1],
  gray: [128, 128, 128, 1],
  grey: [128, 128, 128, 1],
  maroon: [128, 0, 0, 1],
  olive: [128, 128, 0, 1],
  purple: [128, 0, 128, 1],
  teal: [0, 128, 128, 1],
  navy: [0, 0, 128, 1],
  orange: [255, 165, 0, 1],
  pink: [255, 192, 203, 1],
  rebeccapurple: [102, 51, 153, 1],
  lightgray: [211, 211, 211, 1],
  lightgrey: [211, 211, 211, 1],
  darkgray: [169, 169, 169, 1],
  darkgrey: [169, 169, 169, 1],
  whitesmoke: [245, 245, 245, 1],
};

function parseAlpha(rawA) {
  if (rawA === undefined || rawA === null || rawA === '') return 1;
  const s = String(rawA).trim();
  if (s.endsWith('%')) return Math.max(0, Math.min(1, parseFloat(s) / 100));
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
}

function hslToRgb(hDeg, sPct, lPct) {
  const h = ((hDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0; let g1 = 0; let b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

function linearToSrgb(c) {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function oklchToRgb(L, C, Hdeg) {
  const hRad = (Hdeg * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return [
    Math.round(linearToSrgb(rLin) * 255),
    Math.round(linearToSrgb(gLin) * 255),
    Math.round(linearToSrgb(bLin) * 255),
  ];
}

export function parseColor(value) {
  if (!value) return null;
  const s = String(value).trim().toLowerCase();
  if (NAMED_COLORS[s]) {
    const [r, g, b, a] = NAMED_COLORS[s];
    return { r, g, b, a };
  }
  if (s.startsWith('#')) {
    let h = s.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length === 4) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    if (h.length !== 6 && h.length !== 8) return null;
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Number(rgbMatch[1]))),
      g: Math.max(0, Math.min(255, Number(rgbMatch[2]))),
      b: Math.max(0, Math.min(255, Number(rgbMatch[3]))),
      a: parseAlpha(rgbMatch[4]),
    };
  }
  const hslMatch = /^hsla?\(\s*([-\d.]+)(?:deg)?[,\s]+([\d.]+)%[,\s]+([\d.]+)%(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (hslMatch) {
    const [r, g, b] = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
    return { r, g, b, a: parseAlpha(hslMatch[4]) };
  }
  const oklchMatch = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([-\d.]+)(?:deg)?(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (oklchMatch) {
    const L = oklchMatch[2] === '%' ? Number(oklchMatch[1]) / 100 : Number(oklchMatch[1]);
    const C = Number(oklchMatch[3]);
    const H = Number(oklchMatch[4]);
    const [r, g, b] = oklchToRgb(L, C, H);
    return { r, g, b, a: parseAlpha(oklchMatch[5]) };
  }
  return null;
}

export function composite(fg, bg) {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

export function luminance({ r, g, b }) {
  const c = [r, g, b].map((v) => {
    const n = v / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrastRatio(fgStr, bgStr, backdropStr = '#ffffff') {
  const bgRaw = parseColor(bgStr);
  const fgRaw = parseColor(fgStr);
  if (!bgRaw || !fgRaw) return null;
  const backdrop = parseColor(backdropStr) || { r: 255, g: 255, b: 255, a: 1 };
  const bg = bgRaw.a < 1 ? composite(bgRaw, backdrop) : bgRaw;
  const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Resolve chained `var(--token[, fallback])` expressions up to 8 hops with cycle detection.
 */
export function resolveColorValue(expr, tokenMap, maxDepth = 8) {
  const clean = (v) => String(v).replace(/\s*!important\s*$/i, '').trim();
  let cur = clean(expr ?? '');
  const seen = new Set();
  for (let i = 0; i < maxDepth; i += 1) {
    const m = /^var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*(.+))?\)$/.exec(cur);
    if (!m) return cur;
    const varName = m[1];
    if (seen.has(varName)) return cur;
    seen.add(varName);
    const next = tokenMap?.[varName];
    if (next !== undefined && next !== '') {
      cur = clean(next);
    } else if (m[2] !== undefined) {
      cur = clean(m[2]);
    } else {
      return cur;
    }
  }
  return cur;
}

export function evaluateContrastPairs(pairs, tokenMaps) {
  return pairs.map((pair) => {
    const lightFg = resolveColorValue(pair.lightFg, tokenMaps.light);
    const lightBg = resolveColorValue(pair.lightBg, tokenMaps.light);
    const darkFg = resolveColorValue(pair.darkFg, tokenMaps.dark);
    const darkBg = resolveColorValue(pair.darkBg, tokenMaps.dark);

    const lightRatio = contrastRatio(lightFg, lightBg, '#ffffff');
    const darkRatio = contrastRatio(darkFg, darkBg, '#000000');
    const min = pair.kind === 'normal' ? 4.5 : (pair.kind === 'info' ? null : 3.0);

    const lightComputable = lightRatio !== null;
    const darkComputable = darkRatio !== null;

    // A pair that cannot be computed neither passes nor fails; it is reported as unknown.
    const judged = min !== null;

    return {
      ...pair,
      resolved: { lightFg, lightBg, darkFg, darkBg },
      lightRatio,
      darkRatio,
      lightComputable,
      darkComputable,
      lightPass: !judged || (lightComputable && lightRatio >= min),
      darkPass: !judged || (darkComputable && darkRatio >= min),
      lightFail: judged && lightComputable && lightRatio < min,
      darkFail: judged && darkComputable && darkRatio < min,
      unknown: judged && (!lightComputable || !darkComputable),
    };
  });
}
