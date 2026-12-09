import { optimizeSheets as coreOptimizeSheets, verifySheetPlan } from '@chefmooon/cutlist-core';
import type { Material, PlanWarning, Project } from './model';
import { fromSheetPlan, mapSheetWarning, toSheetPlan, toSheetProblem } from './core-adapter';

export type Rect = { x: number; y: number; width: number; height: number };
export type SheetCutTree = { type: 'part'; partId: string; rect: Rect; rotated: boolean } | { type: 'offcut'; rect: Rect } | { type: 'cut'; axis: 'x' | 'y'; at: number; kerfUm: number; before: SheetCutTree; after: SheetCutTree };
export type SheetPlan = { stockId: string; stockCount: number; ownedUsed: number; costCents: number; usedAreaUm2: number; wasteAreaUm2: number; layout: 'guillotine' | 'strips'; placements: { partId: string; rect: Rect; rotated: boolean }[]; cutTree: SheetCutTree; offcuts: Rect[] };
export type SheetResult = { plans: SheetPlan[]; warnings: PlanWarning[]; totalCostCents: number; valid: boolean };

export function validateSheetPlan(project: Project, material: Material, plans: SheetPlan[]): string[] {
  const { problem } = toSheetProblem(project, material);
  const verification = verifySheetPlan(problem, plans.map(toSheetPlan));
  return verification.errors.map(error => error.message);
}

/** Naive purchase baseline: buy one cheapest fitting sheet for each part, without nesting pieces. */
export function naiveSheetCostCents(project: Project, material: Material): number {
  return project.parts.filter(part => part.materialId === material.id).reduce((total, part) => {
    if (!part.width) return Number.POSITIVE_INFINITY;
    const partWidth = part.width.um;
    const fittingPrices = material.stocks.flatMap(stock => {
      const price = stock.price && stock.price.cents > 0 ? stock.price.cents : undefined;
      if (price === undefined || !stock.widthUm) return [];
      const usableWidth = stock.widthUm - 2 * project.trim.um; const usableLength = stock.length.um - 2 * project.trim.um;
      const fitsNormal = partWidth <= usableWidth && part.length.um <= usableLength;
      const fitsRotated = !part.grainLocked && part.length.um <= usableWidth && partWidth <= usableLength;
      return fitsNormal || fitsRotated ? [price] : [];
    });
    return fittingPrices.length ? total + Math.min(...fittingPrices) * part.quantity : Number.POSITIVE_INFINITY;
  }, 0);
}

export function optimizeSheets(project: Project, materials = project.materials): SheetResult {
  const plans: SheetPlan[] = [];
  const warnings: PlanWarning[] = [];
  let allValid = true;
  for (const material of materials.filter(item => item.type === 'sheet')) {
    const { problem, missingWidthParts } = toSheetProblem(project, material);
    if (missingWidthParts.length > 0) {
      if (missingWidthParts.some(part => part.quantity > 0)) warnings.push({ code: 'missing-width', message: `${material.name} has parts without a width.` });
      warnings.push(...missingWidthParts.map(part => ({ code: 'missing-width' as const, message: `${part.name} needs a width for sheet planning.`, partId: part.id })));
      if (missingWidthParts.some(part => part.quantity > 0)) continue;
    }
    if (problem.parts.every(part => part.quantity === 0)) continue;
    const result = coreOptimizeSheets(problem);
    plans.push(...result.plans.map(fromSheetPlan));
    warnings.push(...result.warnings.map(warning => mapSheetWarning(warning, material.name)));
    allValid &&= result.verification.valid;
  }
  return { plans, warnings, totalCostCents: plans.reduce((sum, plan) => sum + plan.costCents, 0), valid: allValid };
}
