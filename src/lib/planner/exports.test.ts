import { describe, expect, it } from 'vitest';
import { exportCutCsv } from './exports';
import type { LinearPlan, Project } from './model';
import type { SheetPlan } from './sheet';

const project: Project = { schemaVersion: 3, id: 'p', name: 'CSV', unitSystem: 'metric', kerf: { um: 3000 }, trim: { um: 0 }, minOffcutLinear: { um: 300000 }, minOffcutSheet: { shortSideUm: 150000, longSideUm: 300000 }, currency: 'CAD', cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '', parts: [{ id: 'a', name: 'Panel, "wide"', materialId: 'm', cutlistId: 'default-cutlist', length: { um: 600000 }, width: { um: 300000 }, quantity: 1 }], materials: [{ id: 'm', name: 'Sheet', type: 'sheet', stocks: [{ id: 's', name: 'Stock', length: { um: 1200000 }, widthUm: 600000, ownedQuantity: 0 }] }] };
const plan: SheetPlan = { stockId: 's', stockCount: 1, ownedUsed: 0, costCents: 0, usedAreaUm2: 180000000000, wasteAreaUm2: 540000000000, layout: 'strips', placements: [{ partId: 'a', rect: { x: 0, y: 0, width: 600000, height: 300000 }, rotated: false }], cutTree: { type: 'part', partId: 'a', rect: { x: 0, y: 0, width: 600000, height: 300000 }, rotated: false }, offcuts: [] };

describe('shop output exports', () => {
  it('exports a quoted CSV with material, orientation, and placement coordinates', () => {
    const csv = exportCutCsv(project, [], [plan]);
    expect(csv).toContain('"Material","Stock"');
    expect(csv).toContain('"Panel, ""wide"""');
    expect(csv).toContain('"600000","300000","0","0","no"');
    expect(csv).toContain('"no","Default"');
  });

  it('identifies the originating cutlist for each combined plan row', () => {
    const combined = { ...project, cutlists: [...project.cutlists, { id: 'upper', name: 'Upper' }], parts: [{ ...project.parts[0], cutlistId: 'upper' }] };
    const csv = exportCutCsv(combined, [], [plan]);
    expect(csv.split('\r\n')[1]).toContain('"no","Upper"');
  });

  it('preserves commas and quotes in material, stock, part, and cutlist names', () => {
    const namedProject = {
      ...project,
      cutlists: [{ id: 'default-cutlist', name: 'Cutlist, "A"' }],
      parts: [{ ...project.parts[0], name: 'Panel, "wide"' }],
      materials: [{ ...project.materials[0], name: 'Sheet, "birch"', stocks: [{ ...project.materials[0].stocks[0], name: 'Stock, "A"' }] }],
    };
    const csv = exportCutCsv(namedProject, [], [plan]);

    expect(csv.split('\r\n')[1]).toContain('"Sheet, ""birch""","Stock, ""A"""');
    expect(csv.split('\r\n')[1]).toContain('"Panel, ""wide"""');
    expect(csv.split('\r\n')[1]).toContain('"no","Cutlist, ""A"""');
  });

  it('keeps CRLF inside a quoted cell as part of the name', () => {
    const multilineProject = { ...project, parts: [{ ...project.parts[0], name: 'Panel\r\nwide' }] };
    const csv = exportCutCsv(multilineProject, [], [plan]);

    expect(csv).toContain('"Panel\r\nwide"');
    expect(csv).toContain('"no","Default"');
  });

  it('keeps rows for plans that reference an unknown stock', () => {
    const unknownSheetPlan = { ...plan, stockId: 'missing-sheet-stock' };
    const linearPlan: LinearPlan = {
      stockId: 'missing-linear-stock', stockCount: 1, ownedUsed: 0, costCents: 0, usedUm: 600000, wasteUm: 0,
      cuts: [{ partId: 'a', lengthUm: 600000 }],
    };

    const sheetCsv = exportCutCsv(project, [], [unknownSheetPlan]);
    const linearCsv = exportCutCsv(project, [linearPlan], []);

    expect(sheetCsv).toContain('"","","1","0","0","Panel, ""wide""","600000","300000","0","0","no","Default"');
    expect(linearCsv).toContain('"","","1","0","0","Panel, ""wide""","600000","","","","","Default"');
  });

  it('exports pinned linear parts when legacy parts share their stock', () => {
    const mixed = { ...project, parts: [
      { ...project.parts[0], id: 'legacy', name: 'Legacy' },
      { ...project.parts[0], id: 'pinned', name: 'Pinned', stockId: 's' },
    ] };
    const linear: LinearPlan = { stockId: 's', stockCount: 1, ownedUsed: 0, costCents: 0, usedUm: 600000, wasteUm: 0, cuts: [{ partId: 'pinned', lengthUm: 600000 }] };
    const csv = exportCutCsv(mixed, [linear], []);
    expect(csv).toContain('"Pinned"');
    expect(csv).not.toContain('"Legacy"');
  });

  it('exports pinned sheet parts when legacy parts share their stock', () => {
    const mixed = { ...project, parts: [
      { ...project.parts[0], id: 'legacy', name: 'Legacy' },
      { ...project.parts[0], id: 'pinned', name: 'Pinned', stockId: 's' },
    ] };
    const pinnedPlan = { ...plan, placements: [{ ...plan.placements[0], partId: 'pinned' }], cutTree: { ...plan.cutTree, partId: 'pinned' } };
    const csv = exportCutCsv(mixed, [], [pinnedPlan]);
    expect(csv).toContain('"Pinned"');
    expect(csv).not.toContain('"Legacy"');
  });
});
