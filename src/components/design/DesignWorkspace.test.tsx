import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Project } from '@/lib/planner/model';
import { DesignWorkspace } from './DesignWorkspace';
import { rectangleGeometry } from '@/lib/planner/design/geometry';
import { createApplyIntent, createProjectionPreview } from '@/lib/planner/design/projection';
import { readDesignViewPreferences } from '@/lib/planner/design/view-preferences';
import userEvent from '@testing-library/user-event';

vi.mock('./DesignViewport', () => ({ DesignViewport: ({ onSelect, onSubSelect, onEnterDefinition, editingDefinitionId, editingObjectId, activeTool, moveConstraint, moveShiftHeld, onToolMeasurementChange, onRegisterMeasurementActions, annotations }: { onSelect: (id?: string) => void; onSubSelect?:(id:string,element:{type:'vertex';id:string})=>void; onEnterDefinition?:(id:string)=>void; editingDefinitionId?:string; editingObjectId?:string; activeTool?:string; moveConstraint?:string; moveShiftHeld?:boolean; annotations?:{onSelectAnnotation:(id?:string)=>void;onCommand:(command:{type:string;annotationId:string})=>void}; onToolMeasurementChange?:(session?:{id:string;tool:string;canPlace:boolean;fields:{id:string;label:string;value:string;unit:string}[]})=>void; onRegisterMeasurementActions?:(actions?:{commit:()=>void;cancel:()=>void})=>void }) => <><button type="button" aria-label="Select sample in model" onClick={() => onSelect('instance-1')}>Sample viewport</button><button type="button" aria-label="Select annotation" onClick={() => annotations?.onSelectAnnotation('a1')}>Select annotation</button><button type="button" aria-label="Erase annotation" onClick={() => annotations?.onCommand({type:'delete-annotation',annotationId:'a1'})}>Erase annotation</button><button type="button" onClick={()=>{onSelect('instance-1');onSubSelect?.('instance-1',{type:'vertex',id:'corner-1-1-1'});}}>Pick model corner</button><button type="button" onClick={()=>onEnterDefinition?.('definition-1')}>Enter shared definition</button><button type="button" onClick={()=>onEnterDefinition?.('loose-1')}>Enter loose shape edit</button>{activeTool==='move'&&<button type="button" onClick={()=>{onToolMeasurementChange?.({id:'move-test',tool:'Move',canPlace:false,fields:[{id:'distance',label:'Length',value:'0',unit:'mm'}]});onRegisterMeasurementActions?.({commit:vi.fn(),cancel:vi.fn()});}}>Start mocked Move</button>}<span data-testid="mock-move-constraint">{moveConstraint??'free'}</span><span data-testid="mock-move-shift">{moveShiftHeld?'held':'released'}</span>{editingDefinitionId&&<span role="status">Editing {editingDefinitionId}</span>}{editingObjectId&&<span role="status">Editing shape {editingObjectId}</span>}</> }));

const project: Project = {
  schemaVersion: 3, id: 'workspace-test', name: 'Sample bench', unitSystem: 'imperial', kerf: { um: 0 }, trim: { um: 0 }, minOffcutLinear: { um: 0 }, minOffcutSheet: { shortSideUm: 0, longSideUm: 0 }, currency: 'CAD', cutlists: [{id:'default-cutlist',name:'Default'}], planningGroups: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', parts: [], materials: [],
  design: { schemaVersion: 1, definitions: [{ id: 'definition-1', name: 'Side panel', geometry: rectangleGeometry(400_000,300_000,(()=>{let id=0;return p=>`fixture-${p}-${id++}`;})(),18_000), cutSpec: { kind: 'panel', lengthUm: 400_000, widthUm: 300_000, thicknessUm: 18_000, grainAxis: 'length', confirmation: 'confirmed' }, appearance: { color: '#bd8a56' } }], instances: [{ id: 'instance-1', definitionId: 'definition-1', name: 'Left side', pose: { positionUm: [0,0,0], rotation: [0,0,0,1] }, scalePpm: [1_000_000,1_000_000,1_000_000], hidden: false, locked: false }], looseObjects: [], partLinks: {} },
};

describe('DesignWorkspace', () => {
  it('notifies when Make Component drops annotations that cannot be retargeted', () => {
    let geometryId = 0;
    const loose = { id: 'loose-1', name: 'Loose board', geometry: rectangleGeometry(1000, 800, prefix => `loose-${prefix}-${geometryId++}`), pose: { positionUm: [900_000_000, 0, 0] as [number,number,number], rotation: [0,0,0,1] as [number,number,number,number] }, scalePpm: [1_000_000,1_000_000,1_000_000] as [number,number,number], appearance: { color: '#bd8a56' }, hidden: false, locked: false };
    const fixture: Project = { ...project, design: { ...project.design!, definitions: [], instances: [], looseObjects: [loose], annotations: [{ id: 'note-edge', kind: 'text', anchor: { target: { kind: 'loose', id: loose.id }, element: { type: 'vertex', id: loose.geometry.vertices[0].id }, localUm: [0,0,0] }, text: 'Note', labelLocalUm: [900_000_000,0,0] }] } };
    const onCommit = vi.fn();
    render(<DesignWorkspace project={fixture} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Components' }));
    fireEvent.click(within(document.querySelector('.design-object-list')!).getByRole('button', { name: /Loose board/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    fireEvent.click(screen.getByRole('button', { name: 'Make Component' }));
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).design?.annotations).toEqual([]);
    expect(screen.getByText(/some annotations could not be retargeted and were removed/i)).toBeInTheDocument();
  });
  const annotatedProject: Project = { ...project, design: { ...project.design!, annotations: [{ id: 'a1', kind: 'text', anchor: { target: { kind: 'instance', id: 'instance-1' }, element: { type: 'vertex', id: 'corner-1-1-1' }, localUm: [0, 0, 0] }, text: 'Note', labelLocalUm: [1000, 0, 0] }] } };

  it('selects, deletes and undoes annotation deletion from the workspace', async () => {
    const onCommit = vi.fn();
    render(<DesignWorkspace project={annotatedProject} onCommit={onCommit} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Select annotation' }));
    const viewport = document.querySelector('.design-viewport') as HTMLElement;
    viewport.focus();
    fireEvent.keyDown(viewport, { key: 'Delete' });
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).design?.annotations).toEqual([]);
    expect(screen.getByText(/Delete annotation · unsaved changes/i)).toBeInTheDocument();
    fireEvent.keyDown(viewport, { key: 'z', ctrlKey: true });
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).design?.annotations).toHaveLength(1);
  });

  it('clears annotation selection on part selection and then deletes the part', async () => {
    const onCommit = vi.fn();
    render(<DesignWorkspace project={annotatedProject} onCommit={onCommit} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Select annotation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Select sample in model' }));
    const viewport = document.querySelector('.design-viewport') as HTMLElement;
    viewport.focus();
    fireEvent.keyDown(viewport, { key: 'Delete' });
    const saved = onCommit.mock.calls.at(-1)?.[0] as Project;
    expect(saved.design?.instances).toHaveLength(0);
    expect(saved.design?.annotations).toEqual([]);
  });

  it('does not delete an annotation while an editor is focused and supports the eraser command path', async () => {
    const onCommit = vi.fn();
    render(<DesignWorkspace project={annotatedProject} onCommit={onCommit} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Select annotation' }));
    const textarea = document.createElement('textarea');
    document.querySelector('.design-workspace')?.appendChild(textarea);
    textarea.focus();
    fireEvent.keyDown(textarea, { key: 'Delete' });
    expect(onCommit).not.toHaveBeenCalled();
    textarea.remove();
    fireEvent.click(await screen.findByRole('button', { name: 'Erase annotation' }));
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).design?.annotations).toEqual([]);
  });

  it('assigns all modeled components to a selected cutlist without changing other memberships', () => {
    const fixture={...project,cutlists:[...project.cutlists,{id:'second-cutlist',name:'Second'}]};
    const onCommit=vi.fn();render(<DesignWorkspace project={fixture} onCommit={onCommit}/>);
    fireEvent.click(screen.getByRole('tab',{name:'Components'}));
    fireEvent.click(screen.getByRole('button',{name:'Add board'}));
    fireEvent.click(screen.getByRole('button',{name:'Apply choices to all components (2)'}));
    fireEvent.click(screen.getByLabelText('Target cutlist')); fireEvent.click(screen.getByRole('option', { name: 'Second' }));
    fireEvent.click(screen.getByRole('button',{name:'Apply choices to all components (2)'}));
    let assigned=onCommit.mock.calls.at(-1)?.[0] as Project;
    expect(assigned.design?.instances.at(-1)?.projectionCutlistIds).toEqual(['default-cutlist','second-cutlist']);
    fireEvent.click(screen.getByRole('radio',{name:'Skip assigned'}));
    fireEvent.click(screen.getByRole('button',{name:'Apply choices to all components (2)'}));
    assigned=onCommit.mock.calls.at(-1)?.[0] as Project;
    const added=assigned.design?.instances.at(-1);
    expect(added?.projectionCutlistIds).toEqual(['default-cutlist','second-cutlist']);
    expect(added?.projectionExcludedCutlistIds).toBeUndefined();
  });
  it('applies independent copy and skip choices to overlapping and unassigned components', () => {
    const fixture={...project,cutlists:[...project.cutlists,{id:'second-cutlist',name:'Second'}]};
    const onCommit=vi.fn();render(<DesignWorkspace project={fixture} onCommit={onCommit}/>);
    fireEvent.click(screen.getByRole('tab',{name:'Components'}));
    fireEvent.click(screen.getByRole('button',{name:'Add board'}));
    fireEvent.click(screen.getByLabelText('Target cutlist')); fireEvent.click(screen.getByRole('option', { name: 'Second' }));
    fireEvent.click(screen.getByRole('combobox',{name:'Assignment for Left side'})); fireEvent.click(screen.getByRole('option', { name: 'Skip if assigned; include if unassigned' }));
    fireEvent.click(screen.getByRole('button',{name:'Apply choices to all components (2)'}));
    const saved=onCommit.mock.calls.at(-1)?.[0] as Project;
    expect(saved.design?.instances.find(instance=>instance.id==='instance-1')?.projectionCutlistIds).toBeUndefined();
    expect(saved.design?.instances.find(instance=>instance.id!=='instance-1')?.projectionCutlistIds).toEqual(['second-cutlist']);
  });
  it('creates a new cutlist from the selected design instances and leaves row creation for review', async () => {
    const onCommit=vi.fn();render(<DesignWorkspace project={project} onCommit={onCommit}/>);
    fireEvent.click(screen.getByRole('tab',{name:'Components'}));
    fireEvent.click(document.querySelector('.design-object-list button')!);
    fireEvent.change(screen.getByLabelText('Create cutlist from modeled components'),{target:{value:'Doors'}});
    fireEvent.click(screen.getByRole('button',{name:'Create from selected (1)'}));
    const saved=onCommit.mock.calls.at(-1)?.[0] as Project;
    expect(saved.cutlists).toHaveLength(2);
    expect(saved.cutlists[1].name).toBe('Doors');
    expect(saved.design?.instances[0].projectionCutlistIds).toContain(saved.cutlists[1].id);
    expect(saved.parts).toHaveLength(0);
    expect(screen.getByRole('tab',{name:'Model Info'})).toHaveAttribute('aria-expanded','true');
  });
  it('creates a cutlist from a saved design group snapshot without adding later components', async () => {
    const onCommit=vi.fn();render(<DesignWorkspace project={project} onCommit={onCommit}/>);
    fireEvent.click(screen.getByRole('tab',{name:'Components'}));
    fireEvent.click(document.querySelector('.design-object-list button')!);
    fireEvent.change(screen.getByLabelText('Save current selection as a group snapshot'),{target:{value:'Door set'}});
    fireEvent.click(screen.getByRole('button',{name:'Save selected group (1)'}));
    fireEvent.click(screen.getByRole('button',{name:'Add board'}));
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).design?.groups?.[0].instanceIds).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Create cutlist from modeled components'),{target:{value:'Doors'}});
    fireEvent.click(screen.getByRole('button',{name:'Create from group snapshot (1)'}));
    await waitFor(()=>expect((onCommit.mock.calls.at(-1)?.[0] as Project).cutlists).toHaveLength(2));
    const saved=onCommit.mock.calls.at(-1)?.[0] as Project;
    expect(saved.design?.instances.filter(instance=>instance.projectionCutlistIds?.includes(saved.cutlists[1].id))).toHaveLength(1);
    expect(saved.design?.groups?.[0].instanceIds).toEqual(['instance-1']);
  });
  it('previews and applies design rows only to the chosen cutlist', async () => {
    const fixture={...project,cutlists:[...project.cutlists,{id:'second-cutlist',name:'Second'}],materials:[{id:'sheet',name:'Sheet',type:'sheet' as const,stocks:[]}],design:{...project.design!,definitions:project.design!.definitions.map(definition=>({...definition,materialId:'sheet'})),instances:project.design!.instances.map(instance=>({...instance,projectionCutlistIds:['second-cutlist']}))}};
    const onCommit=vi.fn();render(<DesignWorkspace project={fixture} onCommit={onCommit}/>);
    fireEvent.click(screen.getByRole('tab',{name:'Components'}));
    fireEvent.click(screen.getByLabelText('Target cutlist')); fireEvent.click(screen.getByRole('option', { name: 'Second' }));
    fireEvent.click(screen.getByRole('tab',{name:'Model Info'}));
    fireEvent.click(screen.getByRole('button',{name:'Update cutlist from design'}));
    expect(await screen.findByText('1 change ready for review.')).toBeInTheDocument();
    expect(screen.getByRole('article')).toHaveTextContent('Side panel');
    fireEvent.click(screen.getByRole('combobox',{name:'Decision for Side panel'})); fireEvent.click(screen.getByRole('option',{name:'Apply design values'}));
    fireEvent.click(screen.getByRole('button',{name:'Apply reviewed changes'}));
    await waitFor(()=>expect(onCommit.mock.calls.at(-1)?.[0].parts).toHaveLength(1));
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).parts[0].cutlistId).toBe('second-cutlist');
    expect((onCommit.mock.calls.at(-1)?.[0] as Project).design?.partLinks).toMatchObject({[((onCommit.mock.calls.at(-1)?.[0] as Project).parts[0].id)]:{cutlistId:'second-cutlist'}});
  });
  it('offers per-gesture rotation pivot choices in the floating tool bar and resets to center on tool change', async () => {
    const user=userEvent.setup();
    render(<DesignWorkspace project={project}/>);
    await user.click(screen.getByRole('button',{name:'Rotate (Q)'}));
    const pivots=screen.getByRole('radiogroup',{name:'Rotation pivot'});
    expect(within(pivots).getByRole('radio',{name:'Center'})).toBeChecked();
    expect(within(pivots).getByRole('radio',{name:'Vertex'})).toBeDisabled();
    await user.click(within(pivots).getByRole('radio',{name:'Origin'}));
    expect(within(pivots).getByRole('radio',{name:'Origin'})).toBeChecked();
    await user.click(screen.getByRole('button',{name:'Select (Space)'}));
    await user.click(screen.getByRole('button',{name:'Rotate (Q)'}));
    expect(within(screen.getByRole('radiogroup',{name:'Rotation pivot'})).getByRole('radio',{name:'Center'})).toBeChecked();
  });

  it('selects a vertex pivot on the first rotate click', () => {
    render(<DesignWorkspace project={project}/>);
    fireEvent.click(screen.getByRole('button',{name:'Rotate (Q)'}));
    fireEvent.click(screen.getByRole('button',{name:'Pick model corner'}));
    expect(within(screen.getByRole('radiogroup',{name:'Rotation pivot'})).getByRole('radio',{name:'Vertex'})).toBeChecked();
  });

  it('retains the vertex pivot when the selected object is clicked again in Rotate', () => {
    render(<DesignWorkspace project={project}/>);
    fireEvent.click(screen.getByRole('button',{name:'Rotate (Q)'}));
    fireEvent.click(screen.getByRole('button',{name:'Pick model corner'}));
    fireEvent.click(screen.getByRole('button',{name:'Select sample in model'}));
    expect(within(screen.getByRole('radiogroup',{name:'Rotation pivot'})).getByRole('radio',{name:'Vertex'})).toBeChecked();
    expect(screen.getByRole('status')).toHaveTextContent('vertex');
  });

  it('uses the picked corner for direct exact rotation from the workspace controls', async () => {
    const onCommit=vi.fn();
    render(<DesignWorkspace project={project} onCommit={onCommit}/>);
    fireEvent.click(screen.getByRole('button',{name:'Select sample in model'}));
    fireEvent.click(screen.getByRole('button',{name:'Rotate (Q)'}));
    fireEvent.click(screen.getByRole('button',{name:'Pick model corner'}));
    const pivots=screen.getByRole('radiogroup',{name:'Rotation pivot'});
    expect(within(pivots).getByRole('radio',{name:'Vertex'})).toBeEnabled();
    fireEvent.click(within(pivots).getByRole('radio',{name:'Vertex'}));
    fireEvent.click(screen.getByRole('tab',{name:'Entity Info'}));
    fireEvent.change(screen.getByRole('spinbutton',{name:'Exact value'}),{target:{value:'90'}});
    fireEvent.click(screen.getByRole('button',{name:'Apply exact value'}));
    const transformed=onCommit.mock.calls.at(-1)?.[0] as Project;
    expect(transformed.design?.instances[0].pose.positionUm).toEqual([350_000,-50_000,0]);
    expect(within(screen.getByRole('radiogroup',{name:'Rotation pivot'})).getByRole('radio',{name:'Center'})).toBeChecked();
  });

  it.each(['move', 'rotate', 'scale'] as const)('does not apply exact %s values to a locked shared instance', tool => {
    const lockedProject: Project = {
      ...project,
      design: {
        ...project.design!,
        instances: [
          { ...project.design!.instances[0], locked: true },
          { ...project.design!.instances[0], id: 'instance-2', name: 'Right side', pose: { ...project.design!.instances[0].pose, positionUm: [500_000, 0, 0] } },
        ],
      },
    };
    const onCommit = vi.fn();
    render(<DesignWorkspace project={lockedProject} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select sample in model' }));
    fireEvent.click(screen.getByRole('button', { name: `${tool[0].toUpperCase()}${tool.slice(1)} (${tool === 'move' ? 'M' : tool === 'rotate' ? 'Q' : 'S'})` }));
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));

    const exact = screen.getByRole('spinbutton', { name: 'Exact value' });
    fireEvent.change(exact, { target: { value: tool === 'rotate' ? '90' : tool === 'scale' ? '1200000' : '25000' } });
    const apply = screen.getByRole('button', { name: 'Apply exact value' });
    expect(exact).toBeDisabled();
    expect(apply).toBeDisabled();
    expect(screen.getByText('Locked', { selector: 'span' })).toBeInTheDocument();
    fireEvent.keyDown(exact, { key: 'Enter' });
    fireEvent.click(apply);

    expect(onCommit).not.toHaveBeenCalled();
    expect(lockedProject.design?.definitions[0].cutSpec?.lengthUm).toBe(400_000);
    expect(lockedProject.design?.instances).toEqual([
      expect.objectContaining({ id: 'instance-1', locked: true, pose: { positionUm: [0, 0, 0], rotation: [0, 0, 0, 1] }, scalePpm: [1_000_000, 1_000_000, 1_000_000] }),
      expect.objectContaining({ id: 'instance-2', pose: { positionUm: [500_000, 0, 0], rotation: [0, 0, 0, 1] }, scalePpm: [1_000_000, 1_000_000, 1_000_000] }),
    ]);
  });

  it('supports plane radio keyboard selection without triggering the Space tool shortcut', async () => {
    const user = userEvent.setup();
    render(<DesignWorkspace project={project}/>);
    expect(screen.queryByRole('group', { name: 'Canvas tool controls' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Rectangle drawing plane' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rectangle (R)' }));
    expect(screen.getByRole('radiogroup', { name: 'Rectangle drawing plane' }).closest('.design-floating-tool-controls')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Rectangle drawing plane' }).closest('.design-view-controls')).not.toBeInTheDocument();
    const x = screen.getByRole('radio', { name: 'X · YZ' });
    expect(x).toHaveAttribute('aria-keyshortcuts', 'X');
    await user.click(x);
    await user.keyboard('{ArrowRight>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Y · XZ' })).toBeChecked());
    await user.keyboard('{/ArrowRight}');
    await user.keyboard(' ');
    expect(screen.getByRole('button', { name: 'Rectangle (R)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Rectangle drawing plane' })).toBeVisible();
    const controls = screen.getByRole('group', { name: 'Canvas tool controls' });
    expect(controls).not.toHaveAttribute('inert');
    await user.click(screen.getByRole('button', { name: 'Select (Space)' }));
    expect(controls).toHaveAttribute('inert');
    expect(controls).toHaveAttribute('aria-hidden', 'true');
  });

  it('persists camera view choices and synchronizes Frame model with the shared control', () => {
    const fixture = { ...project, id: 'camera-view-toggle-test' };
    const { unmount } = render(<DesignWorkspace project={fixture}/>);
    const group = screen.getByRole('radiogroup', { name: 'Camera view' });
    expect(within(group).getByRole('radio', { name: 'Isometric' })).toBeChecked();
    for (const [label, preset] of [['Top', 'top'], ['Front', 'front'], ['Right', 'right']] as const) {
      fireEvent.click(within(group).getByRole('radio', { name: label }));
      expect(readDesignViewPreferences(fixture.id).preset).toBe(preset);
    }
    unmount();
    render(<DesignWorkspace project={fixture}/>);
    expect(screen.getByRole('radio', { name: 'Right' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Frame model' }));
    expect(screen.getByRole('radio', { name: 'Isometric' })).toBeChecked();
    expect(readDesignViewPreferences(fixture.id).preset).toBe('iso');
  });

  it('loads older view preferences and persists the Show annotations toggle', () => {
    const fixture = { ...project, id: 'annotation-view-toggle-test' };
    const key = `plankplan-studio.design-view.v1.${fixture.id}`;
    window.localStorage.setItem(key, JSON.stringify({ projection: 'perspective', preset: 'iso', grid: true, axes: true, snap: true }));
    render(<DesignWorkspace project={fixture} />);
    expect(readDesignViewPreferences(fixture.id).annotations).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    const toggle = screen.getByRole('checkbox', { name: 'Show annotations' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(JSON.parse(window.localStorage.getItem(key) ?? 'null')).toMatchObject({ annotations: false });
  });

  it('renders the shared Project Info trigger in the navigation slot and opens its dialog', () => {
    const slot = document.createElement('div');
    slot.id = 'design-project-info-action';
    document.body.appendChild(slot);
    const { unmount } = render(<DesignWorkspace project={project}/>);
    try {
      const trigger = within(slot).getByRole('button', { name: 'Project Info' });
      expect(screen.getAllByRole('button', { name: 'Project Info' })).toHaveLength(1);
      expect(trigger.querySelector('svg circle')).toBeInTheDocument();
      expect(trigger).toHaveClass('project-info-icon');
      expect(trigger).not.toHaveClass('secondary');
      fireEvent.click(trigger);
      expect(screen.getByRole('dialog', { name: 'Project Info' })).toBeVisible();
    } finally {
      unmount();
      slot.remove();
    }
  });

  it('switches camera projection with the shared control and restores the saved choice', () => {
    const fixture = { ...project, id: 'projection-toggle-test' };
    const { unmount } = render(<DesignWorkspace project={fixture}/>);
    const group = screen.getByRole('radiogroup', { name: 'Camera projection' });
    expect(within(group).getByRole('radio', { name: 'Perspective' })).toBeChecked();
    fireEvent.click(within(group).getByRole('radio', { name: 'Orthographic' }));
    expect(within(group).getByRole('radio', { name: 'Orthographic' })).toBeChecked();
    expect(readDesignViewPreferences(fixture.id).projection).toBe('orthographic');
    unmount();
    render(<DesignWorkspace project={fixture}/>);
    expect(screen.getByRole('radio', { name: 'Orthographic' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Perspective' }));
    expect(readDesignViewPreferences(fixture.id).projection).toBe('perspective');
  });

  it('explains shared shape dimensions and distinguishes base from scaled dimensions', () => {
    const twoCopies: Project = {
      ...project,
      design: { ...project.design!, instances: [
        { ...project.design!.instances[0], scalePpm: [1_500_000, 1_500_000, 1_000_000] },
        { ...project.design!.instances[0], id: 'instance-hidden-locked', hidden: true, locked: true, scalePpm: [1_000_000, 1_500_000, 1_000_000] },
      ] },
    };
    const { unmount } = render(<DesignWorkspace project={twoCopies} />);
    fireEvent.click(document.querySelector('.design-selection-list button')!);
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    expect(screen.getByText('Edits the shared definition: 2 copies')).toBeInTheDocument();
    fireEvent.contextMenu(document.querySelector('.design-viewport')!, { clientX: 120, clientY: 90 });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit shape dimensions' }));
    expect(screen.getByRole('spinbutton', { name: 'Base length (in)' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Base width (in)' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Base depth (in)' })).toBeInTheDocument();
    expect(screen.getByText('Length (scaled)')).toBeInTheDocument();
    expect(screen.getByText('Width (scaled)')).toBeInTheDocument();
    expect(screen.getByText('Thickness')).toBeInTheDocument();

    const oneCopy: Project = { ...project, design: { ...project.design!, instances: [project.design!.instances[0]] } };
    unmount();
    render(<DesignWorkspace project={oneCopy} />);
    fireEvent.click(document.querySelector('.design-selection-list button')!);
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    expect(screen.getByText('Edits the shared definition: 1 copy')).toBeInTheDocument();
  });

  it('switches rectangle planes with X/Y/Z without intercepting undo or text input', () => {
    render(<DesignWorkspace project={project} />);
    const rectangle = screen.getByRole('button', { name: 'Rectangle (R)' });
    fireEvent.click(rectangle); rectangle.focus();
    fireEvent.keyDown(rectangle, { key: 'x' });
    expect(screen.getByRole('radio', { name: 'X · YZ' })).toBeChecked();
    fireEvent.keyDown(rectangle, { key: 'Z' });
    expect(screen.getByRole('radio', { name: 'Z · XY' })).toBeChecked();
    fireEvent.keyDown(rectangle, { key: 'y', ctrlKey: true });
    expect(screen.getByRole('radio', { name: 'Z · XY' })).toBeChecked();
    fireEvent.keyDown(rectangle, { key: 'y' });
    expect(screen.getByRole('radio', { name: 'Y · XZ' })).toBeChecked();
    fireEvent.click(screen.getByRole('combobox', { name: 'Rectangle direction' }));
    expect(screen.getByRole('option', { name: '+X, -Z' })).toBeInTheDocument();
  });

  it('toggles Move axis constraints and Shift while the measurement input is focused', () => {
    render(<DesignWorkspace project={project} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select sample in model' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move (M)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start mocked Move' }));
    const input=screen.getByRole('spinbutton',{name:'Length'});
    expect(input).toHaveFocus();
    fireEvent.keyDown(input,{key:'x'});
    expect(screen.getByTestId('mock-move-constraint')).toHaveTextContent('x');
    fireEvent.keyDown(input,{key:'x',repeat:true});
    expect(screen.getByTestId('mock-move-constraint')).toHaveTextContent('x');
    fireEvent.keyDown(input,{key:'X'});
    expect(screen.getByTestId('mock-move-constraint')).toHaveTextContent('free');
    fireEvent.keyDown(input,{key:'y',ctrlKey:true});
    expect(screen.getByTestId('mock-move-constraint')).toHaveTextContent('free');
    fireEvent.keyDown(input,{key:'z',shiftKey:true});
    expect(screen.getByTestId('mock-move-constraint')).toHaveTextContent('free');
    fireEvent.keyDown(input,{key:'Shift',shiftKey:true});
    expect(screen.getByTestId('mock-move-shift')).toHaveTextContent('held');
    fireEvent.keyUp(input,{key:'Shift'});
    expect(screen.getByTestId('mock-move-shift')).toHaveTextContent('released');
    expect(input).toHaveValue(0);
  });

  it('saves project information and shared unit preferences without changing stored dimensions', async () => {
    const onCommit=vi.fn().mockResolvedValue(true);
    render(<DesignWorkspace project={project} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('button',{name:'Project Info'}));
    fireEvent.change(screen.getByLabelText('Project name'),{target:{value:'  Workbench  '}});
    fireEvent.change(screen.getByLabelText('Notes'),{target:{value:'Shop build'}});
    fireEvent.click(screen.getByRole('combobox',{name:'Project units'}));
    fireEvent.click(await screen.findByRole('option',{name:'Metric · mm'}));
    fireEvent.click(screen.getByRole('button',{name:'Save'}));
    await waitFor(()=>expect(onCommit).toHaveBeenCalledOnce());
    const saved=onCommit.mock.calls[0][0] as Project;
    expect(saved.name).toBe('Workbench');
    expect(saved.notes).toBe('Shop build');
    expect(saved.unitSystem).toBe('metric');
    expect(saved.design?.definitions[0].cutSpec?.lengthUm).toBe(400_000);
  });

  it('keeps tools and camera controls accessible and synchronizes model/list selection', async () => {
    render(<DesignWorkspace project={project} />);
    expect(screen.getByRole('button', { name: 'Select (Space)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Rectangle (R)' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Top' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Components' }));
    const panel = screen.getByRole('tabpanel');
    fireEvent.click(within(panel).getByRole('button', { name: /Left side/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    const info = within(screen.getByRole('tabpanel'));
    expect(info.getByRole('textbox', { name: 'Entity name' })).toHaveValue('Left side');
    expect(info.getByText('Length').parentElement).toHaveTextContent('15.748 in');
  });

  it('opens and closes the canvas panel drawer with vertical tab keyboard controls', () => {
    render(<DesignWorkspace project={project} />);
    const tabs = screen.getByRole('tablist', { name: 'Workspace panels' });
    const drawer = document.querySelector('.design-drawer-content')!;
    expect(tabs).toHaveAttribute('aria-orientation', 'vertical');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');
    expect(drawer).toHaveAttribute('inert');
    expect(screen.getByRole('tab', { name: 'Entity Info' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Entity Info' }), { key: 'ArrowDown' });
    const materialsTab = screen.getByRole('tab', { name: 'Materials' });
    expect(materialsTab).toHaveFocus();
    expect(materialsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toBeVisible();
    expect(drawer).toHaveAttribute('aria-hidden', 'false');
    expect(drawer).not.toHaveAttribute('inert');
    fireEvent.keyDown(materialsTab, { key: 'Escape' });
    expect(materialsTab).toHaveFocus();
    expect(materialsTab).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(materialsTab);
    expect(screen.getByRole('tabpanel')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
    expect(materialsTab).toHaveFocus();
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
  });

  it('does not create or persist a design while the workspace is visited', () => {
    const manualProject = { ...project, design: undefined };
    render(<DesignWorkspace project={manualProject} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    expect(screen.getByText('Not created')).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    fireEvent.click(screen.getByRole('tab', { name: 'Components' }));
    expect(screen.getByText(/does not create one/i)).toBeInTheDocument();
  });

  it('shows independent material and paint controls and applies reviewed cutlist links atomically', async () => {
    const withMaterial = { ...project, materials: [{ id: 'sheet-material', name: 'Birch plywood', type: 'sheet' as const, stocks: [{ id: 'sheet-stock', name: '4 × 8', length: { um: 2_438_400 }, widthUm: 1_219_200, price: { cents: 5000 }, ownedQuantity: 0 }] }], design: { ...project.design!, definitions: project.design!.definitions.map(definition => ({ ...definition, materialId: 'sheet-material' })) } };
    const onCommit = vi.fn();
    render(<DesignWorkspace project={withMaterial} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    fireEvent.click(screen.getByRole('button', { name: /Left side/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Materials' }));
    expect(screen.getByText(/Paint controls visual appearance/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Cutlist material' })).toHaveTextContent('Birch plywood');
    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    const decision = await screen.findByRole('combobox', { name: 'Decision for Side panel' });
    fireEvent.click(decision); fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));
    await waitFor(() => expect(onCommit).toHaveBeenCalledOnce());
    expect(onCommit.mock.calls[0][0].parts).toHaveLength(1);
    expect(Object.keys(onCommit.mock.calls[0][0].design.partLinks)).toHaveLength(1);
  });

  it('rejects a cutlist preview after the repository generation changes', async () => {
    const withMaterial = { ...project, materials: [{ id: 'sheet-material', name: 'Birch plywood', type: 'sheet' as const, stocks: [{ id: 'sheet-stock', name: '4 × 8', length: { um: 2_438_400 }, widthUm: 1_219_200, price: { cents: 5000 }, ownedQuantity: 0 }] }], design: { ...project.design!, definitions: project.design!.definitions.map(definition => ({ ...definition, materialId: 'sheet-material' })) } };
    const onCommit = vi.fn();
    const view = render(<DesignWorkspace project={withMaterial} onCommit={onCommit} localGeneration={4} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Side panel' })); fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));
    view.rerender(<DesignWorkspace project={withMaterial} onCommit={onCommit} localGeneration={5} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/preview is stale/i);
    expect(screen.getByRole('button', { name: 'Apply reviewed changes' })).toBeDisabled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('keeps the review open and reports a failed atomic apply for retry', async () => {
    const withMaterial = { ...project, materials: [{ id: 'sheet-material', name: 'Birch plywood', type: 'sheet' as const, stocks: [{ id: 'sheet-stock', name: '4 × 8', length: { um: 2_438_400 }, widthUm: 1_219_200, price: { cents: 5000 }, ownedQuantity: 0 }] }], design: { ...project.design!, definitions: project.design!.definitions.map(definition => ({ ...definition, materialId: 'sheet-material' })) } };
    const onCommit = vi.fn().mockResolvedValue(false);
    render(<DesignWorkspace project={withMaterial} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Side panel' })); fireEvent.click(screen.getByRole('option', { name: 'Apply design values' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));
    expect(await screen.findByText(/cutlist changes were not saved/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Default design review' })).toBeInTheDocument();
    expect(onCommit).toHaveBeenCalledOnce();
  });

  it('creates a board through a domain command and exposes undo/redo', () => {
    const onCommit = vi.fn();
    render(<DesignWorkspace project={{ ...project, design: undefined }} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Components' }));
    const addBoard = screen.getByRole('button', { name: 'Add board' });
    fireEvent.click(addBoard);
    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit.mock.calls[0][0].design?.instances).toHaveLength(1);
    // The drawer swallows keystrokes, so undo/redo shortcuts are exercised from the camera controls.
    const frameModel = screen.getByRole('button', { name: 'Frame model' });
    frameModel.focus();
    fireEvent.keyDown(frameModel,{key:'z',ctrlKey:true});
    expect(onCommit.mock.calls[1][0].design?.instances).toHaveLength(0);
    fireEvent.keyDown(frameModel,{key:'z',ctrlKey:true,shiftKey:true});
    expect(onCommit.mock.calls[2][0].design?.instances).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    expect(within(screen.getByRole('tabpanel')).getByText('Components').parentElement).toHaveTextContent('1');
  });

  it('applies exact values from the keyboard through a single design command', () => {
    const onCommit=vi.fn();
    render(<DesignWorkspace project={project} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    fireEvent.click(screen.getByRole('button', { name: /Left side/ }));
    const exact=screen.getByRole('spinbutton', { name: 'Exact value' });
    fireEvent.change(exact,{target:{value:'24.015748'}});
    fireEvent.click(screen.getByRole('button',{name:'Apply exact value'}));
    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit.mock.calls[0][0].design?.definitions[0].cutSpec?.lengthUm).toBe(610_000);
  });

  it.each([
    { tool: 'Move', key: 'M', value: '1', expectTransform: { pose: { positionUm: [25_400, 0, 0] } } },
    { tool: 'Scale', key: 'S', value: '1200000', expectTransform: { scalePpm: [1_200_000, 1_200_000, 1_200_000] } },
  ])('still applies exact $tool values to an unlocked instance', ({ tool, key, value, expectTransform }) => {
    const onCommit = vi.fn();
    render(<DesignWorkspace project={project} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select sample in model' }));
    fireEvent.click(screen.getByRole('button', { name: `${tool} (${key})` }));
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Exact value' }), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply exact value' }));
    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit.mock.calls[0][0].design?.instances[0]).toMatchObject(expectTransform);
  });

  it('guards shortcuts in editable fields and scopes tool shortcuts to workspace focus', () => {
    render(<DesignWorkspace project={project} />);
    fireEvent.click(screen.getByRole('tab',{name:'Components'}));
    const search=screen.getByRole('textbox',{name:'Search components'});
    fireEvent.keyDown(search,{key:'r'});
    expect(document.querySelector('[aria-label="Rectangle (R)"]')).toHaveAttribute('aria-pressed','false');
    fireEvent.click(screen.getByRole('button',{name:'Select (Space)'}));
    screen.getByRole('button',{name:'Select (Space)'}).focus();
    fireEvent.keyDown(screen.getByRole('button',{name:'Select (Space)' }),{key:'r'});
    expect(screen.getByRole('button',{name:'Rectangle (R)'})).toHaveAttribute('aria-pressed','true');
  });

  it('places Text and Dimensions after Tape Measure with a separator and exposes their shortcuts', async () => {
    const user = userEvent.setup();
    render(<DesignWorkspace project={project} />);
    const rail = screen.getByRole('complementary', { name: 'Design tools' });
    const tape = within(rail).getByRole('button', { name: 'Tape Measure (T)' });
    const text = within(rail).getByRole('button', { name: 'Text (N)' });
    const dimensions = within(rail).getByRole('button', { name: 'Dimensions (D)' });
    const separators = within(rail).getAllByRole('separator');
    const separator = separators[separators.length - 1];
    expect(tape.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(separator.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text.compareDocumentPosition(dimensions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.hover(text);
    expect(await screen.findAllByText('Text · N')).not.toHaveLength(0);
    await user.unhover(text);
    await user.hover(dimensions);
    expect(await screen.findAllByText('Dimensions · D')).not.toHaveLength(0);

    const viewport = document.querySelector('.design-viewport') as HTMLElement;
    viewport.focus();
    await user.keyboard('n');
    expect(text).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('d');
    expect(dimensions).toHaveAttribute('aria-pressed', 'true');
  });

  it('lists Text and Dimensions in help and suppresses their keys and delete while typing', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DesignWorkspace project={project} onCommit={onCommit} />);
    const viewport = document.querySelector('.design-viewport') as HTMLElement;
    viewport.focus();
    await user.keyboard('n');
    const text = screen.getByRole('button', { name: 'Text (N)' });
    expect(text).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    const dialog = screen.getByRole('dialog', { name: 'Workspace shortcuts' });
    expect(within(dialog).getByText('Text')).toBeInTheDocument();
    expect(within(dialog).getByText('Dimensions')).toBeInTheDocument();
    expect(within(dialog).getByText('N')).toBeInTheDocument();
    expect(within(dialog).getByText('D')).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: 'Escape' });

    fireEvent.click(screen.getByRole('button', { name: 'Select sample in model' }));
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.focus();
    await user.keyboard('mdn{Delete}{Backspace}');
    expect(screen.getByRole('button', { name: 'Text (N)' })).toHaveAttribute('aria-pressed', 'true');
    expect(onCommit).not.toHaveBeenCalled();
    textarea.remove();
  });

  it('cancels the selected tool on Escape and window blur', () => {
    render(<DesignWorkspace project={project} />);
    const line=screen.getByRole('button',{name:'Line (L)'});
    fireEvent.click(line);
    line.focus();
    expect(line).toHaveAttribute('aria-pressed','true');
    fireEvent.keyDown(line,{key:'Escape'});
    expect(screen.getByRole('button',{name:'Select (Space)'})).toHaveAttribute('aria-pressed','true');
    fireEvent.click(screen.getByRole('button',{name:'Line (L)'}));
    fireEvent.blur(window);
    expect(screen.getByRole('button',{name:'Select (Space)'})).toHaveAttribute('aria-pressed','true');
  });

  it('opens shortcut help with a searchable, keyboard-dismissable dialog', () => {
    render(<DesignWorkspace project={project} />);
    fireEvent.click(screen.getByRole('button',{name:'Keyboard shortcuts'}));
    expect(screen.getByRole('dialog',{name:'Workspace shortcuts'})).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox',{name:'Search shortcuts'}),{target:{value:'Rectangle'}});
    expect(within(screen.getByRole('dialog')).getByText('Rectangle')).toBeInTheDocument();
    screen.getByRole('button',{name:'Close'}).focus();
    fireEvent.keyDown(screen.getByRole('button',{name:'Close'}),{key:'Tab'});
    expect(document.activeElement).toBe(screen.getByRole('textbox',{name:'Search shortcuts'}));
    fireEvent.keyDown(screen.getByRole('dialog'),{key:'Escape'});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('button',{name:'Keyboard shortcuts'}));
  });

  it('opens a bounded Radix context menu, cancels the active tool, and returns focus', async () => {
    render(<DesignWorkspace project={project} />);
    fireEvent.click(screen.getByRole('button',{name:'Rectangle (R)'}));
    const viewport=document.querySelector('.design-viewport')!;
    fireEvent.contextMenu(viewport,{clientX:1400,clientY:850});
    expect(document.querySelector('[aria-label="Rectangle (R)"]')).toHaveAttribute('aria-pressed','false');
    const item=await screen.findByRole('menuitem',{name:'Frame model'});
    const menuItems=screen.getAllByRole('menuitem');
    menuItems[0].focus();
    fireEvent.keyDown(menuItems[0],{key:'ArrowDown'});
    await waitFor(()=>expect(document.activeElement).toBe(menuItems[1]));
    fireEvent.keyDown(item,{key:'Escape'});
    await waitFor(()=>expect(document.activeElement).toBe(viewport));
  });

  it('exposes eligible object actions and focuses the name field for contextual rename', async () => {
    const onCommit=vi.fn();render(<DesignWorkspace project={project} onCommit={onCommit} />);
    fireEvent.click(document.querySelector('.design-selection-list button')!);
    const viewport=document.querySelector('.design-viewport')!;fireEvent.contextMenu(viewport,{clientX:120,clientY:90});
    expect(await screen.findByRole('menuitem',{name:'Edit Component'})).toBeInTheDocument();
    expect(screen.getByRole('menuitem',{name:'Duplicate'})).toBeInTheDocument();
    expect(screen.getByRole('menuitem',{name:'Hide'})).toBeInTheDocument();
    expect(screen.getByRole('menuitem',{name:'Erase'})).toBeInTheDocument();
    expect(screen.queryByRole('menuitem',{name:'Make Unique'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem',{name:'Rename'}));
    const name=await screen.findByRole('textbox',{name:'Entity name'});
    await waitFor(()=>expect(document.activeElement).toBe(name));
    fireEvent.change(name,{target:{value:'Renamed panel'}});fireEvent.keyDown(name,{key:'Enter'});
    expect(onCommit.mock.calls.at(-1)?.[0].design?.instances[0].name).toBe('Renamed panel');
  });

  it('syncs the name field through undo and redo without clearing redo on blur', async () => {
    render(<DesignWorkspace project={project} />);
    fireEvent.click(document.querySelector('.design-selection-list button')!);
    const name = screen.getByRole('textbox', { name: 'Entity name' });
    fireEvent.change(name, { target: { value: 'Right side' } });
    fireEvent.blur(name);
    fireEvent.contextMenu(document.querySelector('.design-viewport')!, { clientX: 120, clientY: 90 });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Undo' }));
    const undoneName = screen.getByRole('textbox', { name: 'Entity name' });
    expect(undoneName).toHaveValue('Left side');
    undoneName.focus();
    undoneName.blur();
    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));

    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    expect(screen.getByRole('textbox', { name: 'Entity name' })).toHaveValue('Right side');
  });

  it('offers Make Unique only for shared instances and keeps the edit target as the definition', async () => {
    const shared={...project,design:{...project.design!,instances:[...project.design!.instances,{...project.design!.instances[0],id:'instance-2'}]}};
    const onCommit=vi.fn();render(<DesignWorkspace project={shared} onCommit={onCommit} />);
    fireEvent.click(document.querySelector('.design-selection-list button')!);
    const entityInfoTab=screen.getByRole('tab', { name: 'Entity Info' });
    const drawerExpandedBeforeDoubleClick=entityInfoTab.getAttribute('aria-expanded');
    fireEvent.click(screen.getByRole('button',{name:'Enter shared definition'}));
    expect(screen.getByText('Editing definition-1')).toBeInTheDocument();
    expect(entityInfoTab).toHaveAttribute('aria-expanded', drawerExpandedBeforeDoubleClick);
    if(drawerExpandedBeforeDoubleClick==='false')fireEvent.click(entityInfoTab);
    expect(screen.getByRole('spinbutton', { name: /Base length/ })).toBeInTheDocument();
    fireEvent.contextMenu(document.querySelector('.design-viewport')!,{clientX:120,clientY:90});
    fireEvent.click(await screen.findByRole('menuitem',{name:'Make Unique'}));
    expect(onCommit.mock.calls.at(-1)?.[0].design?.definitions).toHaveLength(2);
    expect(onCommit.mock.calls.at(-1)?.[0].design?.instances[0].definitionId).not.toBe('definition-1');
  });

  it('keeps loose shape dimensions collapsed after double-clicking the shape', async () => {
    const looseProject:Project={...project,design:{...project.design!,definitions:[],instances:[],looseObjects:[{id:'loose-1',name:'Loose panel',geometry:rectangleGeometry(100_000,80_000,(()=>{let id=0;return prefix=>`loose-${prefix}-${id++}`;})(),20_000),pose:{positionUm:[0,0,0],rotation:[0,0,0,1]},scalePpm:[1_000_000,1_000_000,1_000_000],appearance:{color:'#bd8a56'},hidden:false,locked:false}]}};
    render(<DesignWorkspace project={looseProject}/>);
    fireEvent.click(await screen.findByRole('button',{name:'Enter loose shape edit'}));
    expect(screen.getByRole('tab', { name: 'Entity Info' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Entity Info' }));
    expect(screen.queryByText(/Edits the shared definition:/)).not.toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Base length/ })).toBeInTheDocument();
  });

  it('preserves design undo history when a reviewed apply produces no changes', async () => {
    const withMaterial: Project = {
      ...project,
      materials: [{ id: 'sheet-material', name: 'Birch plywood', type: 'sheet', stocks: [{ id: 'sheet-stock', name: '4 × 8', length: { um: 2_438_400 }, widthUm: 1_219_200, price: { cents: 5000 }, ownedQuantity: 0 }] }],
      design: { ...project.design!, definitions: project.design!.definitions.map(definition => ({ ...definition, materialId: 'sheet-material' })) },
    };
    const initial = createProjectionPreview(withMaterial, 0, 1, () => 'part-1');
    const applied = createApplyIntent(withMaterial, initial, { [initial.changes[0].rowKey]: { disposition: 'apply' } }, { editSequence: 0, localGeneration: 1 });
    const fixture: Project = { ...withMaterial, parts: applied.parts.map(p => ({ ...p, name: 'Custom side' })), design: applied.design };
    const onCommit = vi.fn().mockResolvedValue(true);
    render(<DesignWorkspace project={fixture} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Components' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add board' }));
    expect(onCommit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Model Info' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Update cutlist from design' }));
    fireEvent.click(await screen.findByRole('combobox', { name: 'Decision for Side panel' }));
    fireEvent.click(screen.getByRole('option', { name: 'Keep row unchanged' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed changes' }));

    expect(await screen.findByText('Nothing to save.')).toBeInTheDocument();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect((onCommit.mock.calls[1][0] as Project).design?.instances).toHaveLength(1);
  });
});
