import { UM_PER_INCH } from '@chefmooon/cutlist-core';
import type {
  BoardPlan as CoreBoardPlan,
  BoardProblem,
  PlanWarning as CorePlanWarning,
  SheetCutTree as CoreSheetCutTree,
  SheetPlan as CoreSheetPlan,
  SheetProblem,
  VerificationError,
} from '@chefmooon/cutlist-core';
import type { LinearPlan, Material, Part, PlanWarning, Project } from './model';
import type { SheetCutTree, SheetPlan } from './sheet';

export function toBoardProblem(project: Project, material: Material): BoardProblem {
  return {
    parts: project.parts
      .filter(part => part.materialId === material.id)
      .map(part => ({
        id: part.id,
        name: part.name,
        length: part.length.um,
        quantity: part.quantity,
        ...(part.crossSection
          ? { crossSection: { width: part.crossSection.width.um, thickness: part.crossSection.thickness.um } }
          : {}),
      })),
    stock: material.stocks
      .filter(stock => stock.length.um > 0)
      .map(stock => ({
        id: stock.id,
        name: stock.name,
        length: stock.length.um,
        ...(stock.widthUm !== undefined ? { width: stock.widthUm } : {}),
        ...(stock.thicknessUm !== undefined ? { thickness: stock.thicknessUm } : {}),
        ...(stock.price ? { price: stock.price.cents } : {}),
        ...(stock.priceBasis ? { priceBasis: stock.priceBasis } : {}),
        ownedQuantity: stock.ownedQuantity,
        ...(stock.quantityLimit !== undefined ? { quantityLimit: stock.quantityLimit } : {}),
      })),
    kerf: project.kerf.um,
    trim: project.trim.um,
    minOffcut: project.minOffcutLinear.um,
    unitsPerInch: UM_PER_INCH,
  };
}

export function fromBoardPlan(plan: CoreBoardPlan): LinearPlan {
  return {
    stockId: plan.stockId,
    stockCount: plan.stockCount,
    ownedUsed: plan.ownedUsed,
    costCents: plan.cost,
    usedUm: plan.usedLength,
    wasteUm: plan.wasteLength,
    cuts: plan.cuts.map(cut => ({ partId: cut.partId, lengthUm: cut.length })),
  };
}

export function toBoardPlan(plan: LinearPlan, minOffcutUm: number): CoreBoardPlan {
  return {
    stockId: plan.stockId,
    stockCount: plan.stockCount,
    ownedUsed: plan.ownedUsed,
    cost: plan.costCents,
    usedLength: plan.usedUm,
    wasteLength: plan.wasteUm,
    offcuts: plan.wasteUm > 0 && plan.wasteUm >= minOffcutUm ? [plan.wasteUm] : [],
    cuts: plan.cuts.map(cut => ({ partId: cut.partId, length: cut.lengthUm })),
  };
}

export function toSheetProblem(project: Project, material: Material): { problem: SheetProblem; missingWidthParts: Part[] } {
  const materialParts = project.parts.filter(part => part.materialId === material.id);
  const validParts = materialParts.filter(part => (part.width?.um ?? 0) > 0);
  const missingWidthParts = materialParts.filter(part => (part.width?.um ?? 0) <= 0);
  return {
    problem: {
      parts: validParts.map(part => ({
        id: part.id,
        name: part.name,
        length: part.length.um,
        width: part.width?.um ?? 0,
        quantity: part.quantity,
        ...(part.grainLocked !== undefined ? { grainLocked: part.grainLocked } : {}),
      })),
      stock: material.stocks
        .filter(stock => (stock.widthUm ?? 0) > 0 && stock.length.um > 0)
        .map(stock => ({
          id: stock.id,
          name: stock.name,
          length: stock.length.um,
          width: stock.widthUm ?? 0,
          ...(stock.thicknessUm !== undefined ? { thickness: stock.thicknessUm } : {}),
          ...(stock.price ? { price: stock.price.cents } : {}),
          ownedQuantity: stock.ownedQuantity,
          ...(stock.quantityLimit !== undefined ? { quantityLimit: stock.quantityLimit } : {}),
        })),
      kerf: project.kerf.um,
      trim: project.trim.um,
      minOffcut: {
        shortSide: project.minOffcutSheet.shortSideUm,
        longSide: project.minOffcutSheet.longSideUm,
      },
      layout: project.sheetLayout,
    },
    missingWidthParts,
  };
}

export function fromSheetCutTree(node: CoreSheetCutTree): SheetCutTree {
  if (node.type !== 'cut') return node;
  return {
    type: 'cut',
    axis: node.axis,
    at: node.at,
    kerfUm: node.kerf,
    before: fromSheetCutTree(node.before),
    after: fromSheetCutTree(node.after),
  };
}

export function toSheetCutTree(node: SheetCutTree): CoreSheetCutTree {
  if (node.type !== 'cut') return node;
  return {
    type: 'cut',
    axis: node.axis,
    at: node.at,
    kerf: node.kerfUm,
    before: toSheetCutTree(node.before),
    after: toSheetCutTree(node.after),
  };
}

export function fromSheetPlan(plan: CoreSheetPlan): SheetPlan {
  return {
    stockId: plan.stockId,
    stockCount: plan.stockCount,
    ownedUsed: plan.ownedUsed,
    costCents: plan.cost,
    usedAreaUm2: plan.usedArea,
    wasteAreaUm2: plan.wasteArea,
    layout: plan.layout,
    placements: plan.placements,
    cutTree: fromSheetCutTree(plan.cutTree),
    offcuts: plan.offcuts,
  };
}

export function toSheetPlan(plan: SheetPlan): CoreSheetPlan {
  return {
    stockId: plan.stockId,
    stockCount: plan.stockCount,
    ownedUsed: plan.ownedUsed,
    cost: plan.costCents,
    usedArea: plan.usedAreaUm2,
    wasteArea: plan.wasteAreaUm2,
    layout: plan.layout,
    placements: plan.placements,
    cutTree: toSheetCutTree(plan.cutTree),
    offcuts: plan.offcuts,
  };
}

export function mapBoardWarning(warning: CorePlanWarning, materialName: string): PlanWarning {
  if (warning.code === 'missing-price') {
    return {
      ...warning,
      message: `${materialName} has stock without a positive manual price. Enter a price or provide enough owned quantity.`,
    };
  }
  return { ...warning };
}

export function mapBoardVerificationError(error: VerificationError): string {
  return error.message.replace('Stock cross-section is ', 'Stock cross-section ');
}

export function mapSheetWarning(warning: CorePlanWarning, materialName: string): PlanWarning {
  if (warning.code === 'missing-price') {
    return {
      ...warning,
      message: `${materialName} has sheet stock without a positive manual price or remaining owned quantity.`,
    };
  }
  return { ...warning };
}
