import { describe, expect, it } from 'vitest';
import { umFromInches, umFromMillimeters, type Part, type Project } from '@/lib/planner/model';
import type { ProjectionRow, RowChange } from '@/lib/planner/design/projection';
import { createProject } from '@/lib/planner/storage';
import { describeChange, fieldLabel, formatFieldValue } from './projection-fields';

function makeProject(unitSystem: 'imperial' | 'metric' = 'imperial'): Project {
  const base = createProject('Fields Test');
  return {
    ...base,
    unitSystem,
    materials: [
      { id: 'pine', name: 'Pine 2x4', type: 'linear', stocks: [] },
      { id: 'ply', name: 'Birch plywood', type: 'sheet', stocks: [] },
    ],
  };
}

describe('projection-fields', () => {
  it('returns the expected human-readable label for each field', () => {
    expect(fieldLabel('name')).toBe('Name');
    expect(fieldLabel('materialId')).toBe('Material');
    expect(fieldLabel('length')).toBe('Length');
    expect(fieldLabel('width')).toBe('Width');
    expect(fieldLabel('crossSection')).toBe('Cross-section');
    expect(fieldLabel('grainLocked')).toBe('Grain');
    expect(fieldLabel('quantity')).toBe('Quantity');
  });

  it('formats field values across imperial, metric, crossSection, grainLocked, materials, and missing values', () => {
    const imperial = makeProject('imperial');
    const metric = makeProject('metric');

    expect(formatFieldValue(imperial, 'name', 'Apron')).toBe('Apron');
    expect(formatFieldValue(imperial, 'name', '')).toBe('—');
    expect(formatFieldValue(imperial, 'name', undefined)).toBe('—');

    expect(formatFieldValue(imperial, 'materialId', 'ply')).toBe('Birch plywood');
    expect(formatFieldValue(imperial, 'materialId', 'unknown-mat')).toBe('unknown-mat');
    expect(formatFieldValue(imperial, 'materialId', '')).toBe('—');
    expect(formatFieldValue(imperial, 'materialId', undefined)).toBe('—');

    expect(formatFieldValue(imperial, 'length', { um: umFromInches(24) })).toBe('24.000 in');
    expect(formatFieldValue(metric, 'length', { um: umFromMillimeters(600) })).toBe('600.0 mm');
    expect(formatFieldValue(imperial, 'width', { um: umFromInches(12.5) })).toBe('12.500 in');
    expect(formatFieldValue(imperial, 'width', undefined)).toBe('—');

    expect(
      formatFieldValue(imperial, 'crossSection', {
        width: { um: umFromInches(3.5) },
        thickness: { um: umFromInches(1.5) },
      }),
    ).toBe('3.500 in × 1.500 in');
    expect(
      formatFieldValue(metric, 'crossSection', {
        width: { um: umFromMillimeters(89) },
        thickness: { um: umFromMillimeters(38) },
      }),
    ).toBe('89.0 mm × 38.0 mm');
    expect(formatFieldValue(imperial, 'crossSection', undefined)).toBe('—');

    expect(formatFieldValue(imperial, 'grainLocked', true)).toBe('Locked');
    expect(formatFieldValue(imperial, 'grainLocked', false)).toBe('Unlocked');
    expect(formatFieldValue(imperial, 'grainLocked', undefined)).toBe('—');

    expect(formatFieldValue(imperial, 'quantity', 4)).toBe('4');
    expect(formatFieldValue(imperial, 'quantity', undefined)).toBe('—');
  });

  it('describes changed fields alongside manual and conflict flags, including matching manual+design conflicts', () => {
    const base = makeProject('imperial');
    const existingPart: Part = {
      id: 'part-1',
      name: 'Manual Panel',
      materialId: 'ply',
      cutlistId: base.cutlists[0].id,
      length: { um: umFromInches(30) },
      width: { um: umFromInches(18) },
      grainLocked: false,
      quantity: 2,
    };
    const project: Project = { ...base, parts: [existingPart] };
    const row: ProjectionRow = {
      key: 'row-1',
      cutlistId: base.cutlists[0].id,
      sources: { definitionId: 'def-1', instanceIds: ['inst-1'] },
      fields: {
        cutlistId: base.cutlists[0].id,
        name: 'Design Panel',
        materialId: 'ply',
        length: { um: umFromInches(30) },
        width: { um: umFromInches(16) },
        grainLocked: false,
        quantity: 2,
      },
      designThicknessUm: umFromInches(0.75),
    };
    // Simulate length changed identically in both cutlist and design (in conflicts & manualFields, not changedFields)
    const change: RowChange = {
      kind: 'update',
      rowKey: 'row-1',
      partId: 'part-1',
      sources: row.sources,
      fields: row.fields,
      changedFields: ['name', 'width'],
      manualFields: ['width', 'length'],
      conflicts: ['length'],
      requiresDisposition: true,
    };

    const described = describeChange(project, change, row);
    expect(described.title).toBe('Design Panel');
    expect(described.fields.map(item => item.field)).toEqual(['name', 'length', 'width']);
    expect(described.fields[0]).toMatchObject({
      field: 'name',
      label: 'Name',
      currentText: 'Manual Panel',
      proposedText: 'Design Panel',
      isManual: false,
      isConflict: false,
    });
    expect(described.fields[1]).toMatchObject({
      field: 'length',
      label: 'Length',
      currentText: '30.000 in',
      proposedText: '30.000 in',
      isManual: true,
      isConflict: true,
    });
    expect(described.fields[2]).toMatchObject({
      field: 'width',
      label: 'Width',
      currentText: '18.000 in',
      proposedText: '16.000 in',
      isManual: true,
      isConflict: false,
    });
  });

  it('omits unused undefined fields on add rows and returns no fields on remove rows', () => {
    const base = makeProject('metric');
    const row: ProjectionRow = {
      key: 'row-add',
      cutlistId: base.cutlists[0].id,
      sources: { definitionId: 'def-1', instanceIds: ['inst-1'] },
      fields: {
        cutlistId: base.cutlists[0].id,
        name: 'Rail',
        materialId: 'pine',
        length: { um: umFromMillimeters(500) },
        crossSection: { width: { um: umFromMillimeters(89) }, thickness: { um: umFromMillimeters(38) } },
        quantity: 2,
      },
      designThicknessUm: umFromMillimeters(38),
    };
    const addChange: RowChange = {
      kind: 'add',
      rowKey: 'row-add',
      sources: row.sources,
      fields: row.fields,
      changedFields: ['name', 'materialId', 'length', 'width', 'crossSection', 'grainLocked', 'quantity'],
      manualFields: [],
      conflicts: [],
      requiresDisposition: true,
    };
    const describedAdd = describeChange(base, addChange, row);
    expect(describedAdd.fields.map(item => item.field)).toEqual(['name', 'materialId', 'length', 'crossSection', 'quantity']);
    expect(describedAdd.fields[0].currentText).toBe('—');
    expect(describedAdd.fields[0].proposedText).toBe('Rail');

    const withPart: Project = {
      ...base,
      parts: [{
        id: 'part-removed',
        name: 'Old Rail',
        materialId: 'pine',
        cutlistId: base.cutlists[0].id,
        length: { um: umFromMillimeters(500) },
        quantity: 1,
      }],
    };
    const removeChange: RowChange = {
      kind: 'remove',
      rowKey: 'removed:part-removed',
      partId: 'part-removed',
      changedFields: [],
      manualFields: [],
      conflicts: [],
      requiresDisposition: true,
    };
    const describedRemove = describeChange(withPart, removeChange);
    expect(describedRemove.title).toBe('Old Rail');
    expect(describedRemove.fields).toEqual([]);
  });
});
