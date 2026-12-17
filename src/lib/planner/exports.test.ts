import { describe, expect, it } from 'vitest';
import { exportCutCsv } from './exports';
import type { LinearPlan, Project } from './model';
import type { SheetPlan } from './sheet';
import { createProject } from './storage';
import { optimizeMixedProject } from './combined';

const header = (currency: Project['currency']) => `"Material","Stock","Stock count","Owned","Buy cost (${currency} cents)","Part","Length um","Width um","X um","Y um","Rotated","Cutlist"`;

const project: Project = { schemaVersion: 3, id: 'p', name: 'CSV', unitSystem: 'metric', kerf: { um: 3000 }, trim: { um: 0 }, minOffcutLinear: { um: 300000 }, minOffcutSheet: { shortSideUm: 150000, longSideUm: 300000 }, currency: 'CAD', cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '', parts: [{ id: 'a', name: 'Panel, "wide"', materialId: 'm', cutlistId: 'default-cutlist', length: { um: 600000 }, width: { um: 300000 }, quantity: 1 }], materials: [{ id: 'm', name: 'Sheet', type: 'sheet', stocks: [{ id: 's', name: 'Stock', length: { um: 1200000 }, widthUm: 600000, ownedQuantity: 0 }] }] };
const plan: SheetPlan = { stockId: 's', stockCount: 1, ownedUsed: 0, costCents: 0, usedAreaUm2: 180000000000, wasteAreaUm2: 540000000000, layout: 'strips', placements: [{ partId: 'a', rect: { x: 0, y: 0, width: 600000, height: 300000 }, rotated: false }], cutTree: { type: 'part', partId: 'a', rect: { x: 0, y: 0, width: 600000, height: 300000 }, rotated: false }, offcuts: [] };

describe('shop output exports', () => {
  it('exports a quoted CSV with material, orientation, and placement coordinates', () => {
    const csv = exportCutCsv(project, [], [plan]);
    expect(csv).toBe(`${header(project.currency)}\r\n"Sheet","Stock","1","0","0","Panel, ""wide""","600000","300000","0","0","no","Default"`);
  });

  it('identifies the originating cutlist for each combined plan row', () => {
    const combined = { ...project, cutlists: [...project.cutlists, { id: 'upper', name: 'Upper' }], parts: [{ ...project.parts[0], cutlistId: 'upper' }] };
    const csv = exportCutCsv(combined, [], [plan]);
    expect(csv).toBe(`${header(combined.currency)}\r\n"Sheet","Stock","1","0","0","Panel, ""wide""","600000","300000","0","0","no","Upper"`);
  });

  it('preserves commas and quotes in material, stock, part, and cutlist names', () => {
    const namedProject = {
      ...project,
      cutlists: [{ id: 'default-cutlist', name: 'Cutlist, "A"' }],
      parts: [{ ...project.parts[0], name: 'Panel, "wide"' }],
      materials: [{ ...project.materials[0], name: 'Sheet, "birch"', stocks: [{ ...project.materials[0].stocks[0], name: 'Stock, "A"' }] }],
    };
    const csv = exportCutCsv(namedProject, [], [plan]);

    expect(csv).toBe(`${header(namedProject.currency)}\r\n"Sheet, ""birch""","Stock, ""A""","1","0","0","Panel, ""wide""","600000","300000","0","0","no","Cutlist, ""A"""`);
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
    expect(sheetCsv).toBe(`${header(project.currency)}\r\n"","","1","0","0","Panel, ""wide""","600000","300000","0","0","no","Default"`);
    expect(linearCsv).toBe(`${header(project.currency)}\r\n"","","1","0","0","Panel, ""wide""","600000","","","","","Default"`);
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

  it('emits only the quoted header for an empty project and never appends a record terminator', () => {
    const csv = exportCutCsv({ ...project, parts: [] }, [], []);
    expect(csv).toBe(header(project.currency));
    expect(csv.endsWith('\r\n')).toBe(false);
  });

  it('preserves rotated sheet rows and exact CSV escaping for CRLF names', () => {
    const multilineProject = { ...project, parts: [{ ...project.parts[0], name: 'Panel, "wide"\r\nsecond line' }] };
    const rotatedPlan = { ...plan, placements: [{ ...plan.placements[0], rotated: true, rect: { ...plan.placements[0].rect, width: 300000, height: 600000 } }], cutTree: { type: 'part' as const, partId: 'a', rotated: true, rect: { ...plan.placements[0].rect, width: 300000, height: 600000 } } };
    const csv = exportCutCsv(multilineProject, [], [rotatedPlan]);
    expect(csv).toBe(`${header(multilineProject.currency)}\r\n"Sheet","Stock","1","0","0","Panel, ""wide""\r\nsecond line","600000","300000","0","0","yes","Default"`);
  });

  it('orders multiple materials as linear rows then sheet rows and marks generic pricing unspecified', () => {
    const generic = createProject();
    generic.parts = [
      { id: 'generic-board', name: 'Generic board', kind: 'linear', materialId: '', cutlistId: generic.cutlists[0].id, length: { um: 600000 }, quantity: 1 },
      { id: 'sheet-part', name: 'Assigned panel', materialId: 'sheet-material', cutlistId: generic.cutlists[0].id, length: { um: 600000 }, width: { um: 300000 }, quantity: 1 },
    ];
    generic.materials = [{ id: 'sheet-material', name: 'Plywood', type: 'sheet', stocks: [{ id: 'sheet-stock', name: 'Panel stock', length: { um: 1200000 }, widthUm: 600000, price: { cents: 2500 }, ownedQuantity: 0 }] }];
    const result = optimizeMixedProject(generic);
    const csv = exportCutCsv(generic, result.linear.plans, result.sheets.plans);
    expect(csv).toBe(`${header(generic.currency)}\r\n"Generic linear · unspecified size","Generic linear · unspecified size · 96″ · price unspecified","1","0","Unspecified","Generic board","600000","","","","","Default"\r\n"Plywood","Panel stock","1","0","2500","Assigned panel","600000","300000","0","0","no","Default"`);
  });

  it('exports the placed rows from a partial board result without implying unplanned parts were cut', () => {
    const boards = createProject();
    boards.materials = [{ id: 'pine', name: 'Pine', type: 'linear', stocks: [{ id: 'board', name: '8 ft board', length: { um: 96 * 25_400 }, price: { cents: 1_000 }, ownedQuantity: 0 }] }];
    boards.parts = [
      { id: 'fits', name: 'Fitting rail', kind: 'linear', materialId: 'pine', stockId: 'board', cutlistId: boards.cutlists[0].id, length: { um: 24 * 25_400 }, quantity: 1 },
      { id: 'oversize', name: 'Oversize rail', kind: 'linear', materialId: 'pine', stockId: 'board', cutlistId: boards.cutlists[0].id, length: { um: 100 * 25_400 }, quantity: 1 },
    ];
    const result = optimizeMixedProject(boards);
    const csv = exportCutCsv(boards, result.linear.plans, result.sheets.plans);

    expect(result.linear.valid).toBe(false);
    expect(csv).toContain('"Fitting rail"');
    expect(csv).not.toContain('"Oversize rail"');
  });

  it('uses each project currency for the fifth heading without changing cells across successive calls', () => {
    const expectedCells = `"Sheet","Stock","1","0","0","Panel, ""wide""","600000","300000","0","0","no","Default"`;
    for (const currency of ['CAD', 'USD', 'EUR', 'GBP', 'CAD'] as const) {
      const csv = exportCutCsv({ ...project, currency }, [], [plan]);
      expect(csv).toBe(`${header(currency)}\r\n${expectedCells}`);
    }
    expect(exportCutCsv({ ...project, currency: 'EUR' }, [], [])).toBe(header('EUR'));
  });
});
