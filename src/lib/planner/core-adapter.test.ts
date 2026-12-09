import { describe, expect, it } from 'vitest';
import type { BoardPlan, PlanWarning as CorePlanWarning, VerificationError } from '@chefmooon/cutlist-core';
import type { Material, Part, Project } from './model';
import type { SheetCutTree, SheetPlan } from './sheet';
import {
  fromBoardPlan,
  fromSheetCutTree,
  fromSheetPlan,
  mapBoardVerificationError,
  mapBoardWarning,
  mapSheetWarning,
  toBoardPlan,
  toBoardProblem,
  toProjectProblem,
  toSheetCutTree,
  toSheetPlan,
  toSheetProblem,
} from './core-adapter';

const project = (parts: Part[], materials: Material[]): Project => ({
  schemaVersion: 3,
  id: 'project',
  name: 'Project',
  unitSystem: 'imperial',
  kerf: { um: 100 },
  trim: { um: 200 },
  minOffcutLinear: { um: 300 },
  minOffcutSheet: { shortSideUm: 400, longSideUm: 500 },
  sheetLayout: 'simplestCuts',
  currency: 'CAD',
  cutlists: [{ id: 'cutlist', name: 'Cutlist' }],
  planningGroups: [],
  parts,
  materials,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const part = (id: string, materialId: string, width?: number): Part => ({
  id,
  name: id,
  materialId,
  cutlistId: 'cutlist',
  length: { um: 1000 },
  ...(width !== undefined ? { width: { um: width } } : {}),
  quantity: 1,
});

const material = (id: string, type: Material['type'], stocks: Material['stocks'] = []): Material => ({ id, name: id, type, stocks });

describe('cutlist core adapter', () => {
  it('pools repeated real stock identities by kind, omits local limits, and leaves synthetic and distinct stock local', () => {
    const shared = { id: 'shared', name: 'Shared', length: { um: 2000 }, ownedQuantity: 2 };
    const limited = { ...shared, id: 'limited', quantityLimit: 4 };
    const p = project([], [
      material('first', 'linear', [shared, limited, { ...shared, id: 'generic:one' }, { ...shared, id: 'same-size-a' }]),
      material('second', 'linear', [shared, limited, { ...shared, id: 'generic:one' }, { ...shared, id: 'same-size-b' }]),
      material('sheet', 'sheet', [{ ...shared, id: 'shared', widthUm: 1000 }]),
    ]);
    const result = toProjectProblem(p);
    expect(result.stockPools).toEqual([
      { id: 'board:shared', kind: 'board', ownedQuantity: 2 },
      { id: 'board:limited', kind: 'board', ownedQuantity: 2, quantityLimit: 4 },
    ]);
    expect(result.materials[0].problem.stock[0]).toMatchObject({ id: 'shared', poolId: 'board:shared' });
    expect(result.materials[0].problem.stock[0]).not.toHaveProperty('ownedQuantity');
    expect(result.materials[0].problem.stock[0]).not.toHaveProperty('quantityLimit');
    expect(result.materials[0].problem.stock.find(stock => stock.id === 'generic:one')).toHaveProperty('ownedQuantity', 2);
    expect(result.materials[2].problem.stock[0]).toMatchObject({ id: 'shared', ownedQuantity: 2 });
    expect(result.materials[0].problem.stock.find(stock => stock.id === 'same-size-a')).toHaveProperty('ownedQuantity', 2);
  });

  it('maps board inputs, filters parts and unusable stock, and uses micrometers per inch', () => {
    const p = project(
      [part('board-part', 'board'), part('other-part', 'other')],
      [material('board', 'linear', [
        { id: 'usable', name: 'Usable', length: { um: 2000 }, ownedQuantity: 2, widthUm: 500, thicknessUm: 100, price: { cents: 100 } },
        { id: 'empty', name: 'Empty', length: { um: 0 }, ownedQuantity: 0 },
      ])],
    );
    expect(toBoardProblem(p, p.materials[0])).toEqual({
      parts: [{ id: 'board-part', name: 'board-part', length: 1000, quantity: 1 }],
      stock: [{ id: 'usable', name: 'Usable', length: 2000, width: 500, thickness: 100, price: 100, ownedQuantity: 2 }],
      kerf: 100,
      trim: 200,
      minOffcut: 300,
      unitsPerInch: 25400,
    });
  });

  it('round trips board plans and synthesizes only eligible offcuts', () => {
    const corePlan: BoardPlan = {
      stockId: 'stock', stockCount: 1, ownedUsed: 0, cost: 250, usedLength: 700, wasteLength: 300,
      offcuts: [300], cuts: [{ partId: 'part', length: 700 }],
    };
    const appPlan = fromBoardPlan(corePlan);
    expect(appPlan).toEqual({ stockId: 'stock', stockCount: 1, ownedUsed: 0, costCents: 250, usedUm: 700, wasteUm: 300, cuts: [{ partId: 'part', lengthUm: 700 }] });
    expect(toBoardPlan(appPlan, 300)).toEqual(corePlan);
    expect(toBoardPlan({ ...appPlan, wasteUm: 299 }, 300).offcuts).toEqual([]);
    expect(toBoardPlan({ ...appPlan, wasteUm: 0 }, 0).offcuts).toEqual([]);
  });

  it('passes widthless sheet parts through and maps sheet settings and eligible stock', () => {
    const p = project(
      [part('sheet-part', 'sheet', 600), part('widthless', 'sheet'), part('other', 'other', 100)],
      [material('sheet', 'sheet', [
        { id: 'usable', name: 'Usable', length: { um: 2000 }, widthUm: 1200, ownedQuantity: 1, price: { cents: 300 } },
        { id: 'no-width', name: 'No width', length: { um: 2000 }, ownedQuantity: 0 },
        { id: 'no-length', name: 'No length', length: { um: 0 }, widthUm: 1200, ownedQuantity: 0 },
      ])],
    );
    const result = toSheetProblem(p, p.materials[0]);
    expect(result.problem).toEqual({
      parts: [
        { id: 'sheet-part', name: 'sheet-part', length: 1000, width: 600, quantity: 1 },
        { id: 'widthless', name: 'widthless', length: 1000, width: 0, quantity: 1 },
      ],
      stock: [{ id: 'usable', name: 'Usable', length: 2000, width: 1200, price: 300, ownedQuantity: 1 }],
      kerf: 100,
      trim: 200,
      minOffcut: { shortSide: 400, longSide: 500 },
      layout: 'simplestCuts',
    });
    expect(result.missingWidthParts).toEqual([part('widthless', 'sheet')]);
  });

  it('recursively maps sheet cut tree kerf values in both directions', () => {
    const appTree: SheetCutTree = {
      type: 'cut', axis: 'x', at: 500, kerfUm: 10,
      before: { type: 'part', partId: 'part', rect: { x: 0, y: 0, width: 500, height: 600 }, rotated: false },
      after: {
        type: 'cut', axis: 'y', at: 300, kerfUm: 20,
        before: { type: 'offcut', rect: { x: 510, y: 0, width: 100, height: 300 } },
        after: { type: 'offcut', rect: { x: 510, y: 320, width: 100, height: 280 } },
      },
    };
    const coreTree = toSheetCutTree(appTree);
    expect(coreTree).toMatchObject({ type: 'cut', kerf: 10, after: { type: 'cut', kerf: 20 } });
    expect(fromSheetCutTree(coreTree)).toEqual(appTree);
  });

  it('maps sheet plan totals and cut trees while preserving placements and offcuts', () => {
    const appPlan: SheetPlan = {
      stockId: 'sheet', stockCount: 1, ownedUsed: 0, costCents: 400, usedAreaUm2: 1000, wasteAreaUm2: 200,
      layout: 'guillotine', placements: [], cutTree: { type: 'offcut', rect: { x: 0, y: 0, width: 10, height: 20 } }, offcuts: [],
    };
    expect(fromSheetPlan(toSheetPlan(appPlan))).toEqual(appPlan);
  });

  it('preserves warning fields while adapting missing-price wording and keeps verifier wording opaque', () => {
    const boardMissingPrice: CorePlanWarning = { code: 'missing-price', message: 'core message', partId: 'part' };
    const otherWarning: CorePlanWarning = { code: 'oversize', message: 'Too long', partId: 'part' };
    expect(mapBoardWarning(boardMissingPrice, 'Pine')).toEqual({ code: 'missing-price', message: 'Pine has stock without a positive manual price. Enter a price or provide enough owned quantity.', partId: 'part' });
    expect(mapSheetWarning(boardMissingPrice, 'Plywood')).toEqual({ code: 'missing-price', message: 'Plywood has sheet stock without a positive manual price or remaining owned quantity.', partId: 'part' });
    expect(mapBoardWarning(otherWarning, 'Pine')).toEqual(otherWarning);
    const undersize: VerificationError = { code: 'cross-section-undersize', message: 'Future wording for diagnostic A: stock for part', partId: 'part' };
    const unverified: VerificationError = { code: 'cross-section-unverified', message: 'Future wording for diagnostic B: stock for part', partId: 'part' };
    expect(mapBoardVerificationError(undersize)).toBe('Stock cross-section undersized: stock for part');
    expect(mapBoardVerificationError(unverified)).toBe('Stock cross-section unverified: stock for part');
    expect(mapSheetWarning({ code: 'missing-width', message: 'core wording', partId: 'part' }, 'Plywood', 'Shelf')).toEqual({
      code: 'missing-width',
      message: 'Shelf needs a width for sheet planning.',
      partId: 'part',
    });
  });
});
