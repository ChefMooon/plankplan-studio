import type { Project } from '@/lib/planner/model';
import type { Dispatch, SetStateAction } from 'react';
import { useId, useRef, useState } from 'react';
import { Select } from '@/components/ui/select';
import { NumberStepper } from '@/components/ui/number-stepper';
import { CountField } from './CountField';
import { insertEditorCopy, withEditorOrder } from '@/lib/planner/editor-order';
import type { SharedEditorProps } from './editorTypes';
import { CaretDown } from '@phosphor-icons/react';
import type { Material, StockOption } from '@/lib/planner/model';
import { StockCreationForm } from './StockCreationForm';
import { MaterialTypeToggle } from './MaterialTypeToggle';
import { StockPriceField } from './StockPriceField';

interface MaterialsStockEditorProps extends SharedEditorProps {
  projectSessionId: symbol;
  priceDraftResetGeneration: number;
  materialFormOpen: boolean;
  setMaterialFormOpen: Dispatch<SetStateAction<boolean>>;
  closeMaterialForm: () => void;
  orderedMaterials: Material[];
  orderedStocks: (material: Material) => StockOption[];
  collapsedMaterialIds: Set<string>;
  setCollapsedMaterialIds: Dispatch<SetStateAction<Set<string>>>;
  collapsedStockIds: Set<string>;
  setCollapsedStockIds: Dispatch<SetStateAction<Set<string>>>;
  stockFormMaterialId: string | null;
  setStockFormMaterialId: Dispatch<SetStateAction<string | null>>;
  updateMaterial: (id: string, updateFn: (material: Material) => Material) => void;
  updateStock: (materialId: string, stockId: string, updateFn: (stock: StockOption) => StockOption) => void;
}

export function MaterialsStockEditor({
  projectSessionId,
  priceDraftResetGeneration,
  project,
  update,
  dimensionProps,
  dropProps,
  dragHandle,
  quickActions,
  moveItem,
  announceMove,
  setOrderAnnouncement,
  deletionTriggerId,
  setPendingDeletion,
  materialFormOpen,
  setMaterialFormOpen,
  closeMaterialForm,
  orderedMaterials,
  orderedStocks,
  collapsedMaterialIds,
  setCollapsedMaterialIds,
  collapsedStockIds,
  setCollapsedStockIds,
  stockFormMaterialId,
  setStockFormMaterialId,
  updateMaterial,
  updateStock,
}: MaterialsStockEditorProps) {
  type BasisProposal = { projectId: string; resetGeneration: number; materialId: string; stockId: string; sourceBasis: StockOption['priceBasis']; sourceCents: number; proposedBasis: StockOption['priceBasis'] };
  const [basisProposals, setBasisProposals] = useState<Record<string, BasisProposal>>({});
  const basisTriggers = useRef(new Map<string, HTMLButtonElement>());
  const [confirmedClearVersions, setConfirmedClearVersions] = useState<Record<string, number>>({});
  const basisPromptId = useId();
  const basisProposalIsValid = (material: Material | undefined, stock: StockOption | undefined, proposal: BasisProposal) => material?.type === 'linear' && stock !== undefined && (stock.priceBasis ?? 'piece') === proposal.sourceBasis && stock.price?.cents === proposal.sourceCents && (proposal.proposedBasis !== 'board-foot' || (!!stock.widthUm && stock.widthUm > 0 && !!stock.thicknessUm && stock.thicknessUm > 0));
  const getBasisProposal = (material: Material, stock: StockOption) => {
    const key = JSON.stringify([project.id, material.id, stock.id]);
    const proposal = basisProposals[key];
    if (!proposal || proposal.projectId !== project.id || proposal.resetGeneration !== priceDraftResetGeneration) return null;
    const current = basisProposalIsValid(material, stock, proposal);
    if (!current) return null;
    return proposal;
  };
  const validBasisProposals = Object.fromEntries(Object.entries(basisProposals).filter(([, proposal]) => {
    if (proposal.projectId !== project.id || proposal.resetGeneration !== priceDraftResetGeneration) return false;
    const material = project.materials.find(item => item.id === proposal.materialId);
    const stock = material?.stocks.find(item => item.id === proposal.stockId);
    return basisProposalIsValid(material, stock, proposal);
  }));
  if (Object.keys(validBasisProposals).length !== Object.keys(basisProposals).length || Object.keys(validBasisProposals).some(key => !Object.hasOwn(basisProposals, key))) {
    setBasisProposals(validBasisProposals);
  }
  const resolveBasisProposal = (key: string, proposal: BasisProposal, confirm: boolean) => {
    const material = project.materials.find(item => item.id === proposal.materialId);
    const stock = material?.stocks.find(item => item.id === proposal.stockId);
    if (confirm && basisProposalIsValid(material, stock, proposal)) {
      const clearKey = key;
      setConfirmedClearVersions(current => ({ ...current, [clearKey]: (current[clearKey] ?? 0) + 1 }));
      updateStock(proposal.materialId, proposal.stockId, current => {
      if ((current.priceBasis ?? 'piece') !== proposal.sourceBasis || current.price?.cents !== proposal.sourceCents || (proposal.proposedBasis === 'board-foot' && (!(current.widthUm && current.widthUm > 0) || !(current.thicknessUm && current.thicknessUm > 0)))) return current;
      const next = { ...current, priceBasis: proposal.proposedBasis };
      delete next.price;
      return next;
      });
    }
    setBasisProposals(current => { const next = { ...current }; delete next[key]; return next; });
    window.setTimeout(() => basisTriggers.current.get(key)?.focus(), 0);
  };
  return (
    <section className="panel materials-stock-editor">
      <div className="panel-title materials-panel-title">
        <div>
          <p className="eyebrow">02 · MATERIALS & STOCK</p>
          <h2>Set your stock and price</h2>
        </div>
        <button
          id="add-material"
          className="secondary compact material-form-toggle"
          aria-expanded={materialFormOpen}
          aria-controls="material-creation-form"
          onClick={() => setMaterialFormOpen((open) => !open)}
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className={materialFormOpen ? 'is-expanded' : ''}>
            <path d="m3.5 6 4.5 4 4.5-4" />
          </svg>
          <span className="stable-toggle-label" data-width-label="Show material form">
            {materialFormOpen ? 'Hide material form' : 'Show material form'}
          </span>
        </button>
      </div>
      <div
        id="material-creation-form"
        className={`collapsible-region ${materialFormOpen ? '' : 'is-collapsed'}`}
        aria-hidden={!materialFormOpen}
        inert={!materialFormOpen}
      >
        <div className="collapsible-region-inner">
          <StockCreationForm
            key={project.materials.length}
            mode="material"
            unitSystem={project.unitSystem}
            defaultMaterialName={`Material ${project.materials.length + 1}`}
            onCancel={closeMaterialForm}
            onCreate={(stock, kind, materialName) => {
              update({
                ...project,
                materials: [
                  ...project.materials,
                  {
                    id: crypto.randomUUID(),
                    name: materialName ?? `Material ${project.materials.length + 1}`,
                    type: kind,
                    stocks: [stock],
                  },
                ],
              });
              closeMaterialForm();
            }}
          />
        </div>
      </div>
      {orderedMaterials.map((m, materialIndex) => (
        <div className="material-card reorderable-row" key={m.id} {...dropProps('materials', m.id)}>
          {dragHandle('materials', m.id, m.name)}
          <div className="material-card-content">
            <div className="material-heading">
              <button
                type="button"
                className="collapse-toggle material-collapse-toggle"
                aria-label={`${collapsedMaterialIds.has(m.id) ? 'Expand' : 'Collapse'} material ${m.name}`}
                aria-expanded={!collapsedMaterialIds.has(m.id)}
                aria-controls={`material-content-${m.id}`}
                onClick={() =>
                  setCollapsedMaterialIds((current) => {
                    const next = new Set(current);
                    if (next.has(m.id)) next.delete(m.id);
                    else next.add(m.id);
                    return next;
                  })
                }
              >
                <CaretDown aria-hidden="true" />
              </button>
              <label>
                Material
                <input
                  id={`material-name-${m.id}`}
                  aria-label="Material name"
                  value={m.name}
                  onChange={(e) => updateMaterial(m.id, (x) => ({ ...x, name: e.target.value }))}
                />
              </label>
              <MaterialTypeToggle
                value={m.type}
                disabled={m.stocks.length > 0}
                groupLabel={`Material type for ${m.name}`}
                lockDescriptionId={`material-type-lock-${m.id}`}
                onChange={(value) => updateMaterial(m.id, (x) => ({ ...x, type: value }))}
              />
              {quickActions('material', m.name, m.id, materialIndex, orderedMaterials.length, {
                move: (direction) => {
                  moveItem('materials', m.id, direction);
                  announceMove(m.name, direction);
                },
                duplicate: () => {
                  const id = crypto.randomUUID();
                  const copiedById = new Map(
                    m.stocks.map((stock) => [stock.id, { ...stock, id: crypto.randomUUID() }]),
                  );
                  const copy = {
                    ...m,
                    id,
                    name: `${m.name} copy`,
                    stocks: m.stocks.map((stock) => copiedById.get(stock.id)!),
                  };
                  const stockOrder = orderedStocks(m).map((stock) => copiedById.get(stock.id)!.id);
                  const ids = insertEditorCopy(
                    orderedMaterials.map((item) => item.id),
                    m.id,
                    id,
                  );
                  update({
                    ...project,
                    materials: [...project.materials, copy],
                    editorOrder: withEditorOrder(project.editorOrder, {
                      materials: ids,
                      stocks: { ...project.editorOrder?.stocks, [id]: stockOrder },
                    }),
                  });
                  setOrderAnnouncement(`${copy.name} duplicated.`);
                  window.setTimeout(() => document.getElementById(`material-name-${id}`)?.focus(), 0);
                },
                remove: () => {
                  deletionTriggerId.current = `material-actions-${m.id}`;
                  setPendingDeletion({ kind: 'material', id: m.id });
                },
              })}
            </div>
            <div
              id={`material-content-${m.id}`}
              className={`collapsible-region ${collapsedMaterialIds.has(m.id) ? 'is-collapsed' : ''}`}
              aria-hidden={collapsedMaterialIds.has(m.id)}
              inert={collapsedMaterialIds.has(m.id)}
            >
              <div className="collapsible-region-inner material-content-stack">
                {m.type === 'sheet' && (
                  <>
                    <p className="muted sheet-material-help">
                      Choose a preset size or enter custom dimensions.
                    </p>
                    <label>
                      Sheet layout
                      <Select
                        aria-label="Sheet layout"
                        value={project.sheetLayout ?? 'cheapest'}
                        onValueChange={(value) =>
                          update({ ...project, sheetLayout: value as Project['sheetLayout'] })
                        }
                        options={[
                          { value: 'cheapest', label: 'Cheapest layout · simpler cuts break ties' },
                          { value: 'simplestCuts', label: 'Simplest cuts · strip-only' },
                        ]}
                      />
                    </label>
                  </>
                )}
                {orderedStocks(m).map((s, stockIndex) => {
                  const proposalKey = JSON.stringify([project.id, m.id, s.id]);
                  const activeProposal = getBasisProposal(m, s);
                  const missingMeasurements = [!(s.widthUm && s.widthUm > 0) && 'width', !(s.thicknessUm && s.thicknessUm > 0) && 'thickness'].filter(Boolean).join(' and ');
                  const basisHelpId = `${basisPromptId}-${m.id}-${s.id}-help`;
                  const rowBasisPromptId = `${basisPromptId}-${m.id}-${s.id}`;
                  return (
                  <div
                    className="stock-editor reorderable-row"
                    key={s.id}
                    {...dropProps('stocks', s.id, m.id)}
                  >
                    {dragHandle('stocks', s.id, s.name, m.id)}
                    <div className="stock-editor-content">
                      <div className="stock-editor-head">
                        <button
                          type="button"
                          className="collapse-toggle stock-collapse-toggle"
                          aria-label={`${collapsedStockIds.has(s.id) ? 'Expand' : 'Collapse'} stock option ${s.name}`}
                          aria-expanded={!collapsedStockIds.has(s.id)}
                          aria-controls={`stock-content-${s.id}`}
                          onClick={() =>
                            setCollapsedStockIds((current) => {
                              const next = new Set(current);
                              if (next.has(s.id)) next.delete(s.id);
                              else next.add(s.id);
                              return next;
                            })
                          }
                        >
                          <CaretDown aria-hidden="true" />
                          <span>Stock option</span>
                          {collapsedStockIds.has(s.id) && (
                            <span className="stock-collapsed-name">· {s.name}</span>
                          )}
                        </button>
                        {quickActions('stock', s.name, s.id, stockIndex, orderedStocks(m).length, {
                          move: (direction) => {
                            moveItem('stocks', s.id, direction, m.id);
                            announceMove(s.name, direction);
                          },
                          duplicate: () => {
                            const id = crypto.randomUUID();
                            const copy = { ...s, id, name: `${s.name} copy` };
                            const ids = insertEditorCopy(
                              orderedStocks(m).map((item) => item.id),
                              s.id,
                              id,
                            );
                            update({
                              ...project,
                              materials: project.materials.map((x) =>
                                x.id === m.id ? { ...x, stocks: [...x.stocks, copy] } : x,
                              ),
                              editorOrder: withEditorOrder(project.editorOrder, {
                                stocks: { ...project.editorOrder?.stocks, [m.id]: ids },
                              }),
                            });
                            setOrderAnnouncement(`${copy.name} duplicated.`);
                            window.setTimeout(() => document.getElementById(`stock-name-${id}`)?.focus(), 0);
                          },
                          remove: () => {
                            deletionTriggerId.current = `stock-actions-${s.id}`;
                            setPendingDeletion({ kind: 'stock', id: s.id });
                          },
                        })}
                      </div>
                      <div
                        id={`stock-content-${s.id}`}
                        className={`collapsible-region ${collapsedStockIds.has(s.id) ? 'is-collapsed' : ''}`}
                        aria-hidden={collapsedStockIds.has(s.id)}
                        inert={collapsedStockIds.has(s.id)}
                      >
                        <div className="collapsible-region-inner">
                          <div className="stock-fields">
                            <label>
                              Stock name
                              <input
                                id={`stock-name-${s.id}`}
                                aria-label="Stock name"
                                value={s.name}
                                onChange={(e) =>
                                  updateStock(m.id, s.id, (x) => ({ ...x, name: e.target.value }))
                                }
                              />
                            </label>
                            <div className="number-field">
                              <label htmlFor={`number-stepper-stock-length-${s.id}`}>
                                {m.type === 'sheet' ? 'Sheet length' : 'Length'} (
                                {project.unitSystem === 'imperial' ? 'in' : 'mm'})
                              </label>
                              <NumberStepper
                                {...dimensionProps(
                                  `stock-length-${s.id}`,
                                  s.length.um,
                                  (um) => updateStock(m.id, s.id, (x) => ({ ...x, length: { um } })),
                                  'Stock length',
                                )}
                              />
                            </div>
                            {m.type === 'sheet' && (
                              <div className="number-field">
                                <label htmlFor={`number-stepper-stock-width-${s.id}`}>
                                  Sheet width ({project.unitSystem === 'imperial' ? 'in' : 'mm'})
                                </label>
                                <NumberStepper
                                  {...dimensionProps(
                                    `stock-width-${s.id}`,
                                    s.widthUm ?? 0,
                                    (um) => updateStock(m.id, s.id, (x) => ({ ...x, widthUm: um })),
                                    'Stock width',
                                  )}
                                />
                              </div>
                            )}
                            {m.type === 'linear' && (
                              <>
                                <div className="number-field">
                                  <label htmlFor={`number-stepper-stock-width-${s.id}`}>
                                    Board width ({project.unitSystem === 'imperial' ? 'in' : 'mm'})
                                  </label>
                                  <NumberStepper
                                    {...dimensionProps(
                                      `stock-width-${s.id}`,
                                      s.widthUm ?? 0,
                                      (um) => updateStock(m.id, s.id, (x) => ({ ...x, widthUm: um })),
                                      'Stock width',
                                    )}
                                  />
                                </div>
                                <div className="number-field">
                                  <label htmlFor={`number-stepper-stock-thickness-${s.id}`}>
                                    Thickness ({project.unitSystem === 'imperial' ? 'in' : 'mm'})
                                  </label>
                                  <NumberStepper
                                    {...dimensionProps(
                                      `stock-thickness-${s.id}`,
                                      s.thicknessUm ?? 0,
                                      (um) => updateStock(m.id, s.id, (x) => ({ ...x, thicknessUm: um })),
                                      'Stock thickness',
                                    )}
                                  />
                                </div>
                              </>
                            )}
                            <div className="number-field stock-basis-field" onKeyDown={event => {
                              if (event.key === 'Escape' && !event.defaultPrevented && activeProposal && basisTriggers.current.get(proposalKey)?.getAttribute('aria-expanded') !== 'true') {
                                event.preventDefault();
                                event.stopPropagation();
                                resolveBasisProposal(proposalKey, activeProposal, false);
                              }
                            }}>
                              <label>
                              Stock price basis
                              <Select
                                aria-label="Stock price basis"
                                aria-describedby={m.type === 'linear' && missingMeasurements ? basisHelpId : undefined}
                                ref={element => {
                                  const key = JSON.stringify([project.id, m.id, s.id]);
                                  if (element) basisTriggers.current.set(key, element);
                                  else basisTriggers.current.delete(key);
                                }}
                                value={activeProposal ? activeProposal.proposedBasis ?? 'piece' : s.priceBasis ?? 'piece'}
                                onValueChange={value => {
                                  const nextBasis = value as StockOption['priceBasis'];
                                  const currentBasis = s.priceBasis ?? 'piece';
                                  if (nextBasis === 'board-foot' && missingMeasurements) return;
                                  if (nextBasis === currentBasis) { if (activeProposal) setBasisProposals(current => { const next = { ...current }; delete next[proposalKey]; return next; }); return; }
                                  if (m.type !== 'sheet' && s.price) setBasisProposals(current => ({ ...current, [proposalKey]: { projectId: project.id, resetGeneration: priceDraftResetGeneration, materialId: m.id, stockId: s.id, sourceBasis: currentBasis, sourceCents: s.price!.cents, proposedBasis: nextBasis } }));
                                  else updateStock(m.id, s.id, current => ({ ...current, priceBasis: nextBasis }));
                                }}
                                disabled={m.type === 'sheet'}
                                options={[
                                  { value: 'board-foot', label: 'Per board foot', disabled: !!missingMeasurements },
                                  { value: 'piece', label: 'Per stock piece' },
                                ]}
                              />
                              </label>
                              {m.type === 'linear' && missingMeasurements && <p id={basisHelpId}>Enter a positive actual {missingMeasurements} to use per board foot pricing.</p>}
                              {activeProposal && <div className="inline-confirmation" role="group" aria-describedby={rowBasisPromptId}>
                                <p id={rowBasisPromptId} role="status" aria-live="polite">Change basis and clear this price?</p>
                                <div className="inline-confirmation-actions">
                                  <button type="button" className="secondary compact" onClick={() => resolveBasisProposal(proposalKey, activeProposal, false)}>Cancel</button>
                                  <button type="button" className="primary compact" onClick={() => resolveBasisProposal(proposalKey, activeProposal, true)}>Change and clear</button>
                                </div>
                              </div>}
                            </div>
                            <StockPriceField
                              key={`${project.id}:${m.id}:${s.id}:${priceDraftResetGeneration}:${confirmedClearVersions[JSON.stringify([project.id, m.id, s.id])] ?? 0}`}
                              stock={s}
                              materialName={m.name}
                              currency={project.currency}
                              unit={m.type === 'sheet' ? 'sheet' : s.priceBasis === 'board-foot' ? 'board foot' : 'stock piece'}
                              onCommit={cents => updateStock(m.id, s.id, current => {
                                if (cents === undefined) { const next = { ...current }; delete next.price; return next; }
                                return { ...current, price: { cents } };
                              })}
                            />
                            <CountField
                              id={`number-stepper-owned-${s.id}`}
                              label={`Owned stock quantity · ${materialIndex + 1}: ${m.name} · ${stockIndex + 1}: ${s.name}`}
                              displayLabel="Owned quantity"
                              value={s.ownedQuantity}
                              min={0}
                              resetKey={`${project.id}:${priceDraftResetGeneration}`}
                              resetIdentity={projectSessionId}
                              onCommit={ownedQuantity => {
                                if (ownedQuantity !== undefined) updateStock(m.id, s.id, x => ({ ...x, ownedQuantity }));
                              }}
                            />
                            <CountField
                              id={`number-stepper-limit-${s.id}`}
                              label={`Stock purchase limit · ${materialIndex + 1}: ${m.name} · ${stockIndex + 1}: ${s.name}`}
                              displayLabel="Purchase limit"
                              value={s.quantityLimit}
                              min={0}
                              optional
                              resetKey={`${project.id}:${priceDraftResetGeneration}`}
                              resetIdentity={projectSessionId}
                              onCommit={quantityLimit => updateStock(m.id, s.id, x => {
                                const next = { ...x };
                                if (quantityLimit === undefined) delete next.quantityLimit;
                                else next.quantityLimit = quantityLimit;
                                return next;
                              })}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })}
                <button
                  id={`add-stock-${m.id}`}
                  className="secondary compact add-stock-option"
                  onClick={() => setStockFormMaterialId((current) => (current === m.id ? null : m.id))}
                >
                  ＋ Add stock option
                </button>
                {stockFormMaterialId === m.id && (
                  <StockCreationForm
                    mode="stock"
                    unitSystem={project.unitSystem}
                    fixedKind={m.type}
                    onCancel={() => setStockFormMaterialId(null)}
                    onCreate={(stock) => {
                      updateMaterial(m.id, (x) => ({ ...x, stocks: [...x.stocks, stock] }));
                      setStockFormMaterialId(null);
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
      {!project.materials.length && (
        <p className="muted">Prices are entered and maintained by you. No store lookup is used.</p>
      )}
    </section>
  );
}
