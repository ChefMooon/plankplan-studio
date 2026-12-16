import { performance } from 'node:perf_hooks';
import { isDeepStrictEqual } from 'node:util';
import { createServer } from 'vite';

const sizes = [100, 500, 1000, 2000];
const warmupRuns = 1;
const measuredRuns = 5;
const cutlistId = 'benchmark-cutlist';

function buildProject(rowCount) {
  const materialId = 'benchmark-wood';
  const definitionId = 'benchmark-board';
  const definition = {
    id: definitionId,
    name: 'Benchmark board',
    materialId,
    appearance: { color: '#a07040' },
    cutSpec: {
      kind: 'board',
      lengthUm: 1_000_000,
      widthUm: 100_000,
      thicknessUm: 20_000,
      grainAxis: 'length',
      confirmation: 'confirmed',
    },
    geometry: { vertices: [], edges: [], faces: [], extrusions: [] },
  };
  const instances = [];
  const parts = [];
  const partLinks = {};
  const rows = [];
  const pose = { positionUm: [0, 0, 0], rotation: [0, 0, 0, 1] };

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const lengthScale = 1_000_000 + rowIndex * 100;
    const instanceIds = [`benchmark-instance-${rowIndex}`];
    instances.push({
      id: instanceIds[0],
      definitionId,
      pose,
      scalePpm: [lengthScale, 1_000_000, 1_000_000],
      hidden: false,
      locked: false,
    });

    // Every twentieth projected row has two instances, exercising grouped sources.
    if (rowIndex % 20 === 0) {
      const secondId = `benchmark-instance-${rowIndex}-multi`;
      instanceIds.push(secondId);
      instances.push({
        id: secondId,
        definitionId,
        pose,
        scalePpm: [lengthScale, 1_000_000, 1_000_000],
        hidden: false,
        locked: false,
      });
    }

    const partId = `benchmark-part-${rowIndex}`;
    const lengthUm = Math.round(1_000_000 * lengthScale / 1_000_000);
    const fields = {
      name: 'Benchmark board',
      materialId,
      cutlistId,
      length: { um: lengthUm },
      crossSection: { width: { um: 100_000 }, thickness: { um: 20_000 } },
      quantity: instanceIds.length,
    };
    const sources = { definitionId, instanceIds: [...instanceIds] };
    parts.push({ id: partId, ...fields });
    partLinks[partId] = {
      state: 'active',
      cutlistId,
      current: sources,
      lastApplied: { sources, fields },
    };
    rows.push({ partId, instanceIds, fields, sources });
  }

  // A small, regular split/merge population ensures those matching paths are timed
  // without turning the fixture into a pathological all-to-all overlap.
  for (let rowIndex = 10; rowIndex + 1 < rowCount; rowIndex += 50) {
    const source = rows[rowIndex];
    const nextSource = rows[rowIndex + 1];
    partLinks[source.partId].current = {
      definitionId,
      instanceIds: [source.instanceIds[0], nextSource.instanceIds[0]],
    };
  }
  for (let rowIndex = 30; rowIndex < rowCount; rowIndex += 50) {
    const source = rows[rowIndex];
    const duplicateId = `benchmark-merge-${rowIndex}`;
    parts.push({ id: duplicateId, ...source.fields });
    partLinks[duplicateId] = {
      state: 'active',
      cutlistId,
      current: source.sources,
      lastApplied: { sources: source.sources, fields: source.fields },
    };
  }

  return {
    schemaVersion: 3,
    id: `projection-benchmark-${rowCount}`,
    name: 'Projection benchmark',
    unitSystem: 'metric',
    kerf: { um: 0 },
    trim: { um: 0 },
    minOffcutLinear: { um: 0 },
    minOffcutSheet: { shortSideUm: 0, longSideUm: 0 },
    currency: 'CAD',
    cutlists: [{ id: cutlistId, name: 'Benchmark' }],
    planningGroups: [],
    parts,
    materials: [{ id: materialId, name: 'Benchmark wood', type: 'linear', stocks: [] }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    design: {
      schemaVersion: 1,
      definitions: [definition],
      instances,
      looseObjects: [],
      partLinks,
    },
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function run(preview, project) {
  let reserved = 0;
  const start = performance.now();
  const result = preview(project, 1, 1, () => `reserved-${reserved++}`, cutlistId);
  const elapsedMs = performance.now() - start;
  return { elapsedMs, checksum: result.rows.length + result.changes.length + reserved };
}

const server = await createServer({ configFile: './vite.config.ts', logLevel: 'error' });
try {
  const [{ createProjectionPreview }, { referenceCreateProjectionPreview }] = await Promise.all([
    server.ssrLoadModule('/src/lib/planner/design/projection.ts'),
    server.ssrLoadModule('/src/lib/planner/design/projection.reference.ts'),
  ]);
  const results = [];
  let checksum = 0;

  for (const rowCount of sizes) {
    const project = buildProject(rowCount);
    const referencePreview = referenceCreateProjectionPreview(project, 1, 1, (() => { let reserved = 0; return () => `reserved-${reserved++}`; })(), cutlistId);
    const indexedPreview = createProjectionPreview(project, 1, 1, (() => { let reserved = 0; return () => `reserved-${reserved++}`; })(), cutlistId);
    if (!isDeepStrictEqual(indexedPreview, referencePreview)) {
      throw new Error(`Projection preview parity failed for ${rowCount} rows`);
    }
    // Warm both implementations in this process before collecting medians.
    for (let runIndex = 0; runIndex < warmupRuns; runIndex += 1) {
      checksum += run(referenceCreateProjectionPreview, project).checksum;
      checksum += run(createProjectionPreview, project).checksum;
    }

    const referenceTimes = [];
    const indexedTimes = [];
    for (let runIndex = 0; runIndex < measuredRuns; runIndex += 1) {
      // Alternate order to reduce systematic first/second-run bias.
      const referenceFirst = runIndex % 2 === 0;
      const first = run(referenceFirst ? referenceCreateProjectionPreview : createProjectionPreview, project);
      const second = run(referenceFirst ? createProjectionPreview : referenceCreateProjectionPreview, project);
      checksum += first.checksum + second.checksum;
      (referenceFirst ? referenceTimes : indexedTimes).push(first.elapsedMs);
      (referenceFirst ? indexedTimes : referenceTimes).push(second.elapsedMs);
    }
    results.push({
      rowCount,
      referenceMs: median(referenceTimes),
      indexedMs: median(indexedTimes),
    });
  }

  console.log(`Projection review benchmark: ${measuredRuns} measured runs, median; ${warmupRuns} warm-up per implementation/size`);
  console.log('Rows | Reference ms | Indexed ms | Speedup | Ref growth | Indexed growth');
  let previous;
  for (const result of results) {
    const speedup = result.referenceMs / result.indexedMs;
    const referenceGrowth = previous ? result.referenceMs / previous.referenceMs : undefined;
    const indexedGrowth = previous ? result.indexedMs / previous.indexedMs : undefined;
    console.log([
      String(result.rowCount).padStart(4),
      result.referenceMs.toFixed(2).padStart(12),
      result.indexedMs.toFixed(2).padStart(11),
      `${speedup.toFixed(2)}x`.padStart(8),
      (referenceGrowth ? `${referenceGrowth.toFixed(2)}x` : '—').padStart(11),
      (indexedGrowth ? `${indexedGrowth.toFixed(2)}x` : '—').padStart(14),
    ].join(' | '));
    previous = result;
  }
  console.log(`Result checksum: ${checksum}`);
} finally {
  await server.close();
}
