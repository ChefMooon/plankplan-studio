import { useId, useState } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import type { Project } from '@/lib/planner/model';
import { createApplyIntent, createProjectionPreview, deepEqual, type ProjectionPreview, type ProjectionRow, type RowDecision } from '@/lib/planner/design/projection';
import { sheetFits } from '@/lib/planner/design/stock-fit';
import { describeChange, formatLength } from './projection-fields';

type PreviewOrigin = { project: Project; cutlistId: string; editSequence: number; localGeneration: number };

function previewStockFit(project: Project, row: ProjectionRow): { message: string; unverified: boolean } {
  const material = project.materials.find(item => item.id === row.fields.materialId);
  if (!material) return { message: 'Missing material; this row cannot be optimized.', unverified: false };
  if (!material.stocks.length) return { message: `No stock options for ${material.name}.`, unverified: false };
  if (material.type === 'linear') {
    const matchingLength = material.stocks.filter(stock => stock.length.um >= row.fields.length.um + project.trim.um);
    const verified = matchingLength.some(stock => stock.widthUm !== undefined && stock.thicknessUm !== undefined && row.fields.crossSection !== undefined && ((row.fields.crossSection.width.um <= stock.widthUm && row.fields.crossSection.thickness.um <= stock.thicknessUm) || (row.fields.crossSection.thickness.um <= stock.widthUm && row.fields.crossSection.width.um <= stock.thicknessUm)));
    if (verified) return { message: `Cross-section fits at least one actual-size option in ${material.name}; 90° turn is allowed.`, unverified: false };
    if (matchingLength.some(stock => stock.widthUm === undefined || stock.thicknessUm === undefined)) return { message: 'Stock length is sufficient, but actual cross-section dimensions are missing; fit is unverified.', unverified: true };
    return { message: `No ${material.name} stock option has a verified length and cross-section fit.`, unverified: false };
  }
  const lengthFits = material.stocks.some(stock => {
    if (stock.widthUm === undefined || row.fields.width === undefined) return false;
    return sheetFits({
      stockLengthUm: stock.length.um,
      stockWidthUm: stock.widthUm,
      trimUm: project.trim.um,
      lengthUm: row.fields.length.um,
      widthUm: row.fields.width.um,
      grainLocked: !!row.fields.grainLocked,
    });
  });
  const missingWidth = material.stocks.some(stock => stock.widthUm === undefined);
  const thicknessText = `Panel thickness (${formatLength(project, row.designThicknessUm)}) compatibility is unverified by 2D sheet planning.`;
  if (!lengthFits && missingWidth) return { message: `Sheet fit dimensions are incomplete. ${thicknessText}`, unverified: true };
  if (!lengthFits) return { message: `No ${material.name} stock option has a verified 2D length/width fit. ${thicknessText}`, unverified: true };
  return { message: `2D length/width fit is possible. ${thicknessText}`, unverified: true };
}

export function DesignProjectionReview({ project, cutlistId, editSequence, localGeneration, saveStatus, onApply, onBusyChange, label = 'Update cutlist from design' }: {
  project: Project;
  cutlistId: string;
  editSequence: number;
  localGeneration: number;
  saveStatus: string;
  onApply: (next: Project) => boolean | void | Promise<boolean | void>;
  onBusyChange?: (busy: boolean) => void;
  label?: string;
}) {
  const [preview, setPreview] = useState<ProjectionPreview>();
  const [origin, setOrigin] = useState<PreviewOrigin>();
  const [decisions, setDecisions] = useState<Record<string, RowDecision>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const reviewId = useId();
  const stale = !!preview && (!origin || origin.project !== project || origin.cutlistId !== cutlistId || origin.editSequence !== editSequence || origin.localGeneration !== localGeneration);
  const unresolvedConflictCount = preview?.changes.reduce(
    (sum, change) => sum + change.conflicts.filter(field => !decisions[change.rowKey]?.fieldChoices?.[field]).length,
    0,
  ) ?? 0;
  const unresolved = !!preview?.changes.some(change => !decisions[change.rowKey]?.disposition) || unresolvedConflictCount > 0;
  const startReview = () => {
    if (saveStatus.startsWith('Conflict')) { setMessage('Reload this project before creating a current review.'); return; }
    if (saveStatus.startsWith('Saving')) { setMessage('Wait for the current project save before creating a review.'); return; }
    if (!project.design) { setMessage('There is no model to review.'); return; }
    try {
      const next = createProjectionPreview(project, editSequence, localGeneration, () => crypto.randomUUID(), cutlistId);
      setPreview(next); setOrigin({ project, cutlistId, editSequence, localGeneration }); setDecisions({});
      setMessage(next.changes.length ? `${next.changes.length} change${next.changes.length === 1 ? '' : 's'} ready for review.` : 'No changes are needed.');
    } catch (error) { setMessage(error instanceof Error ? `Could not create review: ${error.message}` : 'Could not create review.'); }
  };
  const updateDecision = (rowKey: string, patch: Partial<RowDecision>) => setDecisions(current => ({ ...current, [rowKey]: { ...current[rowKey], ...patch, fieldChoices: { ...current[rowKey]?.fieldChoices, ...patch.fieldChoices } } }));
  const apply = async () => {
    if (!preview || !origin) return;
    if (saveStatus.startsWith('Conflict')) { setMessage('Reload this project before applying a review.'); return; }
    if (saveStatus.startsWith('Saving')) { setMessage('Wait for the current project save before applying this review.'); return; }
    if (stale) { setMessage('This review is out of date. Create a new review before applying it.'); return; }
    try {
      const intent = createApplyIntent(project, preview, decisions, { editSequence, localGeneration });
      if (deepEqual(intent.parts, project.parts) && deepEqual(intent.design, project.design)) {
        setPreview(undefined); setOrigin(undefined); setDecisions({}); setMessage('Nothing to save.'); return;
      }
      setBusy(true); onBusyChange?.(true);
      const result = await onApply({ ...project, parts: intent.parts, design: intent.design, updatedAt: new Date().toISOString() });
      if (result === false) { setMessage('The cutlist update was not saved. Resolve the save issue and try again.'); return; }
      setPreview(undefined); setOrigin(undefined); setDecisions({}); setMessage('Reviewed cutlist changes saved.');
    } catch (error) { setMessage(error instanceof Error ? `Could not apply review: ${error.message}` : 'Could not apply review.'); }
    finally { setBusy(false); onBusyChange?.(false); }
  };
  const eligibleIds = new Set(preview?.rows.flatMap(row => row.sources.instanceIds) ?? []);
  const assigned = project.design?.instances.filter(instance => (instance.projectionCutlistIds ?? [project.cutlists[0]?.id ?? 'default-cutlist']).includes(cutlistId) && !instance.projectionExcludedCutlistIds?.includes(cutlistId) && !(instance.projectionExcluded && cutlistId === (project.cutlists[0]?.id ?? 'default-cutlist'))) ?? [];
  const describedChanges = (preview?.changes ?? []).map(change => {
    const row = preview?.rows.find(candidate => candidate.key === change.rowKey);
    return { change, row, described: describeChange(project, change, row) };
  });
  const titleCounts = new Map<string, number>();
  for (const item of describedChanges) {
    titleCounts.set(item.described.title, (titleCounts.get(item.described.title) ?? 0) + 1);
  }
  const titleSeen = new Map<string, number>();
  const reviewItems = describedChanges.map(item => {
    const baseTitle = item.described.title;
    const total = titleCounts.get(baseTitle) ?? 1;
    if (total <= 1) return { ...item, title: baseTitle };
    const nextIndex = (titleSeen.get(baseTitle) ?? 0) + 1;
    titleSeen.set(baseTitle, nextIndex);
    return { ...item, title: `${baseTitle} (${nextIndex})` };
  });

  return <>
    <button type="button" className="secondary compact" onClick={startReview} disabled={busy || saveStatus.startsWith('Conflict') || saveStatus.startsWith('Saving') || !project.design}>{label}</button>
    {message && <p className="design-projection-message" role="status">{message}</p>}
    {preview && <section className="projection-review" aria-label={`${project.cutlists.find(list => list.id === cutlistId)?.name ?? 'Cutlist'} design review`}>
      <h4>{label} · {project.cutlists.find(list => list.id === cutlistId)?.name ?? 'Cutlist'}</h4>
      {assigned.some(instance => !eligibleIds.has(instance.id)) && <p className="design-empty-hint">{assigned.filter(instance => !eligibleIds.has(instance.id)).length} assigned component(s) are not included because dimensions need confirmation or the material is missing or incompatible.</p>}
      {stale && <p className="warning" role="alert">This preview is stale because the model or saved project changed. Create a new review.</p>}
      {reviewItems.map(({ change, row, described, title }, rowIndex) => {
        const decision = decisions[change.rowKey];
        return <article className="projection-review-row" key={change.rowKey}>
          <strong>{change.kind}: {title}</strong>
          <p>{row ? `${row.fields.quantity} part(s) · ${formatLength(project, row.fields.length.um)} long` : 'This linked cutlist row no longer has a matching modeled component.'}</p>
          {row && (() => { const fit = previewStockFit(project, row); return <p className={fit.unverified ? 'warning' : 'design-empty-hint'}>{fit.message}</p>; })()}
          <label>Decision<Select aria-label={`Decision for ${title}`} value={decision?.disposition ?? ''} onValueChange={value => updateDecision(change.rowKey, { disposition: value as NonNullable<RowDecision['disposition']> })} options={change.kind === 'remove' ? [{value:'',label:'Choose…'},{value:'keep',label:'Keep manual row'},{value:'detach',label:'Detach from model'},{value:'remove',label:'Remove cutlist row'}] : [{value:'',label:'Choose…'},{value:'apply',label:'Apply design values'},{value:'keep',label:'Keep row unchanged'},{value:'detach',label:'Detach and keep independent'},{value:'remove',label:'Remove cutlist row'}]} /></label>
          {change.kind !== 'remove' && decision?.disposition === 'keep' && <p className="design-empty-hint">Applies no design values, including renames. To keep one field, apply and choose per field.</p>}
          {described.fields.length > 0 && <dl className="projection-field-list">
            {described.fields.map(item => {
              const fieldChoice = decision?.fieldChoices?.[item.field];
              const selectedChoice = (item.isConflict ? (fieldChoice ?? '') : (fieldChoice ?? 'design')) as 'manual' | 'design' | '';
              const hintId = `${reviewId}-${rowIndex}-${item.field}-hint`;
              return <div className="projection-field-item" key={item.field}>
                <dt className="projection-field-label">
                  <span>{item.label}</span>
                  {item.isConflict && <span className="projection-field-badge">Conflict</span>}
                </dt>
                <dd className="projection-field-detail">
                  <div className="projection-field-line">
                    <span className="projection-field-tag">Current</span>
                    <span className="projection-field-value">{item.currentText}</span>
                  </div>
                  <div className="projection-field-line">
                    <span className="projection-field-tag">Proposed</span>
                    <span className="projection-field-value">{item.proposedText}</span>
                  </div>
                  {item.isManual && <div className="projection-field-control">
                    <SegmentedControl<'manual' | 'design' | ''>
                      aria-label={`${item.label} choice for ${title}`}
                      aria-describedby={item.isConflict && !fieldChoice ? hintId : undefined}
                      value={selectedChoice}
                      onValueChange={value => {
                        if (value === 'manual' || value === 'design') {
                          updateDecision(change.rowKey, { fieldChoices: { [item.field]: value } });
                        }
                      }}
                      options={[
                        { value: 'manual', label: 'Keep manual' },
                        { value: 'design', label: 'Use design' },
                      ]}
                    />
                    {item.isConflict && !fieldChoice && <p className="warning projection-field-hint" id={hintId}>Choose one</p>}
                  </div>}
                </dd>
              </div>;
            })}
          </dl>}
        </article>;
      })}
      {!preview.changes.length && <p>No changes are needed.</p>}
      {unresolvedConflictCount > 0 && <p className="warning" role="status">{unresolvedConflictCount} unresolved {unresolvedConflictCount === 1 ? 'conflict' : 'conflicts'} require a choice before applying.</p>}
      <button type="button" className="primary compact" onClick={() => void apply()} disabled={busy || stale || !preview.changes.length || unresolved || saveStatus.startsWith('Conflict') || saveStatus.startsWith('Saving')}>{busy ? 'Saving…' : 'Apply reviewed changes'}</button>
      <button type="button" className="secondary compact" onClick={() => { setPreview(undefined); setOrigin(undefined); setDecisions({}); }} disabled={busy}>Close review</button>
    </section>}
  </>;
}
