function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function interpolate(str, vars) {
  if (typeof str !== 'string') return '';
  return str.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const parts = key.trim().split('.');
    let cur = vars;
    for (const part of parts) {
      if (cur == null || typeof cur !== 'object') return '';
      cur = cur[part];
    }
    return cur == null ? '' : String(cur);
  });
}

function evaluateSingleCondition(expr, vars) {
  const trimmed = expr.trim();
  if (!trimmed) throw new Error('Empty condition in "when" expression.');
  const cmp = /^([a-zA-Z0-9_.]+)\s*(>|>=|<|<=|===|!==)\s*(-?\d+(?:\.\d+)?)$/.exec(trimmed);
  if (cmp) {
    const val = Number(interpolate(`{{${cmp[1]}}}`, vars));
    const rhs = Number(cmp[3]);
    switch (cmp[2]) {
      case '>': return val > rhs;
      case '>=': return val >= rhs;
      case '<': return val < rhs;
      case '<=': return val <= rhs;
      case '===': return val === rhs;
      case '!==': return val !== rhs;
      default: throw new Error(`Unsupported operator "${cmp[2]}" in "when" expression: ${expr}`);
    }
  }
  if (/^[a-zA-Z0-9_.]+$/.test(trimmed)) {
    const resolved = interpolate(`{{${trimmed}}}`, vars);
    return Boolean(resolved && resolved !== '0' && resolved !== 'false');
  }
  throw new Error(`Unsupported "when" expression syntax: ${expr}`);
}

function evaluateCondition(expr, vars) {
  if (!expr) return true;
  const trimmed = String(expr).trim();
  if (!trimmed) return true;
  if (trimmed.includes('||')) {
    return trimmed.split('||').some((part) => evaluateCondition(part, vars));
  }
  if (trimmed.includes('&&')) {
    return trimmed.split('&&').every((part) => evaluateCondition(part, vars));
  }
  if (trimmed.startsWith('!')) {
    return !evaluateCondition(trimmed.slice(1), vars);
  }
  return evaluateSingleCondition(trimmed, vars);
}

function formatPxChip(val) {
  if (!val) return '';
  if (val.endsWith('px')) {
    const n = parseFloat(val);
    if (Number.isFinite(n)) {
      const rounded = Math.round(n * 100) / 100;
      return `${rounded}px`;
    }
  }
  return val;
}

function formatRatio(r) {
  return r === null || r === undefined ? 'n/a' : `${r.toFixed(2)}:1`;
}

function buildMeasuredChipList(m, labelPrefix = '') {
  if (!m || !m.found) return [];
  const prefix = labelPrefix ? `${labelPrefix}: ` : '';
  const chips = [`${prefix}${formatPxChip(m.fontSize)}`];
  if (m.fontWeight) chips.push(m.fontWeight);
  if (m.lineHeight && m.lineHeight !== 'normal') {
    const lh = parseFloat(m.lineHeight);
    const fs = parseFloat(m.fontSize);
    if (Number.isFinite(lh) && Number.isFinite(fs) && fs > 0) {
      chips.push(String(Math.round((lh / fs) * 100) / 100));
    } else {
      chips.push(m.lineHeight);
    }
  }
  if (m.letterSpacing && m.letterSpacing !== 'normal' && m.letterSpacing !== '0px') {
    chips.push(formatPxChip(m.letterSpacing));
  }
  if (m.fontVariantNumeric && m.fontVariantNumeric !== 'normal') {
    chips.push(m.fontVariantNumeric);
  }
  if (m.textTransform && m.textTransform !== 'none') {
    chips.push(m.textTransform);
  }
  if (m.probed) {
    chips.push('css probe');
  }
  return chips;
}

function renderTypographyRows(rows, measurements, fontSizeMismatches = [], unloadedFontsByTarget = {}) {
  const mismatchById = new Map(fontSizeMismatches.map((m) => [m.id, m]));
  return rows.map((row) => {
    const targetIds = Array.isArray(row.measureIds) && row.measureIds.length > 0
      ? row.measureIds.map((entry) => (typeof entry === 'string' ? entry : entry.id))
      : (row.measureId ? [row.measureId] : []);

    const matchedLowWeight = row.flagIfLowWeight && targetIds.some((id) => {
      const m = measurements[id];
      return m && m.found && Number(m.fontWeight) <= 400;
    });
    const matchedSizeMismatch = targetIds.map((id) => mismatchById.get(id)).find(Boolean);
    const matchedUnloaded = targetIds.flatMap((id) => unloadedFontsByTarget[id] || []);
    const uniqueUnloaded = Array.from(new Set(matchedUnloaded));

    const flags = [];
    if (row.flag) flags.push(row.flag);
    if (matchedLowWeight) flags.push('400');
    if (row.flagIfFontMismatch && (matchedSizeMismatch || uniqueUnloaded.length > 0)) flags.push('check');
    const flagHtml = flags.map((f) => ` <em class="specimen-flag">${esc(f)}</em>`).join('');

    const classesHtml = (row.classes || []).length
      ? `<div class="specimen-classes">${row.classes.map((c) => `<code>${esc(c)}</code>`).join(' ')}</div>`
      : '';

    const chipLines = [];
    if (Array.isArray(row.measureIds) && row.measureIds.length > 0) {
      for (const entry of row.measureIds) {
        const id = typeof entry === 'string' ? entry : entry.id;
        const label = typeof entry === 'string' ? '' : (entry.label || '');
        const m = measurements[id];
        if (m && m.found) {
          const list = buildMeasuredChipList(m, label);
          chipLines.push(`<div class="specimen-chips">${list.map((c) => `<span>${esc(c)}</span>`).join('')}</div>`);
        }
      }
    } else if (row.measureId && measurements[row.measureId]?.found) {
      const list = buildMeasuredChipList(measurements[row.measureId]);
      chipLines.push(`<div class="specimen-chips">${list.map((c) => `<span>${esc(c)}</span>`).join('')}</div>`);
    } else if ((row.specChips || []).length > 0) {
      chipLines.push(`<div class="specimen-chips">${row.specChips.map((c) => `<span>${c}</span>`).join('')}</div>`);
    }

    if (row.noteChips && row.noteChips.length > 0) {
      chipLines.push(`<div class="specimen-chips">${row.noteChips.map((c) => `<span>${c}</span>`).join('')}</div>`);
    }
    if (matchedSizeMismatch && row.noteIfFontSizeMismatch) {
      const msg = interpolate(row.noteIfFontSizeMismatch, {
        selector: matchedSizeMismatch.selector,
        raw: matchedSizeMismatch.raw,
        declaredPx: matchedSizeMismatch.declaredPx,
        renderedPx: matchedSizeMismatch.renderedPx,
      });
      chipLines.push(`<div class="specimen-chips"><span>${esc(msg)}</span></div>`);
    }
    if (uniqueUnloaded.length > 0 && row.noteIfUnloadedFont) {
      const msg = interpolate(row.noteIfUnloadedFont, {
        fonts: uniqueUnloaded.join(', '),
      });
      chipLines.push(`<div class="specimen-chips"><span>${esc(msg)}</span></div>`);
    }

    const extraNoteHtml = (uniqueUnloaded.length > 0 && row.fallbackNoteIfUnloadedFont)
      ? `<p class="specimen-fallback-note">${interpolate(row.fallbackNoteIfUnloadedFont, { fonts: esc(uniqueUnloaded.join(', ')) })}</p>`
      : '';

    return `            <div class="specimen-row">
              <div class="specimen-meta">
                <div class="specimen-role">${esc(row.role)}${flagHtml}</div>
                ${classesHtml}
                <div class="specimen-spec">${chipLines.join('')}</div>
              </div>
              <div class="specimen-sample">
                ${row.sampleHtml}${extraNoteHtml}
              </div>
            </div>`;
  }).join('\n\n');
}

function renderIconCard({ name, flags = [], stageHtml, sizeCaption, chips = [], usage = '' }) {
  const flagHtml = flags.map((f) => ` <em class="specimen-flag">${esc(f)}</em>`).join('');
  const chipsHtml = chips.map((c) => `<span>${esc(c)}</span>`).join('');
  return `            <div class="specimen-icon-card">
              <div class="specimen-icon-stage">
                ${stageHtml}
                ${sizeCaption ? `<span class="specimen-icon-size-caption">${esc(sizeCaption)}</span>` : ''}
              </div>
              <div class="specimen-icon-body">
                <div class="specimen-icon-name">${esc(name)}${flagHtml}</div>
                ${chipsHtml ? `<div class="specimen-chips">${chipsHtml}</div>` : ''}
                ${usage ? `<p class="specimen-icon-usage">${usage}</p>` : ''}
              </div>
            </div>`;
}

function computeSizeRange(measurements) {
  const sizes = Object.values(measurements)
    .filter((m) => m && m.found && m.fontSize && m.fontSize.endsWith('px'))
    .map((m) => parseFloat(m.fontSize))
    .filter((n) => Number.isFinite(n));
  if (sizes.length === 0) return 'n/a';
  const min = Math.round(Math.min(...sizes));
  const max = Math.round(Math.max(...sizes));
  return `${min}px to ${max}px`;
}

function buildThemeVarBlock(themeMap = {}) {
  const defaults = {
    '--spec-canvas': '#eff4f7',
    '--spec-surface': '#fbfdfe',
    '--spec-raised': '#f2f7fa',
    '--spec-text': '#1e3342',
    '--spec-muted': '#536b7a',
    '--spec-border': '#d3e0e8',
    '--spec-accent': '#276a91',
    '--spec-heading': '#173b56',
    '--spec-hover': '#eaf3f8',
    '--spec-soft-accent': '#e5f0f6',
    '--spec-warning-bg': '#fff3d9',
    '--spec-warning-text': '#694814',
    '--spec-danger-bg': '#fff8f7',
    '--spec-danger-border': '#d9aaa5',
    '--spec-danger': '#8b332b',
    '--spec-focus': '#173b56',
  };
  const merged = { ...defaults, ...themeMap };
  return Object.entries(merged)
    .map(([k, v]) => `        ${k}: ${v};`)
    .join('\n');
}

export function renderSpecimenHtml({ config, content, data, preflightCss = '' }) {
  const {
    tokens,
    undefinedVars,
    hardcoded,
    weightsUsed,
    loadedFonts,
    unloadedFonts = [],
    unconfirmedFonts = [],
    unreferencedAssets = [],
    contrastResults,
    resolvedPairs,
    packageIcons,
    svgFileGroups,
    inlineIcons,
    measurements,
    fontSizeMismatches = [],
    unloadedFontsByTarget = {},
  } = data;

  const glyphs = content.icons?.glyphs ?? [];
  const glyphCount = glyphs.reduce((s, g) => s + (g.count ?? 1), 0);
  const uiSvgCount = packageIcons.reduce((s, g) => s + g.icons.length, 0)
    + svgFileGroups.reduce((s, g) => s + g.icons.length, 0)
    + inlineIcons.length;

  const libCounts = {};
  for (const g of packageIcons) libCounts[g.id] = g.icons.length;
  const svgCounts = {};
  for (const g of svgFileGroups) svgCounts[g.id] = g.icons.length;

  const contrastById = {};
  for (const r of contrastResults) {
    if (r.id) {
      contrastById[`${r.id}Light`] = formatRatio(r.lightRatio);
      contrastById[`${r.id}Dark`] = formatRatio(r.darkRatio);
      contrastById[`${r.id}LightFail`] = !r.lightPass;
      contrastById[`${r.id}DarkFail`] = !r.darkPass;
    }
  }

  const roleByMeasureId = new Map();
  for (const sec of content.typography?.sections || []) {
    for (const row of sec.rows || []) {
      if (row.measureId) roleByMeasureId.set(row.measureId, row.role);
      if (Array.isArray(row.measureIds)) {
        for (const entry of row.measureIds) {
          const id = typeof entry === 'string' ? entry : entry.id;
          if (id) roleByMeasureId.set(id, row.role);
        }
      }
    }
  }

  const lowWeightHeadingEntries = Object.entries(measurements)
    .filter(([, m]) => m && m.found && Number(m.fontWeight) <= 400 && /\bh[1-6]\b/i.test(m.selector || ''));
  const lowWeightHeadings = lowWeightHeadingEntries.map(([id]) => id);
  const lowWeightHeadingNames = Array.from(new Set(
    lowWeightHeadingEntries.map(([id]) => roleByMeasureId.get(id) || id),
  ));

  const darkHardcodedFailing = contrastResults.filter((r) => !r.darkPass && r.findingGroup === 'dark-hardcoded');
  const darkHardcodedFailures = darkHardcodedFailing.length;
  const darkHardcodedFailureDetails = darkHardcodedFailing
    .map((r) => `${r.label} (${formatRatio(r.darkRatio)})`)
    .join(', ');
  const totalDarkFailures = contrastResults.filter((r) => !r.darkPass).length;
  const totalLightFailures = contrastResults.filter((r) => !r.lightPass).length;

  const vars = {
    counts: {
      tokenCount: tokens.length,
      undefinedVars: undefinedVars.length,
      cssLiterals: hardcoded.cssLiterals.length,
      tsHexes: hardcoded.tsHexes.length,
      inlineSvgCount: inlineIcons.length,
      uiSvgCount,
      glyphCount,
      unloadedFontRefs: unloadedFonts.length,
      unreferencedAssets: unreferencedAssets.length,
      contrastFailuresLight: totalLightFailures,
      contrastFailuresDark: totalDarkFailures,
      darkHardcodedFailures,
      lowWeightHeadings: lowWeightHeadings.length,
      fontSizeMismatches: fontSizeMismatches.length,
      ...Object.fromEntries(Object.entries(libCounts).map(([k, v]) => [`${k}Count`, v])),
      ...Object.fromEntries(Object.entries(svgCounts).map(([k, v]) => [`${k}Count`, v])),
    },
    lists: {
      undefinedVarNames: undefinedVars.map((v) => v.name).join(', '),
      unloadedFontNames: unloadedFonts.map((f) => f.family).join(', '),
      unreferencedAssetNames: unreferencedAssets.join(', '),
      lowWeightHeadingIds: lowWeightHeadings.join(', '),
      lowWeightHeadingNames: lowWeightHeadingNames.join(', '),
      darkHardcodedFailureDetails,
      fontSizeMismatchDetails: fontSizeMismatches.map((m) => `${m.selector} (declared ${m.declaredPx}px, rendered ${m.renderedPx}px)`).join(', '),
    },
    contrast: contrastById,
  };

  const weightMin = weightsUsed.length ? weightsUsed[0] : 400;
  const weightMax = weightsUsed.length ? weightsUsed[weightsUsed.length - 1] : 700;
  const sizeRange = computeSizeRange(measurements);

  const cssLinksHtml = (config.css?.specimenLinks || [])
    .map((href) => `    <link rel="stylesheet" href="${esc(href)}" />`)
    .join('\n');

  const navHtml = (content.nav || [])
    .map((item) => `          <a href="${esc(item.href)}">${esc(item.label)}</a>`)
    .join('\n');

  const hasConfiguredUnloadedFontFinding = (content.findings || []).some((group) =>
    (group.items || []).some((item) =>
      String(item.when || '').includes('unloadedFontRefs')
      || String(item.detail || '').includes('unloadedFontNames')
    ),
  );
  const effectiveFindings = (content.findings || []).map((group) => ({
    ...group,
    items: [...(group.items || [])],
  }));
  if (unloadedFonts.length > 0 && !hasConfiguredUnloadedFontFinding) {
    const autoItem = {
      href: '#typography',
      title: `${unloadedFonts.length} declared webfont${unloadedFonts.length === 1 ? '' : 's'} not loaded`,
      detail: `${unloadedFonts.map((f) => f.family).join(', ')} — no @font-face, font package, or stylesheet link loads ${unloadedFonts.length === 1 ? 'it' : 'them'}.`,
    };
    const brokenGroup = effectiveFindings.find((g) => String(g.group || '').toLowerCase() === 'broken');
    if (brokenGroup) brokenGroup.items.unshift(autoItem);
    else effectiveFindings.unshift({ group: 'Broken', items: [autoItem] });
  }
  if (unconfirmedFonts.length > 0) {
    const noteItem = {
      href: '#typography',
      title: `Cannot confirm ${unconfirmedFonts.length} webfont${unconfirmedFonts.length === 1 ? '' : 's'}`,
      detail: `${unconfirmedFonts.map((f) => f.family).join(', ')} — external font stylesheet link does not list family names statically.`,
    };
    const incGroup = effectiveFindings.find((g) => String(g.group || '').toLowerCase() === 'inconsistent');
    if (incGroup) incGroup.items.push(noteItem);
    else effectiveFindings.push({ group: 'Inconsistent', items: [noteItem] });
  }

  const findingsHtml = effectiveFindings
    .map((group) => {
      const activeItems = (group.items || []).filter((item) => evaluateCondition(item.when, vars));
      if (activeItems.length === 0) return '';
      const items = activeItems.map((item) =>
        `              <li><a href="${esc(item.href)}">${esc(interpolate(item.title, vars))}</a><span>${esc(interpolate(item.detail, vars))}</span></li>`
      ).join('\n');
      return `          <div class="specimen-findings-group">
            <h2>${esc(group.group)} <span>${activeItems.length}</span></h2>
            <ul>
${items}
            </ul>
          </div>`;
    })
    .filter(Boolean)
    .join('\n');

  const decisionsHtml = (content.decisions?.items || []).map((d) => {
    const proposedHtml = d.proposedHtml ?? d.sampleHtml;
    return `          <article class="specimen-decision${d.fullWidth ? ' is-full-width' : ''}" data-key="${esc(d.key)}" data-title="${esc(d.title)}">
            <header><h3>${esc(d.heading)}</h3><span>${esc(d.meta)}</span></header>
            <div class="specimen-versus">
              <div><p class="specimen-versus-label">${esc(d.currentLabel)}</p>
                <div class="specimen-sample">${d.sampleHtml}</div></div>
              <div class="specimen-proposed"><p class="specimen-versus-label">${esc(d.proposedLabel)}</p>
                <div class="specimen-sample">${proposedHtml}</div></div>
            </div>
            <fieldset>
              <legend>Your pick for ${esc(d.heading)}</legend>
              <label><input type="radio" name="${esc(d.key)}" value="Keep current"> Keep current</label>
              <label><input type="radio" name="${esc(d.key)}" value="Use proposed"> Use proposed</label>
              <label><input type="radio" name="${esc(d.key)}" value="Decide later" checked> Decide later</label>
            </fieldset>
          </article>`;
  }).join('\n');

  const weightNames = content.typography?.weights?.names || {};
  const weightSampleText = content.typography?.weights?.sampleText || 'Aa Bb 0123';
  const weightCardsHtml = weightsUsed.map((w) => `            <div class="weight-card" data-active="true">
              <div class="weight-card-head"><span>${w} ${esc(weightNames[String(w)] || 'Used')}</span><span class="weight-card-badge">Used</span></div>
              <div class="weight-card-sample" style="font-weight: ${w};">${esc(weightSampleText)}</div>
            </div>`).join('\n');

  const tokenUsage = content.colours?.tokenUsage || {};
  const tokenRowsHtml = tokens.map((t) =>
    `                <tr data-token="${esc(t.name)}" data-light="${esc(t.light)}" data-dark="${esc(t.dark)}"><td><code>${esc(t.name)}</code></td><td data-cell="light"></td><td data-cell="dark"></td><td>${tokenUsage[t.name] || ''}</td></tr>`
  ).join('\n');

  const undefNoFallback = undefinedVars.filter((v) => !v.hasFallback);
  const undefWithFallback = undefinedVars.filter((v) => v.hasFallback);
  const formatUndefItem = (v) => {
    const refs = v.refs.slice(0, 4).map((r) => `${r.file}:${r.line}`).join(', ');
    return `                <li><code>${esc(v.name)}</code> (<code>${esc(refs)}</code>)</li>`;
  };
  let undefinedVarsContentHtml;
  if (undefinedVars.length === 0) {
    undefinedVarsContentHtml = `              <ul>\n                <li>None found.</li>\n              </ul>`;
  } else {
    const parts = [];
    if (undefNoFallback.length > 0) {
      parts.push(`              <h5>No fallback (${undefNoFallback.length})</h5>\n              <ul>\n${undefNoFallback.map(formatUndefItem).join('\n')}\n              </ul>`);
    }
    if (undefWithFallback.length > 0) {
      parts.push(`              <h5>With fallback (${undefWithFallback.length})</h5>\n              <ul>\n${undefWithFallback.map(formatUndefItem).join('\n')}\n              </ul>`);
    }
    undefinedVarsContentHtml = parts.join('\n');
  }

  const iconMetaByLib = content.icons?.libraryIconMeta || {};
  const packageIconSectionsHtml = packageIcons.filter((group) => group.icons.length > 0).map((group, idx) => {
    const secId = group.sectionId || `sec-icons-pkg-${group.id || idx + 1}`;
    const libMeta = iconMetaByLib[group.id] || {};
    const cards = group.icons.map((icon) => {
      const extra = libMeta[icon.name] || {};
      const sizeCaption = icon.sizeUnverified
        ? 'unverified'
        : (icon.sizes.length > 1 ? icon.sizes.map((s) => `${s}px`).join(' · ') : `${icon.size}px`);
      const chips = [icon.sizeUnverified ? 'unverified' : (icon.sizes.length > 1 ? icon.sizes.map((s) => `${s}px`).join(' / ') : `${icon.size}px`)];
      if (icon.weights.length) chips.push(icon.weights.join(' / '));
      if (group.license) chips.push(group.license);
      const stageHtml = icon.svgs.length > 1
        ? `<div class="specimen-icon-stage-row">${icon.svgs.join('')}</div>`
        : (icon.svg || '<span>?</span>');
      const usageFiles = icon.files.slice(0, 3).map((f) => `<code>${esc(f.split('/').pop())}</code>`).join(', ');
      const moreCount = icon.files.length > 3 ? ` +${icon.files.length - 3} more` : '';
      return renderIconCard({
        name: icon.name,
        flags: extra.flags || [],
        stageHtml,
        sizeCaption,
        chips,
        usage: extra.usage || `${usageFiles}${moreCount}`,
      });
    }).join('\n\n');
    const verLabel = group.version ? ` ${group.version}` : '';
    const licLabel = group.license ? ` · ${group.license} licence` : '';
    return `        <div class="specimen-section" aria-labelledby="${esc(secId)}">
          <div class="specimen-section-head">
            <h3 id="${esc(secId)}">${esc(group.title || group.label || group.packageName || group.id || '')}</h3>
            <span><code>${esc(group.packageName)}</code>${esc(verLabel)}${esc(licLabel)} · ${group.icons.length} imported icon${group.icons.length === 1 ? '' : 's'}</span>
          </div>

          <div class="specimen-icon-grid">
${cards}
          </div>
        </div>`;
  }).join('\n\n');

  const svgFileSectionsHtml = svgFileGroups.filter((group) => group.icons.length > 0).map((group, idx) => {
    const secId = group.sectionId || `sec-icons-svg-${group.id || idx + 1}`;
    const metaMap = content.icons?.svgDirectoryMeta?.[group.id] || {};
    const cards = group.icons.map((icon) => {
      const meta = metaMap[icon.key] || {};
      const chips = [`${icon.size}px`, icon.viewBox.replace(/^0 0 /, '').replace(' ', '×')];
      if (icon.strokeWidth) chips.push(`sw ${icon.strokeWidth}`);
      if (meta.shortcut) chips.push(meta.shortcut);
      return renderIconCard({
        name: meta.label || icon.key,
        flags: meta.flags || [],
        stageHtml: icon.svg,
        sizeCaption: `${icon.size}px`,
        chips,
        usage: `<code>${esc(icon.file)}</code>${meta.usage ? ` · ${esc(meta.usage)}` : ''}`,
      });
    }).join('\n\n');
    const licLabel = group.license ? ` · ${group.license}` : '';
    const sizeLabel = group.displaySize ? ` · rendered at ${group.displaySize}px` : '';
    return `        <div class="specimen-section" aria-labelledby="${esc(secId)}">
          <div class="specimen-section-head">
            <h3 id="${esc(secId)}">${esc(group.title || group.label || group.dir || group.id || '')}</h3>
            <span><code>${esc(group.dir)}/</code>${esc(licLabel)}${esc(sizeLabel)} · ${group.icons.length} SVG file${group.icons.length === 1 ? '' : 's'}</span>
          </div>

          <div class="specimen-icon-grid">
${cards}
          </div>
        </div>`;
  }).join('\n\n');

  const inlineCardsHtml = inlineIcons.map((icon) => {
    const stageHtml = icon.svgs
      ? `<div class="specimen-icon-stage-row">${icon.svgs.join('')}</div>`
      : icon.svg;
    const chips = [`${icon.size}px`];
    if (icon.viewBox) chips.push(icon.viewBox.replace(/^0 0 /, '').replace(' ', '×'));
    if (icon.strokeWidth) chips.push(`sw ${icon.strokeWidth}`);
    return renderIconCard({
      name: icon.name,
      flags: icon.flags,
      stageHtml,
      sizeCaption: `${icon.size}px`,
      chips,
      usage: icon.usage,
    });
  }).join('\n\n');

  const glyphCardsHtml = glyphs.map((g) => {
    const colorStyle = g.color ? `; color: ${esc(g.color)}` : '';
    const sizes = Array.isArray(g.previewSizes) && g.previewSizes.length > 0
      ? g.previewSizes
      : [g.previewSize ?? 20];
    let stageHtml;
    if (g.glyphs.length > 1) {
      stageHtml = `<div class="specimen-icon-stage-row">${g.glyphs.map((ch, idx) => `<span class="specimen-glyph-sample" style="font-size: ${sizes[idx] ?? sizes[0]}px${colorStyle};">${esc(ch)}</span>`).join('')}</div>`;
    } else if (sizes.length > 1) {
      stageHtml = `<div class="specimen-icon-stage-row">${sizes.map((sz) => `<span class="specimen-glyph-sample" style="font-size: ${sz}px${colorStyle};">${esc(g.glyphs[0])}</span>`).join('')}</div>`;
    } else {
      stageHtml = `<span class="specimen-glyph-sample" style="font-size: ${sizes[0]}px${colorStyle};">${esc(g.glyphs[0])}</span>`;
    }
    return renderIconCard({
      name: g.name,
      flags: g.flags,
      stageHtml,
      sizeCaption: g.caption || 'glyph',
      chips: g.chips,
      usage: g.usage,
    });
  }).join('\n\n');

  const brandCardsHtml = (content.icons?.brandCards || []).map((card) => {
    const imgs = (card.images || []).map((img) => {
      const dims = `${img.width ? ` width="${img.width}"` : ''}${img.height ? ` height="${img.height}"` : ''}`;
      const cls = img.className ? ` class="${esc(img.className)}"` : '';
      return `                <img src="${esc(img.src)}"${dims}${cls} alt="${esc(img.alt || '')}" />`;
    }).join('\n');
    const chips = (card.chips || []).map((c) => `<span>${esc(c)}</span>`).join('');
    return `            <div class="specimen-brand-card">
              <div class="specimen-brand-preview">
${imgs}
              </div>
              <div class="specimen-brand-info">
                <div class="specimen-icon-name">${esc(card.name)}</div>
                <div class="specimen-chips">${chips}</div>
                <p class="specimen-icon-usage">${card.usage || ''}</p>
              </div>
            </div>`;
  }).join('\n\n');

  const compareGroupsJson = JSON.stringify(content.icons?.compareSection?.groups || []);
  const proposalIconTargetJson = JSON.stringify(content.decisions?.proposalIconSwap?.targetIcon || '');
  const proposalIconRowsJson = JSON.stringify(content.decisions?.proposalIconSwap?.rows || []);
  const contrastPairsJson = JSON.stringify(resolvedPairs || []);
  const diagTokensJson = JSON.stringify(config.diagnostics?.tokens || []);
  const diagExtraSelectorsJson = JSON.stringify(config.diagnostics?.extraSelectors || []);
  const themeStorageKey = `${config.storagePrefix || 'design-specimen'}-theme`;
  const decisionsStorageKey = `${config.storagePrefix || 'design-specimen'}-decisions`;
  const copyHeader = content.copyHeader || `${config.brand?.title || 'Design'} decisions`;
  const themeCfg = config.theme || { mode: 'class', className: 'dark' };
  const isAttrTheme = themeCfg.mode === 'attribute' && Boolean(themeCfg.attribute);
  const themeAttrName = themeCfg.attribute || 'data-theme';
  const themeLightVal = themeCfg.lightValue ?? 'light';
  const themeDarkVal = themeCfg.darkValue ?? 'dark';
  const themeClassName = themeCfg.className || 'dark';
  const themeSetJs = isAttrTheme
    ? `document.documentElement.setAttribute(${JSON.stringify(themeAttrName)}, isDark ? ${JSON.stringify(themeDarkVal)} : ${JSON.stringify(themeLightVal)});`
    : `document.documentElement.classList.toggle(${JSON.stringify(themeClassName)}, isDark);`;
  const themeIsDarkJs = isAttrTheme
    ? `document.documentElement.getAttribute(${JSON.stringify(themeAttrName)}) === ${JSON.stringify(themeDarkVal)}`
    : `document.documentElement.classList.contains(${JSON.stringify(themeClassName)})`;
  const extraSection = content.colours?.extraSection;

  const extraSecId = extraSection?.sectionId || extraSection?.id || 'sec-colours-extra';
  const extraSectionHtml = extraSection ? `        <div class="specimen-section" aria-labelledby="${esc(extraSecId)}">
          <div class="specimen-section-head">
            <h3 id="${esc(extraSecId)}">${esc(extraSection.title)}</h3>
            <span>${esc(extraSection.meta || '')}</span>
          </div>
          <div class="specimen-colour-grid">
${(extraSection.cards || []).map((c) => `            <div class="specimen-colour-card">
              <h4>${esc(c.title)}</h4>
              <p>${interpolate(c.body, vars)}</p>
            </div>`).join('\n')}
          </div>
        </div>` : '';

  const themeVarBlock = buildThemeVarBlock(config.specimenThemeMap);
  const sampleResetsCss = config.sampleResetsCss || '';
  const decisionProposedCss = config.decisionProposedCss || '';
  const typoSections = content.typography?.sections || [];
  const typoSectionsHtml = typoSections.map((sec, idx) => {
    const secId = sec.sectionId || sec.id || `sec-typo-${idx + 1}`;
    return `        <div class="specimen-section" aria-labelledby="${esc(secId)}">
          <div class="specimen-section-head">
            <h3 id="${esc(secId)}">${esc(sec.title)}</h3>
            <span>${sec.meta || ''}</span>
          </div>
          <div class="specimen-list">
${renderTypographyRows(sec.rows || [], measurements, fontSizeMismatches, unloadedFontsByTarget)}
          </div>
        </div>`;
  }).join('\n\n');

  const unrefAssetsNote = unreferencedAssets.length > 0
    ? `<br /><br /><strong>Unreferenced files on disk (${unreferencedAssets.length}):</strong> ${unreferencedAssets.map((a) => `<code>${esc(a)}</code>`).join(', ')}.`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(config.brand?.title || 'Design Specimen')} — Design Specimen</title>
    ${config.brand?.favicon ? `<link rel="icon" type="image/svg+xml" href="${esc(config.brand.favicon)}" />` : ''}
${cssLinksHtml}
    <script>
      (() => {
        const storageKey = ${JSON.stringify(themeStorageKey)};
        let stored = null;
        try {
          stored = localStorage.getItem(storageKey);
        } catch {
          // Storage may be restricted in some file:// contexts.
        }
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        const theme = stored === 'light' || stored === 'dark' ? stored : (prefersDark ? 'dark' : 'light');
        const isDark = theme === 'dark';
        ${themeSetJs}
        document.documentElement.style.colorScheme = theme;
      })();
    </script>
    <style>
      @layer preflight {
${preflightCss ? preflightCss.split('\n').map((l) => `        ${l}`).join('\n') : ''}
      }

      :root {
${themeVarBlock}
      }

      .specimen-shell { max-width: 1160px; margin: 0 auto; padding: 0 28px 64px; }
      .specimen-topbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 74px; border-bottom: 1px solid var(--spec-border); position: sticky; top: 0; z-index: 20; background: var(--spec-canvas); }
      .specimen-topbar-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
      .specimen-topbar .brand { display: inline-flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600; color: var(--spec-heading); text-decoration: none; white-space: nowrap; }
      .specimen-topbar .brand img { width: 34px; height: 34px; flex: none; object-fit: contain; }
      .specimen-subtitle { display: none; font-size: 12px; color: var(--spec-muted); border: 1px solid var(--spec-border); border-radius: 20px; padding: 5px 11px; background: var(--spec-surface); white-space: nowrap; }

      .specimen-theme-toggle { display: inline-grid; grid-template-columns: 76px 76px; flex: 0 0 auto; gap: 2px; padding: 3px; border: 1px solid var(--spec-border); border-radius: 9px; background: var(--spec-raised); }
      .specimen-theme-toggle button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 76px; height: 32px; padding: 0 8px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--spec-muted); font: inherit; font-size: 12px; font-weight: 600; line-height: 1; cursor: pointer; }
      .specimen-theme-toggle button:hover { background: var(--spec-hover); color: var(--spec-text); }
      .specimen-theme-toggle button[aria-checked="true"] { border-color: var(--spec-border); background: var(--spec-surface); color: var(--spec-heading); box-shadow: 0 1px 2px rgb(0 0 0 / 10%); }
      .specimen-theme-toggle button:focus-visible { outline: 3px solid var(--spec-focus); outline-offset: 2px; }
      .specimen-theme-toggle svg { width: 14px; height: 14px; flex: none; }

      html { scroll-behavior: smooth; scroll-padding-top: 90px; }
      @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }

      .specimen-nav { display: flex; flex-wrap: wrap; gap: 4px; margin-left: auto; }
      .specimen-nav a { padding: 6px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--spec-muted); text-decoration: none; white-space: nowrap; }
      .specimen-nav a:hover { background: var(--spec-hover); color: var(--spec-text); }
      .specimen-nav a[aria-current="true"] { background: var(--spec-soft-accent); color: var(--spec-heading); }

      .specimen-intro { padding: 28px 0 0; display: grid; gap: 12px; }
      .specimen-intro h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px; color: var(--spec-heading); }
      .specimen-intro p { margin: 0; max-width: 72ch; font-size: 13px; line-height: 1.6; color: var(--spec-muted); }

      .specimen-stats { display: flex; flex-wrap: wrap; gap: 10px; margin: 0; }
      .specimen-stats div { min-width: 170px; padding: 12px 16px; border: 1px solid var(--spec-border); border-top: 3px solid var(--spec-accent); border-radius: 10px; background: var(--spec-surface); }
      .specimen-stats dt { font-size: 11px; color: var(--spec-muted); }
      .specimen-stats dd { margin: 2px 0 0; font-size: 20px; font-weight: 700; color: var(--spec-heading); }

      .specimen-findings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; padding: 14px 16px; border-radius: 12px; background: var(--spec-warning-bg); color: var(--spec-warning-text); }
      .specimen-findings h2 { margin: 0 0 8px; font-size: 13px; font-weight: 700; }
      .specimen-findings h2 span { font-weight: 400; }
      .specimen-findings ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px 18px; margin: 0; padding: 0; list-style: none; align-content: start; }
      .specimen-findings li { display: grid; gap: 2px; font-size: 12px; align-content: start; overflow-wrap: anywhere; }
      .specimen-findings a { color: inherit; font-weight: 700; text-decoration: underline; }
      .specimen-checked { font-size: 12px; }

      .specimen-chapter { padding-top: 28px; display: grid; gap: 24px; }
      .specimen-chapter-head { display: grid; gap: 6px; padding-bottom: 12px; border-bottom: 1px solid var(--spec-border); }
      .specimen-chapter-head h2 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.4px; color: var(--spec-heading); }
      .specimen-chapter-head p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--spec-muted); }

      .specimen-section { display: grid; gap: 14px; padding-top: 16px; }
      .specimen-section-head { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; padding-bottom: 8px; border-bottom: 2px solid var(--spec-accent); }
      .specimen-section-head h3 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.3px; color: var(--spec-heading); }
      .specimen-section-head span { font-size: 12px; color: var(--spec-muted); }

      .specimen-list { display: grid; gap: 12px; }
      .specimen-row { display: grid; grid-template-columns: minmax(210px, 260px) minmax(0, 1fr); gap: 0; padding: 0; align-items: stretch; overflow: hidden; border: 1px solid var(--spec-border); border-radius: 12px; background: var(--spec-surface); }
      .specimen-meta { display: grid; align-content: start; gap: 6px; padding: 16px 18px; min-width: 0; background: var(--spec-raised); border-right: 1px solid var(--spec-border); }
      .specimen-role { font-size: 13px; font-weight: 650; color: var(--spec-heading); }
      .specimen-classes { display: flex; flex-wrap: wrap; gap: 0 6px; font-size: 10px; color: var(--spec-muted); }
      .specimen-spec { display: grid; gap: 4px; font-size: 11px; line-height: 1.5; color: var(--spec-muted); font-variant-numeric: tabular-nums; }
      .specimen-chips { display: flex; flex-wrap: wrap; gap: 4px; }
      .specimen-chips span { padding: 1px 7px; border: 1px solid var(--spec-border); border-radius: 8px; background: var(--spec-surface); }
      .specimen-chips span:first-child { font-weight: 700; color: var(--spec-text); }
      .specimen-flag { margin-left: 4px; padding: 1px 6px; border-radius: 999px; background: var(--spec-warning-bg); color: var(--spec-warning-text); font-size: 10px; font-style: normal; font-weight: 700; }
      .specimen-sample { min-width: 0; align-self: center; padding: 18px 22px; overflow-wrap: anywhere; }

${sampleResetsCss}

      .specimen-stack { display: grid; gap: 8px; }
      .specimen-controls-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .specimen-numeric-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; align-items: start; }
      .specimen-tabular-table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
      .specimen-tabular-table th, .specimen-tabular-table td { padding: 6px 8px; border-bottom: 1px solid var(--spec-border); text-align: left; }
      .specimen-tabular-table th { font-size: 11px; font-weight: 600; color: var(--spec-muted); }
      .specimen-tabular-table td.num, .specimen-tabular-table th.num { text-align: right; }
      .specimen-svg-diagram { max-width: 460px; }
      .specimen-overlay-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
      .specimen-fallback-note { margin: 8px 0 0; padding: 8px 10px; border-radius: 7px; background: var(--spec-warning-bg); color: var(--spec-warning-text); font-size: 12px; line-height: 1.45; }

      .weight-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
      .weight-card { display: grid; gap: 4px; padding: 12px 14px; border: 1px solid var(--spec-border); border-radius: 10px; background: var(--spec-surface); }
      .weight-card[data-active="true"] { border-color: var(--spec-accent); }
      .weight-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--spec-muted); font-variant-numeric: tabular-nums; }
      .weight-card-badge { padding: 1px 6px; border-radius: 999px; background: var(--spec-soft-accent); color: var(--spec-heading); font-size: 10px; font-weight: 650; }
      .weight-card-sample { font-size: 18px; line-height: 1.3; color: var(--spec-heading); }

      .specimen-diagnostics { display: grid; gap: 6px; padding: 14px 18px; border: 1px solid var(--spec-border); border-radius: 12px; background: var(--spec-surface); font-size: 12px; line-height: 1.6; color: var(--spec-muted); }
      .specimen-diagnostics strong { color: var(--spec-text); }
      .specimen-note { padding: 12px 16px; border: 1px solid var(--spec-border); border-radius: 10px; background: var(--spec-raised); font-size: 12px; line-height: 1.55; color: var(--spec-muted); }
      .specimen-note strong { color: var(--spec-text); }
      .specimen-details summary { cursor: pointer; font-size: 12px; font-weight: 600; color: var(--spec-muted); }
      .specimen-details > div { margin-top: 10px; }

      .specimen-icon-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
      .specimen-icon-card { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; border: 1px solid var(--spec-border); border-radius: 10px; background: var(--spec-surface); overflow: hidden; }
      .specimen-icon-stage { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 12px 8px; background: var(--spec-raised); border-bottom: 1px solid var(--spec-border); color: var(--spec-heading); }
      .specimen-icon-stage-row { display: flex; align-items: center; justify-content: center; gap: 8px; }
      .specimen-icon-stage svg { display: block; flex: none; }
      .specimen-icon-zoom { display: flex; align-items: center; justify-content: center; gap: 14px; min-height: 60px; line-height: 1; }
      .specimen-icon-stage .specimen-icon-zoom svg { width: 44px; height: 44px; }
      .specimen-icon-actual { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 26px; }
      .specimen-icon-size-caption { font-size: 10px; color: var(--spec-muted); font-variant-numeric: tabular-nums; }
      .specimen-glyph-sample { display: inline-flex; align-items: center; justify-content: center; line-height: 1; color: var(--spec-heading); }
      .specimen-icon-body { display: grid; align-content: start; gap: 5px; padding: 10px 12px; min-width: 0; }
      .specimen-icon-name { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 12px; font-weight: 650; color: var(--spec-heading); }
      .specimen-icon-name .specimen-flag { margin-left: 0; }
      .specimen-icon-body .specimen-chips, .specimen-brand-info .specimen-chips { font-size: 11px; line-height: 1.45; color: var(--spec-muted); font-variant-numeric: tabular-nums; }
      .specimen-icon-body .specimen-chips span { font-size: 10px; }
      .specimen-icon-usage { margin: 0; font-size: 11px; line-height: 1.45; color: var(--spec-muted); overflow-wrap: anywhere; }

      .specimen-compare { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 10px; }
      .specimen-compare-group { padding: 12px 14px; border: 1px solid var(--spec-border); border-radius: 10px; background: var(--spec-surface); }
      .specimen-compare-group h4 { margin: 0 0 10px; font-size: 13px; font-weight: 700; color: var(--spec-heading); }
      .specimen-compare-items { display: flex; flex-wrap: wrap; gap: 8px; }
      .specimen-compare-item { display: grid; justify-items: center; align-content: start; gap: 6px; width: 92px; padding: 10px 4px; border-radius: 8px; background: var(--spec-raised); color: var(--spec-heading); font-size: 10px; text-align: center; }
      .specimen-compare-item .specimen-icon-zoom { min-height: 46px; gap: 4px; }
      .specimen-compare-item svg { width: 40px; height: 40px; }

      .specimen-brand-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
      .specimen-brand-card { display: grid; grid-template-rows: auto 1fr; border: 1px solid var(--spec-border); border-radius: 12px; background: var(--spec-surface); overflow: hidden; }
      .specimen-brand-preview { display: flex; align-items: center; justify-content: center; gap: 16px; min-height: 96px; padding: 16px; background: linear-gradient(45deg, var(--spec-raised) 25%, transparent 25%), linear-gradient(-45deg, var(--spec-raised) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--spec-raised) 75%), linear-gradient(-45deg, transparent 75%, var(--spec-raised) 75%); background-size: 16px 16px; background-position: 0 0, 0 8px, 8px -8px, -8px 0; border-bottom: 1px solid var(--spec-border); }
      .specimen-brand-preview img { display: block; max-width: 100%; height: auto; border-radius: 6px; }
      .specimen-brand-preview .brand-og-preview { width: 100%; max-width: 240px; border: 1px solid var(--spec-border); }
      .specimen-brand-info { display: grid; align-content: start; gap: 6px; padding: 12px 14px; }

      .specimen-decisions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .specimen-decision { display: grid; border: 1px solid var(--spec-border); border-radius: 12px; background: var(--spec-surface); overflow: hidden; }
      .specimen-decision.is-full-width { grid-column: 1 / -1; }
      .specimen-decision header { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--spec-border); background: var(--spec-raised); }
      .specimen-decision h3 { margin: 0; font-size: 14px; font-weight: 700; color: var(--spec-heading); }
      .specimen-decision header span { font-size: 11px; color: var(--spec-muted); }
      .specimen-versus { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .specimen-versus > div { display: grid; grid-template-rows: auto 1fr; gap: 8px; padding: 12px 14px; }
      .specimen-versus > div + div { border-left: 1px dashed var(--spec-accent); }
      .specimen-versus-label { margin: 0; font-size: 11px; font-weight: 700; color: var(--spec-muted); }
      .specimen-proposed .specimen-versus-label { color: var(--spec-accent); }
      .specimen-versus .specimen-sample { padding: 0; align-self: center; }
${decisionProposedCss}
      .specimen-decision fieldset { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0; padding: 10px 14px; border: 0; border-top: 1px solid var(--spec-border); font-size: 12px; }
      .specimen-decision legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      .specimen-decision label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
      .specimen-swap-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .specimen-swap-grid span { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border: 1px solid var(--spec-border); border-radius: 7px; font-size: 12px; color: var(--spec-heading); }
      .specimen-swap-grid i { display: inline-flex; gap: 4px; }
      .specimen-copy { display: flex; align-items: center; gap: 12px; }
      .specimen-copy output { font-size: 12px; color: var(--spec-muted); }
      .specimen-copy .primary, .specimen-pass-toggle { padding: 8px 14px; border: 1px solid var(--spec-border); border-radius: 8px; background: var(--spec-surface); color: var(--spec-heading); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
      .specimen-copy .primary:hover, .specimen-pass-toggle:hover { background: var(--spec-hover); }
      .specimen-copy .primary:focus-visible, .specimen-pass-toggle:focus-visible { outline: 2px solid var(--spec-focus); outline-offset: 2px; }
      #decision-text { font: 12px/1.5 ui-monospace, Consolas, monospace; padding: 10px; }

      .specimen-colour-table-wrap { overflow-x: auto; border: 1px solid var(--spec-border); border-radius: 12px; background: var(--spec-surface); }
      .specimen-colour-table-wrap[hidden] { display: none; }
      .specimen-colour-table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
      .specimen-colour-table th, .specimen-colour-table td { padding: 9px 12px; border-bottom: 1px solid var(--spec-border); text-align: left; vertical-align: middle; }
      .specimen-colour-table tr:last-child td { border-bottom: 0; }
      .specimen-colour-table th { background: var(--spec-raised); color: var(--spec-muted); font-size: 11px; font-weight: 700; white-space: nowrap; }
      .specimen-swatch-cell { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
      .specimen-swatch { display: inline-block; width: 24px; height: 24px; flex: 0 0 24px; border: 1px solid var(--spec-border); border-radius: 6px; background-image: linear-gradient(45deg, rgb(0 0 0 / 8%) 25%, transparent 25%), linear-gradient(-45deg, rgb(0 0 0 / 8%) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgb(0 0 0 / 8%) 75%), linear-gradient(-45deg, transparent 75%, rgb(0 0 0 / 8%) 75%); background-size: 8px 8px; background-position: 0 0, 0 4px, 4px -4px, -4px 0; overflow: hidden; }
      .specimen-swatch > i { display: block; width: 100%; height: 100%; }
      .specimen-pair-sample { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; height: 26px; padding: 0 8px; border: 1px solid var(--spec-border); border-radius: 6px; font-size: 11px; font-weight: 700; }
      .specimen-contrast-badge { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; margin-left: 6px; }
      .specimen-contrast-badge.is-pass { background: var(--spec-soft-accent); color: var(--spec-heading); }
      .specimen-contrast-badge.is-fail { background: var(--spec-danger-bg); color: var(--spec-danger); border: 1px solid var(--spec-danger-border); }
      .specimen-colour-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 12px; }
      .specimen-colour-card { display: grid; gap: 8px; padding: 14px 16px; border: 1px solid var(--spec-border); border-radius: 12px; background: var(--spec-surface); font-size: 12px; line-height: 1.5; color: var(--spec-muted); }
      .specimen-colour-card h4 { margin: 0; font-size: 13px; font-weight: 700; color: var(--spec-heading); }
      .specimen-colour-card h5 { margin: 6px 0 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--spec-muted); }
      .specimen-contrast-summary { margin: 0; font-size: 12px; font-weight: 600; color: var(--spec-heading); }
      .specimen-contrast-summary[hidden] { display: none; }
      .specimen-colour-card strong { color: var(--spec-text); }
      .specimen-colour-card ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; }

      .specimen-fold > summary, .specimen-pass-toggle { cursor: pointer; font-size: 12px; font-weight: 600; color: var(--spec-accent); }
      .specimen-fold[open] > summary { margin-bottom: 10px; }
      .specimen-pass-toggle { justify-self: start; }
      .specimen-colour-table.failures-only tr.passes { display: none; }

      @media (max-width: 760px) {
        .specimen-shell { padding: 0 16px 48px; }
        .specimen-topbar { position: static; flex-wrap: wrap; padding: 12px 0; }
        .specimen-nav { margin-left: 0; }
        .specimen-row { grid-template-columns: minmax(0, 1fr); }
        .specimen-meta { border-right: 0; border-bottom: 1px solid var(--spec-border); }
        .specimen-findings { grid-template-columns: minmax(0, 1fr); }
        .specimen-decisions, .specimen-swap-grid { grid-template-columns: minmax(0, 1fr); }
        .specimen-compare { grid-template-columns: minmax(0, 1fr); }
      }
    </style>
  </head>
  <body>
    <main class="specimen-shell">
      <header class="specimen-topbar">
        <div class="specimen-topbar-left">
          <div class="brand">
            ${config.brand?.logo ? `<img src="${esc(config.brand.logo)}" alt="" />` : ''}
            <span>${config.brand?.htmlBrand || esc(config.brand?.title || 'Design Specimen')}</span>
          </div>
          <span class="specimen-subtitle">${esc(config.brand?.subtitle || 'Design Specimen')}</span>
        </div>

        <nav class="specimen-nav" aria-label="Sections">
${navHtml}
        </nav>

        <div id="theme-toggle" class="specimen-theme-toggle" role="radiogroup" aria-label="Color theme">
          <button type="button" role="radio" data-theme="light" aria-checked="false" tabindex="-1">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <circle cx="8" cy="8" r="3" />
              <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" stroke-linecap="round" />
            </svg>
            <span>Light</span>
          </button>
          <button type="button" role="radio" data-theme="dark" aria-checked="false" tabindex="-1">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M13.2 10.1A5.5 5.5 0 0 1 5.9 2.8a5.5 5.5 0 1 0 7.3 7.3Z" stroke-linejoin="round" />
            </svg>
            <span>Dark</span>
          </button>
        </div>
      </header>

      <section class="specimen-intro">
        <h1>${esc(content.title || 'Design Specimen')}</h1>
        <p>${esc(content.lead || '')}</p>
        <dl class="specimen-stats">
          <div><dt>Family</dt><dd>${esc(config.css?.primaryFontLabel || loadedFonts[0] || 'System')}</dd></div>
          <div><dt>Weights in use</dt><dd>${weightMin} to ${weightMax}</dd></div>
          <div><dt>Smallest to largest</dt><dd>${esc(sizeRange)}</dd></div>
          <div><dt>Colour tokens</dt><dd>${tokens.length} ${esc(config.css?.tokenPrefix || '--')}*</dd></div>
          <div><dt>UI icons</dt><dd>${uiSvgCount} SVGs + ${glyphCount} glyphs</dd></div>
        </dl>
        <div class="specimen-findings">
${findingsHtml}
        </div>
        <p class="specimen-checked">Checked ${esc(content.checkedDate || '')}. ${content.checkedNote || ''}</p>
      </section>

      <section id="decisions" class="specimen-chapter" aria-labelledby="decisions-heading">
        <div class="specimen-chapter-head">
          <h2 id="decisions-heading">${esc(content.decisions?.heading || 'Decisions')}</h2>
          <p>${esc(content.decisions?.lead || '')}</p>
        </div>
        <div class="specimen-decisions">
${decisionsHtml}
        </div>
        <div class="specimen-copy">
          <button type="button" class="primary" id="copy-decisions">Copy decisions</button>
          <output id="copy-status" aria-live="polite"></output>
        </div>
        <textarea id="decision-text" readonly hidden rows="6" aria-label="Your decisions"></textarea>
      </section>

      <section id="typography" class="specimen-chapter" aria-labelledby="typography-heading">
        <div class="specimen-chapter-head">
          <h2 id="typography-heading">${esc(content.typography?.heading || 'Typography')}</h2>
          <p>${esc(content.typography?.lead || '')}</p>
        </div>

${typoSectionsHtml}

        <div class="specimen-section" aria-labelledby="${esc(content.typography?.weights?.sectionId || 'sec-weights')}">
          <div class="specimen-section-head">
            <h3 id="${esc(content.typography?.weights?.sectionId || 'sec-weights')}">${esc(content.typography?.weights?.title || 'Weight Ramp')}</h3>
            <span>${content.typography?.weights?.meta || ''}</span>
          </div>
          <div class="weight-grid">
${weightCardsHtml}
          </div>
        </div>

        <div class="specimen-section" aria-labelledby="sec-runtime">
          <div class="specimen-section-head">
            <h3 id="sec-runtime">Loaded Fonts, Active Tokens &amp; Known Limits</h3>
            <span>Verified live in this browser</span>
          </div>
          <details class="specimen-details">
            <summary>Show loaded fonts, tokens and page limits</summary>
            <div id="font-diagnostics" class="specimen-diagnostics">Checking loaded font faces…</div>
            <div class="specimen-note">${content.typography?.runtimeNote || ''}</div>
          </details>
        </div>
      </section>

      <section id="colours" class="specimen-chapter" aria-labelledby="colours-heading">
        <div class="specimen-chapter-head">
          <h2 id="colours-heading">${esc(content.colours?.heading || 'Colours')}</h2>
          <p>${content.colours?.lead || ''}</p>
        </div>

        <div class="specimen-section" aria-labelledby="sec-colours-tokens">
          <div class="specimen-section-head">
            <h3 id="sec-colours-tokens">App Tokens (<code>${esc(config.css?.tokenPrefix || '--')}*</code>)</h3>
            <span>${tokens.length} tokens in <code>${esc(config.css?.tokenFile || 'index.css')}</code> · rendered live from computed CSS variables</span>
          </div>
          <div class="specimen-colour-table-wrap">
            <table class="specimen-colour-table" id="${esc(config.colours?.tokenTableId || 'colour-tokens-table')}">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Light</th>
                  <th>Dark</th>
                  <th>Where it is used</th>
                </tr>
              </thead>
              <tbody>
${tokenRowsHtml}
              </tbody>
            </table>
          </div>
          ${content.colours?.tokenNote ? `<p class="specimen-note" style="margin: 0;">${interpolate(content.colours.tokenNote, vars)}</p>` : ''}
        </div>

        <div class="specimen-section" aria-labelledby="sec-colours-contrast">
          <div class="specimen-section-head">
            <h3 id="sec-colours-contrast">Contrast Ratios (WCAG 2.1 AA, Computed Live)</h3>
            <span>Normal text ≥ 4.5:1 · Large text &amp; UI parts ≥ 3.0:1 · Computed in JS, not hard-coded</span>
          </div>
          <p id="contrast-summary" class="specimen-contrast-summary">${contrastResults.length > 0 && totalLightFailures === 0 && totalDarkFailures === 0 ? `All ${contrastResults.length} contrast pair${contrastResults.length === 1 ? '' : 's'} pass WCAG AA in light and dark themes.` : ''}</p>
          <div class="specimen-colour-table-wrap">
            <table class="specimen-colour-table" id="${esc(config.colours?.contrastTableId || 'contrast-table')}">
              <thead>
                <tr>
                  <th>Pair</th>
                  <th>Rule</th>
                  <th>Light</th>
                  <th>Dark</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>

${extraSectionHtml}

        <div class="specimen-section" aria-labelledby="sec-colours-hardcoded">
          <div class="specimen-section-head">
            <h3 id="sec-colours-hardcoded">Undefined &amp; Hard-Coded Colours in <code>${esc(config.sources?.rootDir || 'src')}/</code></h3>
            <span>Values bypassing <code>${esc(config.css?.tokenPrefix || '--')}*</code> tokens</span>
          </div>
          <div class="specimen-colour-grid">
            <div class="specimen-colour-card">
              <h4>Undefined CSS variables (${undefinedVars.length})</h4>
              <p>${undefinedVars.length} <code>var(--*)</code> reference${undefinedVars.length === 1 ? '' : 's'} have no matching definition in configured CSS or runtime code:</p>
${undefinedVarsContentHtml}
            </div>
            <div class="specimen-colour-card">
              <h4>Hard-coded colour counts (non-test <code>${esc(config.sources?.rootDir || 'src')}/</code>)</h4>
              <ul>
                <li><strong>${hardcoded.cssLiterals.length}</strong> unique hard-coded literals in CSS outside token declarations</li>
                <li><strong>${hardcoded.tsHexes.length}</strong> unique hex colours in TS/TSX source files</li>
              </ul>
            </div>
          </div>
        </div>

        <div class="specimen-section" aria-labelledby="sec-colours-drift">
          <details class="specimen-details">
            <summary id="sec-colours-drift">Show drift check command &amp; known limits</summary>
            <div class="specimen-note">${content.colours?.driftNote || ''}</div>
          </details>
        </div>
      </section>

      <section id="icons" class="specimen-chapter" aria-labelledby="icons-heading">
        <div class="specimen-chapter-head">
          <h2 id="icons-heading">${esc(content.icons?.heading || 'Icons')}</h2>
          <p>${esc(content.icons?.lead || '')}</p>
        </div>

${(content.icons?.compareSection?.groups || content.icons?.compareGroups || []).length > 0 ? `        <div class="specimen-section" aria-labelledby="${esc(content.icons?.compareSection?.sectionId || 'sec-icons-compare')}">
          <div class="specimen-section-head">
            <h3 id="${esc(content.icons?.compareSection?.sectionId || 'sec-icons-compare')}">${esc(content.icons?.compareSection?.title || 'Same job, different icons')}</h3>
            <span>${esc(content.icons?.compareSection?.meta || '')}</span>
          </div>
          <div id="icon-compare" class="specimen-compare"></div>
        </div>` : ''}

${packageIconSectionsHtml}

${svgFileSectionsHtml}

${inlineIcons.length > 0 ? `        <div class="specimen-section" aria-labelledby="${esc(config.icons?.inlineSectionId || 'sec-icons-inline')}">
          <div class="specimen-section-head">
            <h3 id="${esc(config.icons?.inlineSectionId || 'sec-icons-inline')}">Inline Component SVGs</h3>
            <span>Project-authored · ${inlineIcons.length} icon${inlineIcons.length === 1 ? '' : 's'}</span>
          </div>
          <div class="specimen-icon-grid">
${inlineCardsHtml}
          </div>
        </div>` : ''}

${glyphs.length > 0 ? `        <div class="specimen-section" aria-labelledby="${esc(config.icons?.glyphSectionId || 'sec-icons-glyphs')}">
          <div class="specimen-section-head">
            <h3 id="${esc(config.icons?.glyphSectionId || 'sec-icons-glyphs')}">Text &amp; Unicode Glyphs Used as Icons</h3>
            <span>${glyphCount} glyph${glyphCount === 1 ? '' : 's'} across ${glyphs.length} entr${glyphs.length === 1 ? 'y' : 'ies'}</span>
          </div>
          <div class="specimen-icon-grid">
${glyphCardsHtml}
          </div>
        </div>` : ''}

${(content.icons?.brandCards || []).length > 0 ? `        <div class="specimen-section" aria-labelledby="${esc(config.icons?.brandSectionId || 'sec-icons-brand')}">
          <div class="specimen-section-head">
            <h3 id="${esc(config.icons?.brandSectionId || 'sec-icons-brand')}">App &amp; Brand Icons</h3>
            <span>Relative asset previews</span>
          </div>
          <div class="specimen-brand-grid">
${brandCardsHtml}
          </div>
        </div>` : ''}

        <div class="specimen-section" aria-labelledby="sec-icons-notes">
          <details class="specimen-details">
            <summary id="sec-icons-notes">Show icon specimen notes &amp; unreferenced starter assets</summary>
            <div class="specimen-note">${content.icons?.notes || ''}${unrefAssetsNote}</div>
          </details>
        </div>
      </section>
    </main>

    <script>
      (() => {
        const parseColor = (value) => {
          const s = value.trim().toLowerCase();
          if (s.startsWith('#')) {
            let h = s.slice(1);
            if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
            if (h.length === 4) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
            return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
          }
          const m = /^rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:\\s*[/,]\\s*([\\d.]+%?))?\\s*\\)$/.exec(s);
          if (m) {
            const rawA = m[4];
            const a = rawA === undefined ? 1 : (rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA));
            return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
          }
          return null;
        };
        const composite = (fg, bg) => {
          const a = fg.a;
          return { r: Math.round(fg.r * a + bg.r * (1 - a)), g: Math.round(fg.g * a + bg.g * (1 - a)), b: Math.round(fg.b * a + bg.b * (1 - a)), a: 1 };
        };
        const luminance = ({ r, g, b }) => {
          const c = [r, g, b].map((v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); });
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        };
        const contrastRatio = (fgStr, bgStr) => {
          const bg = parseColor(bgStr);
          const fgRaw = parseColor(fgStr);
          if (!bg || !fgRaw) return null;
          const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
          const l1 = luminance(fg);
          const l2 = luminance(bg);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        };
        const readThemeTokens = (isDark) => {
          const prevDark = ${themeIsDarkJs};
          ${themeSetJs}
          const styles = getComputedStyle(document.documentElement);
          const map = {};
          document.querySelectorAll('#${esc(config.colours?.tokenTableId || 'colour-tokens-table')} tbody tr[data-token]').forEach((row) => {
            const token = row.dataset.token;
            map[token] = styles.getPropertyValue(token).trim();
          });
          { const isDark = prevDark; ${themeSetJs} }
          return map;
        };
        const resolve = (expr, map) => {
          const m = /^var\\(\\s*(--[a-zA-Z0-9_-]+)\\s*\\)$/.exec((expr || '').trim());
          return m ? (map[m[1]] || '') : expr;
        };
        const light = readThemeTokens(false);
        const dark = readThemeTokens(true);
        const renderSwatchCell = (cell, value) => {
          cell.innerHTML = '';
          const wrap = document.createElement('span');
          wrap.className = 'specimen-swatch-cell';
          const box = document.createElement('span');
          box.className = 'specimen-swatch';
          const fill = document.createElement('i');
          fill.style.background = value;
          box.appendChild(fill);
          const code = document.createElement('code');
          code.textContent = value;
          wrap.append(box, code);
          cell.appendChild(wrap);
        };
        document.querySelectorAll('#${esc(config.colours?.tokenTableId || 'colour-tokens-table')} tbody tr[data-token]').forEach((row) => {
          const token = row.dataset.token;
          renderSwatchCell(row.querySelector('[data-cell="light"]'), light[token] || row.dataset.light);
          renderSwatchCell(row.querySelector('[data-cell="dark"]'), dark[token] || row.dataset.dark);
        });
        const pairs = ${contrastPairsJson};
        const makeContrastCell = (fg, bg, kind) => {
          const td = document.createElement('td');
          const r = contrastRatio(fg, bg);
          const sample = document.createElement('span');
          sample.className = 'specimen-pair-sample';
          sample.style.color = fg;
          sample.style.background = bg;
          sample.textContent = 'Aa';
          const ratioText = document.createElement('span');
          ratioText.style.marginLeft = '8px';
          ratioText.textContent = r === null ? 'n/a' : r.toFixed(2) + ':1';
          td.append(sample, ratioText);
          if (kind !== 'info') {
            const min = kind === 'normal' ? 4.5 : 3.0;
            const badge = document.createElement('span');
            if (r === null) {
              badge.className = 'specimen-contrast-badge is-pass';
              badge.textContent = 'N/A';
              td.appendChild(badge);
            } else {
              const pass = r >= min;
              badge.className = 'specimen-contrast-badge ' + (pass ? 'is-pass' : 'is-fail');
              badge.textContent = pass ? 'PASS' : 'FAIL';
              td.appendChild(badge);
            }
          } else {
            const note = document.createElement('span');
            note.className = 'specimen-contrast-badge is-pass';
            note.textContent = 'INFO';
            td.appendChild(note);
          }
          return td;
        };
        const tbody = document.querySelector('#${esc(config.colours?.contrastTableId || 'contrast-table')} tbody');
        pairs.forEach((p) => {
          const tr = document.createElement('tr');
          const nameTd = document.createElement('td');
          nameTd.textContent = p.label;
          const ruleTd = document.createElement('td');
          ruleTd.textContent = p.kind === 'normal' ? 'Normal (4.5:1)' : (p.kind === 'large' ? 'Large (3.0:1)' : (p.kind === 'ui' ? 'UI (3.0:1)' : 'Decorative (n/a; 3:1 only if sole control boundary)'));
          tr.append(nameTd, ruleTd, makeContrastCell(resolve(p.lightFg, light), resolve(p.lightBg, light), p.kind), makeContrastCell(resolve(p.darkFg, dark), resolve(p.darkBg, dark), p.kind));
          tbody.appendChild(tr);
        });
      })();
    </script>
    <script>
      (() => {
        const storageKey = ${JSON.stringify(themeStorageKey)};
        const diagTokens = ${diagTokensJson};
        const diagExtra = ${diagExtraSelectorsJson};
        const group = document.getElementById('theme-toggle');
        const radios = Array.from(group.querySelectorAll('[role="radio"]'));
        const diagnostics = document.getElementById('font-diagnostics');
        const getSystemTheme = () => window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        const readStoredTheme = () => { try { const v = localStorage.getItem(storageKey); return v === 'light' || v === 'dark' ? v : null; } catch { return null; } };
        const writeStoredTheme = (t) => { try { localStorage.setItem(storageKey, t); } catch {} };
        const updateDiagnostics = (theme) => {
          const styles = getComputedStyle(document.documentElement);
          const bodyFont = getComputedStyle(document.body).fontFamily;
          const loadedFamilies = Array.from(document.fonts).filter((f) => f.status === 'loaded').map((f) => f.family + ' (' + f.weight + ')');
          const uniqueLoaded = Array.from(new Set(loadedFamilies));
          const tokenSummary = diagTokens.length
            ? ' (' + diagTokens.map((t) => '<code>' + t + '</code>: ' + (styles.getPropertyValue(t).trim() || 'missing')).join(', ') + ')'
            : '';
          const extraRows = diagExtra.map((entry) => {
            const el = document.querySelector(entry.selector);
            const val = el ? getComputedStyle(el).fontFamily : 'n/a';
            return '<div><strong>' + entry.label + ':</strong> <code>' + val + '</code></div>';
          }).join('');
          diagnostics.innerHTML =
            '<div><strong>Active theme:</strong> ' + theme + tokenSummary + '</div>' +
            '<div><strong>Body computed font-family:</strong> <code>' + bodyFont + '</code></div>' +
            extraRows +
            '<div><strong>Loaded @font-face entries:</strong> ' + (uniqueLoaded.length ? uniqueLoaded.join(', ') : 'none loaded') + '</div>';
        };
        const applyTheme = (theme, persist) => {
          const isDark = theme === 'dark';
          ${themeSetJs}
          document.documentElement.style.colorScheme = theme;
          radios.forEach((b) => {
            const active = b.dataset.theme === theme;
            b.setAttribute('aria-checked', String(active));
            b.tabIndex = active ? 0 : -1;
          });
          if (persist) writeStoredTheme(theme);
          updateDiagnostics(theme);
        };
        radios.forEach((b, i) => {
          b.addEventListener('click', () => applyTheme(b.dataset.theme, true));
          b.addEventListener('keydown', (e) => {
            if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
              e.preventDefault();
              const next = radios[(i + 1) % radios.length];
              next.focus();
              applyTheme(next.dataset.theme, true);
            }
          });
        });
        if (window.matchMedia) {
          window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
            if (!readStoredTheme()) applyTheme(getSystemTheme(), false);
          });
        }
        applyTheme(readStoredTheme() || getSystemTheme(), false);
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => updateDiagnostics(${themeIsDarkJs} ? 'dark' : 'light'));
        }
      })();
    </script>
    <script>
      (() => {
        const zooms = new Map();
        document.querySelectorAll('.specimen-icon-card').forEach((card) => {
          const stage = card.querySelector('.specimen-icon-stage');
          const name = card.querySelector('.specimen-icon-name');
          if (!stage || !name) return;
          const caption = stage.querySelector('.specimen-icon-size-caption');
          const originals = Array.from(stage.children).filter((el) => el !== caption);
          const zoom = document.createElement('div');
          zoom.className = 'specimen-icon-zoom';
          zoom.setAttribute('aria-hidden', 'true');
          const actual = document.createElement('div');
          actual.className = 'specimen-icon-actual';
          originals.forEach((el) => actual.appendChild(el));
          const items = originals.flatMap((el) => el.classList.contains('specimen-icon-stage-row') ? Array.from(el.children) : [el]);
          const seen = new Set();
          items.forEach((el) => {
            const key = el.tagName.toLowerCase() === 'svg' ? el.innerHTML : el.textContent.trim() || el.outerHTML;
            if (seen.has(key)) return;
            seen.add(key);
            const copy = el.cloneNode(true);
            copy.removeAttribute('id');
            if (copy.tagName.toLowerCase() !== 'svg') {
              if (copy.tagName === 'IMG') { copy.style.width = copy.style.height = '44px'; }
              else { copy.style.fontSize = '40px'; }
            }
            zoom.appendChild(copy);
          });
          stage.insertBefore(zoom, caption);
          stage.insertBefore(actual, caption);
          zooms.set(name.childNodes[0].textContent.trim(), zoom);
        });
        const groups = ${compareGroupsJson};
        const host = document.getElementById('icon-compare');
        if (host) {
          groups.forEach(([title, names]) => {
            const group = document.createElement('div');
            group.className = 'specimen-compare-group';
            group.innerHTML = '<h4>' + title + '</h4><div class="specimen-compare-items"></div>';
            names.forEach((iconName) => {
              const source = zooms.get(iconName);
              const item = document.createElement('div');
              item.className = 'specimen-compare-item';
              item.appendChild(source ? source.cloneNode(true) : document.createTextNode('not found'));
              const label = document.createElement('span');
              label.textContent = iconName;
              item.appendChild(label);
              group.lastElementChild.appendChild(item);
            });
            host.appendChild(group);
          });
        }
        const svgFor = (name) => {
          const card = Array.from(document.querySelectorAll('.specimen-icon-card')).find((c) => c.querySelector('.specimen-icon-name')?.childNodes[0].textContent.trim() === name);
          return Array.from(card ? card.querySelectorAll('.specimen-icon-actual svg') : []);
        };
        const target = svgFor(${proposalIconTargetJson})[0];
        const rows = ${proposalIconRowsJson};
        document.querySelectorAll('[data-icon-swap]').forEach((h) => {
          rows.forEach(([label, name]) => {
            const item = document.createElement('span');
            item.textContent = label;
            const icons = document.createElement('i');
            svgFor(name).forEach((original) => {
              const iconRow = rows.find((r) => r[0] === label && r[1] === name);
              let icon = original.cloneNode(true);
              if (h.dataset.iconSwap === 'proposed' && target) {
                icon = target.cloneNode(true);
                icon.setAttribute('width', original.getAttribute('width'));
                icon.setAttribute('height', original.getAttribute('height'));
                if (iconRow && iconRow.rotate) icon.style.transform = 'rotate(' + iconRow.rotate + 'deg)';
              }
              icons.appendChild(icon);
            });
            item.appendChild(icons);
            h.appendChild(item);
          });
        });
      })();
    </script>
    <script>
      (() => {
        const storageKey = ${JSON.stringify(decisionsStorageKey)};
        const cards = Array.from(document.querySelectorAll('.specimen-decision'));
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { saved = {}; }
        cards.forEach((card) => {
          card.querySelectorAll('input').forEach((input) => {
            if (saved[card.dataset.key] === input.value) input.checked = true;
            input.addEventListener('change', () => {
              saved[card.dataset.key] = input.value;
              try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch {}
            });
          });
        });
        const text = document.getElementById('decision-text');
        const status = document.getElementById('copy-status');
        const copyBtn = document.getElementById('copy-decisions');
        if (copyBtn && text && status) {
          copyBtn.addEventListener('click', async () => {
            text.value = [${JSON.stringify(copyHeader)}]
              .concat(cards.map((c) => '- ' + c.dataset.title + ': ' + c.querySelector('input:checked').value))
              .join('\\n');
            text.hidden = false;
            try {
              await navigator.clipboard.writeText(text.value);
              status.textContent = 'Copied.';
            } catch {
              text.select();
              status.textContent = 'Press Ctrl+C to copy the selected text.';
            }
          });
        }

        document.querySelectorAll('.specimen-icon-grid').forEach((grid) => {
          const fold = document.createElement('details');
          fold.className = 'specimen-fold';
          const summary = document.createElement('summary');
          summary.textContent = 'Show ' + grid.children.length + ' ' + (grid.children.length === 1 ? 'card' : 'cards');
          grid.replaceWith(fold);
          fold.append(summary, grid);
        });
        const openFor = (hash) => {
          const t = hash ? document.getElementById(hash.slice(1)) : null;
          t?.closest('.specimen-section')?.querySelectorAll('.specimen-fold').forEach((f) => { f.open = true; });
        };
        document.addEventListener('click', (event) => openFor(event.target.closest('a[href^="#"]')?.hash));
        openFor(location.hash);

        const table = document.getElementById('${esc(config.colours?.contrastTableId || 'contrast-table')}');
        const rows = Array.from(table.querySelectorAll('tbody tr'));
        rows.forEach((row) => row.classList.toggle('passes', !row.textContent.includes('FAIL')));
        const passing = rows.filter((row) => row.classList.contains('passes')).length;
        const failing = rows.length - passing;
        const summaryEl = document.getElementById('contrast-summary');
        if (summaryEl) {
          if (rows.length > 0 && failing === 0) {
            summaryEl.textContent = 'All ' + rows.length + ' contrast pair' + (rows.length === 1 ? '' : 's') + ' pass WCAG AA in light and dark themes.';
            summaryEl.hidden = false;
          } else {
            summaryEl.textContent = '';
            summaryEl.hidden = true;
          }
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'secondary compact specimen-pass-toggle';
        const render = () => {
          const folded = table.classList.contains('failures-only');
          if (table.parentElement) table.parentElement.hidden = folded && failing === 0;
          button.textContent = folded ? 'Show ' + passing + ' passing and info rows' : 'Show failures only';
          button.setAttribute('aria-expanded', String(!folded));
        };
        button.addEventListener('click', () => { table.classList.toggle('failures-only'); render(); });
        table.classList.add('failures-only');
        table.parentElement.after(button);
        render();

        const links = Array.from(document.querySelectorAll('.specimen-nav a'));
        const mark = () => {
          let current = null;
          links.forEach((link) => {
            const el = document.querySelector(link.hash);
            if (el && el.getBoundingClientRect().top <= 120) current = link;
          });
          links.forEach((link) => link.setAttribute('aria-current', String(link === current)));
        };
        addEventListener('scroll', mark, { passive: true });
        mark();
      })();
    </script>
  </body>
</html>
`;
}
