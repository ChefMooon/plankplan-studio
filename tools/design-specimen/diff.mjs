/**
 * Produce a concise, readable line-by-line diff between two strings.
 */
export function diffLines(expected, actual, { context = 1, maxHunks = 20 } = {}) {
  if (expected === actual) return '';
  const expLines = expected.split('\n');
  const actLines = actual.split('\n');
  const maxLen = Math.max(expLines.length, actLines.length);

  const changed = [];
  for (let i = 0; i < maxLen; i += 1) {
    if (expLines[i] !== actLines[i]) changed.push(i);
  }
  if (changed.length === 0) return 'Content differs only by trailing characters.';

  const out = [];
  out.push(`Found ${changed.length} differing line${changed.length === 1 ? '' : 's'} (expected ${expLines.length} lines, actual ${actLines.length} lines):`);

  let hunks = 0;
  let i = 0;
  while (i < changed.length && hunks < maxHunks) {
    const startLine = Math.max(0, changed[i] - context);
    let endIdx = i;
    while (endIdx + 1 < changed.length && changed[endIdx + 1] <= changed[endIdx] + context * 2 + 1) {
      endIdx += 1;
    }
    const endLine = Math.min(maxLen - 1, changed[endIdx] + context);

    out.push(`@@ line ${startLine + 1} @@`);
    for (let ln = startLine; ln <= endLine; ln += 1) {
      const e = expLines[ln];
      const a = actLines[ln];
      if (e === a) {
        out.push(`  ${ln + 1}: ${e}`);
      } else {
        if (e !== undefined) out.push(`- ${ln + 1}: ${truncate(e)}`);
        if (a !== undefined) out.push(`+ ${ln + 1}: ${truncate(a)}`);
      }
    }
    hunks += 1;
    i = endIdx + 1;
  }

  if (i < changed.length) {
    out.push(`... (${changed.length - i} more differing line(s) omitted)`);
  }
  return out.join('\n');
}

function truncate(line, max = 180) {
  return line.length > max ? `${line.slice(0, max)}…` : line;
}
