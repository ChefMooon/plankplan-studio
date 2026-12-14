import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { applyDesignCommand, newDesignDocument } from '@/lib/planner/design/commands';
import { createApplyIntent, createProjectionPreview } from '@/lib/planner/design/projection';
import { createProject } from '@/lib/planner/storage';
import { umFromInches, type Project } from '@/lib/planner/model';
import { DesignProjectionReview } from './DesignProjectionReview';

function createFixture(): Project {
  const base = createProject('Review');
  const first = base.cutlists[0];
  const project: Project = { ...base, cutlists: [...base.cutlists, { id: 'other-list', name: 'Other list' }], materials: [{ id: 'wood', name: 'Wood', type: 'linear', stocks: [] }], design: newDesignDocument() };
  const created = applyDesignCommand(project, { type: 'create-board', id: 'instance', definitionId: 'definition', name: 'Board', materialId: 'wood', lengthUm: 100, widthUm: 20, thicknessUm: 10 });
  if (!created.ok) throw new Error(created.message);
  const assigned = applyDesignCommand(created.project, { type: 'assign-instances-to-cutlist', instanceIds: ['instance'], cutlistId: first.id, mode: 'copy' });
  if (!assigned.ok) throw new Error(assigned.message);
  const copied = applyDesignCommand(assigned.project, { type: 'assign-instances-to-cutlist', instanceIds: ['instance'], cutlistId: 'other-list', mode: 'copy' });
  if (!copied.ok) throw new Error(copied.message);
  return copied.project;
}

function createPanelFixture(): Project {
  const base = createProject('Panel Review');
  const first = base.cutlists[0];
  const project: Project = {
    ...base,
    unitSystem: 'imperial',
    materials: [{ id: 'ply', name: 'Birch plywood', type: 'sheet', stocks: [] }],
    design: newDesignDocument(),
  };
  const created = applyDesignCommand(project, {
    type: 'create-panel',
    id: 'panel-inst',
    definitionId: 'panel-def',
    name: 'Shelf',
    materialId: 'ply',
    lengthUm: umFromInches(24),
    widthUm: umFromInches(12),
    thicknessUm: umFromInches(0.75),
    grainAxis: 'length',
  });
  if (!created.ok) throw new Error(created.message);
  const assigned = applyDesignCommand(created.project, {
    type: 'assign-instances-to-cutlist',
    instanceIds: ['panel-inst'],
    cutlistId: first.id,
    mode: 'copy',
  });
  if (!assigned.ok) throw new Error(assigned.message);
  return assigned.project;
}

describe('DesignProjectionReview', () => {
  it('marks the preview stale when its cutlist target changes', async () => {
    const project = createFixture();
    const onApply = vi.fn();
    const view = render(<DesignProjectionReview project={project} cutlistId={project.cutlists[0].id} editSequence={0} localGeneration={3} saveStatus="Saved" onApply={onApply} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.change(await screen.findByRole('combobox', { name: 'Decision for Board' }), { target: { value: 'apply' } });
    view.rerender(<DesignProjectionReview project={project} cutlistId="other-list" editSequence={0} localGeneration={3} saveStatus="Saved" onApply={onApply} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/preview is stale/i);
    expect(screen.getByRole('button', { name: 'Apply reviewed changes' })).toBeDisabled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('shows no changes after saving an active link and disables apply until decisions are complete', async () => {
    const project = createFixture();
    const onApply = vi.fn().mockResolvedValue(true);
    const view = render(<DesignProjectionReview project={project} cutlistId={project.cutlists[0].id} editSequence={0} localGeneration={1} saveStatus="Saved" onApply={onApply} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    const applyButton = screen.getByRole('button', { name: 'Apply reviewed changes' });
    expect(applyButton).toBeDisabled();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Board' }));
    fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));
    expect(applyButton).toBeEnabled();
    fireEvent.click(applyButton);
    await waitFor(() => expect(onApply).toHaveBeenCalledOnce());
    const saved = onApply.mock.calls[0][0] as Project;
    view.rerender(<DesignProjectionReview project={saved} cutlistId={saved.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={onApply} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    const region = screen.getByRole('region', { name: /design review/i });
    expect(within(region).getByText('No changes are needed.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply reviewed changes' })).toBeDisabled();
  });

  it('relabels Keep manual values to Keep row unchanged with helper text and produces no changes when chosen', async () => {
    const base = createFixture();
    const first = createProjectionPreview(base, 0, 1, () => 'part-1', base.cutlists[0].id);
    const applied = createApplyIntent(base, first, { [first.changes[0].rowKey]: { disposition: 'apply' } }, { editSequence: 0, localGeneration: 1 });
    const project: Project = { ...base, parts: applied.parts.map(p => ({ ...p, name: 'Manual Board' })), design: applied.design };
    const onApply = vi.fn();
    render(<DesignProjectionReview project={project} cutlistId={project.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={onApply} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Board' }));
    expect(screen.queryByRole('option', { name: 'Keep manual values' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'Keep row unchanged' }));
    expect(
      screen.getByText('Applies no design values, including renames. To keep one field, apply and choose per field.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing to save.');
  });

  it('disables apply while a three-way conflict field choice is unresolved and shows Choose one until chosen', async () => {
    const base = createFixture();
    const first = createProjectionPreview(base, 0, 1, () => 'part-1', base.cutlists[0].id);
    const applied = createApplyIntent(base, first, { [first.changes[0].rowKey]: { disposition: 'apply' } }, { editSequence: 0, localGeneration: 1 });
    const renamed = applyDesignCommand({ ...base, parts: applied.parts.map(p => ({ ...p, name: 'Manual Board' })), design: applied.design }, { type: 'rename', target: 'definition', id: 'definition', name: 'Renamed Board' });
    if (!renamed.ok) throw new Error(renamed.message);
    render(<DesignProjectionReview project={renamed.project} cutlistId={renamed.project.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Renamed Board' }));
    fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));

    const applyButton = screen.getByRole('button', { name: 'Apply reviewed changes' });
    expect(applyButton).toBeDisabled();

    const group = screen.getByRole('radiogroup', { name: 'Name choice for Renamed Board' });
    expect(within(group).getByRole('radio', { name: 'Keep manual' })).not.toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Use design' })).not.toBeChecked();
    expect(screen.getByText('Choose one')).toBeInTheDocument();
    const region = screen.getByRole('region', { name: /design review/i });
    expect(within(region).getByRole('status')).toHaveTextContent(/1 unresolved conflict/i);

    fireEvent.click(within(group).getByRole('radio', { name: 'Keep manual' }));
    expect(within(group).getByRole('radio', { name: 'Keep manual' })).toBeChecked();
    expect(screen.queryByText('Choose one')).not.toBeInTheDocument();
    expect(within(region).queryByRole('status')).not.toBeInTheDocument();
    expect(applyButton).toBeEnabled();
  });

  it('shows current and proposed values for every changed field and retains manual width while taking a design rename', async () => {
    const base = createPanelFixture();
    const first = createProjectionPreview(base, 0, 1, () => 'part-1', base.cutlists[0].id);
    const applied = createApplyIntent(base, first, { [first.changes[0].rowKey]: { disposition: 'apply' } }, { editSequence: 0, localGeneration: 1 });
    const manualWidthUm = umFromInches(10);
    const withManualWidth: Project = {
      ...base,
      parts: applied.parts.map(p => ({ ...p, width: { um: manualWidthUm } })),
      design: applied.design,
    };
    const renamed = applyDesignCommand(withManualWidth, { type: 'rename', target: 'definition', id: 'panel-def', name: 'Upper Shelf' });
    if (!renamed.ok) throw new Error(renamed.message);

    const onApply = vi.fn().mockResolvedValue(true);
    render(<DesignProjectionReview project={renamed.project} cutlistId={renamed.project.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={onApply} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));

    const region = screen.getByRole('region', { name: /design review/i });
    expect(within(region).getByText('Name')).toBeInTheDocument();
    expect(within(region).getByText('Shelf')).toBeInTheDocument();
    expect(within(region).getByText('Upper Shelf')).toBeInTheDocument();

    expect(within(region).getByText('Width')).toBeInTheDocument();
    expect(within(region).getByText('10.000 in')).toBeInTheDocument();
    expect(within(region).getByText('12.000 in')).toBeInTheDocument();

    const widthGroup = screen.getByRole('radiogroup', { name: 'Width choice for Upper Shelf' });
    expect(within(widthGroup).getByRole('radio', { name: 'Use design' })).toBeChecked();
    expect(within(widthGroup).getByRole('radio', { name: 'Keep manual' })).not.toBeChecked();

    fireEvent.click(within(widthGroup).getByRole('radio', { name: 'Keep manual' }));
    expect(within(widthGroup).getByRole('radio', { name: 'Keep manual' })).toBeChecked();

    fireEvent.click(screen.getByRole('combobox', { name: 'Decision for Upper Shelf' }));
    fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));

    await waitFor(() => expect(onApply).toHaveBeenCalledOnce());
    const nextProject = onApply.mock.calls[0][0] as Project;
    expect(nextProject.parts[0].name).toBe('Upper Shelf');
    expect(nextProject.parts[0].width).toEqual({ um: manualWidthUm });
  });

  it('shows a radiogroup for matching manual+design conflicts omitted from changedFields and blocks Apply until chosen', async () => {
    const base = createPanelFixture();
    const first = createProjectionPreview(base, 0, 1, () => 'part-1', base.cutlists[0].id);
    const applied = createApplyIntent(base, first, { [first.changes[0].rowKey]: { disposition: 'apply' } }, { editSequence: 0, localGeneration: 1 });
    const sharedWidthUm = umFromInches(14);
    const withManualWidth: Project = {
      ...base,
      parts: applied.parts.map(p => ({ ...p, width: { um: sharedWidthUm } })),
      design: applied.design,
    };
    const resized = applyDesignCommand(withManualWidth, {
      type: 'set-primitive-dimensions',
      definitionId: 'panel-def',
      lengthUm: umFromInches(24),
      widthUm: sharedWidthUm,
      thicknessUm: umFromInches(0.75),
    });
    if (!resized.ok) throw new Error(resized.message);

    render(<DesignProjectionReview project={resized.project} cutlistId={resized.project.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Shelf' }));
    fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));

    const applyButton = screen.getByRole('button', { name: 'Apply reviewed changes' });
    expect(applyButton).toBeDisabled();

    const widthGroup = screen.getByRole('radiogroup', { name: 'Width choice for Shelf' });
    expect(within(widthGroup).getByRole('radio', { name: 'Keep manual' })).not.toBeChecked();
    expect(within(widthGroup).getByRole('radio', { name: 'Use design' })).not.toBeChecked();
    expect(screen.getByText('Choose one')).toBeInTheDocument();

    fireEvent.click(within(widthGroup).getByRole('radio', { name: 'Use design' }));
    expect(applyButton).toBeEnabled();
  });

  it('assigns unique radiogroup aria-labels when multiple rows share the same component name', async () => {
    const base = createPanelFixture();
    const duplicated = applyDesignCommand(base, { type: 'duplicate-instance', sourceId: 'panel-inst', id: 'panel-inst-2', offsetUm: umFromInches(20) });
    if (!duplicated.ok) throw new Error(duplicated.message);
    const scaled = applyDesignCommand(duplicated.project, { type: 'set-instance-transform', instanceId: 'panel-inst-2', scalePpm: [1_000_000, 1_500_000, 1_000_000], reason: 'instance-scaled' });
    if (!scaled.ok) throw new Error(scaled.message);
    const assigned = applyDesignCommand(scaled.project, { type: 'assign-instances-to-cutlist', instanceIds: ['panel-inst-2'], cutlistId: base.cutlists[0].id, mode: 'copy' });
    if (!assigned.ok) throw new Error(assigned.message);

    let seq = 0;
    const initial = createProjectionPreview(assigned.project, 0, 1, () => `part-${++seq}`, base.cutlists[0].id);
    const decisions = Object.fromEntries(initial.changes.map(c => [c.rowKey, { disposition: 'apply' as const }]));
    const applied = createApplyIntent(assigned.project, initial, decisions, { editSequence: 0, localGeneration: 1 });
    const manualEdited: Project = {
      ...assigned.project,
      parts: applied.parts.map(p => ({ ...p, width: { um: umFromInches(9) } })),
      design: applied.design,
    };

    render(<DesignProjectionReview project={manualEdited} cutlistId={manualEdited.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));

    expect(await screen.findByRole('radiogroup', { name: 'Width choice for Shelf (1)' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Width choice for Shelf (2)' })).toBeInTheDocument();
  });

  it('supports Tab and Arrow keys on SegmentedControl and preserves focus when changing disposition', async () => {
    const user = userEvent.setup();
    const base = createPanelFixture();
    const first = createProjectionPreview(base, 0, 1, () => 'part-1', base.cutlists[0].id);
    const applied = createApplyIntent(base, first, { [first.changes[0].rowKey]: { disposition: 'apply' } }, { editSequence: 0, localGeneration: 1 });
    const manualWidth: Project = {
      ...base,
      parts: applied.parts.map(p => ({ ...p, width: { um: umFromInches(10) } })),
      design: applied.design,
    };

    render(<DesignProjectionReview project={manualWidth} cutlistId={manualWidth.cutlists[0].id} editSequence={1} localGeneration={1} saveStatus="Saved" onApply={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Update cutlist from design' }));

    const selectTrigger = screen.getByRole('combobox', { name: 'Decision for Shelf' });
    selectTrigger.focus();
    expect(selectTrigger).toHaveFocus();

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(selectTrigger).toHaveFocus();
    expect(selectTrigger).toHaveTextContent('Apply design values');

    await user.tab();
    const widthGroup = screen.getByRole('radiogroup', { name: 'Width choice for Shelf' });
    const useDesignRadio = within(widthGroup).getByRole('radio', { name: 'Use design' });
    const keepManualRadio = within(widthGroup).getByRole('radio', { name: 'Keep manual' });
    expect(useDesignRadio).toHaveFocus();
    expect(useDesignRadio).toBeChecked();

    await user.keyboard('{ArrowLeft>}');
    expect(keepManualRadio).toHaveFocus();
    await waitFor(() => expect(keepManualRadio).toBeChecked());
    await user.keyboard('{/ArrowLeft}');
  });

  it('checks trim on all four sheet edges, exact um boundaries, rotation by grain lock, and zero/negative effective stock', () => {
    function buildSheetProject({
      panelLengthUm,
      panelWidthUm,
      grainAxis,
      stockLengthUm = 1_000_000,
      stockWidthUm = 500_000,
      omitStockWidth = false,
      trimUm = 5_000,
    }: {
      panelLengthUm: number;
      panelWidthUm: number;
      grainAxis: 'length' | 'width' | 'none';
      stockLengthUm?: number;
      stockWidthUm?: number;
      omitStockWidth?: boolean;
      trimUm?: number;
    }): Project {
      const base = createProject('Sheet Fit');
      const first = base.cutlists[0];
      const project: Project = {
        ...base,
        unitSystem: 'metric',
        trim: { um: trimUm },
        materials: [{
          id: 'ply',
          name: 'Birch plywood',
          type: 'sheet',
          stocks: [{ id: 'sheet-1', name: '1000x500', length: { um: stockLengthUm }, widthUm: stockWidthUm, ownedQuantity: 0 }],
        }],
        design: newDesignDocument(),
      };
      const created = applyDesignCommand(project, {
        type: 'create-panel',
        id: 'panel-inst',
        definitionId: 'panel-def',
        name: 'Panel',
        materialId: 'ply',
        lengthUm: panelLengthUm,
        widthUm: panelWidthUm,
        thicknessUm: 18_000,
        grainAxis,
      });
      if (!created.ok) throw new Error(created.message);
      const assigned = applyDesignCommand(created.project, {
        type: 'assign-instances-to-cutlist',
        instanceIds: ['panel-inst'],
        cutlistId: first.id,
        mode: 'copy',
      });
      if (!assigned.ok) throw new Error(assigned.message);
      if (omitStockWidth) {
        return {
          ...assigned.project,
          materials: assigned.project.materials.map(material => ({
            ...material,
            stocks: material.stocks.map(stock => ({ ...stock, widthUm: undefined })),
          })),
        };
      }
      return assigned.project;
    }

    const fitCases: Array<{ label: string; project: Project; expected: RegExp }> = [
      {
        label: '995x500 on 1000x500 with 5mm trim fails',
        project: buildSheetProject({ panelLengthUm: 995_000, panelWidthUm: 500_000, grainAxis: 'length' }),
        expected: /^No Birch plywood stock option has a verified 2D length\/width fit\./,
      },
      {
        label: '990x490 on 1000x500 with 5mm trim fits exactly',
        project: buildSheetProject({ panelLengthUm: 990_000, panelWidthUm: 490_000, grainAxis: 'length' }),
        expected: /^2D length\/width fit is possible\./,
      },
      {
        label: '990.001x490 fails',
        project: buildSheetProject({ panelLengthUm: 990_001, panelWidthUm: 490_000, grainAxis: 'none' }),
        expected: /^No Birch plywood stock option has a verified 2D length\/width fit\./,
      },
      {
        label: '990x490.001 fails',
        project: buildSheetProject({ panelLengthUm: 990_000, panelWidthUm: 490_001, grainAxis: 'none' }),
        expected: /^No Birch plywood stock option has a verified 2D length\/width fit\./,
      },
      {
        label: 'rotated 490x990 fits when grain is unlocked',
        project: buildSheetProject({ panelLengthUm: 490_000, panelWidthUm: 990_000, grainAxis: 'none' }),
        expected: /^2D length\/width fit is possible\./,
      },
      {
        label: 'rotated 490x990 fails when grain is locked',
        project: buildSheetProject({ panelLengthUm: 490_000, panelWidthUm: 990_000, grainAxis: 'length' }),
        expected: /^No Birch plywood stock option has a verified 2D length\/width fit\./,
      },
      {
        label: 'zero effective width fails',
        project: buildSheetProject({ panelLengthUm: 100_000, panelWidthUm: 100_000, grainAxis: 'none', stockWidthUm: 10_000 }),
        expected: /^No Birch plywood stock option has a verified 2D length\/width fit\./,
      },
      {
        label: 'undefined stock widthUm gives incomplete message',
        project: buildSheetProject({ panelLengthUm: 500_000, panelWidthUm: 300_000, grainAxis: 'none', omitStockWidth: true }),
        expected: /^Sheet fit dimensions are incomplete\./,
      },
    ];

    for (const testCase of fitCases) {
      const { unmount } = render(
        <DesignProjectionReview
          project={testCase.project}
          cutlistId={testCase.project.cutlists[0].id}
          editSequence={0}
          localGeneration={1}
          saveStatus="Saved"
          onApply={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
      const region = screen.getByRole('region', { name: /design review/i });
      expect(within(region).getByText(testCase.expected), testCase.label).toBeInTheDocument();
      unmount();
    }
  });

  it('keeps linear stock fit messages unchanged', () => {
    function buildLinearProject(stocks: Project['materials'][number]['stocks']): Project {
      const base = createProject('Linear Fit');
      const first = base.cutlists[0];
      const project: Project = {
        ...base,
        unitSystem: 'metric',
        trim: { um: 5_000 },
        materials: [{ id: 'wood', name: 'Wood', type: 'linear', stocks }],
        design: newDesignDocument(),
      };
      const created = applyDesignCommand(project, {
        type: 'create-board',
        id: 'board-inst',
        definitionId: 'board-def',
        name: 'Board',
        materialId: 'wood',
        lengthUm: 1_000_000,
        widthUm: 90_000,
        thicknessUm: 20_000,
      });
      if (!created.ok) throw new Error(created.message);
      const assigned = applyDesignCommand(created.project, {
        type: 'assign-instances-to-cutlist',
        instanceIds: ['board-inst'],
        cutlistId: first.id,
        mode: 'copy',
      });
      if (!assigned.ok) throw new Error(assigned.message);
      return assigned.project;
    }

    const linearCases: Array<{ label: string; stocks: Project['materials'][number]['stocks']; expected: string }> = [
      {
        label: 'verified cross-section fit',
        stocks: [{ id: 's1', name: '2x4', length: { um: 1_005_000 }, widthUm: 90_000, thicknessUm: 20_000, ownedQuantity: 0 }],
        expected: 'Cross-section fits at least one actual-size option in Wood; 90° turn is allowed.',
      },
      {
        label: 'missing cross-section dimensions',
        stocks: [{ id: 's2', name: 'Board', length: { um: 1_005_000 }, ownedQuantity: 0 }],
        expected: 'Stock length is sufficient, but actual cross-section dimensions are missing; fit is unverified.',
      },
      {
        label: 'insufficient length',
        stocks: [{ id: 's3', name: 'Short', length: { um: 1_004_000 }, widthUm: 90_000, thicknessUm: 20_000, ownedQuantity: 0 }],
        expected: 'No Wood stock option has a verified length and cross-section fit.',
      },
    ];

    for (const testCase of linearCases) {
      const project = buildLinearProject(testCase.stocks);
      const { unmount } = render(
        <DesignProjectionReview
          project={project}
          cutlistId={project.cutlists[0].id}
          editSequence={0}
          localGeneration={1}
          saveStatus="Saved"
          onApply={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
      const region = screen.getByRole('region', { name: /design review/i });
      expect(within(region).getByText(testCase.expected), testCase.label).toBeInTheDocument();
      unmount();
    }
  });
});
