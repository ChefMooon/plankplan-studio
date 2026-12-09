import type { LinearResult, Project } from './model';
import { preparePlanningProject } from './part-stock';
import { optimizeProject, verifyProjectPools } from '@chefmooon/cutlist-core';
import { fromBoardPlan, fromSheetPlan, mapBoardWarning, mapSheetWarning, toProjectProblem } from './core-adapter';
import type { SheetResult } from './sheet';

export function optimizeMixedProject(project: Project) {
  const prepared = preparePlanningProject(project);
  const planningProject = prepared.project;
  const linear: LinearResult = { plans: [], warnings: [], totalCostCents: 0, valid: true };
  const sheets: SheetResult = { plans: [], warnings: [], totalCostCents: 0, valid: true };
  const coreProblem = toProjectProblem(planningProject);
  // Core project optimization consumes shared pools in declaration order. Preserve the app's
  // established stock:-first material order for allocation, plans, and warnings.
  coreProblem.materials.sort((a, b) => Number(b.id.startsWith('stock:')) - Number(a.id.startsWith('stock:')));
  const coreResult = optimizeProject(coreProblem);
  const poolVerification = verifyProjectPools(coreProblem, coreResult);
  const invalidProjectResult = coreResult.materials.length === 0 && planningProject.parts.some(part => part.quantity > 0);
  for (const materialResult of coreResult.materials) {
    const material = planningProject.materials.find(item => item.id === materialResult.id);
    if (!material) continue;
    if (materialResult.kind === 'board') {
      linear.plans.push(...materialResult.result.plans.map(fromBoardPlan));
      linear.warnings.push(...materialResult.result.warnings.map(warning => mapBoardWarning(warning, material.name)));
      linear.valid &&= materialResult.result.verification.valid;
    } else {
      const partsById = new Map(planningProject.parts.filter(part => part.materialId === material.id).map(part => [part.id, part]));
      sheets.plans.push(...materialResult.result.plans.map(fromSheetPlan));
      const mappedWarnings = materialResult.result.warnings.map(warning => mapSheetWarning(warning, material.name, partsById.get(warning.partId ?? '')?.name));
      sheets.warnings.push(...mappedWarnings);
      const reportedMissingWidthIds = new Set(mappedWarnings.filter(warning => warning.code === 'missing-width').map(warning => warning.partId));
      for (const part of planningProject.parts.filter(part => part.materialId === material.id && part.quantity === 0 && (part.width?.um ?? 0) <= 0)) {
        if (reportedMissingWidthIds.has(part.id)) continue;
        sheets.warnings.push({ code: 'missing-width', message: `${part.name} needs a width for sheet planning.`, partId: part.id });
      }
      sheets.valid &&= materialResult.result.verification.valid;
    }
  }
  if (!poolVerification.valid) {
    linear.valid = false;
    linear.warnings.push(...poolVerification.errors.map(error => ({ code: error.code, message: error.message, ...(error.partId ? { partId: error.partId } : {}) })));
  }
  if (invalidProjectResult) {
    linear.valid = false;
    linear.warnings.push({ code: 'invalid-input', message: 'The project planner returned no material results for parts that need planning.' });
  }
  if (prepared.unresolved.length) {
    linear.valid = false;
    linear.warnings.push(...prepared.unresolved.map(part => ({ code: 'stock-needed', message: `${part.name} needs a compatible stock option for panel placement or its selected dimensions.`, partId: part.id })));
  }
  for (const plan of linear.plans) if (prepared.genericStockIds.has(plan.stockId)) plan.costCents = 0;
  for (const plan of sheets.plans) if (prepared.genericStockIds.has(plan.stockId)) plan.costCents = 0;
  linear.totalCostCents = linear.plans.reduce((total, plan) => total + plan.costCents, 0);
  sheets.totalCostCents = sheets.plans.reduce((total, plan) => total + plan.costCents, 0);
  const subtotalCents = linear.totalCostCents + sheets.totalCostCents;
  const taxCents = Math.round(subtotalCents * (project.taxRate ?? 0) / 100);
  return {
    planningProject,
    genericStockIds: prepared.genericStockIds,
    unresolved: prepared.unresolved,
    linear,
    sheets,
    subtotalCents,
    taxCents,
    totalCents: subtotalCents + taxCents,
    warnings: [...linear.warnings, ...sheets.warnings],
    valid: linear.valid && sheets.valid,
  };
}
