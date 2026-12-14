import { inchesFromUm, millimetersFromUm, type Part, type Project } from '@/lib/planner/model';
import { deepEqual, type FieldName, type ProjectionRow, type RowChange } from '@/lib/planner/design/projection';

const FIELD_ORDER: readonly FieldName[] = [
  'name',
  'materialId',
  'length',
  'width',
  'crossSection',
  'grainLocked',
  'quantity',
];

const FIELD_LABELS: Record<FieldName, string> = {
  name: 'Name',
  materialId: 'Material',
  length: 'Length',
  width: 'Width',
  crossSection: 'Cross-section',
  grainLocked: 'Grain',
  quantity: 'Quantity',
};

export function fieldLabel(field: FieldName): string {
  return FIELD_LABELS[field];
}

export function formatLength(project: Project, um: number): string {
  return project.unitSystem === 'imperial'
    ? `${inchesFromUm(um).toFixed(3)} in`
    : `${millimetersFromUm(um).toFixed(1)} mm`;
}

function isDimension(value: unknown): value is { um: number } {
  return (
    !!value
    && typeof value === 'object'
    && 'um' in value
    && typeof (value as { um: unknown }).um === 'number'
    && Number.isFinite((value as { um: unknown }).um)
  );
}

function isCrossSection(value: unknown): value is NonNullable<Part['crossSection']> {
  return (
    !!value
    && typeof value === 'object'
    && 'width' in value
    && 'thickness' in value
    && isDimension((value as { width: unknown }).width)
    && isDimension((value as { thickness: unknown }).thickness)
  );
}

export function formatFieldValue(project: Project, field: FieldName, value: unknown): string {
  if (value === undefined || value === null) return '—';
  switch (field) {
    case 'name':
      return typeof value === 'string' && value.length > 0 ? value : '—';
    case 'materialId': {
      if (typeof value !== 'string' || !value) return '—';
      return project.materials.find(material => material.id === value)?.name ?? value;
    }
    case 'length':
    case 'width':
      return isDimension(value) ? formatLength(project, value.um) : '—';
    case 'crossSection':
      return isCrossSection(value)
        ? `${formatLength(project, value.width.um)} × ${formatLength(project, value.thickness.um)}`
        : '—';
    case 'grainLocked':
      if (typeof value === 'boolean') return value ? 'Locked' : 'Unlocked';
      return '—';
    case 'quantity':
      return typeof value === 'number' && Number.isFinite(value) ? String(value) : '—';
  }
}

export type DescribedFieldChange = {
  field: FieldName;
  label: string;
  currentValue: unknown;
  proposedValue: unknown;
  currentText: string;
  proposedText: string;
  isManual: boolean;
  isConflict: boolean;
};

export type DescribedRowChange = {
  title: string;
  part: Part | undefined;
  fields: DescribedFieldChange[];
};

export function describeChange(project: Project, change: RowChange, row?: ProjectionRow): DescribedRowChange {
  const part = change.partId ? project.parts.find(candidate => candidate.id === change.partId) : undefined;
  const title = row?.fields.name ?? part?.name ?? change.partId ?? 'Cutlist row';
  if (change.kind === 'remove') {
    return { title, part, fields: [] };
  }
  const proposedFields = row?.fields ?? change.fields;
  const changedSet = new Set(change.changedFields);
  const manualSet = new Set(change.manualFields);
  const conflictSet = new Set(change.conflicts);
  const fields: DescribedFieldChange[] = [];

  for (const field of FIELD_ORDER) {
    const currentValue = part?.[field];
    const proposedValue = proposedFields?.[field as keyof ProjectionRow['fields']];
    const isManual = manualSet.has(field);
    const isConflict = conflictSet.has(field);
    const isChanged = changedSet.has(field) && !deepEqual(currentValue, proposedValue);
    if (!isChanged && !isManual && !isConflict) continue;
    fields.push({
      field,
      label: fieldLabel(field),
      currentValue,
      proposedValue,
      currentText: formatFieldValue(project, field, currentValue),
      proposedText: formatFieldValue(project, field, proposedValue),
      isManual,
      isConflict,
    });
  }

  return { title, part, fields };
}
