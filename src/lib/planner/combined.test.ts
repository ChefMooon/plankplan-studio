import { describe, expect, it } from 'vitest';
import { optimizeMixedProject } from './combined';
import { umFromInches } from './model';
import type { Project } from './model';
import { createProject } from './storage';
import { exportProject, importProject } from './model';

const inch = (value: number) => ({ um: umFromInches(value) });

function sharedStockProject(ownedQuantity: number, quantityLimit?: number): Project {
  const shared = { id: 'shared-board', name: 'Shared board', length: inch(96), price: { cents: 1200 }, ownedQuantity, ...(quantityLimit === undefined ? {} : { quantityLimit }) };
  return {
    schemaVersion: 3, id: 'shared-stock', name: 'Shared stock', unitSystem: 'imperial', kerf: { um: 0 }, trim: { um: 0 }, minOffcutLinear: { um: 0 }, minOffcutSheet: { shortSideUm: 0, longSideUm: 0 }, currency: 'CAD', cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '',
    // The legacy group deliberately comes first so the pinned group must win by reservation priority.
    parts: [
      { id: 'legacy-part', name: 'Legacy rail', materialId: 'legacy-material', cutlistId: 'default-cutlist', length: inch(70), quantity: 1 },
      { id: 'pinned-part', name: 'Pinned rail', kind: 'linear', materialId: 'pinned-material', stockId: 'shared-board', cutlistId: 'default-cutlist', length: inch(70), quantity: 1 },
    ],
    materials: [
      { id: 'legacy-material', name: 'Legacy pine', type: 'linear', stocks: [{ ...shared }] },
      { id: 'pinned-material', name: 'Pinned pine', type: 'linear', stocks: [{ ...shared }] },
    ],
  };
}

function reserveSequentially(stock: { ownedQuantity: number; quantityLimit?: number }, groups: { stockCount: number; ownedUsed: number }[]) {
  let ownedRemaining = stock.ownedQuantity;
  let purchasesRemaining = stock.quantityLimit;
  for (const group of groups) {
    const expectedOwned = Math.min(ownedRemaining, group.stockCount);
    const purchased = group.stockCount - expectedOwned;
    expect(group.ownedUsed).toBe(expectedOwned);
    expect(purchasesRemaining === undefined || purchased <= purchasesRemaining).toBe(true);
    ownedRemaining -= expectedOwned;
    if (purchasesRemaining !== undefined) purchasesRemaining -= purchased;
  }
  return { ownedRemaining, purchasesRemaining };
}

function summarizePlans(plans: { stockCount: number; ownedUsed: number; costCents: number }[]) {
  return plans.reduce((summary, plan) => ({ stockCount: summary.stockCount + plan.stockCount, ownedUsed: summary.ownedUsed + plan.ownedUsed, costCents: summary.costCents + plan.costCents }), { stockCount: 0, ownedUsed: 0, costCents: 0 });
}

function sharedSheetProject(): Project {
  const stock = { id: 'shared-sheet', name: 'Shared sheet', length: inch(96), widthUm: umFromInches(48), price: { cents: 2400 }, ownedQuantity: 1, quantityLimit: 0 };
  return {
    schemaVersion: 3, id: 'shared-sheet', name: 'Shared sheet', unitSystem: 'imperial', kerf: { um: 0 }, trim: { um: 0 }, minOffcutLinear: { um: 0 }, minOffcutSheet: { shortSideUm: 0, longSideUm: 0 }, currency: 'CAD', cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '',
    parts: [
      { id: 'legacy-panel', name: 'Legacy panel', materialId: 'legacy-sheet', cutlistId: 'default-cutlist', length: inch(24), width: inch(18), quantity: 1 },
      { id: 'pinned-panel', name: 'Pinned panel', kind: 'sheet', materialId: 'pinned-sheet', stockId: 'shared-sheet', cutlistId: 'default-cutlist', length: inch(24), width: inch(18), quantity: 1 },
    ],
    materials: [
      { id: 'legacy-sheet', name: 'Legacy plywood', type: 'sheet', stocks: [{ ...stock }] },
      { id: 'pinned-sheet', name: 'Pinned plywood', type: 'sheet', stocks: [{ ...stock }] },
    ],
  };
}

describe('mixed-material plan aggregation', () => {
  it('round trips unassigned panels and plans them on generic sheets without thickness or cost', () => {
    const project = createProject();
    project.parts.push({ kind: 'sheet', id: 'unassigned', name: 'Top', materialId: '', cutlistId: project.cutlists[0].id, length: { um: 600000 }, width: { um: 300000 }, quantity: 1 });
    expect(importProject(exportProject(project))).toEqual(project);
    const result = optimizeMixedProject(project);
    expect(result.valid).toBe(true);
    expect(result.unresolved).toEqual([]);
    expect(result.linear.plans).toEqual([]);
    expect(result.sheets.plans).toHaveLength(1);
    expect(result.sheets.plans[0].placements[0].partId).toBe('unassigned');
    expect(result.sheets.plans[0].costCents).toBe(0);
    expect(result.totalCents).toBe(0);
    expect(result.planningProject.materials[0].stocks[0]).toMatchObject({ widthUm: umFromInches(48), length: { um: umFromInches(96) } });
    expect(result.planningProject.materials[0].stocks[0].thicknessUm).toBeUndefined();
    expect(project.materials).toEqual([]);
  });
  it('combines independent linear and sheet totals with display-only tax', () => {
    const project: Project = { schemaVersion: 3, id: 'mix', name: 'Mixed', unitSystem: 'imperial', kerf: { um: 0 }, trim: { um: 0 }, minOffcutLinear: { um: 0 }, minOffcutSheet: { shortSideUm: 0, longSideUm: 0 }, currency: 'CAD', taxRate: 10, cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '', parts: [
      { id: 'board-part', name: 'Leg', materialId: 'board', cutlistId: 'default-cutlist', length: { um: umFromInches(24) }, quantity: 1 },
      { id: 'sheet-part', name: 'Top', materialId: 'sheet', cutlistId: 'default-cutlist', length: { um: umFromInches(24) }, width: { um: umFromInches(18) }, quantity: 1 },
    ], materials: [
      { id: 'board', name: 'Pine', type: 'linear', stocks: [{ id: 'b-stock', name: 'Board', length: { um: umFromInches(96) }, price: { cents: 1000 }, ownedQuantity: 0 }] },
      { id: 'sheet', name: 'Plywood', type: 'sheet', stocks: [{ id: 's-stock', name: 'Sheet', length: { um: umFromInches(48) }, widthUm: umFromInches(48), price: { cents: 2000 }, ownedQuantity: 0 }] },
    ] };
    const mixed = optimizeMixedProject(project);
    expect(mixed.valid).toBe(true);
    expect(mixed.subtotalCents).toBe(3000);
    expect(mixed.taxCents).toBe(300);
    expect(mixed.totalCents).toBe(3300);
  });

  it('reserves owned stock for a pinned group even when the legacy group comes first and purchases are forbidden', () => {
    const project = sharedStockProject(1, 0);
    const result = optimizeMixedProject(project);
    const pinnedPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'pinned-part'));
    const legacyPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'legacy-part'));

    expect(result.valid).toBe(false);
    expect(pinnedPlans).toHaveLength(1);
    expect(summarizePlans(pinnedPlans)).toEqual({ stockCount: 1, ownedUsed: 1, costCents: 0 });
    expect(legacyPlans).toHaveLength(0);
    expect(result.linear.totalCostCents).toBe(0);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'capacity' }),
      expect.objectContaining({ code: 'invalid-plan', partId: 'legacy-part' }),
    ]));
    expect(result.unresolved).toEqual([]);
    expect(reserveSequentially(project.materials[0].stocks[0], [summarizePlans(pinnedPlans)])).toEqual({ ownedRemaining: 0, purchasesRemaining: 0 });
  });

  it('reserves the last finite purchase for the pinned group when the legacy group comes first', () => {
    const project = sharedStockProject(0, 1);
    const result = optimizeMixedProject(project);
    const pinnedPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'pinned-part'));
    const legacyPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'legacy-part'));

    expect(result.valid).toBe(false);
    expect(summarizePlans(pinnedPlans)).toEqual({ stockCount: 1, ownedUsed: 0, costCents: 1200 });
    expect(legacyPlans).toHaveLength(0);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'capacity' }),
      expect.objectContaining({ code: 'invalid-plan', partId: 'legacy-part' }),
    ]));
    expect(reserveSequentially(project.materials[0].stocks[0], [summarizePlans(pinnedPlans)])).toEqual({ ownedRemaining: 0, purchasesRemaining: 0 });
  });

  it('accounts for owned boards and separately limited purchases across materials', () => {
    const project = sharedStockProject(1, 2);
    project.parts[0].quantity = 1;
    project.parts[1].quantity = 2;
    const result = optimizeMixedProject(project);
    const pinnedPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'pinned-part'));
    const legacyPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'legacy-part'));

    expect(result.valid).toBe(true);
    const pinned = summarizePlans(pinnedPlans);
    const legacy = summarizePlans(legacyPlans);
    expect(pinned).toEqual({ stockCount: 2, ownedUsed: 1, costCents: 1200 });
    expect(legacy).toEqual({ stockCount: 1, ownedUsed: 0, costCents: 1200 });
    expect(result.linear.plans.flatMap(plan => plan.cuts.map(cut => cut.partId))).toEqual(['pinned-part', 'pinned-part', 'legacy-part']);
    expect(result.linear.totalCostCents).toBe(2400);
    expect(result.warnings).toEqual([]);
    expect(result.unresolved).toEqual([]);
    expect(reserveSequentially(project.materials[0].stocks[0], [pinned, legacy])).toEqual({ ownedRemaining: 0, purchasesRemaining: 0 });
  });

  it('allows unlimited purchases when the shared stock has no quantity limit', () => {
    const project = sharedStockProject(1);
    project.parts[0].quantity = 2;
    project.parts[1].quantity = 2;
    const result = optimizeMixedProject(project);
    expect(result.valid).toBe(true);
    expect(summarizePlans(result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'pinned-part')))).toEqual({ stockCount: 2, ownedUsed: 1, costCents: 1200 });
    expect(summarizePlans(result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'legacy-part')))).toEqual({ stockCount: 2, ownedUsed: 0, costCents: 2400 });
    expect(result.linear.totalCostCents).toBe(3600);
    expect(result.warnings).toEqual([]);
    expect(result.unresolved).toEqual([]);
  });

  it('expands committed part quantities and respects zero purchase capacity after owned stock', () => {
    const project = sharedStockProject(1, 0);
    project.parts[1].quantity = 2;
    const result = optimizeMixedProject(project);
    const pinnedPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'pinned-part'));

    expect(result.valid).toBe(false);
    expect(summarizePlans(pinnedPlans)).toEqual({ stockCount: 1, ownedUsed: 1, costCents: 0 });
    expect(result.linear.plans.flatMap(plan => plan.cuts.filter(cut => cut.partId === 'pinned-part'))).toHaveLength(1);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'capacity' }),
      expect.objectContaining({ code: 'invalid-plan', partId: 'pinned-part' }),
    ]));
    expect(result.unresolved).toEqual([]);
  });

  it.each([
    { label: 'absent', limit: undefined, valid: true, pinned: { stockCount: 2, ownedUsed: 1, costCents: 1200 }, legacyCount: 1 },
    { label: 'finite', limit: 1, valid: false, pinned: { stockCount: 2, ownedUsed: 1, costCents: 1200 }, legacyCount: 0 },
    { label: 'zero', limit: 0, valid: false, pinned: { stockCount: 1, ownedUsed: 1, costCents: 0 }, legacyCount: 0 },
  ])('plans mixed legacy and fresh quantities with $label purchase capacity', ({ limit, valid, pinned, legacyCount }) => {
    const project = sharedStockProject(1, limit);
    project.parts[0].quantity = 1;
    project.parts[1].quantity = 2;
    const result = optimizeMixedProject(project);
    const pinnedPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'pinned-part'));
    const legacyPlans = result.linear.plans.filter(plan => plan.cuts.some(cut => cut.partId === 'legacy-part'));

    expect(result.valid).toBe(valid);
    expect(summarizePlans(pinnedPlans)).toEqual(pinned);
    expect(summarizePlans(legacyPlans).stockCount).toBe(legacyCount);
    expect(result.linear.plans.flatMap(plan => plan.cuts.filter(cut => cut.partId === 'pinned-part'))).toHaveLength(pinned.stockCount);
    expect(result.warnings.some(warning => warning.code === 'capacity')).toBe(!valid);
  });

  it('keeps invalid project pool input invalid when the core returns no material results', () => {
    const project = sharedStockProject(1);
    project.materials[0].stocks.push({ ...project.materials[0].stocks[0] });
    const result = optimizeMixedProject(project);
    expect(result.valid).toBe(false);
    expect(result.linear.plans).toEqual([]);
    expect(result.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'invalid-input' })]));
  });

  it('keeps the zero-quantity missing-width sheet warning exactly once', () => {
    const project: Project = {
      schemaVersion: 3, id: 'zero-width', name: 'Zero width', unitSystem: 'imperial', kerf: { um: 0 }, trim: { um: 0 }, minOffcutLinear: { um: 0 }, minOffcutSheet: { shortSideUm: 0, longSideUm: 0 }, currency: 'CAD', cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '',
      parts: [{ id: 'widthless-zero', name: 'Widthless zero', materialId: 'sheet', cutlistId: 'default-cutlist', length: inch(24), quantity: 0 }],
      materials: [{ id: 'sheet', name: 'Plywood', type: 'sheet', stocks: [] }],
    };
    const result = optimizeMixedProject(project);
    expect(result.sheets.warnings.filter(warning => warning.code === 'missing-width')).toEqual([
      { code: 'missing-width', message: 'Widthless zero needs a width for sheet planning.', partId: 'widthless-zero' },
    ]);
  });

  it('preserves stock-first warning order across materials', () => {
    const project = sharedSheetProject();
    project.parts.forEach(part => { part.quantity = 0; part.width = undefined; });
    const result = optimizeMixedProject(project);
    expect(result.sheets.warnings.filter(warning => warning.code === 'missing-width').map(warning => warning.partId)).toEqual([
      'pinned-panel',
      'legacy-panel',
    ]);
  });

  it('reserves owned sheet stock for a pinned group before a legacy group across materials', () => {
    const project = sharedSheetProject();
    const result = optimizeMixedProject(project);
    const pinnedPlans = result.sheets.plans.filter(plan => plan.placements.some(placement => placement.partId === 'pinned-panel'));
    const legacyPlans = result.sheets.plans.filter(plan => plan.placements.some(placement => placement.partId === 'legacy-panel'));

    expect(result.valid).toBe(false);
    expect(pinnedPlans).toHaveLength(1);
    expect(summarizePlans(pinnedPlans)).toEqual({ stockCount: 1, ownedUsed: 1, costCents: 0 });
    expect(legacyPlans).toHaveLength(0);
    expect(result.sheets.totalCostCents).toBe(0);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'capacity' }),
      expect.objectContaining({ code: 'invalid-plan', partId: 'legacy-panel' }),
    ]));
    expect(result.unresolved).toEqual([]);
    expect(reserveSequentially(project.materials[0].stocks[0], [summarizePlans(pinnedPlans)])).toEqual({ ownedRemaining: 0, purchasesRemaining: 0 });
  });
});
