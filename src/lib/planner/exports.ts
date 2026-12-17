import { cutRows } from '@chefmooon/cutlist-core';
import type { BoardProblem, CutRow, SheetProblem } from '@chefmooon/cutlist-core';
import { preparePlanningProject } from './part-stock';
import { toBoardPlan, toSheetPlan } from './core-adapter';
import type { Project, LinearPlan } from './model';
import type { SheetPlan } from './sheet';

function csvHeader(currency: Project['currency']): string[] {
  return ['Material', 'Stock', 'Stock count', 'Owned', `Buy cost (${currency} cents)`, 'Part', 'Length um', 'Width um', 'X um', 'Y um', 'Rotated', 'Cutlist'];
}

function escapeCsvCell(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function exportBoardRows(
  project: Project,
  plan: LinearPlan,
  genericStockIds: Set<string>,
  cutlistNames: Map<string, string>,
): string[][] {
  const stockEntry = project.materials.flatMap(material => material.stocks.map(stock => ({ material, stock }))).find(entry => entry.stock.id === plan.stockId);
  const material = stockEntry?.material;
  const partIds = new Set(plan.cuts.map(cut => cut.partId));
  const problem: BoardProblem = {
    parts: project.parts.filter(part => partIds.has(part.id)).map(part => ({
      id: part.id, name: part.name, length: part.length.um, quantity: part.quantity,
      ...(part.crossSection ? { crossSection: { width: part.crossSection.width.um, thickness: part.crossSection.thickness.um } } : {}),
    })),
    stock: stockEntry ? [{ id: stockEntry.stock.id, name: stockEntry.stock.name, length: stockEntry.stock.length.um, ...(stockEntry.stock.widthUm !== undefined ? { width: stockEntry.stock.widthUm } : {}), ...(stockEntry.stock.thicknessUm !== undefined ? { thickness: stockEntry.stock.thicknessUm } : {}) }] : [{ id: plan.stockId, name: '', length: 0 }],
    kerf: project.kerf.um, trim: project.trim.um, minOffcut: project.minOffcutLinear.um,
  };

  return cutRows({ kind: 'board', problem, plans: [toBoardPlan(plan, project.minOffcutLinear.um)], materialName: material?.name ?? '' }).map((row, index) => {
    const partId = plan.cuts[index]?.partId;
    return rowToCsv(row, genericStockIds.has(plan.stockId), cutlistNames.get(project.parts.find(part => part.id === partId)?.cutlistId ?? '') ?? '');
  });
}

function exportSheetRows(
  project: Project,
  plan: SheetPlan,
  genericStockIds: Set<string>,
  cutlistNames: Map<string, string>,
): string[][] {
  const stockEntry = project.materials.flatMap(material => material.stocks.map(stock => ({ material, stock }))).find(entry => entry.stock.id === plan.stockId);
  const material = stockEntry?.material;
  const partIds = new Set(plan.placements.map(placement => placement.partId));
  const problem: SheetProblem = {
    parts: project.parts.filter(part => partIds.has(part.id) && (part.width?.um ?? 0) > 0).map(part => ({ id: part.id, name: part.name, length: part.length.um, width: part.width?.um ?? 0, quantity: part.quantity, ...(part.grainLocked !== undefined ? { grainLocked: part.grainLocked } : {}) })),
    stock: stockEntry ? [{ id: stockEntry.stock.id, name: stockEntry.stock.name, length: stockEntry.stock.length.um, width: stockEntry.stock.widthUm ?? 0 }] : [{ id: plan.stockId, name: '', length: 0, width: 0 }],
    kerf: project.kerf.um, trim: project.trim.um,
    minOffcut: { shortSide: project.minOffcutSheet.shortSideUm, longSide: project.minOffcutSheet.longSideUm },
    layout: project.sheetLayout,
  };

  return cutRows({ kind: 'sheet', problem, plans: [toSheetPlan(plan)], materialName: material?.name ?? '' }).map((row, index) => {
    const partId = plan.placements[index]?.partId;
    return rowToCsv(row, genericStockIds.has(plan.stockId), cutlistNames.get(project.parts.find(part => part.id === partId)?.cutlistId ?? '') ?? '');
  });
}

function rowToCsv(row: CutRow, genericStock: boolean, cutlist: string): string[] {
  return [row.material, row.stock, row.stockCount, row.owned, genericStock ? 'Unspecified' : row.buyCost,
    row.part, row.length, row.width, row.x, row.y, row.rotated === '' ? '' : row.rotated ? 'yes' : 'no', cutlist].map(String);
}

export function exportCutCsv(project: Project, linearPlans: LinearPlan[], sheetPlans: SheetPlan[]): string {
  const prepared = preparePlanningProject(project);
  const cutlistNames = new Map(project.cutlists.map(cutlist => [cutlist.id, cutlist.name]));
  const rows = [csvHeader(project.currency)];

  for (const plan of linearPlans) rows.push(...exportBoardRows(prepared.project, plan, prepared.genericStockIds, cutlistNames));
  for (const plan of sheetPlans) rows.push(...exportSheetRows(prepared.project, plan, prepared.genericStockIds, cutlistNames));

  return rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
}
