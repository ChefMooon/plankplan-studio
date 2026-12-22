export function parseColor(value) {
  if (!value) return null;
  const s = String(value).trim().toLowerCase();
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
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const rawA = m[4];
    const a = rawA === undefined ? 1 : (rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA));
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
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

export function contrastRatio(fgStr, bgStr) {
  const bg = parseColor(bgStr);
  const fgRaw = parseColor(fgStr);
  if (!bg || !fgRaw) return null;
  const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function resolveColorValue(expr, tokenMap) {
  if (!expr) return '';
  const m = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*\)$/.exec(expr.trim());
  if (m) return tokenMap[m[1]] ?? expr;
  return expr;
}

export function evaluateContrastPairs(pairs, tokenMaps) {
  return pairs.map((pair) => {
    const lightFg = resolveColorValue(pair.lightFg, tokenMaps.light);
    const lightBg = resolveColorValue(pair.lightBg, tokenMaps.light);
    const darkFg = resolveColorValue(pair.darkFg, tokenMaps.dark);
    const darkBg = resolveColorValue(pair.darkBg, tokenMaps.dark);

    const lightRatio = contrastRatio(lightFg, lightBg);
    const darkRatio = contrastRatio(darkFg, darkBg);
    const min = pair.kind === 'normal' ? 4.5 : (pair.kind === 'info' ? null : 3.0);

    return {
      ...pair,
      resolved: { lightFg, lightBg, darkFg, darkBg },
      lightRatio,
      darkRatio,
      lightPass: min === null ? true : (lightRatio !== null && lightRatio >= min),
      darkPass: min === null ? true : (darkRatio !== null && darkRatio >= min),
    };
  });
}
