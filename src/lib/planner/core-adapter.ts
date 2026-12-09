import { UM_PER_INCH } from '@chefmooon/cutlist-core';
import type {
  BoardPlan as CoreBoardPlan,
  BoardProblem,
  PlanWarning as CorePlanWarning,
  SheetCutTree as CoreSheetCutTree,
  SheetPlan as CoreSheetPlan,
  SheetProblem,
  VerificationError,
  ProjectProblem,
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
  const missingWidthParts = materialParts.filter(part => (part.width?.um ?? 0) <= 0);
  return {
    problem: {
      parts: materialParts.map(part => ({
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

/** Builds one core project problem and pools repeated real stock identities across materials. */
export function toProjectProblem(project: Project): ProjectProblem {
  const actualStockIds = new Set(project.materials.flatMap(material => material.stocks.map(stock => stock.id)));
  const occurrences = new Map<string, { kind: 'board' | 'sheet'; stock: Material['stocks'][number]; count: number }>();
  for (const material of project.materials) for (const stock of material.stocks) {
    const kind = material.type === 'linear' ? 'board' : 'sheet';
    const key = `${kind}:${stock.id}`;
    const current = occurrences.get(key);
    if (current) current.count += 1;
    else occurrences.set(key, { kind, stock, count: 1 });
  }
  const pools = [...occurrences.entries()]
    .filter(([, value]) => value.count > 1 && actualStockIds.has(value.stock.id) && !value.stock.id.startsWith('generic:'))
    .map(([key, value]) => ({ id: key, kind: value.kind, ownedQuantity: value.stock.ownedQuantity, ...(value.stock.quantityLimit !== undefined ? { quantityLimit: value.stock.quantityLimit } : {}) }));
  const pooledIds = new Set(pools.map(pool => pool.id));
  return {
    materials: project.materials.map(material => {
      if (material.type === 'linear') {
        const base = toBoardProblem(project, material);
        const stock = base.stock.map(item => {
          const poolId = `board:${item.id}`;
          if (!pooledIds.has(poolId)) return item;
          const pooled = { ...item, poolId };
          delete pooled.ownedQuantity;
          delete pooled.quantityLimit;
          return pooled;
        });
        return { id: material.id, name: material.name, kind: 'board' as const, problem: { ...base, stock } };
      }

      const base = toSheetProblem(project, material).problem;
      const stock = base.stock.map(item => {
        const poolId = `sheet:${item.id}`;
        if (!pooledIds.has(poolId)) return item;
        const pooled = { ...item, poolId };
        delete pooled.ownedQuantity;
        delete pooled.quantityLimit;
        return pooled;
      });
      return { id: material.id, name: material.name, kind: 'sheet' as const, problem: { ...base, stock } };
    }),
    ...(pools.length ? { stockPools: pools } : {}),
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
  const prefix = error.code === 'cross-section-undersize'
    ? 'Stock cross-section undersized:'
    : error.code === 'cross-section-unverified'
      ? 'Stock cross-section unverified:'
      : undefined;
  if (prefix) {
    const detailSeparator = error.message.indexOf(':');
    if (detailSeparator >= 0) return `${prefix}${error.message.slice(detailSeparator + 1)}`;
  }
  // Callers should use `code` when they need to make a decision; message text
  // is presentation only.
  return error.message;
}

export function mapSheetWarning(warning: CorePlanWarning, materialName: string, partName?: string): PlanWarning {
  if (warning.code === 'missing-price') {
    return {
      ...warning,
      message: `${materialName} has sheet stock without a positive manual price or remaining owned quantity.`,
    };
  }
  if (warning.code === 'missing-width') {
    return {
      ...warning,
      message: `${partName ?? warning.partId ?? materialName} needs a width for sheet planning.`,
    };
  }
  return { ...warning };
}
