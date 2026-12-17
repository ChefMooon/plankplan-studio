import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routeTree } from '../routeTree.gen';
import { createProject } from '../lib/planner/storage';
import { exportProject, importProject } from '../lib/planner/model';
import * as plannerModel from '../lib/planner/model';
import { projectRepository } from '../lib/planner/repository.indexeddb';
import type { ReadResult, ProjectKey } from '../lib/planner/repository';
import { boardFootCents, umFromInches, type Material, type Project, type StockOption } from '../lib/planner/model';
import { optimizeMixedProject } from '../lib/planner/combined';
import { ThemeProvider } from '../components/theme-provider';
import { applyDesignCommand, newDesignDocument } from '../lib/planner/design/commands';
import { parseStockPriceDraft } from '../components/cutlist/StockPriceField';
import { createCutlist } from '../lib/planner/cutlists';
import * as planningScopeModule from '../lib/planner/planning-scope';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const fixture = (name: string, id = 'p'): Project => {
  const project = createProject(name);
  project.id = id;
  project.parts = [{ id: 'part', name, materialId: '', cutlistId: project.cutlists[0].id, length: { um: 100000 }, quantity: 1 }];
  return project;
};
const optionalValuesFixture = (version: 'v1' | 'v3'): Project => {
  const project = version === 'v3'
    ? createProject('Optional values')
    : importProject(JSON.stringify({
        schemaVersion: 1,
        id: crypto.randomUUID(),
        name: 'Optional values v1 import',
        unitSystem: 'imperial',
        kerf: { um: 3175 },
        trim: { um: 0 },
        parts: [],
        materials: [],
        updatedAt: new Date().toISOString(),
      }));
  project.id = crypto.randomUUID();
  project.taxRate = 8.25;
  project.materials = [{
    id: 'material-optional',
    name: 'Maple',
    type: 'linear',
    stocks: [
      { id: 'stock-cleared', name: 'Clear me', length: { um: 1_000_000 }, price: { cents: 1234 }, quantityLimit: 4, ownedQuantity: 1 },
      { id: 'stock-zero', name: 'Keep zero', length: { um: 1_000_000 }, price: { cents: 0 }, quantityLimit: 0, ownedQuantity: 0 },
      { id: 'stock-populated', name: 'Keep populated', length: { um: 1_000_000 }, price: { cents: 345 }, quantityLimit: 2, ownedQuantity: 1 },
    ],
  }];
  return project;
};
const designFixture = (): Project => {
  const base = createProject('Review');
  const project = { ...base, materials: [{ id: 'wood', name: 'Wood', type: 'linear' as const, stocks: [] }], design: newDesignDocument() };
  const created = applyDesignCommand(project, { type: 'create-board', id: 'instance', definitionId: 'definition', name: 'Board', materialId: 'wood', lengthUm: 100, widthUm: 20, thicknessUm: 10 });
  if (!created.ok) throw new Error(created.message);
  const assigned = applyDesignCommand(created.project, { type: 'assign-instances-to-cutlist', instanceIds: ['instance'], cutlistId: base.cutlists[0].id, mode: 'copy' });
  if (!assigned.ok) throw new Error(assigned.message);
  const renamed = applyDesignCommand(assigned.project, { type: 'rename', target: 'definition', id: 'definition', name: 'New Board' });
  if (!renamed.ok) throw new Error(renamed.message);
  return { ...renamed.project, id: 'p', parts: [{ id: 'manual-part', name: 'Manual', materialId: 'wood', cutlistId: base.cutlists[0].id, length: { um: 100000 }, quantity: 1 }] };
};
const success = (value: Project, localGeneration: number): ReadResult<Project> => ({ ok: true, value, token: { localGeneration } });
const key: ProjectKey = { namespaceId: 'local', projectId: 'p' };
const restorers: Array<() => void> = [];
afterEach(() => { restorers.splice(0).forEach(restore => restore()); });
const renderCutlistProject = async (project: Project) => {
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 1));
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { get.mockRestore(); subscribe.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  return { get, router };
};
const readBlobText = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsText(blob);
});
const expectNoCsvBlob = (calls: Blob[]) => expect(calls.filter(blob => blob.type.startsWith('text/csv'))).toHaveLength(0);

const inch = (value: number) => ({ um: umFromInches(value) });
const pricingProject = (kind: 'linear' | 'sheet', price: StockOption['price'], ownedQuantity: number): Project => {
  const stock: StockOption = {
    id: `${kind}-priced-stock`, name: 'Priced stock', length: inch(10),
    ...(kind === 'sheet' ? { widthUm: umFromInches(10) } : {}),
    ...(price === undefined ? {} : { price }), ownedQuantity,
  };
  const material: Material = { id: `${kind}-material`, name: 'Priced material', type: kind, stocks: [stock] };
  return {
    schemaVersion: 3, id: `${kind}-pricing`, name: 'Price eligibility', unitSystem: 'imperial',
    kerf: inch(.125), trim: inch(.25), minOffcutLinear: inch(0),
    minOffcutSheet: { shortSideUm: 0, longSideUm: 0 }, currency: 'CAD', taxRate: 10,
    cutlists: [{ id: 'cutlist', name: 'Cutlist' }], planningGroups: [], createdAt: '', updatedAt: '',
    parts: Array.from({ length: 3 }, (_, index) => ({
      id: `${kind}-part-${index}`, name: `${kind} part ${index}`, materialId: material.id,
      cutlistId: 'cutlist', length: inch(8), ...(kind === 'sheet' ? { width: inch(8) } : {}), quantity: 1,
    })),
    materials: [material],
  };
};

const summarize = (plans: Array<{ stockCount: number; ownedUsed: number; costCents: number }>) => plans.reduce(
  (total, plan) => ({ stockCount: total.stockCount + plan.stockCount, ownedUsed: total.ownedUsed + plan.ownedUsed, costCents: total.costCents + plan.costCents }),
  { stockCount: 0, ownedUsed: 0, costCents: 0 },
);

it('keeps CSV unavailable without cuts while leaving JSON export available', async () => {
  const project = fixture('Empty plan');
  project.parts = [];
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 1));
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cutlist');
  const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  restorers.push(() => { get.mockRestore(); createObjectUrl.mockRestore(); revokeObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const csv = await screen.findByRole('button', { name: 'Export CSV' }) as HTMLButtonElement;
  expect(csv).toBeDisabled();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.getByText('CSV buy cost is in CAD cents. There are no cuts to export.')).toBeInTheDocument();
  expect(screen.getByText('CSV buy cost is in CAD cents. There are no cuts to export.')).toHaveAttribute('id', 'cutlist-csv-help');
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  await userEvent.click(csv);
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  const buttonElement = csv;
  const reactProps = Object.keys(buttonElement).find(key => key.startsWith('__reactProps$'));
  const onClick = reactProps ? (buttonElement as unknown as Record<string, { onClick?: () => void }>)[reactProps]?.onClick : undefined;
  expect(onClick).toBeTypeOf('function');
  onClick?.();
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
  createObjectUrl.mockClear(); anchorClick.mockClear();
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(anchorClick).toHaveBeenCalledOnce();
  expect((createObjectUrl.mock.calls[0][0] as Blob).type).toBe('application/json');
});

it.each(['linear', 'sheet'] as const)('exports verified %s cuts as a CSV file', async kind => {
  let project = pricingProject(kind, { cents: 2500 }, 0);
  project.name = 'Mixed export';
  project.cutlists[0].name = 'Selected assembly';
  project = createCutlist(project, 'Outside selection');
  const outsideId = project.cutlists[1].id;
  project.parts.push(
    { id: 'generic-selected', name: 'Unspecified part', kind, materialId: '', cutlistId: project.cutlists[0].id, length: inch(8), ...(kind === 'sheet' ? { width: inch(8) } : {}), quantity: 1 },
    { id: 'outside-part', name: 'Outside part', kind, materialId: kind === 'linear' ? 'linear-material' : 'sheet-material', cutlistId: outsideId, length: inch(8), ...(kind === 'sheet' ? { width: inch(8) } : {}), quantity: 1 },
  );
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 1));
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cutlist');
  const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const clickedAnchors: HTMLAnchorElement[] = [];
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clickedAnchors.push(this); });
  restorers.push(() => { get.mockRestore(); createObjectUrl.mockRestore(); revokeObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const csv = await screen.findByRole('button', { name: 'Export CSV' });
  expect(csv).toBeEnabled();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  const help = screen.getByText('CSV buy cost is in CAD cents.');
  expect(help).toBeInTheDocument();
  expect(help).toHaveAttribute('id', 'cutlist-csv-help');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await userEvent.click(csv);
  expect(createObjectUrl).toHaveBeenCalledOnce();
  const blob = createObjectUrl.mock.calls[0][0] as Blob;
  expect(blob.type).toBe('text/csv;charset=utf-8');
  expect(clickedAnchors[0]?.download).toBe(`${project.name}-cutlist.csv`);
  expect(clickedAnchors[0]?.href).toBe('blob:cutlist');
  const csvText = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
  expect(csvText.split('\r\n')[0]).toBe('"Material","Stock","Stock count","Owned","Buy cost (CAD cents)","Part","Length um","Width um","X um","Y um","Rotated","Cutlist"');
  expect(csvText).toContain('"Unspecified"');
  expect(csvText).toContain('"2500"');
  expect(csvText).toContain('"Unspecified part"');
  expect(csvText).toContain('"Selected assembly"');
  expect(csvText).not.toContain('Outside part');
  const rows = csvText.split('\r\n').map(line => line.slice(1, -1).split('","'));
  const genericRow = rows.find(row => row.includes('Unspecified part'));
  const pricedRow = rows.find(row => row.some(cell => cell === `${kind} part 0`));
  expect(genericRow?.[4]).toBe('Unspecified');
  expect(pricedRow?.[4]).toBe('2500');
  await waitFor(() => expect(revokeObjectUrl).toHaveBeenCalledWith('blob:cutlist'));
});

it('exports the current verified selection exactly once from the keyboard', async () => {
  let project = pricingProject('linear', { cents: 2500 }, 0);
  project.cutlists[0].name = 'Current selection';
  project = createCutlist(project, 'Unselected list');
  project.parts.push({ id: 'outside', name: 'Unselected part', materialId: 'linear-material', cutlistId: project.cutlists[1].id, length: inch(8), quantity: 1 });
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:keyboard');
  const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const clickedAnchors: HTMLAnchorElement[] = [];
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clickedAnchors.push(this); });
  restorers.push(() => { createObjectUrl.mockRestore(); revokeObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  const user = userEvent.setup();
  await renderCutlistProject(project);
  const csv = screen.getByRole('button', { name: 'Export CSV' });
  csv.focus();
  await user.keyboard('{Enter}');
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(clickedAnchors).toHaveLength(1);
  expect(clickedAnchors[0]?.download).toBe(`${project.name}-cutlist.csv`);
  const blob = createObjectUrl.mock.calls[0][0] as Blob;
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
  expect(text).toContain('Current selection');
  expect(text).not.toContain('Unselected part');
  await waitFor(() => expect(revokeObjectUrl).toHaveBeenCalledWith('blob:keyboard'));
});

it('exports mixed board and sheet cuts with one attributed CSV download', async () => {
  const board = pricingProject('linear', { cents: 2500 }, 0);
  const sheet = pricingProject('sheet', { cents: 5000 }, 0);
  board.name = 'Combined';
  board.parts = [board.parts[0]];
  sheet.parts = [sheet.parts[0]];
  board.cutlists[0].name = 'Combined selection';
  const project: Project = { ...board, materials: [...board.materials, ...sheet.materials], parts: [...board.parts, ...sheet.parts] };
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mixed');
  const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const clicked: HTMLAnchorElement[] = [];
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this); });
  restorers.push(() => { createObjectUrl.mockRestore(); revokeObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  await renderCutlistProject(project);
  await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(clicked).toHaveLength(1);
  expect(clicked[0]?.download).toBe('Combined-cutlist.csv');
  const blob = createObjectUrl.mock.calls[0][0] as Blob;
  expect(blob.type).toBe('text/csv;charset=utf-8');
  const bytes = new Uint8Array(await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer); reader.onerror = () => reject(reader.error); reader.readAsArrayBuffer(blob);
  }));
  const csv = new TextDecoder().decode(bytes);
  expect(csv.split('\r\n')[0]).toBe('"Material","Stock","Stock count","Owned","Buy cost (CAD cents)","Part","Length um","Width um","X um","Y um","Rotated","Cutlist"');
  expect(csv).toContain('"linear part 0"');
  expect(csv).toContain('"sheet part 0"');
  expect(csv).toContain('"2500"');
  expect(csv).toContain('"5000"');
  expect(csv).toContain('"Combined selection"');
  await waitFor(() => expect(revokeObjectUrl).toHaveBeenCalledWith('blob:mixed'));
});

it('shows the no-selection reason and keeps JSON export independent', async () => {
  let project = fixture('No selected list');
  project.parts[0].length = inch(2);
  project = createCutlist(project, 'Second list');
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:json');
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  restorers.push(() => { createObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  const user = userEvent.setup();
  await renderCutlistProject(project);
  const scope = screen.getByRole('combobox', { name: 'Planning scope' });
  await user.click(scope);
  await user.click(screen.getByRole('option', { name: 'Choose cutlists' }));
  await user.click(screen.getByLabelText('Default'));
  const csv = screen.getByRole('button', { name: 'Export CSV' });
  expect(csv).toBeDisabled();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.getByText('CSV buy cost is in CAD cents. Select a cutlist to export CSV.')).toBeInTheDocument();
  expect(screen.getByText('CSV buy cost is in CAD cents. Select a cutlist to export CSV.')).toHaveAttribute('id', 'cutlist-csv-help');
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  const json = screen.getByRole('button', { name: 'Export JSON' });
  expect(json).toBeEnabled();
  await user.click(json);
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(anchorClick).toHaveBeenCalledOnce();
  expect((createObjectUrl.mock.calls[0][0] as Blob).type).toBe('application/json');
  expect(csv).toBeDisabled();
});

it('distinguishes thrown planning errors from invalid verification with placed cuts', async () => {
  const project = pricingProject('linear', { cents: 725 }, 0);
  project.createdAt = new Date().toISOString();
  project.updatedAt = new Date().toISOString();
  project.parts = [project.parts[0]];
  const actualPlan = planningScopeModule.optimizePlanningScope(project, { kind: 'cutlist', cutlistId: project.cutlists[0].id });
  expect(actualPlan.result.linear.plans.some(plan => plan.cuts.length > 0)).toBe(true);
  const optimize = vi.spyOn(planningScopeModule, 'optimizePlanningScope').mockReturnValue({
    ...actualPlan,
    result: {
      ...actualPlan.result,
      valid: false,
      linear: {
        ...actualPlan.result.linear,
        warnings: [...actualPlan.result.linear.warnings, { code: 'pool-total-mismatch', message: 'Stock pool usage did not verify.' } as (typeof actualPlan.result.linear.warnings)[number]],
      },
    },
  });
  restorers.push(() => optimize.mockRestore());
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:never');
  const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  restorers.push(() => { createObjectUrl.mockRestore(); revokeObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  await renderCutlistProject(project);
  const csv = screen.getByRole('button', { name: 'Export CSV' });
  expect(csv).toBeDisabled();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.getByText('CSV buy cost is in CAD cents. CSV unavailable. Review the plan warnings before exporting.')).toHaveAttribute('role', 'alert');
  expect(screen.getByText('CSV buy cost is in CAD cents. CSV unavailable. Review the plan warnings before exporting.')).toHaveAttribute('id', 'cutlist-csv-help');
  expect(actualPlan.result.linear.plans.some(plan => plan.cuts.length > 0)).toBe(true);
  expect(screen.getByText(/Stock pool usage did not verify/)).toBeInTheDocument();
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(anchorClick).toHaveBeenCalledOnce();
  expect((createObjectUrl.mock.calls[0][0] as Blob).type).toBe('application/json');
  createObjectUrl.mockClear();
  revokeObjectUrl.mockClear();
  anchorClick.mockClear();
  optimize.mockImplementation(() => { throw new Error('planner details must stay private'); });
  const user = userEvent.setup();
  await user.click(screen.getByRole('combobox', { name: 'Planning scope' }));
  await user.click(screen.getByRole('option', { name: 'Choose cutlists' }));
  expect(screen.getByText('CSV buy cost is in CAD cents. Planning failed. Check the project before exporting CSV.')).toHaveAttribute('role', 'alert');
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.getByText('CSV buy cost is in CAD cents. Planning failed. Check the project before exporting CSV.')).toHaveAttribute('id', 'cutlist-csv-help');
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(anchorClick).toHaveBeenCalledOnce();
});

it('blocks partial oversize and unpriced unowned plans with their warnings intact', async () => {
  const oversized = pricingProject('linear', { cents: 725 }, 0);
  oversized.parts = [oversized.parts[0]];
  oversized.parts.push({ id: 'oversize', name: 'Oversize', materialId: 'linear-material', cutlistId: 'cutlist', length: inch(12), quantity: 1 });
  const partial = planningScopeModule.optimizePlanningScope(oversized, { kind: 'cutlist', cutlistId: 'cutlist' });
  expect(partial.result.valid).toBe(false);
  expect(partial.result.linear.plans.some(plan => plan.cuts.length > 0)).toBe(true);
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:json');
  const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  restorers.push(() => { createObjectUrl.mockRestore(); revokeObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  const oversizeSerialize = vi.spyOn(plannerModel, 'exportProject').mockReturnValue('{"schemaVersion":3}');
  restorers.push(() => oversizeSerialize.mockRestore());
  await renderCutlistProject(oversized);
  const csv = screen.getByRole('button', { name: 'Export CSV' });
  expect(csv).toBeDisabled();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.getByText('CSV buy cost is in CAD cents. CSV unavailable. Review the plan warnings before exporting.')).toHaveAttribute('role', 'alert');
  expect(screen.getByText('CSV buy cost is in CAD cents. CSV unavailable. Review the plan warnings before exporting.')).toHaveAttribute('id', 'cutlist-csv-help');
  expect(screen.getByText(/Partial plan only/)).toBeInTheDocument();
  expect(screen.getAllByText(/Oversize/i, { selector: 'p.warning' }).some(element => element.textContent?.includes('does not fit'))).toBe(true);
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(anchorClick).toHaveBeenCalledOnce();
  expect((createObjectUrl.mock.calls[0][0] as Blob).type).toBe('application/json');
  await waitFor(() => expect(revokeObjectUrl).toHaveBeenCalledWith('blob:json'));
  createObjectUrl.mockClear();
  revokeObjectUrl.mockClear();
  anchorClick.mockClear();
  oversizeSerialize.mockRestore();
  (csv as HTMLButtonElement).disabled = false;
  await userEvent.click(csv);
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  cleanup();
  const unpriced = pricingProject('linear', undefined, 0);
  const invalid = planningScopeModule.optimizePlanningScope(unpriced, { kind: 'cutlist', cutlistId: 'cutlist' });
  expect(invalid.result.valid).toBe(false);
  const serialize = vi.spyOn(plannerModel, 'exportProject').mockReturnValue('{}');
  restorers.push(() => serialize.mockRestore());
  await renderCutlistProject(unpriced);
  const unavailableCsv = screen.getByRole('button', { name: 'Export CSV' });
  expect(unavailableCsv).toBeDisabled();
  expect(unavailableCsv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.getByText('CSV buy cost is in CAD cents. CSV unavailable. Review the plan warnings before exporting.')).toHaveAttribute('role', 'alert');
  expect(screen.getByText('CSV buy cost is in CAD cents. CSV unavailable. Review the plan warnings before exporting.')).toHaveAttribute('id', 'cutlist-csv-help');
  expect(screen.getByText(/price/i, { selector: 'p.warning' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(createObjectUrl).toHaveBeenCalledOnce();
  expect(anchorClick).toHaveBeenCalledOnce();
  expect(createObjectUrl.mock.calls[0][0]).toBeInstanceOf(Blob);
  expect((createObjectUrl.mock.calls[0][0] as Blob).type).toBe('application/json');
});

it('tracks valid to blocked to valid scope and confirmed currency changes without stale labels', async () => {
  let project = pricingProject('linear', { cents: 725 }, 0);
  project.cutlists[0].name = 'Default';
  project = createCutlist(project, 'Second list');
  project.parts.push({ id: 'second-part', name: 'Second part', materialId: 'linear-material', cutlistId: project.cutlists[1].id, length: inch(8), quantity: 1 });
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:transition');
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  restorers.push(() => { createObjectUrl.mockRestore(); anchorClick.mockRestore(); });
  const user = userEvent.setup();
  await renderCutlistProject(project);
  const csv = screen.getByRole('button', { name: 'Export CSV' });
  expect(csv).toBeEnabled();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  const help = screen.getByText('CSV buy cost is in CAD cents.');
  const scope = screen.getByRole('combobox', { name: 'Planning scope' });
  await user.click(csv);
  let exported = await readBlobText(createObjectUrl.mock.calls.at(-1)![0] as Blob);
  expect(exported).toContain('"Default"');
  expect(exported).toContain('"linear part 0"');
  expect(exported.split('\r\n')[0].split(',')[4]).toBe(`"Buy cost (${help.textContent?.replace('CSV buy cost is in ', '').replace('.', '')})"`);
  expect(createObjectUrl.mock.calls.at(-1)![0]).toBeInstanceOf(Blob);
  expect((createObjectUrl.mock.calls.at(-1)![0] as Blob).type).toBe('text/csv;charset=utf-8');
  createObjectUrl.mockClear();
  anchorClick.mockClear();
  await user.click(scope);
  await user.click(screen.getByRole('option', { name: 'Choose cutlists' }));
  await user.click(screen.getByLabelText('Default'));
  expect(csv).toBeDisabled();
  expect(screen.getByText('CSV buy cost is in CAD cents. Select a cutlist to export CSV.')).toBeInTheDocument();
  expect(screen.getByText('CSV buy cost is in CAD cents. Select a cutlist to export CSV.')).toHaveAttribute('id', 'cutlist-csv-help');
  expectNoCsvBlob(createObjectUrl.mock.calls.map(([blob]) => blob as Blob));
  await user.click(screen.getByLabelText('Default'));
  expect(csv).toBeEnabled();
  const restoredHelp = screen.getByText('CSV buy cost is in CAD cents.');
  expect(restoredHelp).toBeInTheDocument();
  expect(csv).toHaveAttribute('aria-describedby', 'cutlist-csv-help');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(csv);
  expect(createObjectUrl).toHaveBeenCalledTimes(1);
  exported = await readBlobText(createObjectUrl.mock.calls.at(-1)![0] as Blob);
  expect(exported).toContain('"Default"');
  expect(exported).not.toContain('"Second part"');
  expect(exported.split('\r\n')[0].split(',')[4]).toBe(`"Buy cost (${restoredHelp.textContent?.replace('CSV buy cost is in ', '').replace('.', '')})"`);

  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  const currency = screen.getByRole('combobox', { name: 'Project currency' });
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  expect(screen.getByText('CSV buy cost is in CAD cents.')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(csv);
  expect(createObjectUrl).toHaveBeenCalledTimes(2);
  exported = await readBlobText(createObjectUrl.mock.calls.at(-1)![0] as Blob);
  expect(exported.split('\r\n')[0].split(',')[4]).toBe('"Buy cost (CAD cents)"');
  expect(exported).toContain('"Default"');
  await user.keyboard('{Escape}');
  expect(screen.getByText('CSV buy cost is in CAD cents.')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(csv);
  expect(createObjectUrl).toHaveBeenCalledTimes(3);
  exported = await readBlobText(createObjectUrl.mock.calls.at(-1)![0] as Blob);
  expect(exported.split('\r\n')[0].split(',')[4]).toBe('"Buy cost (CAD cents)"');
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'GBP · Pound sterling' }));
  expect(screen.getByText('CSV buy cost is in CAD cents.')).toBeInTheDocument();
  await user.click(csv);
  expect(createObjectUrl).toHaveBeenCalledTimes(4);
  exported = await readBlobText(createObjectUrl.mock.calls.at(-1)![0] as Blob);
  expect(exported.split('\r\n')[0].split(',')[4]).toBe('"Buy cost (CAD cents)"');
  const confirmRelabel = screen.getByRole('button', { name: 'Confirm relabel' });
  confirmRelabel.focus();
  expect(confirmRelabel).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(currency).toHaveFocus();
  await waitFor(() => expect(screen.getByText('CSV buy cost is in GBP cents.')).toBeInTheDocument());
  expect(csv).toBeEnabled();
  await user.click(csv);
  expect(createObjectUrl).toHaveBeenCalledTimes(5);
  expect(anchorClick).toHaveBeenCalledTimes(5);
  exported = await readBlobText(createObjectUrl.mock.calls.at(-1)![0] as Blob);
  const confirmedHelp = screen.getByText('CSV buy cost is in GBP cents.');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(exported.split('\r\n')[0].split(',')[4]).toBe(`"Buy cost (${confirmedHelp.textContent?.replace('CSV buy cost is in ', '').replace('.', '')})"`);
  expect(exported).toContain('"Default"');
  expect(exported).not.toContain('"Second list"');
});

it.each([['1.05', 105], ['.5', 50], ['1.', 100], ['000.01', 1], ['0', 0], ['90071992547409.91', Number.MAX_SAFE_INTEGER]] as const)(
  'parses exact stock price draft %s as %i cents', (draft, cents) => {
    expect(parseStockPriceDraft(draft)).toEqual({ cents });
  },
);

it.each(['90071992547409.92', '.', '+1', '-1', '−1', '1e2', '1,2', ' 1', '1 ', '1.005', '1..2'])(
  'rejects invalid stock price draft %s', draft => {
    expect(parseStockPriceDraft(draft).error).toBeTruthy();
  },
);

describe('real planner price eligibility', () => {
  it.each(['linear', 'sheet'] as const)('does not purchase missing or zero-priced %s stock and uses owned supply', kind => {
    for (const price of [undefined, { cents: 0 }] as const) {
      const noneOwned = optimizeMixedProject(pricingProject(kind, price, 0));
      expect(noneOwned.valid).toBe(false);
      expect(noneOwned.warnings).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: price === undefined ? 'missing-price' : 'capacity' }),
      ]));
      expect(kind === 'linear' ? noneOwned.linear.totalCostCents : noneOwned.sheets.totalCostCents).toBe(0);
      const noneOwnedSummary = summarize(kind === 'linear' ? noneOwned.linear.plans : noneOwned.sheets.plans);
      expect(noneOwnedSummary.stockCount - noneOwnedSummary.ownedUsed).toBe(0);

      for (const ownedQuantity of [1, 2]) {
        const result = optimizeMixedProject(pricingProject(kind, price, ownedQuantity));
        expect(result.valid).toBe(false);
        expect(result.warnings).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: price === undefined ? 'missing-price' : 'capacity' }),
        ]));
        expect(kind === 'linear' ? result.linear.totalCostCents : result.sheets.totalCostCents).toBe(0);
        const summary = summarize(kind === 'linear' ? result.linear.plans : result.sheets.plans);
        expect(summary.stockCount - summary.ownedUsed).toBe(0);
      }

      const fullyOwned = optimizeMixedProject(pricingProject(kind, price, 3));
      expect(fullyOwned.valid).toBe(true);
      const ownedPlans = kind === 'linear' ? fullyOwned.linear.plans : fullyOwned.sheets.plans;
      const ownedSummary = summarize(ownedPlans);
      expect(ownedSummary).toEqual({ stockCount: 3, ownedUsed: 3, costCents: 0 });
      expect(ownedSummary.stockCount - ownedSummary.ownedUsed).toBe(0);
      expect(fullyOwned.warnings).toEqual([]);
    }
  });

  it.each(['linear', 'sheet'] as const)('buys only the shortfall for positively priced %s stock', kind => {
    const rate = { cents: 725 };
    for (const ownedQuantity of [0, 1, 2, 3]) {
      const result = optimizeMixedProject(pricingProject(kind, rate, ownedQuantity));
      const plans = kind === 'linear' ? result.linear.plans : result.sheets.plans;
      const summary = summarize(plans);
      expect(result.valid).toBe(true);
      expect(summary).toEqual({ stockCount: 3, ownedUsed: ownedQuantity, costCents: (3 - ownedQuantity) * rate.cents });
      expect(summary.stockCount - summary.ownedUsed).toBe(3 - ownedQuantity);
      expect(result.warnings).toEqual([]);
    }
  });

  it('uses board-foot volume and excludes unspecified stock placeholders from totals', () => {
    const boardFootStock: StockOption = {
      id: 'board-foot-stock', name: 'Board-foot stock', length: inch(12), widthUm: inch(2).um,
      thicknessUm: inch(1).um, price: { cents: 500 }, priceBasis: 'board-foot', ownedQuantity: 0,
    };
    const boardFootProject = pricingProject('linear', { cents: 500 }, 0);
    boardFootProject.parts = [{ ...boardFootProject.parts[0], length: inch(4), quantity: 1 }];
    boardFootProject.materials = [{ id: 'linear-material', name: 'Lumber', type: 'linear', stocks: [boardFootStock] }];
    boardFootProject.parts[0].materialId = 'linear-material';
    const boardFootResult = optimizeMixedProject(boardFootProject);
    expect(boardFootResult.valid).toBe(true);
    expect(boardFootCents(boardFootStock)).toBe(83);
    expect(boardFootResult.linear.totalCostCents).toBe(boardFootCents(boardFootStock));

    const pricedBoard = pricingProject('linear', { cents: 725 }, 0);
    pricedBoard.parts.push({ id: 'generic-board-part', name: 'Unspecified board', kind: 'linear', materialId: '', cutlistId: 'cutlist', length: inch(8), quantity: 1 });
    const boardResult = optimizeMixedProject(pricedBoard);
    expect(boardResult.valid).toBe(true);
    expect(boardResult.linear.totalCostCents).toBe(3 * 725);
    expect(boardResult.subtotalCents).toBe(3 * 725);
    expect(boardResult.taxCents).toBe(Math.round(3 * 725 * .1));
    expect(boardResult.totalCents).toBe(boardResult.subtotalCents + boardResult.taxCents);
    expect(boardResult.linear.plans.some(plan => boardResult.genericStockIds.has(plan.stockId) && plan.costCents !== 0)).toBe(false);

    const pricedSheet = pricingProject('sheet', { cents: 725 }, 0);
    pricedSheet.parts.push({ id: 'generic-sheet-part', name: 'Unspecified sheet', kind: 'sheet', materialId: '', cutlistId: 'cutlist', length: inch(8), width: inch(8), quantity: 1 });
    const sheetResult = optimizeMixedProject(pricedSheet);
    expect(sheetResult.valid).toBe(true);
    expect(sheetResult.sheets.totalCostCents).toBe(3 * 725);
    expect(sheetResult.subtotalCents).toBe(3 * 725);
    expect(sheetResult.taxCents).toBe(Math.round(3 * 725 * .1));
    expect(sheetResult.totalCents).toBe(sheetResult.subtotalCents + sheetResult.taxCents);
    expect(sheetResult.sheets.plans.some(plan => sheetResult.genericStockIds.has(plan.stockId) && plan.costCents !== 0)).toBe(false);
  });

  it('never reuses a per-piece price as a board-foot price after a basis change', () => {
    const project = pricingProject('linear', { cents: 500 }, 0);
    const stock = project.materials[0].stocks[0];
    stock.length = inch(96);
    stock.widthUm = inch(12).um;
    stock.thicknessUm = inch(1).um;
    project.parts = [{ ...project.parts[0], length: inch(12), quantity: 1 }];
    const original = optimizeMixedProject(project);
    expect(original.linear.totalCostCents).toBe(500);

    const cleared = structuredClone(project);
    cleared.materials[0].stocks[0].priceBasis = 'board-foot';
    delete cleared.materials[0].stocks[0].price;
    const afterConfirmation = optimizeMixedProject(cleared);
    expect(afterConfirmation.linear.totalCostCents).toBe(0);
    expect(afterConfirmation.linear.totalCostCents).not.toBe(4000);

    const reentered = structuredClone(cleared);
    reentered.materials[0].stocks[0].price = { cents: 500 };
    expect(optimizeMixedProject(reentered).linear.totalCostCents).toBe(4000);
  });
});

it.each(['v3', 'v1'] as const)('saves cleared optional values and round-trips zeros for a %s project', async version => {
  const project = optionalValuesFixture(version);
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const actualSave = projectRepository.save.bind(projectRepository);
  const savedSnapshots: Project[] = [];
  const save = vi.spyOn(projectRepository, 'save').mockImplementation((projectKey, document, token) => {
    savedSnapshots.push(document);
    return actualSave(projectKey, document, token);
  });
  restorers.push(() => save.mockRestore());

  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  const view = render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });

  const getStockField = (stockName: string, label: string) => {
    const stockNameInput = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === stockName);
    if (!stockNameInput) throw new Error(`Missing stock ${stockName}`);
    const row = within(stockNameInput.closest('.stock-editor') as HTMLElement);
    return label === 'Stock purchase limit'
      ? row.getByRole('textbox', { name: /^Stock purchase limit ·/ })
      : row.getByLabelText(label === 'Stock price' ? /Stock price ·/ : label);
  };
  await userEvent.clear(getStockField('Clear me', 'Stock price'));
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.clear(getStockField('Clear me', 'Stock purchase limit'));
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  const taxRate = screen.getByLabelText('Tax rate');
  await userEvent.clear(taxRate);
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.type(getStockField('Clear me', 'Stock name'), ' updated');

  let persisted: Project | undefined;
  await waitFor(async () => {
    const read = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    if (!read.ok) throw new Error('Project was not persisted');
    persisted = read.value;
    expect(persisted.materials[0].stocks[0].name).toBe('Clear me updated');
    expect(persisted.materials[0].stocks[0]).not.toHaveProperty('price');
    expect(persisted.materials[0].stocks[0]).not.toHaveProperty('quantityLimit');
    expect(persisted).not.toHaveProperty('taxRate');
  });

  const saved = savedSnapshots.find(snapshot => snapshot.materials[0].stocks[0].name === 'Clear me updated');
  expect(saved).toBeDefined();
  expect(Object.hasOwn(saved!.materials[0].stocks[0], 'price')).toBe(false);
  expect(Object.hasOwn(saved!.materials[0].stocks[0], 'quantityLimit')).toBe(false);
  expect(Object.hasOwn(saved!, 'taxRate')).toBe(false);
  expect(persisted!.name).toBe(project.name);
  expect(persisted!.currency).toBe(project.currency);
  expect(persisted!.materials[0].stocks[1]).toMatchObject({ price: { cents: 0 }, quantityLimit: 0 });
  expect(persisted!.materials[0].stocks[2]).toMatchObject({ price: { cents: 345 }, quantityLimit: 2 });

  view.unmount();
  const remountRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await remountRouter.load();
  render(<ThemeProvider><RouterProvider router={remountRouter}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  expect(getStockField('Clear me updated', 'Stock price')).toHaveValue('');
  expect(getStockField('Clear me updated', 'Stock purchase limit')).toHaveValue('');
  expect(getStockField('Keep zero', 'Stock price')).toHaveValue('0.00');
  expect(getStockField('Keep zero', 'Stock purchase limit')).toHaveValue('0');
  expect(getStockField('Keep populated', 'Stock price')).toHaveValue('3.45');
  await userEvent.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  expect(screen.getByLabelText('Tax rate')).toHaveValue(null);

  const backup = exportProject(persisted!);
  const restored = importProject(backup);
  expect(restored.materials[0].stocks[0]).not.toHaveProperty('price');
  expect(restored.materials[0].stocks[0]).not.toHaveProperty('quantityLimit');
  expect(restored).not.toHaveProperty('taxRate');
  expect(restored.currency).toBe(project.currency);
  expect(restored.materials[0].stocks[1]).toMatchObject({ price: { cents: 0 }, quantityLimit: 0 });
  restored.id = crypto.randomUUID();
  restored.name = `${restored.name} backup`;
  expect((await projectRepository.create('local', restored)).ok).toBe(true);
  const reopened = await projectRepository.get({ namespaceId: 'local', projectId: restored.id });
  expect(reopened.ok).toBe(true);
  if (reopened.ok) {
    expect(reopened.value.materials[0].stocks[0]).not.toHaveProperty('price');
    expect(reopened.value.materials[0].stocks[0]).not.toHaveProperty('quantityLimit');
    expect(reopened.value.materials[0].stocks[1]).toMatchObject({ price: { cents: 0 }, quantityLimit: 0 });
  }
});

it.each([
  ['stock price', 'Stock price', 'price'],
  ['stock purchase limit', 'Stock purchase limit', 'quantityLimit'],
  ['tax rate', 'Tax rate', 'taxRate'],
] as const)('saves an unrelated edit after clearing only the %s', async (_field, label, property) => {
  const project = optionalValuesFixture('v3');
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const actualSave = projectRepository.save.bind(projectRepository);
  const savedSnapshots: Project[] = [];
  const save = vi.spyOn(projectRepository, 'save').mockImplementation((projectKey, document, token) => {
    savedSnapshots.push(document);
    return actualSave(projectKey, document, token);
  });
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  if (property === 'taxRate') await userEvent.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  const field = property === 'taxRate'
    ? screen.getByLabelText(label)
    : property === 'quantityLimit'
      ? within(screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me')!.closest('.stock-editor') as HTMLElement).getByRole('textbox', { name: /^Stock purchase limit ·/ })
      : within(screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me')!.closest('.stock-editor') as HTMLElement).getByLabelText(property === 'price' ? /Stock price ·/ : label);
  await userEvent.clear(field);
  // Decrementing a blank stepped field exercises the callback's null result.
  await userEvent.keyboard('{ArrowDown}');
  const stockName = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me');
  if (!stockName) throw new Error('Missing target stock name');
  await userEvent.type(stockName, ' saved');
  await waitFor(() => expect(savedSnapshots.some(snapshot => snapshot.materials[0].stocks[0].name === 'Clear me saved')).toBe(true));
  const saved = savedSnapshots.find(snapshot => snapshot.materials[0].stocks[0].name === 'Clear me saved')!;
  if (property === 'taxRate') expect(Object.hasOwn(saved, property)).toBe(false);
  else expect(Object.hasOwn(saved.materials[0].stocks[0], property)).toBe(false);
  await waitFor(async () => {
    const read = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    if (!read.ok) throw new Error('Project was not persisted');
    expect(read.value.materials[0].stocks[0].name).toBe('Clear me saved');
    if (property === 'taxRate') expect(Object.hasOwn(read.value, property)).toBe(false);
    else expect(Object.hasOwn(read.value.materials[0].stocks[0], property)).toBe(false);
  });
});

it('retains an explicit zero tax rate through route persistence and JSON backup', async () => {
  const project = optionalValuesFixture('v3');
  project.taxRate = 4;
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  await userEvent.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  const taxRate = screen.getByLabelText('Tax rate');
  await userEvent.clear(taxRate);
  await userEvent.type(taxRate, '0');
  await waitFor(async () => {
    const read = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(read.ok && read.value.taxRate).toBe(0);
  });
  const read = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  if (!read.ok) throw new Error('Project was not persisted');
  expect(importProject(exportProject(read.value)).taxRate).toBe(0);
});

it('does not let an older read replace a newer project snapshot', async () => {
  const first = deferred<ReadResult<Project>>();
  const second = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get').mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  restorers.push(() => get.mockRestore());
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await act(async () => { second.resolve(success(fixture('Newer'), 2)); await second.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Newer');
  await act(async () => { first.resolve(success(fixture('Older'), 1)); await first.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('Newer');
});

it('keeps an edit made while a notification refresh is in flight', async () => {
  const refresh = deferred<ReadResult<Project>>();
  const save = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('Original'), 4)).mockReturnValueOnce(refresh.promise);
  const saveSpy = vi.spyOn(projectRepository, 'save').mockReturnValue(save.promise);
  restorers.push(() => { get.mockRestore(); saveSpy.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const partName = await screen.findByLabelText('Part name');
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await userEvent.clear(partName);
  await userEvent.type(partName, 'Local edit');
  await act(async () => { refresh.resolve(success(fixture('External'), 5)); await refresh.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('Local edit');
  await act(async () => { save.resolve({ ok: true, value: fixture('Local edit'), token: { localGeneration: 5 } }); await save.promise; });
});

it('routes Retry through the guarded project read', async () => {
  const get = vi.spyOn(projectRepository, 'get')
    .mockResolvedValueOnce({ ok: false, kind: 'storage-failure' })
    .mockResolvedValueOnce(success(fixture('Recovered'), 7));
  restorers.push(() => get.mockRestore());
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: /could not be opened/i });
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByLabelText('Part name')).toHaveValue('Recovered');
  expect(get).toHaveBeenCalledTimes(2);
});

it('chains queued snapshots from each successful generation and retains the newest draft on failure', async () => {
  const first = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const second = deferred<{ ok: false; kind: 'quota' }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(fixture(''), 4));
  const save = vi.spyOn(projectRepository, 'save').mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.type(input, '1');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  await userEvent.type(input, '2');
  expect(screen.getByLabelText('Part name')).toHaveValue('12');
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][2]).toEqual({ localGeneration: 4 });
  await act(async () => { first.resolve({ ok: true, value: fixture('1'), token: { localGeneration: 5 } }); await first.promise; });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][2]).toEqual({ localGeneration: 5 });
  await act(async () => { second.resolve({ ok: false, kind: 'quota' }); await second.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('12');
});

it('suppresses queued saves after a conflict and keeps the draft visible', async () => {
  const first = deferred<{ ok: false; kind: 'conflict' }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(fixture(''), 4));
  const save = vi.spyOn(projectRepository, 'save').mockReturnValue(first.promise);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.type(input, '1');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  await userEvent.type(input, '2');
  await act(async () => { first.resolve({ ok: false, kind: 'conflict' }); await first.promise; });
  await waitFor(() => expect(screen.getByText(/Conflict · newer project data exists/)).toBeInTheDocument());
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Part name')).toHaveValue('12');
});

it('keeps conflict drafts until confirmed discard and uses the reloaded generation', async () => {
  const initial = optionalValuesFixture('v3');
  initial.id = 'p';
  initial.parts = [{ ...fixture('A').parts[0], cutlistId: initial.cutlists[0].id, materialId: 'material-optional', stockId: 'stock-zero' }];
  delete initial.taxRate;
  delete initial.materials[0].stocks[0].price;
  delete initial.materials[0].stocks[0].quantityLimit;
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(initial, 4)).mockResolvedValueOnce(success(fixture('B'), 8));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup');
  const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const blob = vi.spyOn(globalThis, 'Blob');
  const serialize = vi.spyOn(plannerModel, 'exportProject')
    .mockImplementationOnce(() => { throw new Error('serialization details must stay private'); })
    .mockImplementationOnce(() => { throw new Error('retry still failed'); });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); createObjectUrl.mockRestore(); anchorClick.mockRestore(); blob.mockRestore(); serialize.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.clear(input); await userEvent.type(input, 'A edits');
  expect(await screen.findByText('Newer saved copy available. Export your edits before reloading.')).toHaveAttribute('role', 'alert');
  expect(screen.queryByRole('button', { name: 'Reload project' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('A edits');
  expect(save).toHaveBeenCalledTimes(1);
  const blobCallsBeforeFailure = blob.mock.calls.length;
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(await screen.findByText('Backup failed. Check unsaved fields.')).toHaveAttribute('role', 'alert');
  expect(screen.getAllByRole('alert')).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'Export JSON' })).toHaveAttribute('aria-describedby', 'cutlist-backup-error');
  expect(screen.getByRole('button', { name: 'Export JSON' })).toHaveFocus();
  expect(blob).toHaveBeenCalledTimes(blobCallsBeforeFailure);
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Export JSON' })).toHaveFocus();
  await userEvent.keyboard(' ');
  expect(screen.getByRole('button', { name: 'Export JSON' })).toHaveFocus();
  expect(screen.getAllByRole('alert')).toHaveLength(3);
  expect(blob).toHaveBeenCalledTimes(blobCallsBeforeFailure);
  expect(createObjectUrl).not.toHaveBeenCalled();
  expect(anchorClick).not.toHaveBeenCalled();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Export JSON' })).toHaveFocus();
  expect(screen.queryByText('Backup failed. Check unsaved fields.')).not.toBeInTheDocument();
  expect(screen.getAllByRole('alert')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Export JSON' })).not.toHaveAttribute('aria-describedby');
  expect(blob).toHaveBeenCalledTimes(blobCallsBeforeFailure + 1);
  expect(createObjectUrl).toHaveBeenCalledTimes(1);
  expect(anchorClick).toHaveBeenCalledTimes(1);
  expect(serialize).toHaveBeenCalledTimes(3);
  const exported = createObjectUrl.mock.calls[0][0] as Blob;
  const backup = JSON.parse(await exported.text());
  expect(backup.parts[0].name).toBe('A edits');
  expect(backup).not.toHaveProperty('taxRate');
  expect(backup.materials[0].stocks[0]).not.toHaveProperty('price');
  expect(backup.materials[0].stocks[0]).not.toHaveProperty('quantityLimit');
  expect(backup.materials[0].stocks[1]).toMatchObject({ price: { cents: 0 }, quantityLimit: 0 });
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  const recovery = screen.getByRole('region', { name: 'Saved copy conflict' });
  expect(within(recovery).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByLabelText('Part name')).toHaveValue('A edits');
  expect(get).toHaveBeenCalledTimes(1);
  serialize.mockImplementationOnce(() => { throw new Error('serialization failed before discard'); });
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(screen.getByText('Backup failed. Check unsaved fields.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await userEvent.keyboard('{Tab}');
  expect(screen.getByRole('button', { name: 'Discard local edits' })).toHaveFocus();
  await userEvent.keyboard(' ');
  expect(await screen.findByLabelText('Part name')).toHaveValue('B');
  expect(screen.queryByText('Backup failed. Check unsaved fields.')).not.toBeInTheDocument();
  expect(screen.queryByText('Newer saved copy available. Export your edits before reloading.')).not.toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText('Part name')); await userEvent.type(screen.getByLabelText('Part name'), 'C');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][2]).toEqual({ localGeneration: 8 });
});

it('resets an invalid same-ID stock price draft after confirmed discard', async () => {
  const user = userEvent.setup();
  const initial = optionalValuesFixture('v3');
  initial.id = 'p';
  initial.parts = [{ ...fixture('A').parts[0], cutlistId: initial.cutlists[0].id, materialId: 'material-optional', stockId: 'stock-cleared' }];
  initial.materials[0].stocks[0].price = { cents: 100 };
  const savedCopy = structuredClone(initial);
  savedCopy.materials[0].stocks[0].price = { cents: 200 };
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(initial, 1)).mockResolvedValueOnce(success(savedCopy, 2));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { get.mockRestore(); save.mockRestore(); subscribe.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const partName = await screen.findByLabelText('Part name');
  await user.clear(partName); await user.type(partName, 'Changed');
  await screen.findByText(/Newer saved copy available/);
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  expect(screen.getByText('Relabel CAD as EUR without conversion?')).toBeInTheDocument();
  expect(save).toHaveBeenCalledTimes(1);
  const price = screen.getByRole('textbox', { name: /Stock price · Maple · Clear me · CAD per stock piece/ });
  fireEvent.focus(price);
  fireEvent.change(price, { target: { value: '1.005' } });
  await user.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await user.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(screen.queryByText(/Relabel CAD as EUR/)).not.toBeInTheDocument();
  expect(save).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByRole('textbox', { name: /Stock price · Maple · Clear me · CAD per stock piece/ })).toHaveValue('2.00'));
  expect(screen.queryByText(/up to two decimal places/)).not.toBeInTheDocument();
});

it('keeps invalid price text repairable and commits once across keyboard edits', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const actualSave = projectRepository.save.bind(projectRepository);
  const snapshots: Project[] = [];
  const save = vi.spyOn(projectRepository, 'save').mockImplementation((projectKey, document, token) => {
    snapshots.push(document);
    return actualSave(projectKey, document, token);
  });
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const stockField = (stockName: string) => {
    const nameInput = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === stockName);
    if (!nameInput) throw new Error(`Missing stock ${stockName}`);
    return within(nameInput.closest('.stock-editor') as HTMLElement).getByRole('textbox', { name: new RegExp(`Stock price · Maple · ${stockName}`) });
  };
  const price = stockField('Clear me');
  expect(price.closest('.stock-price-field')).toHaveStyle({ gridColumn: '1 / -1', overflowWrap: 'anywhere', minWidth: '0' });
  expect(price).toHaveAccessibleName('Stock price · Maple · Clear me · CAD per stock piece');
  expect(price).toHaveValue('12.34');
  const helpId = price.getAttribute('aria-describedby')?.split(' ')[0];
  expect(helpId && document.getElementById(helpId)).toHaveTextContent(/positive price/);

  await user.click(price);
  expect(price.getAttribute('aria-describedby')).toMatch(/.+ .+/);
  await user.clear(price);
  await user.paste('1.005');
  await user.tab();
  await new Promise(resolve => window.setTimeout(resolve, 25));
  expect(price).toHaveValue('1.005');
  expect(price).toHaveAttribute('aria-invalid', 'true');
  expect(price).toHaveAccessibleDescription(/up to two decimal places/);
  expect(document.activeElement).not.toBe(price);
  const storedAfterInvalidBlur = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(storedAfterInvalidBlur.ok && storedAfterInvalidBlur.value.materials[0].stocks[0].price).toEqual({ cents: 1234 });
  if (!storedAfterInvalidBlur.ok) throw new Error('Project unavailable');
  expect(exportProject(storedAfterInvalidBlur.value)).toBe(exportProject(project));
  expect(optimizeMixedProject(storedAfterInvalidBlur.value)).toEqual(optimizeMixedProject(project));

  await user.click(price);
  await user.clear(price);
  await user.type(price, '1.05');
  await user.keyboard('{Enter}{Tab}');
  await waitFor(async () => expect((await projectRepository.get({ namespaceId: 'local', projectId: project.id })).ok).toBe(true));
  await waitFor(() => expect(snapshots.at(-1)?.materials[0].stocks[0].price).toEqual({ cents: 105 }));
  expect(snapshots.filter(snapshot => snapshot.materials[0].stocks[0].price?.cents === 105)).toHaveLength(1);

  await user.click(price);
  await user.keyboard('{Control>}a{/Control}');
  await user.type(price, '9.99');
  await user.keyboard('{Escape}');
  expect(price).toHaveValue('1.05');
  expect(price).not.toHaveAttribute('aria-invalid', 'true');
  expect(snapshots.some(snapshot => snapshot.materials[0].stocks[0].price?.cents === 999)).toBe(false);
  const afterEscape = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(afterEscape.ok).toBe(true);
  if (!afterEscape.ok) throw new Error('Project unavailable');
  const committed = snapshots.at(-1)!;
  expect(exportProject(afterEscape.value)).toBe(exportProject(committed));
  expect(optimizeMixedProject(afterEscape.value)).toEqual(optimizeMixedProject(committed));
  await user.clear(price);
  await user.type(price, '2.50');
  expect(price).toHaveValue('2.50');
  await user.keyboard('{Enter}');
  expect(price).toHaveValue('2.50');
  await user.clear(price);
  await user.type(price, '3.00');
  await user.tab();
  await waitFor(() => expect(snapshots.at(-1)?.materials[0].stocks[0].price).toEqual({ cents: 300 }));

  const zero = stockField('Keep zero');
  await user.click(zero);
  await user.keyboard('{ArrowUp}{ArrowDown}');
  fireEvent.wheel(zero, { deltaY: -120 });
  expect(zero).toHaveValue('0.00');
  expect(screen.getByText(/Zero entered\. Only owned quantity can be used without a positive price\./)).toBeInTheDocument();
  const populated = stockField('Keep populated');
  await user.click(populated);
  await user.keyboard('{ArrowUp}{ArrowDown}');
  fireEvent.wheel(populated, { deltaY: 120 });
  expect(populated).toHaveValue('3.45');

  const otherProject = optionalValuesFixture('v3');
  otherProject.id = 'other-price-project';
  otherProject.materials[0].stocks[0].price = { cents: 900 };
  expect((await projectRepository.create('local', otherProject)).ok).toBe(true);
  await user.click(price);
  await user.clear(price);
  await user.type(price, '8.88');
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: otherProject.id } });
  await screen.findByRole('heading', { name: 'What are you making?' });
  expect(stockField('Clear me')).toHaveValue('9.00');
});

it('updates contextual price labels for sheet, board-foot and currency changes', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  project.materials[0].stocks[0].widthUm = inch(1).um;
  project.materials[0].stocks[0].thicknessUm = inch(1).um;
  project.materials[0].stocks[1].widthUm = inch(1).um;
  project.materials[0].stocks[1].thicknessUm = inch(1).um;
  project.materials[0].stocks.push({ id: 'stock-reverse', name: 'Reverse basis', length: inch(96), widthUm: inch(12).um, thicknessUm: inch(1).um, price: { cents: 500 }, priceBasis: 'board-foot', ownedQuantity: 0 });
  project.materials[0].stocks.push({ id: 'stock-unpriced', name: 'Unpriced', length: inch(1), widthUm: inch(1).um, thicknessUm: inch(1).um, ownedQuantity: 0 });
  project.materials.push({ id: 'sheet-material', name: 'Plywood', type: 'sheet', stocks: [{ id: 'sheet-stock', name: 'Panel', length: inch(48), widthUm: inch(48).um, ownedQuantity: 0 }] });
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('textbox', { name: 'Stock price · Plywood · Panel · CAD per sheet' });
  const firstStock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me')!.closest('.stock-editor') as HTMLElement;
  await user.click(within(firstStock).getByRole('combobox', { name: 'Stock price basis' }));
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(firstStock).getByRole('textbox', { name: 'Stock price · Maple · Clear me · CAD per stock piece' })).toBeInTheDocument();
  expect(within(firstStock).getByText('Change basis and clear this price?')).toBeInTheDocument();
  const replacementPrice = within(firstStock).getByRole('textbox', { name: 'Stock price · Maple · Clear me · CAD per stock piece' });
  await user.clear(replacementPrice);
  await user.type(replacementPrice, '7.00{Enter}');
  expect(within(firstStock).queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  expect(within(firstStock).getByRole('combobox', { name: 'Stock price basis' })).toHaveTextContent('Per stock piece');
  await user.clear(replacementPrice);
  await user.type(replacementPrice, '12.34{Enter}');
  expect(within(firstStock).queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  await user.click(within(firstStock).getByRole('combobox', { name: 'Stock price basis' }));
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  await user.click(within(firstStock).getByRole('button', { name: 'Change and clear' }));
  expect(within(firstStock).getByRole('combobox', { name: 'Stock price basis' })).toHaveFocus();
  expect(within(firstStock).getByRole('textbox', { name: 'Stock price · Maple · Clear me · CAD per board foot' })).toBeInTheDocument();
  const saveSpy = vi.spyOn(projectRepository, 'save');
  restorers.push(() => saveSpy.mockRestore());
  const zeroStock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Keep zero')!.closest('.stock-editor') as HTMLElement;
  const zeroBasis = within(zeroStock).getByRole('combobox', { name: 'Stock price basis' });
  await user.click(zeroBasis);
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(zeroStock).getByText('Change basis and clear this price?')).toBeInTheDocument();
  await user.click(zeroBasis);
  await user.keyboard('{Escape}');
  expect(zeroBasis).toHaveAttribute('aria-expanded', 'false');
  expect(within(zeroStock).getByText('Change basis and clear this price?')).toBeInTheDocument();
  const escapedBeyondBasis = vi.fn();
  document.addEventListener('keydown', escapedBeyondBasis);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(within(zeroStock).queryByText('Change basis and clear this price?')).not.toBeInTheDocument());
  expect(escapedBeyondBasis).not.toHaveBeenCalled();
  document.removeEventListener('keydown', escapedBeyondBasis);
  expect(zeroBasis).toHaveFocus();
  expect(saveSpy).not.toHaveBeenCalled();
  expect(zeroBasis).toHaveTextContent('Per stock piece');
  expect(within(zeroStock).getByRole('textbox', { name: 'Stock price · Maple · Keep zero · CAD per stock piece' })).toHaveValue('0.00');
  const zeroPrice = within(zeroStock).getByRole('textbox', { name: 'Stock price · Maple · Keep zero · CAD per stock piece' });
  await user.clear(zeroPrice);
  await user.type(zeroPrice, '9.999');
  await user.click(zeroBasis);
  expect(zeroPrice).toHaveAttribute('aria-invalid', 'true');
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(zeroStock).getByRole('alert')).toBeInTheDocument();
  await user.click(within(zeroStock).getByRole('button', { name: 'Change and clear' }));
  expect(within(zeroStock).getByRole('textbox', { name: 'Stock price · Maple · Keep zero · CAD per board foot' })).toHaveValue('');
  expect(within(zeroStock).queryByRole('alert')).not.toBeInTheDocument();
  const adjacentStock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Keep populated')!.closest('.stock-editor') as HTMLElement;
  expect(within(adjacentStock).getByRole('textbox', { name: 'Stock price · Maple · Keep populated · CAD per stock piece' })).toHaveValue('3.45');
  expect(within(adjacentStock).getByRole('combobox', { name: 'Stock price basis' })).toHaveTextContent('Per stock piece');
  const reverseStock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Reverse basis')!.closest('.stock-editor') as HTMLElement;
  const reverseBasis = within(reverseStock).getByRole('combobox', { name: 'Stock price basis' });
  await user.click(reverseBasis);
  await user.click(screen.getByRole('option', { name: 'Per stock piece' }));
  expect(within(reverseStock).getByText('Change basis and clear this price?')).toBeInTheDocument();
  await user.click(within(reverseStock).getByRole('button', { name: 'Change and clear' }));
  expect(reverseBasis).toHaveTextContent('Per stock piece');
  expect(within(reverseStock).getByRole('textbox', { name: 'Stock price · Maple · Reverse basis · CAD per stock piece' })).toHaveValue('');
  expect(within(zeroStock).getByText(/Price unknown/)).toBeInTheDocument();
  const unpricedStock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Unpriced')!.closest('.stock-editor') as HTMLElement;
  const unpricedBasis = within(unpricedStock).getByRole('combobox', { name: 'Stock price basis' });
  const unpricedPrice = within(unpricedStock).getByRole('textbox', { name: 'Stock price · Maple · Unpriced · CAD per stock piece' });
  await user.clear(unpricedPrice);
  await user.type(unpricedPrice, '1.999');
  await user.click(unpricedBasis);
  expect(unpricedPrice).toHaveAttribute('aria-invalid', 'true');
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(unpricedBasis).toHaveTextContent('Per board foot');
  expect(within(unpricedStock).getByRole('textbox', { name: 'Stock price · Maple · Unpriced · CAD per board foot' })).toHaveValue('1.999');
  expect(within(unpricedStock).getByRole('alert')).toBeInTheDocument();
  expect(within(unpricedStock).queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  const sheetStock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Panel')!.closest('.stock-editor') as HTMLElement;
  expect(within(sheetStock).getByRole('combobox', { name: 'Stock price basis' })).toBeDisabled();
  await waitFor(async () => {
    const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const storedZero = saved.value.materials[0].stocks.find(stock => stock.id === 'stock-zero');
      expect(storedZero?.priceBasis).toBe('board-foot');
      expect(storedZero && Object.hasOwn(storedZero, 'price')).toBe(false);
      expect(saved.value.materials[0].stocks.find(stock => stock.id === 'stock-unpriced')?.priceBasis).toBe('board-foot');
      const backup = JSON.parse(exportProject(saved.value)) as Project;
      const backupZero = backup.materials[0].stocks.find(stock => stock.id === 'stock-zero');
      expect(backupZero && Object.hasOwn(backupZero, 'price')).toBe(false);
      const reopened = importProject(exportProject(saved.value));
      expect(reopened.materials[0].stocks.find(stock => stock.id === 'stock-zero')?.price).toBeUndefined();
    }
  });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  expect(screen.getByText('Relabel CAD as EUR without conversion?')).toBeInTheDocument();
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'GBP · Pound sterling' }));
  expect(screen.getByText('Relabel CAD as GBP without conversion?')).toBeInTheDocument();
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'CAD · Canadian dollar' }));
  expect(screen.queryByText('Relabel CAD as EUR without conversion?')).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Project currency' })).toHaveTextContent('CAD · Canadian dollar');
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  await user.keyboard('{Escape}');
  expect(screen.queryByText('Relabel CAD as EUR without conversion?')).not.toBeInTheDocument();
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  await user.click(within(screen.getByText('Relabel CAD as EUR without conversion?').closest('[role="group"]') as HTMLElement).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('combobox', { name: 'Project currency' })).toHaveFocus();
  expect(screen.getByRole('combobox', { name: 'Project currency' })).toHaveTextContent('CAD · Canadian dollar');
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'USD · US dollar' }));
  expect(screen.getByText('Relabel CAD as USD without conversion?')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Stock price · Plywood · Panel · CAD per sheet' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Stock price · Plywood · Panel · USD per sheet' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirm relabel' }));
  expect(screen.getByRole('combobox', { name: 'Project currency' })).toHaveFocus();
  expect(screen.getByRole('textbox', { name: 'Stock price · Plywood · Panel · USD per sheet' })).toBeInTheDocument();
  expect(within(firstStock).getByRole('textbox', { name: 'Stock price · Maple · Clear me · USD per board foot' })).toBeInTheDocument();
});

it('retries a failed basis change without restoring the old piece rate', async () => {
  const user = userEvent.setup();
  const project = pricingProject('linear', { cents: 500 }, 0);
  project.id = crypto.randomUUID();
  project.createdAt = new Date().toISOString();
  project.updatedAt = project.createdAt;
  const stock = project.materials[0].stocks[0];
  stock.name = '12 inch board';
  stock.length = inch(96);
  stock.widthUm = inch(12).um;
  stock.thicknessUm = inch(1).um;
  project.parts = [{ ...project.parts[0], length: inch(12), quantity: 1 }];
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const actualSave = projectRepository.save.bind(projectRepository);
  const attempts: Project[] = [];
  const save = vi.spyOn(projectRepository, 'save')
    .mockImplementationOnce(async (_key, document) => { attempts.push(document); return { ok: false, kind: 'quota' }; })
    .mockImplementation(async (key, document, token) => { attempts.push(document); return actualSave(key, document, token); });
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const stockEditor = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === '12 inch board')!.closest('.stock-editor') as HTMLElement;
  await user.click(within(stockEditor).getByRole('combobox', { name: 'Stock price basis' }));
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  await user.click(within(stockEditor).getByRole('button', { name: 'Change and clear' }));
  expect(await screen.findByText(/Not saved · storage is full/)).toBeInTheDocument();
  expect(save).toHaveBeenCalledTimes(1);
  const failedAttemptStock = attempts[0].materials[0].stocks[0];
  expect(failedAttemptStock.priceBasis).toBe('board-foot');
  expect(Object.hasOwn(failedAttemptStock, 'price')).toBe(false);
  expect(optimizeMixedProject(attempts[0]).linear.totalCostCents).toBe(0);

  const name = within(stockEditor).getByLabelText('Stock name');
  await user.clear(name);
  await user.type(name, '12 inch board retry');
  await waitFor(async () => {
    expect(save.mock.calls.length).toBeGreaterThan(1);
    const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const savedStock = saved.value.materials[0].stocks[0];
      expect(savedStock.name).toBe('12 inch board retry');
      expect(savedStock.priceBasis).toBe('board-foot');
      expect(Object.hasOwn(savedStock, 'price')).toBe(false);
      expect(optimizeMixedProject(saved.value).linear.totalCostCents).toBe(0);
    }
  });
  expect(screen.queryByText(/Not saved · storage is full/)).not.toBeInTheDocument();
});

it('keeps basis confirmations independent across stock rows and restores focus after keyboard confirmation', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  project.materials[0].stocks[0].widthUm = inch(12).um;
  project.materials[0].stocks[0].thicknessUm = inch(1).um;
  project.materials[0].stocks.push({ id: 'stock-second-pending', name: 'Second pending', length: inch(96), widthUm: inch(12).um, thicknessUm: inch(1).um, price: { cents: 800 }, ownedQuantity: 2, quantityLimit: 3 });
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const row = (name: string) => screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === name)!.closest('.stock-editor') as HTMLElement;
  const originalRow = row('Clear me');
  const originalBasis = within(originalRow).getByRole('combobox', { name: 'Stock price basis' });
  await user.click(originalBasis);
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(originalRow).getByText('Change basis and clear this price?')).toBeInTheDocument();
  await user.click(originalBasis);
  await user.click(screen.getByRole('option', { name: 'Per stock piece' }));
  expect(within(originalRow).queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  expect(within(originalRow).getByRole('textbox', { name: /Stock price · Maple · Clear me · CAD per stock piece/ })).toHaveValue('12.34');
  expect(save).not.toHaveBeenCalled();
  for (const name of ['Clear me', 'Second pending']) {
    const stock = row(name);
    await user.click(within(stock).getByRole('combobox', { name: 'Stock price basis' }));
    await user.click(screen.getByRole('option', { name: 'Per board foot' }));
    expect(within(stock).getByText('Change basis and clear this price?')).toBeInTheDocument();
  }
  const first = row('Clear me');
  const firstBasis = within(first).getByRole('combobox', { name: 'Stock price basis' });
  const confirm = within(first).getByRole('button', { name: 'Change and clear' });
  confirm.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(firstBasis).toHaveFocus());
  expect(within(first).queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  expect(within(row('Second pending')).getByText('Change basis and clear this price?')).toBeInTheDocument();
  await waitFor(async () => {
    const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const firstSaved = saved.value.materials[0].stocks.find(stock => stock.id === 'stock-cleared')!;
      const secondSaved = saved.value.materials[0].stocks.find(stock => stock.id === 'stock-second-pending')!;
      expect(firstSaved).toMatchObject({ length: { um: 1_000_000 }, widthUm: inch(12).um, thicknessUm: inch(1).um, ownedQuantity: 1, quantityLimit: 4, priceBasis: 'board-foot' });
      expect(Object.hasOwn(firstSaved, 'price')).toBe(false);
      expect(secondSaved).toMatchObject({ length: inch(96), widthUm: inch(12).um, thicknessUm: inch(1).um, price: { cents: 800 }, ownedQuantity: 2, quantityLimit: 3 });
      expect(Object.hasOwn(secondSaved, 'priceBasis')).toBe(false);
    }
  });
});

it('does not reinterpret a 12×1×96 board price until a board-foot rate is re-entered', async () => {
  const user = userEvent.setup();
  const project = pricingProject('linear', { cents: 500 }, 0);
  project.id = crypto.randomUUID();
  project.createdAt = new Date().toISOString();
  project.updatedAt = project.createdAt;
  const stock = project.materials[0].stocks[0];
  stock.name = '12 × 1 × 96 board';
  stock.length = inch(96);
  stock.widthUm = inch(12).um;
  stock.thicknessUm = inch(1).um;
  project.parts = [{ ...project.parts[0], length: inch(12), quantity: 1 }];
  expect(optimizeMixedProject(project).linear.totalCostCents).toBe(500);
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const stockEditor = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === '12 × 1 × 96 board')!.closest('.stock-editor') as HTMLElement;
  const basis = within(stockEditor).getByRole('combobox', { name: 'Stock price basis' });
  const price = within(stockEditor).getByRole('textbox', { name: /Stock price · Priced material · 12 × 1 × 96 board · CAD per stock piece/ });
  expect(price).toHaveValue('5.00');
  await user.click(basis);
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(stockEditor).getByText('Change basis and clear this price?')).toBeInTheDocument();
  expect(price).toHaveValue('5.00');
  expect((await projectRepository.get({ namespaceId: 'local', projectId: project.id })).ok).toBe(true);
  expect(save).not.toHaveBeenCalled();
  await user.click(within(stockEditor).getByRole('button', { name: 'Change and clear' }));
  await waitFor(async () => {
    const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.value.materials[0].stocks[0].price).toBeUndefined();
      expect(optimizeMixedProject(saved.value).linear.totalCostCents).toBe(0);
      expect(optimizeMixedProject(saved.value).linear.totalCostCents).not.toBe(4000);
    }
  });
  const boardFootPrice = within(stockEditor).getByRole('textbox', { name: /Stock price · Priced material · 12 × 1 × 96 board · CAD per board foot/ });
  await user.type(boardFootPrice, '5.00{Enter}');
  await waitFor(async () => {
    const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(saved.ok).toBe(true);
    if (saved.ok) expect(optimizeMixedProject(saved.value).linear.totalCostCents).toBe(4000);
  });
});

it('clears a pending basis proposal after same-project reload', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  project.id = crypto.randomUUID();
  project.materials[0].stocks[0].widthUm = inch(12).um;
  project.materials[0].stocks[0].thicknessUm = inch(1).um;
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const stockEditor = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me')!.closest('.stock-editor') as HTMLElement;
  await user.click(within(stockEditor).getByRole('combobox', { name: 'Stock price basis' }));
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(stockEditor).getByText('Change basis and clear this price?')).toBeInTheDocument();
  const stockName = within(stockEditor).getByLabelText('Stock name');
  await user.clear(stockName);
  await user.type(stockName, 'Local draft');
  expect(await screen.findByText(/Newer saved copy available/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await user.click(screen.getByRole('button', { name: 'Discard local edits' }));
  await waitFor(() => expect(screen.queryByText(/Newer saved copy available/)).not.toBeInTheDocument());
  const reloadedEditor = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me')!.closest('.stock-editor') as HTMLElement;
  expect(within(reloadedEditor).queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  expect(within(reloadedEditor).getByRole('combobox', { name: 'Stock price basis' })).toHaveTextContent('Per stock piece');
});

it('prunes a pending basis proposal when its stock row is deleted', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  project.materials[0].stocks[0].widthUm = inch(12).um;
  project.materials[0].stocks[0].thicknessUm = inch(1).um;
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const stock = screen.getAllByLabelText('Stock name').find(input => (input as HTMLInputElement).value === 'Clear me')!.closest('.stock-editor') as HTMLElement;
  await user.click(within(stock).getByRole('combobox', { name: 'Stock price basis' }));
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(within(stock).getByText('Change basis and clear this price?')).toBeInTheDocument();
  await user.click(within(stock).getByRole('button', { name: 'Clear me actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
  await user.click(screen.getByRole('button', { name: /^Delete$/ }));
  await waitFor(() => expect(screen.queryByText('Change basis and clear this price?')).not.toBeInTheDocument());
  expect(screen.getAllByLabelText('Stock name').some(input => (input as HTMLInputElement).value === 'Clear me')).toBe(false);
  await waitFor(async () => {
    const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
    expect(saved.ok && saved.value.materials[0].stocks.some(item => item.id === 'stock-cleared')).toBe(false);
  });
});

it('closes the currency list before the second Escape cancels a pending relabel', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  const currency = screen.getByRole('combobox', { name: 'Project currency' });
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  const prompt = 'Relabel CAD as EUR without conversion?';
  expect(screen.getByText(prompt)).toBeInTheDocument();

  await user.click(currency);
  expect(currency).toHaveAttribute('aria-expanded', 'true');
  const closeListOnCapture = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      currency.setAttribute('aria-expanded', 'false');
    }
  };
  currency.addEventListener('keydown', closeListOnCapture, { capture: true, once: true });
  await user.keyboard('{Escape}');
  expect(currency).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText(prompt)).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();

  await user.keyboard('{Escape}');
  expect(screen.queryByText(prompt)).not.toBeInTheDocument();
  expect(currency).toHaveFocus();
  expect(currency).toHaveTextContent('CAD · Canadian dollar');
  expect(save).not.toHaveBeenCalled();
});

it('keeps currency choices local until confirmation and preserves the full latest project payload', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  project.materials[0].stocks[0].widthUm = inch(6).um;
  project.materials[0].stocks[0].thicknessUm = inch(1).um;
  project.materials[0].stocks[0].priceBasis = 'board-foot';
  project.materials[0].stocks[2].ownedQuantity = 0;
  project.materials[0].stocks.push({ id: 'stock-unknown', name: 'Unknown', length: inch(96), ownedQuantity: 2 });
  project.parts = [
    { id: 'legacy-part', name: 'Legacy part', materialId: 'material-optional', cutlistId: project.cutlists[0].id, length: inch(12), quantity: 1 },
    { id: 'fresh-priced-part', name: 'Fresh priced part', materialId: 'material-optional', kind: 'linear', stockId: 'stock-populated', cutlistId: project.cutlists[0].id, length: inch(12), quantity: 1 },
  ];
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const actualSave = projectRepository.save.bind(projectRepository);
  const snapshots: Project[] = [];
  const save = vi.spyOn(projectRepository, 'save').mockImplementation((projectKey, document, token) => {
    snapshots.push(structuredClone(document));
    return actualSave(projectKey, document, token);
  });
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  const tax = screen.getByRole('spinbutton', { name: 'Tax rate' });
  await user.clear(tax);
  await user.type(tax, '8.5');
  await waitFor(() => expect(snapshots.some(snapshot => snapshot.taxRate === 8.5 && snapshot.currency === 'CAD')).toBe(true));
  await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
  const savedBaseline = snapshots.at(-1)!;
  const baselineSaveCount = save.mock.calls.length;
  const currency = screen.getByRole('combobox', { name: 'Project currency' });
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  expect(screen.getByText('Relabel CAD as EUR without conversion?')).toBeInTheDocument();
  expect(snapshots).toHaveLength(baselineSaveCount);
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'GBP · Pound sterling' }));
  expect(screen.getByText('Relabel CAD as GBP without conversion?')).toBeInTheDocument();
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'CAD · Canadian dollar' }));
  expect(screen.queryByText(/Relabel CAD as GBP/)).not.toBeInTheDocument();
  expect(snapshots).toHaveLength(baselineSaveCount);
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  await user.keyboard('{Escape}');
  expect(screen.queryByText(/Relabel CAD as EUR/)).not.toBeInTheDocument();
  expect(snapshots).toHaveLength(baselineSaveCount);
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  const prompt = screen.getByText('Relabel CAD as EUR without conversion?');
  await user.click(within(prompt.closest('[role="group"]') as HTMLElement).getByRole('button', { name: 'Cancel' }));
  expect(snapshots).toHaveLength(baselineSaveCount);
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  await user.clear(tax);
  await user.type(tax, '9.5');
  await waitFor(() => expect(snapshots.some(snapshot => snapshot.taxRate === 9.5 && snapshot.currency === 'CAD')).toBe(true));
  await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
  expect(screen.getByText('Relabel CAD as EUR without conversion?')).toBeInTheDocument();
  await user.click(currency);
  await user.click(screen.getByRole('option', { name: 'GBP · Pound sterling' }));
  expect(screen.getByText('Relabel CAD as GBP without conversion?')).toBeInTheDocument();
  await user.tab();
  expect(within(screen.getByText(/Relabel CAD as GBP/).closest('[role="group"]') as HTMLElement).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Confirm relabel' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(currency).toHaveFocus();
  await waitFor(() => expect(snapshots.some(snapshot => snapshot.taxRate === 9.5 && snapshot.currency === 'GBP')).toBe(true));
  await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument());
  const confirmed = snapshots.filter(snapshot => snapshot.currency === 'GBP');
  expect(confirmed).toHaveLength(1);
  const expected: Project = { ...savedBaseline, taxRate: 9.5, currency: 'GBP' };
  const omitMetadata = (document: Project) => Object.fromEntries(Object.entries(document).filter(([key]) => key !== 'updatedAt'));
  expect(omitMetadata(confirmed[0])).toEqual(omitMetadata(expected));
  expect(confirmed[0].materials[0].stocks.map(stock => stock.price?.cents ?? null)).toEqual([1234, 0, 345, null]);
  expect(confirmed[0].materials[0].stocks.map(stock => stock.ownedQuantity)).toEqual([1, 0, 0, 2]);
  expect(confirmed[0].materials[0].stocks[0].priceBasis).toBe('board-foot');
  const totalsBefore = optimizeMixedProject(expected);
  const reopened = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(reopened.ok).toBe(true);
  if (!reopened.ok) throw new Error('Expected confirmed project to reopen.');
  expect(omitMetadata(reopened.value)).toEqual(omitMetadata(expected));
  const totalsAfter = optimizeMixedProject(reopened.value);
  expect(totalsAfter.linear.totalCostCents).toBe(totalsBefore.linear.totalCostCents);
  expect(totalsAfter.sheets.totalCostCents).toBe(totalsBefore.sheets.totalCostCents);
  expect(totalsAfter.linear.plans.map(plan => [plan.stockCount, plan.ownedUsed, plan.costCents])).toEqual(totalsBefore.linear.plans.map(plan => [plan.stockCount, plan.ownedUsed, plan.costCents]));
  const summarizeProjectTotals = (document: Project) => {
    const result = optimizeMixedProject(document);
    const pretaxCents = result.linear.totalCostCents + result.sheets.totalCostCents;
    const taxCents = Math.round(pretaxCents * (document.taxRate ?? 0) / 100);
    return { pretaxCents, taxCents, totalCents: pretaxCents + taxCents };
  };
  expect(summarizeProjectTotals(expected).pretaxCents).toBeGreaterThan(0);
  expect(summarizeProjectTotals(reopened.value)).toEqual(summarizeProjectTotals(expected));
});

it('discards a pending currency relabel when switching projects', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  const other = fixture('Other project', 'other-currency-project');
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  expect((await projectRepository.create('local', other)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  restorers.push(() => save.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'GBP · Pound sterling' }));
  expect(screen.getByText('Relabel CAD as GBP without conversion?')).toBeInTheDocument();
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: other.id } });
  await screen.findByDisplayValue('Other project');
  expect(screen.queryByText(/Relabel CAD as GBP/)).not.toBeInTheDocument();
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: project.id } });
  await screen.findByRole('heading', { name: 'What are you making?' });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  expect(screen.queryByText(/Relabel CAD as GBP/)).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Project currency' })).toHaveTextContent('CAD · Canadian dollar');
  expect(save).not.toHaveBeenCalled();
});

it('invalidates a pending currency proposal when a same-ID restore changes the committed currency', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const replacement = { ...structuredClone(project), currency: 'USD' as const };
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  expect(screen.getByText('Relabel CAD as EUR without conversion?')).toBeInTheDocument();
  await user.upload(screen.getByLabelText('Replace project from JSON'), new File([exportProject(replacement)], 'replacement.json', { type: 'application/json' }));
  await user.click(await screen.findByRole('button', { name: 'Replace project' }));
  await waitFor(() => expect(screen.queryByText(/Relabel CAD as EUR/)).not.toBeInTheDocument());
  expect(screen.getByRole('combobox', { name: 'Project currency' })).toHaveTextContent('USD · US dollar');
});

it('clears an invalid same-ID price draft when replacing a project from JSON', async () => {
  const user = userEvent.setup();
  const project = optionalValuesFixture('v3');
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const replacement = structuredClone(project);
  replacement.materials[0].stocks[0].price = { cents: 200 };
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const price = await screen.findByRole('textbox', { name: 'Stock price · Maple · Clear me · CAD per stock piece' });
  await user.click(screen.getByRole('tab', { name: 'Currency & tax' }));
  await user.click(screen.getByRole('combobox', { name: 'Project currency' }));
  await user.click(screen.getByRole('option', { name: 'EUR · Euro' }));
  expect(screen.getByText('Relabel CAD as EUR without conversion?')).toBeInTheDocument();
  await user.clear(price); await user.type(price, '1.005');
  await user.upload(screen.getByLabelText('Replace project from JSON'), new File([exportProject(replacement)], 'replacement.json', { type: 'application/json' }));
  await user.click(await screen.findByRole('button', { name: 'Replace project' }));
  expect(screen.queryByText(/Relabel CAD as EUR/)).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Stock price · Maple · Clear me · CAD per stock piece' })).toHaveValue('2.00'));
  expect(screen.queryByText(/up to two decimal places/)).not.toBeInTheDocument();
});

it('clears backup failure feedback when switching projects', async () => {
  const get = vi.spyOn(projectRepository, 'get')
    .mockResolvedValueOnce(success(fixture('First'), 1))
    .mockResolvedValueOnce(success(fixture('Second', 'q'), 2));
  const serialize = vi.spyOn(plannerModel, 'exportProject').mockImplementation(() => { throw new Error('serialization failed'); });
  restorers.push(() => { get.mockRestore(); serialize.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await userEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));
  expect(await screen.findByText('Backup failed. Check unsaved fields.')).toBeInTheDocument();
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'q' } });
  await screen.findByDisplayValue('Second');
  expect(screen.queryByText('Backup failed. Check unsaved fields.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export JSON' })).not.toHaveAttribute('aria-describedby');
});

it('clears backup failure feedback after replacing the current project', async () => {
  const project = fixture('Before replacement', crypto.randomUUID());
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const replacement = fixture('After replacement');
  const serialize = vi.spyOn(plannerModel, 'exportProject').mockImplementationOnce(() => { throw new Error('serialization failed'); });
  restorers.push(() => serialize.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await userEvent.click(await screen.findByRole('button', { name: 'Export JSON' }));
  expect(await screen.findByText('Backup failed. Check unsaved fields.')).toBeInTheDocument();

  const backupFile = new File([exportProject(replacement)], 'replacement.json', { type: 'application/json' });
  await userEvent.upload(screen.getByLabelText('Replace project from JSON'), backupFile);
  await userEvent.click(await screen.findByRole('button', { name: 'Replace project' }));

  expect(await screen.findByLabelText('Part name')).toHaveValue('After replacement');
  expect(screen.queryByText('Backup failed. Check unsaved fields.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export JSON' })).not.toHaveAttribute('aria-describedby');
});

it('keeps conflict draft and reports a failed confirmed reload', async () => {
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockResolvedValueOnce({ ok: false, kind: 'storage-failure' }).mockResolvedValueOnce(success(fixture('B'), 8));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn()); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const count = await screen.findByRole('textbox', { name: 'Part quantity · 1: A' });
  await userEvent.clear(count);
  await userEvent.type(count, '2.9');
  await userEvent.keyboard('{Enter}');
  await userEvent.type(await screen.findByLabelText('Part name'), ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByText(/could not be reloaded/)).toBeInTheDocument();
  expect(count).toHaveValue('2.9');
  expect(count).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Part name')).toHaveValue('A edit');
  expect(screen.getByText('Newer saved copy available. Export your edits before reloading.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByLabelText('Part name')).toHaveValue('B');
  expect(screen.getByRole('textbox', { name: 'Part quantity · 1: B' })).toHaveValue('1');
});

it('cancels a quota-notification discard without reading or writing and focuses reload', async () => {
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(fixture('A'), 4));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'quota' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); }); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.clear(input); await userEvent.type(input, 'Edited');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(7));
  act(() => notify([key]));
  await waitFor(() => expect(screen.getByText('Newer saved copy available. Export your edits before reloading.')).toHaveAttribute('role', 'alert'));
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(within(screen.getByRole('region', { name: 'Saved copy conflict' })).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Reload saved copy' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Export JSON' })).toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('Edited');
  expect(get).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(7);
});

it('retains edits typed during confirmed reload and rejects the stale result', async () => {
  const reload = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockReturnValueOnce(reload.promise);
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn()); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name'); await userEvent.type(input, ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  const discard = screen.getByRole('button', { name: 'Discard local edits' });
  fireEvent.click(discard);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await userEvent.type(screen.getByLabelText('Part name'), ' later');
  await act(async () => { reload.resolve(success(fixture('B'), 8)); await reload.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('A edit later');
  expect(await screen.findByText(/changed while reloading/)).toBeInTheDocument();
  expect(screen.getByText('Newer saved copy available. Export your edits before reloading.')).toBeInTheDocument();
});

it('invalidates a reload when a competing save notification arrives', async () => {
  const reload = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockReturnValueOnce(reload.promise);
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); }); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name'); await userEvent.type(input, ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  fireEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  act(() => notify([key]));
  await act(async () => { reload.resolve(success(fixture('B'), 8)); await reload.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('A edit');
  expect(await screen.findByText(/changed while reloading/)).toBeInTheDocument();
  expect(screen.getByText('Newer saved copy available. Export your edits before reloading.')).toBeInTheDocument();
});

it('cancels a confirmed reload in flight and ignores its late result', async () => {
  const lateReload = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockReturnValueOnce(lateReload.promise).mockResolvedValueOnce(success(fixture('Current saved copy'), 9));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn()); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name'); await userEvent.type(input, ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  fireEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  const cancel = within(screen.getByRole('region', { name: 'Saved copy conflict' })).getByRole('button', { name: 'Cancel' });
  expect(cancel).toBeEnabled();
  await userEvent.click(cancel);
  expect(screen.getByRole('button', { name: 'Reload saved copy' })).toHaveFocus();
  await act(async () => { lateReload.resolve(success(fixture('Stale saved copy'), 8)); await lateReload.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('A edit');
  expect(screen.getByText('Newer saved copy available. Export your edits before reloading.')).toBeInTheDocument();
  expect(screen.queryByText(/changed while reloading|could not be reloaded/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByLabelText('Part name')).toHaveValue('Current saved copy');
});

it('keeps stale reload completions from changing the next p session', async () => {
  const staleReload = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get')
    .mockResolvedValueOnce(success(fixture('Original P'), 1))
    .mockReturnValueOnce(staleReload.promise)
    .mockResolvedValueOnce(success(fixture('Project Q', 'q'), 2))
    .mockResolvedValueOnce(success(fixture('Current P'), 3))
    .mockResolvedValueOnce(success(fixture('Reloaded P'), 4));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const listeners: Array<(changed: ProjectKey[]) => void> = [];
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { listeners.push(listener); return vi.fn(); }); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await userEvent.type(await screen.findByLabelText('Part name'), ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  fireEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'q' } });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Project Q');
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'p' } });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Current P');
  await userEvent.type(screen.getByLabelText('Part name'), ' edit');
  await act(async () => listeners[2]([key]));
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  fireEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(5));
  await act(async () => { staleReload.resolve(success(fixture('Stale P'), 9)); await staleReload.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Reloaded P');
  expect(screen.queryByText(/could not be reloaded|changed while reloading/)).not.toBeInTheDocument();
});

it('guards repeat discard submissions synchronously and waits for reads to become idle', async () => {
  const refresh = deferred<ReadResult<Project>>();
  const reload = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockReturnValueOnce(refresh.promise).mockReturnValueOnce(reload.promise);
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); }); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  act(() => notify([key])); await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await userEvent.type(input, ' edit');
  act(() => notify([key]));
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  fireEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByText(/Wait for the current project read/)).toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(2);
  await act(async () => { refresh.resolve(success(fixture('External'), 5)); await refresh.promise; });
  const discard = screen.getByRole('button', { name: 'Discard local edits' });
  fireEvent.click(discard);
  fireEvent.click(discard);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
  await act(async () => { reload.resolve(success(fixture('B'), 8)); await reload.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('B');
});

it('retains the draft and offers retry when the saved project is missing', async () => {
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockResolvedValueOnce({ ok: false, kind: 'not-found' });
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn()); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await userEvent.type(await screen.findByLabelText('Part name'), ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByText(/saved project is no longer available/)).toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('A edit');
  expect(screen.getByRole('button', { name: 'Reload saved copy' })).toBeInTheDocument();
});

it('focuses Add part after reloading a saved copy with no parts', async () => {
  const noParts = fixture('Empty saved copy'); noParts.parts = [];
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('A'), 4)).mockResolvedValueOnce(success(noParts, 8));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn()); restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) }); await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await userEvent.type(await screen.findByLabelText('Part name'), ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByText('Add parts to start planning your cuts.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: '＋ Add part' })).toHaveFocus());
});

it('ignores unrelated notifications and adopts a clean refresh', async () => {
  const refresh = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture('Original'), 1)).mockReturnValueOnce(refresh.promise);
  const serialize = vi.spyOn(plannerModel, 'exportProject').mockImplementationOnce(() => { throw new Error('serialization failed'); });
  restorers.push(() => { get.mockRestore(); serialize.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  expect(await screen.findByLabelText('Part name')).toHaveValue('Original');
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  expect(screen.getByText('Backup failed. Check unsaved fields.')).toBeInTheDocument();
  act(() => notify([{ namespaceId: 'local', projectId: 'unrelated' }]));
  expect(get).toHaveBeenCalledTimes(1);
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await act(async () => { refresh.resolve(success(fixture('Refreshed'), 2)); await refresh.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Refreshed');
  expect(screen.queryByText('Backup failed. Check unsaved fields.')).not.toBeInTheDocument();
});

it('rechecks a refresh interrupted by an edit after that edit settles', async () => {
  const refresh = deferred<ReadResult<Project>>();
  const afterSave = deferred<ReadResult<Project>>();
  const save = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture(''), 4)).mockReturnValueOnce(refresh.promise).mockReturnValueOnce(afterSave.promise);
  const saveSpy = vi.spyOn(projectRepository, 'save').mockReturnValue(save.promise);
  restorers.push(() => { get.mockRestore(); saveSpy.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await userEvent.type(input, 'X');
  await act(async () => { refresh.resolve(success(fixture('External stale'), 5)); await refresh.promise; });
  await act(async () => { save.resolve({ ok: true, value: fixture('X'), token: { localGeneration: 5 } }); await save.promise; });
  await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
  await act(async () => { afterSave.resolve(success(fixture('External latest'), 6)); await afterSave.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('External latest');
});

it('marks an interrupted notification as a conflict when the following save fails', async () => {
  const refresh = deferred<ReadResult<Project>>();
  const failedSave = deferred<{ ok: false; kind: 'quota' }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture(''), 4)).mockReturnValueOnce(refresh.promise);
  const save = vi.spyOn(projectRepository, 'save').mockReturnValue(failedSave.promise);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await userEvent.type(input, 'X');
  await act(async () => { refresh.resolve(success(fixture('External'), 5)); await refresh.promise; });
  await act(async () => { failedSave.resolve({ ok: false, kind: 'quota' }); await failedSave.promise; });
  expect(await screen.findByText(/Conflict · newer project data exists/)).toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('X');
});

it('marks an interrupted notification as a conflict when the read rejects and the save fails', async () => {
  const refresh = deferred<ReadResult<Project>>();
  const failedSave = deferred<{ ok: false; kind: 'quota' }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture(''), 4)).mockReturnValueOnce(refresh.promise);
  const save = vi.spyOn(projectRepository, 'save').mockReturnValue(failedSave.promise);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await userEvent.type(input, 'X');
  await act(async () => { refresh.reject(new Error('read failed')); await refresh.promise.catch(() => undefined); });
  await act(async () => { failedSave.resolve({ ok: false, kind: 'quota' }); await failedSave.promise; });
  expect(await screen.findByText(/Conflict · newer project data exists/)).toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('X');
});

it('coalesces a notification during a successful save and refreshes once the queue drains', async () => {
  const refreshed = deferred<ReadResult<Project>>();
  const save = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(fixture(''), 4)).mockReturnValueOnce(refreshed.promise);
  const saveSpy = vi.spyOn(projectRepository, 'save').mockReturnValue(save.promise);
  restorers.push(() => { get.mockRestore(); saveSpy.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.type(input, 'X');
  await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
  act(() => notify([key]));
  await act(async () => { save.resolve({ ok: true, value: fixture('X'), token: { localGeneration: 5 } }); await save.promise; });
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await act(async () => { refreshed.resolve(success(fixture('External latest'), 6)); await refreshed.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('External latest');
});

it('turns a dirty external notification into a conflict after quota and keeps Conflict through later edits', async () => {
  const save = deferred<{ ok: false; kind: 'quota' }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(fixture(''), 4));
  const saveSpy = vi.spyOn(projectRepository, 'save').mockReturnValue(save.promise);
  restorers.push(() => { get.mockRestore(); saveSpy.mockRestore(); });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.type(input, '1');
  await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
  act(() => notify([key]));
  await act(async () => { save.resolve({ ok: false, kind: 'quota' }); await save.promise; });
  await waitFor(() => expect(screen.getByText(/Conflict · newer project data exists/)).toBeInTheDocument());
  await userEvent.type(screen.getByLabelText('Part name'), '2');
  expect(screen.getByText(/Conflict · newer project data exists/)).toBeInTheDocument();
  expect(saveSpy).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Part name')).toHaveValue('12');
});

it('keeps queued writes on their original project across p to q to p navigation', async () => {
  const first = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const second = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const get = vi.spyOn(projectRepository, 'get')
    .mockResolvedValueOnce(success(fixture('', 'p'), 4))
    .mockResolvedValueOnce(success(fixture('Project Q', 'q'), 1))
    .mockResolvedValueOnce(success(fixture('12', 'p'), 6));
  const save = vi.spyOn(projectRepository, 'save').mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.type(input, '1');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  await userEvent.type(input, '2');
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'q' } });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Project Q');
  await act(async () => { first.resolve({ ok: true, value: fixture('1'), token: { localGeneration: 5 } }); await first.promise; });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[0][0].projectId).toBe('p');
  expect(save.mock.calls[1][0].projectId).toBe('p');
  expect(save.mock.calls[1][2]).toEqual({ localGeneration: 5 });
  await act(async () => { second.resolve({ ok: true, value: fixture('12'), token: { localGeneration: 6 } }); await second.promise; });
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'p' } });
  expect(await screen.findByLabelText('Part name')).toHaveValue('12');
});

it('does not let an earlier rejected save status mask newer queued work', async () => {
  const first = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const second = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(fixture(''), 4));
  const save = vi.spyOn(projectRepository, 'save').mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Part name');
  await userEvent.type(input, '1');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  await userEvent.type(input, '2');
  await act(async () => { first.reject(new Error('storage unavailable')); await first.promise.catch(() => undefined); });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(screen.getByText('Saving…')).toBeInTheDocument();
  await act(async () => { second.resolve({ ok: true, value: fixture('12'), token: { localGeneration: 5 } }); await second.promise; });
  expect(screen.getByText('Saved')).toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('12');
});

it('ignores late reads from the first p session after p to q to p navigation', async () => {
  const oldP = deferred<ReadResult<Project>>();
  const currentP = deferred<ReadResult<Project>>();
  const get = vi.spyOn(projectRepository, 'get')
    .mockReturnValueOnce(oldP.promise)
    .mockResolvedValueOnce(success(fixture('Project Q', 'q'), 2))
    .mockReturnValueOnce(currentP.promise);
  restorers.push(() => get.mockRestore());
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'q' } });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Project Q');
  await router.navigate({ to: '/projects/$projectId/cutlist', params: { projectId: 'p' } });
  await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
  await act(async () => { currentP.resolve(success(fixture('Current P'), 3)); await currentP.promise; });
  expect(await screen.findByLabelText('Part name')).toHaveValue('Current P');
  await act(async () => { oldP.resolve(success(fixture('Old P'), 1)); await oldP.promise; });
  expect(screen.getByLabelText('Part name')).toHaveValue('Current P');
});

it('preserves a later manual edit when a reviewed save succeeds', async () => {
  const first = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const second = deferred<{ ok: true; value: Project; token: { localGeneration: number } }>();
  const project = designFixture();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 4));
  let generation = 4;
  const save = vi.spyOn(projectRepository, 'save').mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise).mockImplementation(async (_key, document, expected) => {
    generation = expected.localGeneration + 1;
    return { ok: true, value: document, token: { localGeneration: generation } };
  });
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByLabelText('Part name');
  await userEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
  const decision = await screen.findByRole('combobox', { name: 'Decision for New Board' });
  fireEvent.click(decision);
  fireEvent.click(await screen.findByRole('option', { name: 'Apply design values' }));
  await userEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const partName = screen.getByLabelText('Part name');
  await userEvent.clear(partName);
  await act(async () => { first.resolve({ ok: true, value: save.mock.calls[0][1], token: { localGeneration: 5 } }); await first.promise; });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText('Part name')).toHaveValue('');
  expect(screen.getByText('Saving…')).toBeInTheDocument();
  await act(async () => { second.resolve({ ok: true, value: save.mock.calls[1][1], token: { localGeneration: 6 } }); await second.promise; });
});

it('keeps a failed reviewed save staged without marking the document dirty', async () => {
  const project = designFixture();
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 4));
  const save = vi.spyOn(projectRepository, 'save')
    .mockResolvedValueOnce({ ok: false, kind: 'quota' })
    .mockImplementation(async (_key, document, expected) => ({ ok: true, value: document, token: { localGeneration: expected.localGeneration + 1 } }));
  restorers.push(() => { get.mockRestore(); save.mockRestore(); });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => subscribe.mockRestore());
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  expect(await screen.findByLabelText('Part name')).toHaveValue('Manual');
  await userEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
  fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for New Board' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Apply design values' }));
  await userEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));
  expect(await screen.findByText(/The cutlist update was not saved/i)).toBeInTheDocument();
  expect(screen.getByLabelText('Part name')).toHaveValue('Manual');
  await userEvent.type(screen.getByLabelText('Part name'), 'X');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][2]).toEqual({ localGeneration: 4 });
});

it('validates part counts as drafts and persists only the exact committed integer', async () => {
  const project = fixture('Repeated part');
  project.parts.push({ ...project.parts[0], id: 'part-2' });
  project.id = crypto.randomUUID();
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const actualSave = projectRepository.save.bind(projectRepository);
  const save = vi.spyOn(projectRepository, 'save').mockImplementation((projectKey, document, token) => actualSave(projectKey, document, token));
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { subscribe.mockRestore(); save.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const count = await screen.findByRole('textbox', { name: 'Part quantity · 1: Repeated part' });
  await userEvent.clear(count);
  await userEvent.type(count, '2.9');
  await userEvent.keyboard('{Enter}');
  expect(count).toHaveValue('2.9');
  expect(count).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByText('Enter a whole number from 1 to 10000.')).toBeInTheDocument();
  expect(count).toHaveAttribute('aria-invalid', 'true');
  expect(save).not.toHaveBeenCalled();
  await userEvent.clear(count);
  await userEvent.type(count, '10001');
  await userEvent.tab();
  expect(count).toHaveValue('10001');
  expect(save).not.toHaveBeenCalled();
  await userEvent.clear(count);
  await userEvent.type(count, '2');
  await userEvent.keyboard('{ArrowUp}');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const saved = save.mock.calls[0][1];
  expect(saved.parts[0].quantity).toBe(3);
  expect(saved.parts[1].quantity).toBe(1);
  expect(importProject(exportProject(saved)).parts.map(part => part.quantity)).toEqual([3, 1]);
  expect(count).toHaveValue('3');
  const persisted = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(persisted.ok && persisted.value.parts.map(part => part.quantity)).toEqual([3, 1]);
  cleanup();
  const reloadedRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await reloadedRouter.load();
  render(<ThemeProvider><RouterProvider router={reloadedRouter}/></ThemeProvider>);
  expect(await screen.findByRole('textbox', { name: 'Part quantity · 1: Repeated part' })).toHaveValue('3');
  expect(screen.getByRole('textbox', { name: 'Part quantity · 2: Repeated part' })).toHaveValue('1');
});

it('persists optional count absence as a missing key and keeps explicit zero', async () => {
  const project = optionalValuesFixture('v3');
  project.id = crypto.randomUUID();
  project.parts = [
    { id: 'legacy-part', name: 'Legacy part', materialId: '', cutlistId: project.cutlists[0].id, length: inch(1), quantity: 4 },
    { id: 'fresh-part', name: 'Fresh part', materialId: 'material-optional', kind: 'linear', stockId: 'stock-zero', cutlistId: project.cutlists[0].id, length: inch(1), quantity: 1 },
  ];
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { subscribe.mockRestore(); save.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  await screen.findByRole('heading', { name: 'What are you making?' });
  const limit = await screen.findByRole('textbox', { name: 'Stock purchase limit · 1: Maple · 1: Clear me' });
  await userEvent.clear(limit);
  await userEvent.tab();
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const persisted = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(persisted.ok).toBe(true);
  if (!persisted.ok) throw new Error('Expected saved project');
  expect(persisted.value.parts.map(part => ({ id: part.id, quantity: part.quantity }))).toEqual([
    { id: 'legacy-part', quantity: 4 }, { id: 'fresh-part', quantity: 1 },
  ]);
  expect(save.mock.calls[0][1].parts.map(part => ({ id: part.id, quantity: part.quantity }))).toEqual([
    { id: 'legacy-part', quantity: 4 }, { id: 'fresh-part', quantity: 1 },
  ]);
  expect(persisted.value.materials[0].stocks[0]).not.toHaveProperty('quantityLimit');
  const serialized = exportProject(persisted.value);
  const parsed = JSON.parse(serialized) as Project;
  expect(Object.hasOwn(parsed.materials[0].stocks[0], 'quantityLimit')).toBe(false);
  expect(parsed.materials[0].stocks[1].quantityLimit).toBe(0);
  expect(importProject(serialized).materials[0].stocks[1].quantityLimit).toBe(0);
});

it('rejects every malformed count form and preserves boundary values across all three fields', async () => {
  const project = fixture('Repeat');
  project.id = crypto.randomUUID();
  for (const invalidQuantity of [2.9, 10001]) {
    const invalid = structuredClone(project);
    invalid.parts[0].quantity = invalidQuantity;
    expect(() => importProject(JSON.stringify(invalid))).toThrow(/invalid-part/i);
  }
  project.parts.push({ ...project.parts[0], id: 'part-2' });
  project.materials = [{ id: 'm', name: 'Maple', type: 'linear', stocks: [
    { id: 's', name: 'Board', length: inch(96), price: { cents: 1000 }, ownedQuantity: 1, quantityLimit: 2 },
  ] }];
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { subscribe.mockRestore(); save.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const first = await screen.findByRole('textbox', { name: 'Part quantity · 1: Repeat' });
  const repeated = screen.getByRole('textbox', { name: 'Part quantity · 2: Repeat' });
  const owned = screen.getByRole('textbox', { name: 'Owned stock quantity · 1: Maple · 1: Board' });
  const limit = screen.getByRole('textbox', { name: 'Stock purchase limit · 1: Maple · 1: Board' });
  await userEvent.clear(first);
  await userEvent.keyboard('{Enter}');
  expect(first).toHaveValue('');
  expect(first).toHaveAttribute('aria-invalid', 'true');
  expect(save).not.toHaveBeenCalled();
  for (const invalid of ['0', '2.9', '-1', '10001', '9'.repeat(80)]) {
    await userEvent.clear(first);
    await userEvent.type(first, invalid);
    await userEvent.keyboard('{Enter}');
    expect(first).toHaveValue(invalid);
    expect(first).toHaveAttribute('aria-invalid', 'true');
    expect(projectRepository.save).not.toHaveBeenCalled();
  }
  await userEvent.clear(first);
  await userEvent.type(first, '10000');
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(first).toHaveValue('10000');
  for (const control of [owned, limit]) {
    await userEvent.clear(control);
    await userEvent.type(control, '-1');
    await userEvent.keyboard('{ArrowDown}');
    expect(control).toHaveValue('-1');
    expect(control).toHaveAttribute('aria-invalid', 'true');
  }
  await userEvent.clear(owned);
  await userEvent.type(owned, '10000');
  await userEvent.keyboard('{Enter}');
  await userEvent.clear(limit);
  await userEvent.type(limit, '0');
  await userEvent.keyboard('{Enter}');
  expect(owned).toHaveValue('10000');
  expect(limit).toHaveValue('0');
  expect(repeated).toHaveValue('1');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
  const saved = save.mock.calls.at(-1)![1];
  expect(saved.parts[0].quantity).toBe(10000);
  expect(saved.parts[1].quantity).toBe(1);
  expect(saved.materials[0].stocks[0].ownedQuantity).toBe(10000);
  expect(saved.materials[0].stocks[0].quantityLimit).toBe(0);
  const persisted = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(persisted.ok && persisted.value.parts.map(part => part.quantity)).toEqual([10000, 1]);
  expect(persisted.ok && persisted.value.materials[0].stocks[0]).toMatchObject({ ownedQuantity: 10000, quantityLimit: 0 });
});

it('keeps count edits local until commit, supports Escape, and steps from a valid draft once', async () => {
  const project = optionalValuesFixture('v3');
  project.name = 'Stepped';
  project.id = crypto.randomUUID();
  project.parts = [
    { id: 'part', name: 'Stepped', materialId: 'material-optional', cutlistId: project.cutlists[0].id, length: inch(8), quantity: 1 },
    { id: 'part-2', name: 'Second', materialId: 'material-optional', cutlistId: project.cutlists[0].id, length: inch(8), quantity: 1 },
  ];
  project.materials[0].stocks[0].length = inch(12);
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const save = vi.spyOn(projectRepository, 'save');
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { subscribe.mockRestore(); save.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const count = await screen.findByRole('textbox', { name: 'Part quantity · 1: Stepped' });
  const baseline = document.getElementById('cut-plan-heading');
  const planBeforeDraft = document.querySelector('.result-panel')?.textContent;
  await userEvent.clear(count);
  await userEvent.type(count, '2.9');
  await userEvent.keyboard('{Enter}');
  expect(screen.getByText('Editing quantity · plan uses the previous value')).toBeInTheDocument();
  expect(baseline).toBeInTheDocument();
  expect(document.querySelector('.result-panel')?.textContent).toBe(planBeforeDraft);
  expect(save).not.toHaveBeenCalled();
  const otherCount = screen.getByRole('textbox', { name: 'Part quantity · 2: Second' });
  await userEvent.clear(otherCount);
  await userEvent.type(otherCount, '2');
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(save.mock.calls.length).toBeGreaterThanOrEqual(1));
  const recalculatedPlan = document.querySelector('.result-panel')?.textContent;
  expect(recalculatedPlan).not.toBe(planBeforeDraft);
  expect(count).toHaveValue('2.9');
  expect(count).toHaveAttribute('aria-invalid', 'true');
  expect(save.mock.calls.at(-1)![1].parts.map(part => part.quantity)).toEqual([1, 2]);
  const persistedWhileDraftInvalid = await projectRepository.get({ namespaceId: 'local', projectId: project.id });
  expect(persistedWhileDraftInvalid.ok && persistedWhileDraftInvalid.value.parts.map(part => part.quantity)).toEqual([1, 2]);
  expect(document.querySelector('.result-panel')?.textContent).toBe(recalculatedPlan);
  await userEvent.click(count);
  await userEvent.keyboard('{Escape}');
  expect(count).toHaveValue('1');
  await userEvent.clear(count);
  await userEvent.type(count, '2');
  await userEvent.keyboard('{Enter}');
  await userEvent.tab();
  await waitFor(() => expect(save.mock.calls.length).toBeGreaterThanOrEqual(2));
  expect(save.mock.calls.at(-1)![1].parts[0].quantity).toBe(2);
});

it('blocks invalid button steps, clamps repeated maximum steps, and exercises drag stepping', async () => {
  const project = fixture('Gestures');
  project.parts[0].quantity = 10000;
  const actualSave = projectRepository.save.bind(projectRepository);
  const save = vi.spyOn(projectRepository, 'save').mockImplementation((projectKey, document, token) => actualSave(projectKey, document, token));
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 1));
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { get.mockRestore(); subscribe.mockRestore(); save.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const count = await screen.findByRole('textbox', { name: 'Part quantity · 1: Gestures' });
  const stepper = count.closest('.number-stepper') as HTMLElement;
  const increase = within(stepper).getByRole('button', { name: 'Increase Part quantity · 1: Gestures' });
  await userEvent.click(increase);
  await userEvent.click(increase);
  expect(count).toHaveValue('10000');
  expect(save).not.toHaveBeenCalled();
  await userEvent.clear(count);
  await userEvent.type(count, 'bad');
  await userEvent.click(increase);
  expect(count).toHaveValue('bad');
  expect(count).toHaveAttribute('aria-invalid', 'true');
  expect(save).not.toHaveBeenCalled();
  const grip = within(stepper).getByRole('button', { name: 'Drag to adjust Part quantity · 1: Gestures' });
  await userEvent.pointer([
    { keys: '[MouseLeft>]', target: grip, coords: { x: 200, y: 20 } },
    { coords: { x: 200, y: 0 } },
    { keys: '[/MouseLeft]' },
  ]);
  expect(count).toHaveValue('bad');
  expect(save).not.toHaveBeenCalled();
  await userEvent.clear(count);
  await userEvent.type(count, '1');
  await userEvent.pointer([
    { keys: '[MouseLeft>]', target: grip, coords: { x: 200, y: 20 } },
    { coords: { x: 200, y: 0 } },
    { keys: '[/MouseLeft]' },
  ]);
  expect(count).toHaveValue('3');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][1].parts[0].quantity).toBe(3);
});

it('keeps a dirty duplicate-name count attached to its row through reorder and removal', async () => {
  const project = fixture('Same');
  project.parts.push({ ...project.parts[0], id: 'part-2' });
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue(success(project, 1));
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { get.mockRestore(); subscribe.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const first = await screen.findByRole('textbox', { name: 'Part quantity · 1: Same' });
  const second = screen.getByRole('textbox', { name: 'Part quantity · 2: Same' });
  await userEvent.clear(first);
  await userEvent.type(first, '2.9');
  await userEvent.tab();
  expect(first).toHaveValue('2.9');
  expect(first).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByText('Enter a whole number from 1 to 10000.')).toBeInTheDocument();
  await userEvent.click(screen.getAllByRole('button', { name: 'Same actions' })[0]);
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Move down' }));
  const moved = screen.getByRole('textbox', { name: 'Part quantity · 2: Same' });
  expect(moved).toHaveValue('2.9');
  expect(moved).toHaveAttribute('aria-invalid', 'true');
  const movedHelp = screen.getByText('Enter a whole number from 1 to 10000.');
  expect(movedHelp).toBeInTheDocument();
  const movedHelpIds = moved.getAttribute('aria-describedby')?.split(/\s+/) ?? [];
  expect(movedHelpIds).toContain(movedHelp.id);
  expect(movedHelpIds.some(id => document.getElementById(id)?.textContent === movedHelp.textContent)).toBe(true);
  const movedPending = screen.getByText('Editing quantity · plan uses the previous value');
  expect(movedHelpIds).toContain(movedPending.id);
  expect(screen.getByRole('textbox', { name: 'Part quantity · 1: Same' })).toHaveValue('1');
  expect(second).toHaveValue('1');
  await userEvent.click(document.getElementById('part-actions-part-2')!);
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
  const remaining = await screen.findByRole('textbox', { name: 'Part quantity · 1: Same' });
  expect(remaining).toHaveValue('2.9');
  expect(remaining).toHaveAttribute('aria-invalid', 'true');
  const remainingHelp = screen.getByText('Enter a whole number from 1 to 10000.');
  expect(remainingHelp).toBeInTheDocument();
  const remainingDescribedBy = remaining.getAttribute('aria-describedby')?.split(/\s+/) ?? [];
  expect(remainingDescribedBy).toContain(remainingHelp.id);
  const remainingPending = screen.getByText('Editing quantity · plan uses the previous value');
  expect(remainingDescribedBy).toContain(remainingPending.id);
});

it('retains an invalid count through cancelled reload and resets it after successful same-ID discard', async () => {
  const initial = fixture('Draft');
  const savedCopy = structuredClone(initial);
  savedCopy.parts[0].quantity = 7;
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(initial, 1)).mockResolvedValueOnce(success(savedCopy, 2));
  const save = vi.spyOn(projectRepository, 'save').mockResolvedValue({ ok: false, kind: 'conflict' });
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  restorers.push(() => { get.mockRestore(); save.mockRestore(); subscribe.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const count = await screen.findByRole('textbox', { name: 'Part quantity · 1: Draft' });
  await userEvent.clear(count);
  await userEvent.type(count, '2.9');
  await userEvent.keyboard('{Enter}');
  await userEvent.type(screen.getByLabelText('Part name'), ' edit');
  await userEvent.click(await screen.findByRole('button', { name: 'Reload saved copy' }));
  const conflict = screen.getByRole('region', { name: 'Saved copy conflict' });
  await userEvent.click(within(conflict).getByRole('button', { name: 'Cancel' }));
  expect(count).toHaveValue('2.9');
  expect(count).toHaveAttribute('aria-invalid', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Reload saved copy' }));
  await userEvent.click(screen.getByRole('button', { name: 'Discard local edits' }));
  expect(await screen.findByRole('textbox', { name: 'Part quantity · 1: Draft' })).toHaveValue('7');
  expect(screen.queryByText(/Enter a whole number/)).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Part quantity · 1: Draft' })).not.toHaveAttribute('aria-invalid', 'true');
});

it('keeps a dirty count through a parent refresh and Escape restores the latest committed quantity', async () => {
  const initial = fixture('External');
  const refreshed = structuredClone(initial);
  refreshed.parts[0].quantity = 5;
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(initial, 1)).mockResolvedValueOnce(success(refreshed, 2));
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  restorers.push(() => { get.mockRestore(); subscribe.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const count = await screen.findByRole('textbox', { name: 'Part quantity · 1: External' });
  await userEvent.clear(count);
  await userEvent.type(count, '2');
  act(() => notify([key]));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(count).toHaveValue('2');
  await userEvent.keyboard('{Escape}');
  expect(count).toHaveValue('5');
});

it('blocks planning for every invalid saved stock and allows repair', async () => {
  const project = fixture('Dimension guard');
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [
    { id: 'bad', name: 'Unused board', length: inch(96), widthUm: 0, thicknessUm: -1, ownedQuantity: 0 },
  ] }];
  const optimizer = vi.spyOn(planningScopeModule, 'optimizePlanningScope');
  restorers.push(() => optimizer.mockRestore());
  await renderCutlistProject(project);
  expect(screen.getByText('Oak · Unused board · Width')).toBeInTheDocument();
  expect(screen.getByText('Oak · Unused board · Thickness')).toBeInTheDocument();
  expect(optimizer).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Print / Save PDF' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();
  const user = userEvent.setup();
  const width = screen.getByRole('textbox', { name: 'Stock width' });
  const thickness = screen.getByRole('textbox', { name: 'Stock thickness' });
  await user.clear(width); await user.type(width, '2'); await user.tab();
  await user.clear(thickness); await user.type(thickness, '1'); await user.tab();
  await waitFor(() => expect(screen.queryByText('Oak · Unused board · Width')).not.toBeInTheDocument());
  expect(optimizer).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Print / Save PDF' })).toBeEnabled();
});

it('requires actual measurements before selecting board-foot pricing', async () => {
  const project = fixture('Missing measurements');
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [{ id: 'board', name: 'Board', length: inch(96), ownedQuantity: 0, price: { cents: 500 } }] }];
  await renderCutlistProject(project);
  const user = userEvent.setup();
  const basis = screen.getByRole('combobox', { name: 'Stock price basis' });
  expect(basis).toHaveAccessibleDescription(/width and thickness/);
  await user.click(basis);
  const option = screen.getByRole('option', { name: 'Per board foot' });
  expect(option).toHaveAttribute('aria-disabled', 'true');
  await user.click(option);
  expect(basis).toHaveTextContent('Per stock piece');
  expect(screen.queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  const width = screen.getByRole('textbox', { name: 'Stock width' });
  const thickness = screen.getByRole('textbox', { name: 'Stock thickness' });
  await user.clear(width); await user.type(width, '2'); await user.tab();
  await user.clear(thickness); await user.type(thickness, '1'); await user.tab();
  await user.click(basis);
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  await user.click(screen.getByRole('button', { name: 'Change and clear' }));
  expect(basis).toHaveTextContent('Per board foot');
  expect(screen.getByRole('textbox', { name: 'Stock price · Oak · Board · CAD per board foot' })).toHaveValue('');
});

it('rejects an invalid replacement with its path and keeps the original project', async () => {
  const project = fixture('Original');
  const { get } = await renderCutlistProject(project);
  const save = vi.spyOn(projectRepository, 'save');
  restorers.push(() => save.mockRestore());
  const replacement = structuredClone(project);
  replacement.name = 'Replacement';
  replacement.materials = [{ id: 'm', name: 'Oak', type: 'linear', stocks: [{ id: 's', name: 'Board', length: inch(96), widthUm: -1, ownedQuantity: 0 }] }];
  await userEvent.upload(screen.getByLabelText('Replace project from JSON'), new File([JSON.stringify(replacement)], 'invalid.json', { type: 'application/json' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('$.materials[0].stocks[0].widthUm');
  expect(screen.queryByRole('button', { name: 'Replace project' })).not.toBeInTheDocument();
  expect(screen.getByDisplayValue('Original')).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
  expect(get).toHaveBeenCalled();
});

it('blocks stale outputs for mixed unused invalid stocks and restores inherited CSV guards after repair', async () => {
  const project = pricingProject('linear', { cents: 2500 }, 0);
  project.id = 'p';
  project.materials[0].stocks[0].widthUm = umFromInches(2);
  project.materials[0].stocks[0].thicknessUm = umFromInches(1);
  project.materials[0].stocks.push({ id: 'legacy-board', name: 'Legacy board', length: inch(96), ownedQuantity: 0 });
  project.materials.push({ id: 'unused-sheet', name: 'Unused plywood', type: 'sheet', stocks: [{ id: 'panel', name: 'Spare panel', length: inch(96), widthUm: umFromInches(48), ownedQuantity: 0 }] });
  const invalid = structuredClone(project);
  invalid.materials[0].stocks[0].widthUm = 0;
  invalid.materials[1].stocks[0].widthUm = -1;
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(project, 1)).mockResolvedValueOnce(success(invalid, 2));
  const save = vi.spyOn(projectRepository, 'save').mockImplementation(async (_key, value, token) => ({ ok: true, value, token: { localGeneration: token.localGeneration + 1 } }));
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  const optimizer = vi.spyOn(planningScopeModule, 'optimizePlanningScope');
  const blobs = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:guard');
  const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  restorers.push(() => { get.mockRestore(); save.mockRestore(); subscribe.mockRestore(); optimizer.mockRestore(); blobs.mockRestore(); anchor.mockRestore(); print.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load(); render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const csv = await screen.findByRole('button', { name: 'Export CSV' });
  expect(csv).toBeEnabled();
  optimizer.mockClear();
  act(() => notify([key]));
  await screen.findByText('Unused plywood · Spare panel · Width');
  expect(screen.getByText('Priced material · Priced stock · Width')).toBeInTheDocument();
  expect(screen.queryByText('Priced material · Legacy board · Width')).not.toBeInTheDocument();
  expect(optimizer).not.toHaveBeenCalled();
  expect(csv).toBeDisabled();
  const printButton = screen.getByRole('button', { name: 'Print / Save PDF' });
  expect(printButton).toBeDisabled();
  await userEvent.click(csv); await userEvent.click(printButton);
  expect(blobs).not.toHaveBeenCalled(); expect(print).not.toHaveBeenCalled();
  const widths = screen.getAllByRole('textbox', { name: 'Stock width' });
  const user = userEvent.setup();
  await user.clear(widths[0]); await user.type(widths[0], '2'); await user.tab();
  expect(optimizer).not.toHaveBeenCalled();
  await user.clear(widths[2]); await user.type(widths[2], '48'); await user.tab();
  await waitFor(() => expect(csv).toBeEnabled());
  expect(optimizer).toHaveBeenCalled();
  expect(printButton).toBeEnabled();
  const partLength = screen.getAllByRole('textbox', { name: 'Part length' })[0];
  await user.clear(partLength); await user.type(partLength, '99'); await user.tab();
  await waitFor(() => expect(csv).toBeDisabled());
  expect(screen.getByText(/CSV unavailable. Review the plan warnings/)).toBeInTheDocument();
});

it.each(['width', 'thickness'] as const)('prevents pointer and keyboard board-foot selection with missing or nonpositive %s', async field => {
  for (const value of [undefined, 0, -1]) {
  const project = fixture('Missing size');
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [{ id: 'board', name: 'Board', length: inch(96), widthUm: field === 'width' ? value : umFromInches(2), thicknessUm: field === 'thickness' ? value : umFromInches(1), ownedQuantity: 0, price: { cents: 500 } }] }];
  await renderCutlistProject(project);
  const basis = screen.getByRole('combobox', { name: 'Stock price basis' });
  const price = screen.getByRole('textbox', { name: 'Stock price · Oak · Board · CAD per stock piece' });
  expect(basis).toHaveAccessibleDescription(new RegExp(field));
  const user = userEvent.setup();
  await user.click(basis);
  expect(screen.getByRole('option', { name: 'Per board foot' })).toHaveAttribute('aria-disabled', 'true');
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  await user.keyboard('{Home}{Enter}');
  expect(basis).toHaveTextContent('Per stock piece');
  expect(price).toHaveValue('5.00');
  expect(screen.queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  cleanup();
  }
});

it('preserves an invalid compatible saved project through save, reload and JSON export', async () => {
  const project = fixture('Compatible', crypto.randomUUID());
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [{ id: 'board', name: 'Board', length: inch(96), widthUm: 0, ownedQuantity: 0 }] }];
  expect((await projectRepository.create('local', project)).ok).toBe(true);
  const blobs = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup');
  const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  restorers.push(() => { blobs.mockRestore(); anchor.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await router.load(); render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const part = await screen.findByLabelText('Part name');
  await userEvent.clear(part); await userEvent.type(part, 'Edited'); await userEvent.tab();
  await waitFor(async () => { const saved = await projectRepository.get({ namespaceId: 'local', projectId: project.id }); expect(saved.ok && saved.value.parts[0].name).toBe('Edited'); });
  cleanup();
  const reloaded = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [`/projects/${project.id}/cutlist`] }) });
  await reloaded.load(); render(<ThemeProvider><RouterProvider router={reloaded}/></ThemeProvider>);
  expect(await screen.findByDisplayValue('Edited')).toBeInTheDocument();
  expect(screen.getByText('Oak · Board · Width')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
  const json = await readBlobText(blobs.mock.calls[0][0] as Blob);
  expect(JSON.parse(json).materials[0].stocks[0].widthUm).toBe(0);
  expect(() => importProject(json)).toThrow(/materials\[0\]\.stocks\[0\]\.widthUm/);
});

it('withdraws a basis proposal when actual dimensions change and keeps the price draft', async () => {
  const project = fixture('Proposal');
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [{ id: 'board', name: 'Board', length: inch(96), widthUm: umFromInches(2), thicknessUm: umFromInches(1), ownedQuantity: 0, price: { cents: 500 } }] }];
  const invalid = structuredClone(project); invalid.materials[0].stocks[0].widthUm = 0;
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValueOnce(success(project, 1)).mockResolvedValueOnce(success(invalid, 2));
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  const save = vi.spyOn(projectRepository, 'save');
  restorers.push(() => { get.mockRestore(); subscribe.mockRestore(); save.mockRestore(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/cutlist'] }) });
  await router.load(); render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const price = await screen.findByRole('textbox', { name: 'Stock price · Oak · Board · CAD per stock piece' });
  const user = userEvent.setup();
  await user.clear(price); await user.type(price, '1.999');
  await user.click(screen.getByRole('combobox', { name: 'Stock price basis' }));
  await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  expect(screen.getByText('Change basis and clear this price?')).toBeInTheDocument();
  act(() => notify([key]));
  await screen.findByText('Oak · Board · Width');
  expect(screen.queryByText('Change basis and clear this price?')).not.toBeInTheDocument();
  expect(price).toHaveValue('1.999');
  expect(save).not.toHaveBeenCalled();
});

it('keeps the rate when an eligible basis change is cancelled', async () => {
  const project = fixture('Cancel basis');
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [{ id: 'board', name: 'Board', length: inch(96), widthUm: umFromInches(2), thicknessUm: umFromInches(1), ownedQuantity: 0, price: { cents: 500 } }] }];
  const save = vi.spyOn(projectRepository, 'save'); restorers.push(() => save.mockRestore());
  await renderCutlistProject(project);
  const user = userEvent.setup();
  const basis = screen.getByRole('combobox', { name: 'Stock price basis' });
  await user.click(basis); await user.click(screen.getByRole('option', { name: 'Per board foot' }));
  await user.click(within(basis.closest('.stock-editor') as HTMLElement).getByRole('button', { name: 'Cancel' }));
  expect(basis).toHaveTextContent('Per stock piece');
  expect(screen.getByRole('textbox', { name: 'Stock price · Oak · Board · CAD per stock piece' })).toHaveValue('5.00');
  expect(save).not.toHaveBeenCalled();
});

it('keeps an existing board-foot basis readable when dimensions are missing', async () => {
  const project = fixture('Existing basis');
  project.materials = [{ id: 'wood', name: 'Oak', type: 'linear', stocks: [{ id: 'board', name: 'Board', length: inch(96), priceBasis: 'board-foot', ownedQuantity: 0, price: { cents: 500 } }] }];
  await renderCutlistProject(project);
  const basis = screen.getByRole('combobox', { name: 'Stock price basis' });
  expect(basis).toHaveTextContent('Per board foot');
  expect(basis).toHaveAccessibleDescription(/width and thickness/);
  await userEvent.click(basis);
  expect(screen.getByRole('option', { name: 'Per board foot' })).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('option', { name: 'Per stock piece' })).not.toHaveAttribute('aria-disabled', 'true');
});
