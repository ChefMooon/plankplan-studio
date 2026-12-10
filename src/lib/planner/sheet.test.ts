import { describe, expect, it } from 'vitest';
import { umFromInches } from './model';
import { naiveSheetCostCents, optimizeSheets, validateSheetPlan } from './sheet';
import type { Project, Material } from './model';

const project: Project = { schemaVersion: 3, id: 'p', name: 'Sheet test', unitSystem: 'imperial', kerf: { um: umFromInches(.125) }, trim: { um: 0 }, minOffcutLinear: { um: umFromInches(12) }, minOffcutSheet: { shortSideUm: umFromInches(6), longSideUm: umFromInches(12) }, currency: 'CAD', cutlists: [{ id: 'default-cutlist', name: 'Default' }], planningGroups: [], createdAt: '', updatedAt: '', parts: [
  { id: 'a', name: 'Top', materialId: 'm', cutlistId: 'default-cutlist', length: { um: umFromInches(30) }, width: { um: umFromInches(18) }, quantity: 1 },
  { id: 'b', name: 'Side', materialId: 'm', cutlistId: 'default-cutlist', length: { um: umFromInches(20) }, width: { um: umFromInches(12) }, quantity: 2, grainLocked: true },
], materials: [] };
const material: Material = { id: 'm', name: 'Plywood', type: 'sheet', stocks: [{ id: 's', name: 'Half sheet', length: { um: umFromInches(48) }, widthUm: umFromInches(48), price: { cents: 2500 }, ownedQuantity: 0 }] };

describe('sheet guillotine optimizer', () => {
  it('packs repeated parts and returns a valid cut tree, costs and offcuts', () => {
    const result = optimizeSheets(project, [material]);
    expect(result.valid).toBe(true);
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].placements).toHaveLength(3);
    expect(result.totalCostCents).toBe(2500);
    expect(validateSheetPlan(project, material, result.plans)).toEqual([]);
    expect(result.plans[0].offcuts.length).toBeGreaterThan(0);
  });

  it('rejects overlap and grain locked rotation in independent validation', () => {
    const result = optimizeSheets(project, [material]);
    const plan = result.plans[0];
    const altered = { ...plan, placements: plan.placements.map(p => ({ ...p, rotated: p.partId === 'b' ? true : p.rotated, rect: p.partId === 'a' ? plan.placements[1].rect : p.rect })) };
    expect(validateSheetPlan(project, material, [altered]).length).toBeGreaterThan(0);
  });

  it('uses two-stage full-length strips in simplest mode and preserves grain locks', () => {
    const result = optimizeSheets({ ...project, sheetLayout: 'simplestCuts' }, [material]);
    expect(result.valid).toBe(true);
    expect(result.plans.every(plan => plan.layout === 'strips')).toBe(true);
    expect(result.plans.flatMap(plan => plan.placements).filter(p => p.partId === 'b').every(p => !p.rotated)).toBe(true);
    expect(validateSheetPlan({ ...project, sheetLayout: 'simplestCuts' }, material, result.plans)).toEqual([]);
  });

  it('allows rotation for an unlocked part when that is the only fitting orientation', () => {
    const projectWithTurn = { ...project, parts: [{ ...project.parts[0], length: { um: umFromInches(18) }, width: { um: umFromInches(30) } }] };
    const narrow = { ...material, stocks: [{ ...material.stocks[0], length: { um: umFromInches(40) }, widthUm: umFromInches(20) }] };
    const result = optimizeSheets(projectWithTurn, [narrow]);
    expect(result.valid).toBe(true);
    expect(result.plans[0].placements[0].rotated).toBe(true);
  });

  it('beats a deterministic one-sheet-per-part baseline when a larger sheet has lower cost per part', () => {
    const fourParts = { ...project, kerf: { um: 0 }, parts: Array.from({ length: 4 }, (_, i) => ({ id: `square-${i}`, name: `Square ${i + 1}`, materialId: 'm', cutlistId: 'default-cutlist', length: { um: umFromInches(10) }, width: { um: umFromInches(10) }, quantity: 1 })) };
    const choices: Material = { id: 'm', name: 'Sheet stock', type: 'sheet', stocks: [
      { id: 'small', name: 'Cheap small sheet', length: { um: umFromInches(10) }, widthUm: umFromInches(10), price: { cents: 500 }, ownedQuantity: 0 },
      { id: 'large', name: 'Larger sheet', length: { um: umFromInches(20) }, widthUm: umFromInches(20), price: { cents: 1500 }, ownedQuantity: 0 },
    ] };
    const baseline = naiveSheetCostCents(fourParts, choices);
    const result = optimizeSheets(fourParts, [choices]);
    expect(baseline).toBe(2000);
    expect(result.valid).toBe(true);
    expect(result.totalCostCents).toBeLessThanOrEqual(baseline);
    expect(result.totalCostCents).toBe(1500);
    expect(result.plans[0].stockId).toBe('large');
  });

  it('warns when a sheet part lacks width or cannot fit the available stock', () => {
    const result = optimizeSheets({ ...project, parts: [{ ...project.parts[0], width: undefined }, project.parts[1]] }, [material]);
    expect(result.warnings.some(w => w.code === 'missing-width')).toBe(true);
    expect(result.warnings.some(w => w.code === 'invalid-plan' && w.message.includes('Part quantity mismatch'))).toBe(false);
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].placements.some(placement => placement.partId === 'b')).toBe(true);
    expect(result.valid).toBe(false);
    const tiny = { ...material, stocks: [{ ...material.stocks[0], widthUm: umFromInches(8), length: { um: umFromInches(8) } }] };
    const oversizeOnly = optimizeSheets(project, [tiny]);
    expect(oversizeOnly.warnings.some(w => w.code === 'oversize')).toBe(true);
    expect(oversizeOnly.warnings.some(w => w.code === 'capacity')).toBe(false);
  });

  it('reports capacity only for fitting unplaced sheets and reports empty stock without oversize', () => {
    const repeatedPanel = { ...project, parts: [{ ...project.parts[0], quantity: 2 }] };
    const limited = { ...material, stocks: [{ ...material.stocks[0], length: { um: umFromInches(30) }, widthUm: umFromInches(18), quantityLimit: 1 }] };
    const capacity = optimizeSheets(repeatedPanel, [limited]);
    expect(capacity.plans).toHaveLength(1);
    expect(capacity.plans[0].placements.map(placement => placement.partId)).toEqual(['a']);
    expect(capacity.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'capacity' }),
      expect.objectContaining({ code: 'invalid-plan', partId: 'a' }),
    ]));
    expect(capacity.valid).toBe(false);

    const noStock = optimizeSheets(project, [{ ...material, stocks: [] }]);
    expect(noStock.plans).toEqual([]);
    expect(noStock.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'no-stock' }),
      expect.objectContaining({ code: 'invalid-plan' }),
    ]));
    expect(noStock.warnings.some(warning => warning.code === 'oversize')).toBe(false);
    expect(noStock.valid).toBe(false);
  });

  it('keeps a kerf-narrow guillotine edge valid under independent verification', () => {
    const narrowRemainder = { ...project, kerf: { um: 2 }, parts: [
      { ...project.parts[0], id: 'large', length: { um: 60 }, width: { um: 60 }, quantity: 1 },
      { ...project.parts[0], id: 'narrow-edge', length: { um: 37 }, width: { um: 59 }, quantity: 1, grainLocked: true },
    ] };
    const stock = { ...material, stocks: [{ ...material.stocks[0], length: { um: 100 }, widthUm: 100 }] };
    const result = optimizeSheets(narrowRemainder, [stock]);

    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].layout).toBe('guillotine');
    expect(result.valid).toBe(true);
    expect(validateSheetPlan(narrowRemainder, stock, result.plans)).toEqual([]);
    const offcutLeaves = (node: typeof result.plans[number]['cutTree']): { width: number; height: number }[] => {
      if (node.type === 'offcut') return [node.rect];
      if (node.type === 'part') return [];
      return [...offcutLeaves(node.before), ...offcutLeaves(node.after)];
    };
    expect(offcutLeaves(result.plans[0].cutTree).some(rect => rect.width === 0 || rect.height === 0)).toBe(true);
  });

  it('reports a zero-quantity part missing width and still plans other parts', () => {
    const withUnusedMissingWidth = { ...project, parts: [
      ...project.parts,
      { id: 'unused', name: 'Unused', materialId: 'm', cutlistId: 'default-cutlist', length: { um: umFromInches(10) }, width: undefined, quantity: 0 },
    ] };
    const result = optimizeSheets(withUnusedMissingWidth, [material]);
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: 'missing-width', partId: 'unused' }));
    expect(result.plans).toHaveLength(1);
    expect(result.plans[0].placements).toHaveLength(3);
    expect(result.valid).toBe(true);
  });

  it('propagates missing-length diagnostics and independent verifier errors', () => {
    const missingLength = { ...project, parts: [{ ...project.parts[0], length: { um: 0 } }] };
    const result = optimizeSheets(missingLength, [material]);
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: 'missing-length', partId: 'a' }));
    expect(result.valid).toBe(false);

    const validResult = optimizeSheets(project, [material]);
    const grainLockedPlacement = validResult.plans[0].placements.find(placement => placement.partId === 'b');
    expect(grainLockedPlacement).toBeDefined();
    const invalidPlan = {
      ...validResult.plans[0],
      placements: validResult.plans[0].placements.map(placement => placement.partId === 'b' ? { ...placement, rotated: true } : placement),
    };
    expect(validateSheetPlan(project, material, [invalidPlan]).some(error => /grain[- ]lock/i.test(error))).toBe(true);
  });
});
