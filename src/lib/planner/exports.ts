import { formatCutCsv } from '@chefmooon/cutlist-core';
import type { BoardProblem, SheetProblem } from '@chefmooon/cutlist-core';
import { preparePlanningProject } from './part-stock';
import { toBoardPlan, toSheetPlan } from './core-adapter';
import type { Project, LinearPlan } from './model';
import type { SheetPlan } from './sheet';

const CSV_HEADER = [
  'Material', 'Stock', 'Stock count', 'Owned', 'Buy cost', 'Part', 'Length um', 'Width um', 'X um', 'Y um', 'Rotated', 'Cutlist',
];

function parseQuotedCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (quoted) {
      if (character === '"' && csv[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      cells.push(cell);
      cell = '';
    } else if (character === '\r' && csv[index + 1] === '\n') {
      cells.push(cell);
      rows.push(cells);
      cells = [];
      cell = '';
      index += 1;
    } else {
      cell += character;
    }
  }

  if (cell || cells.length) {
    cells.push(cell);
    rows.push(cells);
  }
  return rows;
}

function escapeCsvCell(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function dataRows(csv: string): string[][] {
  return parseQuotedCsv(csv).slice(1);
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

  return dataRows(formatCutCsv({
    kind: 'board',
    problem,
    plans: [toBoardPlan(plan, project.minOffcutLinear.um)],
    materialName: material?.name ?? '',
  })).map((row, index) => {
    const partId = plan.cuts[index]?.partId;
    if (genericStockIds.has(plan.stockId)) row[4] = 'Unspecified';
    row.push(cutlistNames.get(project.parts.find(part => part.id === partId)?.cutlistId ?? '') ?? '');
    return row;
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

  return dataRows(formatCutCsv({
    kind: 'sheet',
    problem,
    plans: [toSheetPlan(plan)],
    materialName: material?.name ?? '',
  })).map((row, index) => {
    const partId = plan.placements[index]?.partId;
    if (genericStockIds.has(plan.stockId)) row[4] = 'Unspecified';
    row.push(cutlistNames.get(project.parts.find(part => part.id === partId)?.cutlistId ?? '') ?? '');
    return row;
  });
}

export function exportCutCsv(project: Project, linearPlans: LinearPlan[], sheetPlans: SheetPlan[]): string {
  const prepared = preparePlanningProject(project);
  const cutlistNames = new Map(project.cutlists.map(cutlist => [cutlist.id, cutlist.name]));
  const rows = [CSV_HEADER];

  for (const plan of linearPlans) rows.push(...exportBoardRows(prepared.project, plan, prepared.genericStockIds, cutlistNames));
  for (const plan of sheetPlans) rows.push(...exportSheetRows(prepared.project, plan, prepared.genericStockIds, cutlistNames));

  return rows.map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
}
