import { optimizeBoards, verifyBoardPlan } from '@chefmooon/cutlist-core';
import type { LinearPlan, LinearResult, Material, Project, StockOption } from './model';
import { boardFootCents } from './model';
import { fromBoardPlan, mapBoardVerificationError, mapBoardWarning, toBoardPlan, toBoardProblem } from './core-adapter';

type Unit = { id: string; lengthUm: number; crossSection?: { widthUm: number; thicknessUm: number } };
const priceOf = (stock: StockOption): number | undefined => {
  if (!stock.price || stock.price.cents <= 0) return undefined;
  return stock.priceBasis === 'board-foot' ? boardFootCents(stock) : stock.price.cents;
};
const fits = (cuts: Unit[], stock: StockOption, kerf: number, trim: number) => trim + cuts.reduce((n, p) => n + p.lengthUm, 0) + Math.max(0, cuts.length - 1) * kerf <= stock.length.um && cuts.every(part => {
  if (!part.crossSection || stock.widthUm === undefined || stock.thicknessUm === undefined) return true;
  const { widthUm, thicknessUm } = part.crossSection;
  return (widthUm <= stock.widthUm && thicknessUm <= stock.thicknessUm) || (thicknessUm <= stock.widthUm && widthUm <= stock.thicknessUm);
});

/** Independent verifier backed by cutlist-core's board-plan verifier. */
export function validateLinearPlan(project: Project, materials: Material[], plans: LinearPlan[]): string[] {
  const linearMaterials = materials.filter(material => material.type === 'linear');
  const stockOwners = new Map(linearMaterials.flatMap(material => material.stocks.map(stock => [stock.id, material] as const)));
  const plansByMaterial = new Map(linearMaterials.map(material => [material.id, [] as LinearPlan[]]));
  const errors: string[] = [];

  for (const plan of plans) {
    const material = stockOwners.get(plan.stockId);
    if (!material) {
      errors.push('Unknown stock or invalid stock count');
      continue;
    }
    plansByMaterial.get(material.id)?.push(plan);
  }

  for (const material of linearMaterials) {
    const corePlans = (plansByMaterial.get(material.id) ?? []).map(plan => toBoardPlan(plan, project.minOffcutLinear.um));
    const verification = verifyBoardPlan(toBoardProblem(project, material), corePlans);
    errors.push(...verification.errors.map(mapBoardVerificationError));
  }
  return errors;
}

/**
 * Exact cost oracle for small, unlimited-stock benchmark fixtures (at most 16 pieces).
 * Owned inventory and purchase limits are intentionally excluded; use optimizeLinear for those cases.
 */
export function exactLinearCostCents(parts: Unit[], stocks: StockOption[], kerf: number, trim: number): number {
  if (parts.length > 16) throw new Error('Exact 1D benchmark is limited to 16 pieces');
  const n = parts.length;
  const memo = new Map<number, number>();
  const solve = (mask: number): number => {
    if (!mask) return 0;
    const cached = memo.get(mask); if (cached !== undefined) return cached;
    const first = 31 - Math.clz32(mask & -mask);
    let best = Number.POSITIVE_INFINITY;
    for (let subset = mask; subset; subset = (subset - 1) & mask) {
      if (!(subset & (1 << first))) continue;
      const cuts = Array.from({ length: n }, (_, i) => i).filter(i => subset & (1 << i)).map(i => parts[i]);
      for (const stock of stocks) { const price = priceOf(stock); if (price !== undefined && fits(cuts, stock, kerf, trim)) best = Math.min(best, price + solve(mask ^ subset)); }
    }
    memo.set(mask, best); return best;
  };
  return solve((1 << n) - 1);
}

/** Naive baseline: buy one cheapest fitting board per part, without combining cuts. */
export function naiveLinearCostCents(parts: Unit[], stocks: StockOption[], trim: number): number {
  return parts.reduce((sum, part) => {
    const fitting = stocks.filter(stock => part.lengthUm + trim <= stock.length.um).map(priceOf).filter((price): price is number => price !== undefined);
    return sum + (fitting.length ? Math.min(...fitting) : Number.POSITIVE_INFINITY);
  }, 0);
}

export function optimizeLinear(project: Project, materials: Material[]): LinearResult {
  const warnings: LinearResult['warnings'] = [];
  const plans: LinearPlan[] = [];
  let allValid = true;
  for (const material of materials) {
    if (material.type === 'sheet' || !project.parts.some(part => part.materialId === material.id && part.quantity > 0)) continue;
    const result = optimizeBoards(toBoardProblem(project, material));
    plans.push(...result.plans.map(fromBoardPlan));
    warnings.push(...result.warnings.map(warning => mapBoardWarning(warning, material.name)));
    allValid &&= result.verification.valid;
  }
  return { plans, warnings, totalCostCents: plans.reduce((sum, plan) => sum + plan.costCents, 0), valid: allValid };
}
