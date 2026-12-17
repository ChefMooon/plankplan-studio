/* TanStack file routes export a Route object alongside their page component. */
/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { stockDimensionIssues, exportProject, importProject, parseFractionalInches, restoreProjectDocument, umFromInches, umFromMillimeters, type Material, type Project, type StockOption } from '@/lib/planner/model';
import { partKind } from '@/lib/planner/part-stock';
import { exportCutCsv } from '@/lib/planner/exports';
import { optimizePlanningScope, type PlanningSelection } from '@/lib/planner/planning-scope';
import { projectRepository } from '@/lib/planner/repository.indexeddb';
import type { ConcurrencyToken } from '@/lib/planner/repository';
import { PageSkeleton, useProjectShell } from '@/components/ProjectWorkspaceShell';
import { ProjectInfoDialog, type ProjectInfoDraft } from '@/components/ProjectInfoDialog';
import { dropEditorItem, getEditorDropIntent, type EditorDropIntent, moveEditorItem, removeEditorId, resolveEditorOrder, withEditorOrder } from '@/lib/planner/editor-order';
import { CutPlan } from '@/components/cutlist/CutPlan';
import { QuickActions, type QuickActionCallbacks } from '@/components/cutlist/QuickActions';
import { PartsEditor } from '@/components/cutlist/PartsEditor';
import { MaterialsStockEditor } from '@/components/cutlist/MaterialsStockEditor';
import { ConfirmationDialog } from '@/components/ConfirmationDialog';
import { DeleteConfirmationDialog, type DeleteConfirmation } from '@/components/DeleteConfirmationDialog';
import { CutlistManager, type CutlistDeleteOutcome } from '@/components/cutlist/CutlistManager';
import { PlanningScopeControls } from '@/components/cutlist/PlanningScopeControls';
import { DesignProjectionReview } from '@/components/design/DesignProjectionReview';
import { createCutlist, createPlanningGroup, deleteCutlist, duplicateCutlist, findCutlistMoveConflicts, removePlanningGroup, renameCutlist, updatePlanningGroup, type CutlistMoveAllocations, type CutlistMoveConflict, type CutlistMoveResolutions, type DuplicateCutlistMode } from '@/lib/planner/cutlists';

export const Route = createFileRoute('/projects/$projectId/cutlist')({ component: Cutlist });

const PROJECT_SETTINGS_EXPANDED_KEY = 'plankplan-studio.project-settings-expanded.v1';

function getProjectSettingsExpanded() {
  try { return window.localStorage.getItem(PROJECT_SETTINGS_EXPANDED_KEY) !== 'false'; }
  catch { return true; }
}

type CutlistSession = {
  id: symbol;
  projectId: string;
  active: boolean;
  token: ConcurrencyToken | null;
  queue: Promise<void>;
  pending: number;
  readPending: number;
  reloadPending: boolean;
  reloadRequestId: symbol | null;
  revision: number;
  persistedRevision: number;
  readEpoch: number;
  deferredChange: boolean;
  deferredRefresh: boolean;
  conflict: boolean;
};

function Cutlist() {
  const shell = useProjectShell();
  const setShellProject = shell.setProject;
  const setShellStatus = shell.setStatus;
  const { projectId } = Route.useParams();
  const sessionId = useMemo(() => Symbol(projectId), [projectId]);
  const [all, setAll] = useState<Project[]>([]);
  const [activeCutlistId, setActiveCutlistId] = useState('');
  const [planningSelection, setPlanningSelection] = useState<PlanningSelection | null>(null);
  const [sharedSourceAcknowledgment, setSharedSourceAcknowledgment] = useState<{ fingerprint: string; acknowledged: boolean } | null>(null);
  const [editSequence, setEditSequence] = useState(0);
  const [localGeneration, setLocalGeneration] = useState(0);
  const [priceDraftResetGeneration, setPriceDraftResetGeneration] = useState(0);
  const [loadStatus, setLoadStatus] = useState('Loading project…');
  const sessionRef = useRef<CutlistSession | null>(null);
  const readProjectRef = useRef<((initial?: boolean) => void) | null>(null);
  const [saveStatus, setSaveStatus] = useState('');
  const [backupErrorState, setBackupErrorState] = useState<{ sessionId: symbol; value: string } | null>(null);
  const backupError = backupErrorState?.sessionId === sessionId ? backupErrorState.value : '';
  const [conflictState, setConflictState] = useState<{ sessionId: symbol; value: boolean } | null>(null);
  const hasConflict = conflictState?.sessionId === sessionId && conflictState.value;
  const [newPartMaterialId, setNewPartMaterialId] = useState('');
  const [materialFormOpen, setMaterialFormOpen] = useState(true);
  const [stockFormMaterialId, setStockFormMaterialId] = useState<string | null>(null);
  const [collapsedMaterialIds, setCollapsedMaterialIds] = useState<Set<string>>(() => new Set());
  const [collapsedStockIds, setCollapsedStockIds] = useState<Set<string>>(() => new Set());
  const [planExpanded, setPlanExpanded] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'cutting' | 'currency'>('cutting');
  const [projectSettingsExpanded, setProjectSettingsExpanded] = useState(getProjectSettingsExpanded);
  const [dimensionDrafts, setDimensionDrafts] = useState<Record<string, string>>({});
  const [projectInfoOpen, setProjectInfoOpen] = useState(false);
  const [projectInfoDraft, setProjectInfoDraft] = useState<ProjectInfoDraft>({ name: '', notes: '', unitSystem: 'imperial', previewView: 'auto' });
  const [projectInfoError, setProjectInfoError] = useState('');
  const [planningGroupError, setPlanningGroupError] = useState('');
  const [draggingItem, setDraggingItem] = useState<string | null>(null);
  const [draggingKind, setDraggingKind] = useState<'parts' | 'materials' | 'stocks' | null>(null);
  const [draggingMaterialId, setDraggingMaterialId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; intent: EditorDropIntent } | null>(null);
  const [orderAnnouncement, setOrderAnnouncement] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState<{ kind: 'part' | 'material' | 'stock'; id: string } | null>(null);
  const deletionTriggerId = useRef<string | null>(null);
  const [pendingReplacement, setPendingReplacement] = useState<Project | null>(null);
  const [importError, setImportError] = useState('');
  const [reloadConfirmState, setReloadConfirmState] = useState<{ sessionId: symbol; value: boolean } | null>(null);
  const reloadConfirm = reloadConfirmState?.sessionId === sessionId && reloadConfirmState.value;
  const setReloadConfirm = (value: boolean) => setReloadConfirmState({ sessionId, value });
  const [reloadPendingState, setReloadPendingState] = useState<{ sessionId: symbol; value: boolean } | null>(null);
  const reloadPending = reloadPendingState?.sessionId === sessionId && reloadPendingState.value;
  const [reloadErrorState, setReloadErrorState] = useState<{ sessionId: symbol; value: string } | null>(null);
  const reloadError = reloadErrorState?.sessionId === sessionId ? reloadErrorState.value : '';
  const setReloadError = (value: string) => setReloadErrorState({ sessionId, value });
  const reloadButtonRef = useRef<HTMLButtonElement>(null);
  const cancelReloadRef = useRef<HTMLButtonElement>(null);
  const markConflict = (owner: CutlistSession, value: boolean) => setConflictState({ sessionId: owner.id, value });
  useEffect(() => {
    const current: CutlistSession = { id: sessionId, projectId, active: true, token: null, queue: Promise.resolve(), pending: 0, readPending: 0, reloadPending: false, reloadRequestId: null, revision: 0, persistedRevision: 0, readEpoch: 0, deferredChange: false, deferredRefresh: false, conflict: false };
    sessionRef.current = current;
    const isCurrent = () => current.active && sessionRef.current === current;
    const adopt = (value: Project, token: ConcurrencyToken) => {
      setAll([value]);
      setBackupErrorState(null);
      setActiveCutlistId(active => value.cutlists.some(list => list.id === active) ? active : value.cutlists[0]?.id ?? '');
      current.token = token;
      current.persistedRevision = current.revision;
      setLocalGeneration(token.localGeneration);
      setLoadStatus('');
    };
    const read = async (initial = false) => {
      if (!isCurrent()) return;
      const epoch = ++current.readEpoch;
      const revision = current.revision;
      if (!initial && (current.pending > 0 || current.revision !== current.persistedRevision || current.conflict)) { current.deferredChange = true; return; }
      current.readPending++;
      try {
        const result = await projectRepository.get({ namespaceId: 'local', projectId: current.projectId });
        if (!isCurrent() || epoch !== current.readEpoch || revision !== current.revision || current.pending > 0) {
          if (!initial && current.active && revision !== current.revision) current.deferredChange = true;
          if (current.active && revision !== current.revision) current.deferredRefresh = true;
          return;
        }
        if (result.ok) adopt(result.value, result.token);
        else if (initial || current.revision === current.persistedRevision) setLoadStatus(result.kind === 'not-found' ? 'Project not found.' : 'Project could not be opened. Your saved data has not been changed.');
      } catch {
        if (!initial && current.active && revision !== current.revision) {
          current.deferredChange = true;
          current.deferredRefresh = true;
        }
        if (isCurrent() && epoch === current.readEpoch && revision === current.revision && (initial || current.revision === current.persistedRevision)) setLoadStatus('Project could not be opened. Your saved data has not been changed.');
      } finally {
        current.readPending--;
        reconcileDeferred(current);
      }
    };
    readProjectRef.current = initial => { void read(initial); };
    void read(true);
    const unsubscribe = projectRepository.subscribe('local', changed => {
      if (!isCurrent() || !changed.some(key => key.projectId === current.projectId)) return;
      if (current.reloadPending) current.readEpoch++;
      if (current.pending > 0) current.deferredChange = true;
      else if (current.revision !== current.persistedRevision) {
        current.conflict = true;
        markConflict(current, true);
        setSaveStatus('Conflict · newer project data exists. Reload before saving.');
      } else void read();
    });
    return () => { current.active = false; current.readEpoch++; unsubscribe(); if (sessionRef.current === current) sessionRef.current = null; if (readProjectRef.current) readProjectRef.current = null; };
  },[projectId, sessionId]);
  const reconcileDeferred = (owner: CutlistSession) => {
    if (!owner.active || owner.pending > 0 || owner.readPending > 0) return;
    let shouldRefresh = false;
    if (owner.deferredChange) {
      owner.deferredChange = false;
      if (owner.revision !== owner.persistedRevision) {
        owner.conflict = true;
        markConflict(owner, true);
        setSaveStatus('Conflict · newer project data exists. Reload before saving.');
      } else if (!owner.conflict) shouldRefresh = true;
    }
    if (owner.deferredRefresh) {
      owner.deferredRefresh = false;
      if (!owner.conflict && owner.revision === owner.persistedRevision) shouldRefresh = true;
    }
    if (shouldRefresh) readProjectRef.current?.();
  };
  const project = all.find(p => p.id === projectId);
  const projectName = project?.name;
  useEffect(() => {
    if (!projectName) return;
    const previousTitle = document.title;
    document.title = `${projectName} - Cutlist`;
    return () => { document.title = previousTitle; };
  }, [projectName]);
  useEffect(() => {
    if (project) setShellProject(project.name, saveStatus || 'Saved locally', () => { setProjectInfoDraft({ name: project.name, notes: project.notes ?? '', unitSystem: project.unitSystem, previewView: project.previewView ?? 'auto' }); setProjectInfoError(''); setProjectInfoOpen(true); });
    else if (loadStatus.startsWith('Project not found') || loadStatus.startsWith('Project could not')) setShellStatus(loadStatus);
  }, [project, saveStatus, loadStatus, setShellProject, setShellStatus]);
  const update = (nextProject: Project) => {
    const owner = sessionRef.current;
    if (!owner || !owner.active || owner.projectId !== projectId) return;
    const savedProject = { ...nextProject, parts: nextProject.parts.map(part => Object.fromEntries(Object.entries(part).filter(([, value]) => value !== undefined)) as typeof part), updatedAt: new Date().toISOString() };
    setAll([savedProject]);
    setEditSequence(value => value + 1);
    const revision = ++owner.revision;
    setReloadConfirm(false);
    setReloadError('');
    if (owner.readPending > 0) owner.deferredRefresh = true;
    owner.readEpoch++;
    if (owner.conflict) return;
    enqueueSave(owner, savedProject, revision, false);
  };
  const enqueueSave = (owner: CutlistSession, savedProject: Project, revision: number, reviewed = false): Promise<boolean> => {
    setSaveStatus('Saving…');
    owner.pending++;
    const captured = structuredClone(savedProject);
    let resolveSave!: (saved: boolean) => void;
    const outcome = new Promise<boolean>(resolve => { resolveSave = resolve; });
    owner.queue = owner.queue.then(async () => {
      let adoptedReviewedSave = false;
      try {
        if (owner.conflict) { resolveSave(false); return; }
        const expected = owner.token;
        if (!expected) { if (owner.active && owner.revision === revision) setSaveStatus('Not saved · project must be reloaded'); resolveSave(false); return; }
        const result = await projectRepository.save({ namespaceId: 'local', projectId: owner.projectId }, captured, expected);
        if (result.ok) {
          owner.token = result.token;
          if (owner.active) setLocalGeneration(result.token.localGeneration);
          if (reviewed && owner.revision === revision) {
            owner.revision++;
            owner.persistedRevision = owner.revision;
            adoptedReviewedSave = true;
            if (owner.active) { setAll([result.value]); setEditSequence(value => value + 1); }
          } else owner.persistedRevision = Math.max(owner.persistedRevision, revision);
          if (owner.active && (reviewed ? adoptedReviewedSave : owner.revision === revision)) setSaveStatus('Saved');
          resolveSave(true);
        } else {
          if (result.kind === 'conflict') { owner.conflict = true; if (owner.active) markConflict(owner, true); }
          if (owner.active && (result.kind === 'conflict' || owner.revision === revision)) setSaveStatus(result.kind === 'conflict' ? 'Conflict · newer project data exists. Reload before saving.' : result.kind === 'quota' ? 'Not saved · storage is full. Your edits remain here.' : 'Not saved · your edits remain here. Retry after checking storage.');
          resolveSave(false);
        }
      } catch {
        if (owner.active && owner.revision === revision) setSaveStatus('Not saved · your edits remain here. Retry after checking storage.');
        resolveSave(false);
      } finally {
        owner.pending--;
        reconcileDeferred(owner);
      }
    });
    return outcome;
  };
  const applyReviewedProjection = (nextProject: Project) => {
    const owner = sessionRef.current;
    if (!owner || !owner.active || owner.projectId !== projectId || owner.conflict) return Promise.resolve(false);
    const savedProject = { ...nextProject, parts: nextProject.parts.map(part => Object.fromEntries(Object.entries(part).filter(([, value]) => value !== undefined)) as typeof part), updatedAt: new Date().toISOString() };
    const revision = owner.revision;
    owner.readEpoch++;
    return enqueueSave(owner, savedProject, revision, true);
  };
  const saveProjectInfo = (currentProject: Project) => {
    const name = projectInfoDraft.name.trim();
    if (!name) { setProjectInfoError('Enter a project name.'); return; }
    if (name.length > 256) { setProjectInfoError('Project names must be 256 characters or fewer.'); return; }
    if (projectInfoDraft.notes.length > 16384) { setProjectInfoError('Notes must be 16,384 characters or fewer.'); return; }
    const nextProject = { ...currentProject, name, unitSystem: projectInfoDraft.unitSystem, previewView: projectInfoDraft.previewView };
    if (projectInfoDraft.notes) nextProject.notes = projectInfoDraft.notes;
    else delete nextProject.notes;
    update(nextProject);
    setDimensionDrafts({});
    setProjectInfoOpen(false);
  };
  const activeCutlist = project?.cutlists.find(item => item.id === activeCutlistId) ?? project?.cutlists[0];
  const activeParts = project && activeCutlist ? project.parts.filter(part => part.cutlistId === activeCutlist.id) : [];
  const activePartOrder = activeCutlist?.editorOrder?.parts ?? project?.editorOrder?.parts?.filter(id => activeParts.some(part => part.id === id));
  const orderedParts = project ? resolveEditorOrder(activeParts, activePartOrder) : [];
  const orderedMaterials = project ? resolveEditorOrder(project.materials, project.editorOrder?.materials) : [];
  const orderedStocks = (material: Material) => resolveEditorOrder(material.stocks, project?.editorOrder?.stocks?.[material.id]);
  const announceMove = (name: string, direction: -1 | 1) => setOrderAnnouncement(`${name} moved ${direction < 0 ? 'up' : 'down'}.`);
  const moveItem = (kind: 'parts' | 'materials' | 'stocks', id: string, direction: -1 | 1, materialId?: string) => {
    if (!project) return;
    const ids = kind === 'parts' ? orderedParts.map(item => item.id) : kind === 'materials' ? orderedMaterials.map(item => item.id) : orderedStocks(project.materials.find(item => item.id === materialId)!).map(item => item.id);
    const nextIds = moveEditorItem(ids, id, direction);
    if (nextIds !== ids) update(kind === 'parts' && activeCutlist ? { ...project, cutlists: project.cutlists.map(item => item.id === activeCutlist.id ? { ...item, editorOrder: withEditorOrder(item.editorOrder, { parts: nextIds }) } : item) } : { ...project, editorOrder: withEditorOrder(project.editorOrder, kind === 'stocks' ? { stocks: { ...project.editorOrder?.stocks, [materialId!]: nextIds } } : { [kind]: nextIds }) });
  };
  const reorderByDrop = (kind: 'parts' | 'materials' | 'stocks', sourceId: string, targetId: string, intent: EditorDropIntent, materialId?: string) => {
    if (!project || sourceId === targetId) return;
    const ids = kind === 'parts' ? orderedParts.map(item => item.id) : kind === 'materials' ? orderedMaterials.map(item => item.id) : orderedStocks(project.materials.find(item => item.id === materialId)!).map(item => item.id);
    const from = ids.indexOf(sourceId); const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const nextIds = dropEditorItem(ids, sourceId, targetId, intent);
    const itemName = kind === 'parts' ? project.parts.find(item => item.id === sourceId)?.name : kind === 'materials' ? project.materials.find(item => item.id === sourceId)?.name : project.materials.find(item => item.id === materialId)?.stocks.find(item => item.id === sourceId)?.name;
    update(kind === 'parts' && activeCutlist ? { ...project, cutlists: project.cutlists.map(item => item.id === activeCutlist.id ? { ...item, editorOrder: withEditorOrder(item.editorOrder, { parts: nextIds }) } : item) } : { ...project, editorOrder: withEditorOrder(project.editorOrder, kind === 'stocks' ? { stocks: { ...project.editorOrder?.stocks, [materialId!]: nextIds } } : { [kind]: nextIds }) });
    setOrderAnnouncement(`${itemName ?? 'Item'} moved to a new position.`);
  };
  const clearDrag = () => {
    setDraggingItem(null); setDraggingKind(null); setDraggingMaterialId(null); setDropTarget(null);
  };
  const dropProps = (kind: 'parts' | 'materials' | 'stocks', id: string, materialId?: string) => {
    const valid = draggingKind === kind && !!draggingItem && draggingItem !== id && (kind !== 'stocks' || draggingMaterialId === materialId);
    const intentAt = (event: DragEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      return getEditorDropIntent(event.clientY, rect.top, rect.height);
    };
    return {
      'data-drop-intent': dropTarget?.id === id ? dropTarget.intent : undefined,
      'data-swap-source': draggingKind === kind && draggingItem === id && dropTarget?.intent === 'swap' ? true : undefined,
      onDragOver: (event: DragEvent<HTMLDivElement>) => {
        // Let material drags bubble through their nested stock rows.
        if (kind === 'stocks' && draggingKind === 'materials') return;
        event.stopPropagation();
        if (!valid) { setDropTarget(null); return; }
        event.preventDefault(); event.dataTransfer.dropEffect = 'move';
        const intent = intentAt(event);
        setDropTarget(current => current?.id === id && current.intent === intent ? current : { id, intent });
      },
      onDragLeave: (event: DragEvent<HTMLDivElement>) => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setDropTarget(current => current?.id === id ? null : current);
      },
      onDrop: (event: DragEvent<HTMLDivElement>) => {
        if (kind === 'stocks' && draggingKind === 'materials') return;
        event.stopPropagation();
        if (!valid) return;
        event.preventDefault();
        reorderByDrop(kind, draggingItem!, id, intentAt(event), materialId);
        clearDrag();
      },
    };
  };
  const dragHandle = (kind: 'parts' | 'materials' | 'stocks', id: string, label: string, materialId?: string) => <button type="button" className="reorder-handle" aria-label={`Reorder ${label}`} title="Drag: top to insert above, middle to swap, bottom to insert below" draggable onDragStart={event => { event.stopPropagation(); setDropTarget(null); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); setDraggingItem(id); setDraggingKind(kind); setDraggingMaterialId(materialId ?? null); }} onDragEnd={clearDrag}>⠿</button>;
  const quickActions = (kind: 'part' | 'material' | 'stock', label: string, id: string, position: number, count: number, actions: QuickActionCallbacks) => <QuickActions kind={kind} label={label} id={id} position={position} count={count} actions={actions}/>;
  const closeMaterialForm = () => {
    document.getElementById('add-material')?.focus();
    setMaterialFormOpen(false);
  };
  const toggleProjectSettings = () => {
    const nextExpanded = !projectSettingsExpanded;
    setProjectSettingsExpanded(nextExpanded);
    try { window.localStorage.setItem(PROJECT_SETTINGS_EXPANDED_KEY, String(nextExpanded)); }
    catch { /* Keep the control usable when browser storage is unavailable. */ }
  };
  const effectiveSelection = useMemo<PlanningSelection>(() => planningSelection ?? { kind: 'cutlist', cutlistId: activeCutlist?.id ?? '' }, [planningSelection, activeCutlist?.id]);
  const selectedCutlistIds = useMemo(() => effectiveSelection.kind === 'cutlist' ? [effectiveSelection.cutlistId] : effectiveSelection.kind === 'group' ? project?.planningGroups.find(group => group.id === effectiveSelection.groupId)?.cutlistIds ?? [] : effectiveSelection.cutlistIds, [effectiveSelection, project?.planningGroups]);
  const scopeFingerprint = project ? JSON.stringify([
    effectiveSelection.kind,
    effectiveSelection.kind === 'group' ? effectiveSelection.groupId : null,
    selectedCutlistIds,
    project.parts.filter(part => selectedCutlistIds.includes(part.cutlistId)).map(part => {
      const link = project.design?.partLinks[part.id];
      return [part.id, part.cutlistId, link?.lastApplied.sources, link?.state === 'active' ? link.current : link?.current];
    }),
  ]) : '';
  const acknowledgedSourceIds = useMemo(() => sharedSourceAcknowledgment?.fingerprint === scopeFingerprint && sharedSourceAcknowledgment.acknowledged && project?.design
    ? project.parts.filter(part => selectedCutlistIds.includes(part.cutlistId)).flatMap(part => {
      const link = project.design!.partLinks[part.id];
      if (!link) return [];
      const current = link.state === 'active' ? link.current : link.current;
      return [link.lastApplied.sources.definitionId, ...link.lastApplied.sources.instanceIds, ...(current ? [current.definitionId, ...current.instanceIds] : [])];
    })
    : [], [project, selectedCutlistIds, scopeFingerprint, sharedSourceAcknowledgment]);
  const dimensionIssues = useMemo(() => project ? stockDimensionIssues(project) : [], [project]);
  const scopedPlanningState = useMemo(() => {
    if (!project || dimensionIssues.length || !selectedCutlistIds.length) return { value: null, failed: false };
    try { return { value: optimizePlanningScope(project, effectiveSelection, { acknowledgedSourceIds }), failed: false }; }
    catch { return { value: null, failed: true }; }
  }, [project, effectiveSelection, selectedCutlistIds, acknowledgedSourceIds, dimensionIssues]);
  const scopedPlanning = scopedPlanningState.value;
  const planningProject = project && scopedPlanning ? { ...project, parts: project.parts.filter(part => scopedPlanning.scope.cutlistIds.includes(part.cutlistId)) } : null;
  const displayPlanningProject = planningProject ?? (project ? { ...project, parts: [] } : null);
  const mixedResult = scopedPlanning?.result ?? null;
  const result = mixedResult?.linear ?? null;
  const sheetResult = mixedResult?.sheets ?? null;
  const csvHasCuts = !!(result?.plans.some(plan => plan.cuts.length > 0) || sheetResult?.plans.some(plan => plan.placements.length > 0));
  const csvAvailable = !!(project && planningProject && mixedResult?.valid && csvHasCuts);
  const csvHelp = `CSV buy cost is in ${project?.currency ?? 'CAD'} cents.${!project ? '' : dimensionIssues.length ? ' Correct the stock dimensions below before planning or exporting CSV.' : !selectedCutlistIds.length ? ' Select a cutlist to export CSV.' : scopedPlanningState.failed ? ' Planning failed. Check the project before exporting CSV.' : mixedResult && !mixedResult.valid ? ' CSV unavailable. Review the plan warnings before exporting.' : !csvHasCuts ? ' There are no cuts to export.' : ''}`;
  const csvHelpIsAlert = !!project && (!!scopedPlanningState.failed || (!!mixedResult && !mixedResult.valid));
  if (!project) return <>{loadStatus.startsWith('Project not found') || loadStatus.startsWith('Project could not') ? <section className="project-load-error"><h1>{loadStatus}</h1><button type="button" onClick={() => { setLoadStatus('Loading project…'); readProjectRef.current?.(true); }}>Retry</button></section> : <PageSkeleton page="cutlist" />}</>;

  const deletionTarget: DeleteConfirmation | null = pendingDeletion?.kind === 'part'
    ? (() => { const item = project.parts.find(candidate => candidate.id === pendingDeletion.id); return item ? { kind: 'part', id: item.id, name: item.name } : null; })()
    : pendingDeletion?.kind === 'material'
      ? (() => { const item = project.materials.find(candidate => candidate.id === pendingDeletion.id); return item ? { kind: 'material', id: item.id, name: item.name, assignedPartCount: project.parts.filter(part => part.materialId === item.id).length } : null; })()
      : pendingDeletion?.kind === 'stock'
        ? (() => { const item = project.materials.flatMap(material => material.stocks).find(candidate => candidate.id === pendingDeletion.id); return item ? { kind: 'stock', id: item.id, name: item.name, assignedPartCount: project.parts.filter(part => part.stockId === item.id).length } : null; })()
        : null;

  const stockOptions = [{ value: '', label: 'Generic / unassigned' }, ...project.materials.flatMap(material => material.stocks.map(stock => ({ value: stock.id, label: `${material.name} · ${stock.name}` })))];
  const addPart = () => {
    const entry = project.materials.flatMap(material => material.stocks.map(stock => ({ material, stock }))).find(item => item.stock.id === newPartMaterialId);
    const material = entry?.material;
    if (!activeCutlist) return;
    update({ ...project, parts: [...project.parts, { id: crypto.randomUUID(), name: `Part ${activeParts.length + 1}`, cutlistId: activeCutlist.id, materialId: material?.id ?? '', kind: material?.type ?? 'linear', stockId: entry?.stock.id, ...(material?.type === 'linear' && entry?.stock.widthUm && entry.stock.thicknessUm ? { crossSection: { width: { um: entry.stock.widthUm }, thickness: { um: entry.stock.thicknessUm } } } : {}), length: { um: umFromInches(24) }, ...(material?.type === 'sheet' ? { width: { um: project.unitSystem === 'imperial' ? umFromInches(12) : umFromMillimeters(300) } } : {}), quantity: 1 }] });
  };
  const updateMaterial = (materialId: string, updateFn: (material: Material) => Material) => update({ ...project, materials: project.materials.map(m => m.id === materialId ? updateFn(m) : m) });
  const updateStock = (materialId: string, stockId: string, updateFn: (stock: StockOption) => StockOption) => updateMaterial(materialId, m => ({ ...m, stocks: m.stocks.map(s => s.id === stockId ? updateFn(s) : s) }));
  const manageCutlist = (action: 'create' | 'rename' | 'duplicate' | 'delete', id: string, name?: string, destinationId?: string, deleteParts = false, duplicateMode: DuplicateCutlistMode = 'independent', resolutions?: CutlistMoveResolutions, reviewedConflicts?: CutlistMoveConflict[], allocations?: CutlistMoveAllocations): CutlistDeleteOutcome | undefined => {
    if (!project) return action === 'delete' ? { kind: 'error', message: 'The project is not ready. Try again.' } : undefined;
    if (action === 'create' && name) {
      const next = createCutlist(project, name); const createdId = next.cutlists[next.cutlists.length - 1].id; update(next); setActiveCutlistId(createdId); if (!planningSelection || planningSelection.kind === 'cutlist') { setPlanningSelection({ kind: 'cutlist', cutlistId: createdId }); setSharedSourceAcknowledgment(null); } return;
    }
    if (action === 'rename' && name) { update(renameCutlist(project, id, name)); return; }
    if (action === 'duplicate') {
      try {
        const withCopy = duplicateCutlist(project, id, duplicateMode);
        const copy = withCopy.cutlists[withCopy.cutlists.length - 1];
        update(withCopy); setActiveCutlistId(copy.id); if (!planningSelection || planningSelection.kind === 'cutlist') { setPlanningSelection({ kind: 'cutlist', cutlistId: copy.id }); setSharedSourceAcknowledgment(null); }
      } catch {
        return undefined;
      }
      return;
    }
    if (action === 'delete' && destinationId) {
      const conflicts = findCutlistMoveConflicts(project, id, destinationId);
      if (reviewedConflicts) {
        const unchanged = conflicts.length === reviewedConflicts.length && conflicts.every((conflict, index) => conflict.id === reviewedConflicts[index]?.id && conflict.sourceSignature === reviewedConflicts[index]?.sourceSignature);
        if (!unchanged) return { kind: 'error', message: 'Design membership changed after the review opened. Reopen the delete dialog and review the current overlaps.' };
      } else if (resolutions) return { kind: 'error', message: 'The overlap review is missing. Reopen the delete dialog and review the current overlaps.' };
      if (!deleteParts && conflicts.some(conflict => !conflict.canSplit)) return { kind: 'error', message: 'An overlap cannot be resolved safely because a linked row has a pending or missing Design source. Resolve the link in Design before moving this cutlist.' };
      if (conflicts.length && !resolutions) return { kind: 'review', conflicts };
      if (deleteParts && conflicts.some(conflict => resolutions?.[conflict.id] !== 'existing')) return { kind: 'error', message: 'When deleting the source parts, keep the existing destination row for every shared Design component.' };
      let current = project;
      try {
      if (deleteParts) {
        const sourcePartIds = new Set(project.parts.filter(part => part.cutlistId === id).map(part => part.id));
        const incomingConflicts = new Map<string, CutlistMoveConflict[]>();
        for (const conflict of conflicts) incomingConflicts.set(conflict.incomingPartId, [...(incomingConflicts.get(conflict.incomingPartId) ?? []), conflict]);
        const excludedInstanceIds = new Set<string>();
        const partLinks = { ...project.design?.partLinks };
        for (const [partId, link] of Object.entries(partLinks)) {
          const scope = link.cutlistId ?? project.parts.find(part => part.id === partId)?.cutlistId ?? project.cutlists[0]?.id;
          if (scope !== id && !sourcePartIds.has(partId)) continue;
          const rowConflicts = incomingConflicts.get(partId);
          let instances = [...(link.current?.instanceIds ?? link.lastApplied.sources.instanceIds)];
          if (rowConflicts?.length) {
            const shared = new Set(rowConflicts.flatMap(conflict => conflict.overlappingInstanceIds));
            instances = instances.filter(instanceId => !shared.has(instanceId));
          }
          instances.forEach(instanceId => excludedInstanceIds.add(instanceId));
          delete partLinks[partId];
        }
        current = { ...project, parts: project.parts.filter(part => part.cutlistId !== id), ...(project.design ? { design: { ...project.design, partLinks } } : {}) };
        current = deleteCutlist(current, id, destinationId, undefined, [...excludedInstanceIds]);
      } else current = deleteCutlist(current, id, destinationId, resolutions, [], allocations);
      } catch (error) {
        if (error instanceof Error && error.message === 'cutlist-partial-aggregate-unsupported') return { kind: 'error', message: 'An overlap cannot be resolved safely because a linked row has a pending or missing Design source. Resolve the link in Design before moving this cutlist.' };
        if (error instanceof Error && error.message === 'cutlist-move-history-ambiguous') return { kind: 'error', message: 'The historical Design snapshot cannot be partitioned reliably. Review or reconcile this link in Design before moving this cutlist.' };
        if (error instanceof Error && error.message === 'cutlist-move-allocation-required') return { kind: 'error', message: 'Enter positive quantities for every resulting row and preserve each original total.' };
        if (error instanceof Error && error.message === 'cutlist-move-review-required') return { kind: 'error', message: 'Choose which linked row to keep for every overlap before applying the move.' };
        if (error instanceof Error && error.message === 'cutlist-move-resolution-stale') return { kind: 'error', message: 'The Design link overlap changed after review. Reopen the delete dialog and review the current overlaps.' };
        return { kind: 'error', message: 'This cutlist could not be deleted. Reload the project and try again.' };
      }
      update(current);
      if (id === activeCutlistId) setActiveCutlistId(destinationId);
      setPlanningSelection(selection => {
        if (!selection) return selection;
        if (selection.kind === 'cutlist' && selection.cutlistId === id) return { kind: 'cutlist', cutlistId: destinationId };
        if (selection.kind === 'combined' && selection.cutlistIds.includes(id)) {
          const remaining = selection.cutlistIds.filter(cutlistId => cutlistId !== id);
          return { kind: 'combined', cutlistIds: remaining.length ? remaining : [destinationId] };
        }
        return selection;
      });
      setSharedSourceAcknowledgment(null);
    }
    return action === 'delete' ? { kind: 'done' } : undefined;
  };
  const downloadBackup = () => {
    let serialized: string;
    try {
      serialized = exportProject(project);
    } catch {
      setBackupErrorState({ sessionId, value: 'Backup failed. Check unsaved fields.' });
      return;
    }
    setBackupErrorState(null);
    const url = URL.createObjectURL(new Blob([serialized], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${project.name || 'project'}.json`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const confirmReload = async () => {
    const owner = sessionRef.current;
    if (!owner || !owner.active || sessionRef.current !== owner || !owner.conflict || owner.reloadPending || reloadPending) return;
    if (owner.pending > 0 || owner.readPending > 0) {
      setReloadError('Wait for the current project read or save to finish before reloading.');
      return;
    }
    const revision = owner.revision;
    const epoch = ++owner.readEpoch;
    const requestId = Symbol('confirmed-reload');
    owner.reloadPending = true;
    owner.reloadRequestId = requestId;
    owner.readPending++;
    setReloadPendingState({ sessionId: owner.id, value: true });
    setReloadError('');
    const isCurrent = () => owner.active && sessionRef.current === owner;
    try {
      const result = await projectRepository.get({ namespaceId: 'local', projectId: owner.projectId });
      if (!isCurrent() || owner.reloadRequestId !== requestId) return;
      if (owner.readEpoch !== epoch || owner.revision !== revision || owner.pending > 0 || owner.deferredChange) {
        setReloadError('The saved copy changed while reloading. Your edits remain here. Try again.');
        setReloadConfirm(false);
        return;
      }
      if (!result.ok) {
        setReloadError(result.kind === 'not-found' ? 'The saved project is no longer available. Your edits remain here.' : 'The saved copy could not be reloaded. Your edits remain here. Try again.');
        setReloadConfirm(false);
        return;
      }
      setAll([result.value]);
      setPriceDraftResetGeneration(value => value + 1);
      setBackupErrorState(null);
      setActiveCutlistId(active => result.value.cutlists.some(list => list.id === active) ? active : result.value.cutlists[0]?.id ?? '');
      owner.token = result.token;
      owner.persistedRevision = owner.revision;
      owner.conflict = false;
      markConflict(owner, false);
      owner.deferredChange = false;
      owner.deferredRefresh = false;
      setLocalGeneration(result.token.localGeneration);
      setDimensionDrafts({});
      setPlanningSelection(null);
      setSharedSourceAcknowledgment(null);
      setEditSequence(value => value + 1);
      setSaveStatus('Saved');
      setReloadConfirm(false);
      window.setTimeout(() => {
        if (!isCurrent()) return;
        document.getElementById('add-part')?.focus();
      }, 0);
    } catch {
      if (!isCurrent() || owner.reloadRequestId !== requestId) return;
      setReloadError('The saved copy could not be reloaded. Your edits remain here. Try again.');
      setReloadConfirm(false);
    } finally {
      owner.reloadPending = false;
      owner.readPending--;
      if (owner.reloadRequestId === requestId) {
        owner.reloadRequestId = null;
        if (isCurrent()) setReloadPendingState({ sessionId: owner.id, value: false });
      }
      reconcileDeferred(owner);
    }
  };
  const cancelReload = () => {
    const owner = sessionRef.current;
    if (owner?.active && owner.id === sessionId && owner.reloadPending) {
      owner.readEpoch++;
      owner.reloadRequestId = null;
      owner.reloadPending = false;
      setReloadPendingState({ sessionId: owner.id, value: false });
    }
    setReloadConfirm(false);
    setReloadError('');
    window.setTimeout(() => reloadButtonRef.current?.focus(), 0);
  };
  const downloadCsv = () => {
    if (!csvAvailable || !result || !sheetResult || !planningProject) return;
    const url = URL.createObjectURL(new Blob([exportCutCsv(planningProject, result.plans, sheetResult.plans)], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${project.name || 'project'}-cutlist.csv`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const savePlanningGroup = (name: string, cutlistIds: string[], groupId?: string) => {
    setPlanningGroupError('');
    try {
      const planningGroups = groupId
        ? project.planningGroups.map(group => group.id === groupId ? updatePlanningGroup(group, name, cutlistIds, project.cutlists) : group)
        : createPlanningGroup(project.planningGroups, name, cutlistIds);
      update({ ...project, planningGroups });
      const saved = planningGroups.find(group => group.id === groupId) ?? planningGroups[planningGroups.length - 1];
      if (saved) setPlanningSelection({ kind: 'group', groupId: saved.id });
    } catch { setPlanningGroupError('This planning group could not be saved. Choose a name and at least one cutlist.'); }
  };
  const deletePlanningGroup = (groupId: string) => {
    update({ ...project, planningGroups: removePlanningGroup(project.planningGroups, groupId) });
    setPlanningSelection({ kind: 'cutlist', cutlistId: activeCutlist?.id ?? project.cutlists[0].id });
  };
  const importBackup = async (file?: File) => {
    if (!file) return;
    setImportError('');
    try { setPendingReplacement(importProject(await file.text())); }
    catch (error) { const match = error instanceof Error && /^invalid-stock-dimension at (\$\.materials\[\d+\]\.stocks\[\d+\]\.(?:widthUm|thicknessUm))$/.exec(error.message); setImportError(match ? `This project backup has an invalid stock dimension at ${match[1]}. Correct it in the backup and try again. The project was not changed.` : 'This project backup could not be imported. Check that it is a valid PlankPlan JSON backup.'); }
  };
  const dimValue = (um: number) => project.unitSystem === 'imperial' ? (um / 25400).toFixed(3) : (um / 1000).toFixed(1);
  const dimFromValue = (value: string) => project.unitSystem === 'imperial' ? parseFractionalInches(value) : umFromMillimeters(Number(value));
  const dimensionProps = (key: string, um: number, setter: (um: number) => void, label: string) => ({
    id: `number-stepper-${key}`,
    // 0.005 in is exactly 127 µm and fits the three-decimal display.
    fineStep: project.unitSystem === 'imperial' ? 0.005 * 16 : 0.1,
    value: dimensionDrafts[key] ?? dimValue(um),
    onChange: (event: ChangeEvent<HTMLInputElement>) => setDimensionDrafts(drafts => ({ ...drafts, [key]: event.target.value })),
    onStep: (steps: number) => {
      let base = um;
      const draft = dimensionDrafts[key];
      if (draft !== undefined) {
        try { const parsed = dimFromValue(draft); if (Number.isSafeInteger(parsed) && parsed > 0) base = parsed; }
        catch { /* Use the last saved value for an incomplete draft. */ }
      }
      const incrementUm = project.unitSystem === 'imperial' ? 25400 / 16 : 1000;
      const nextUm = Math.max(1, Math.round(base + incrementUm * steps));
      setDimensionDrafts(drafts => { const next = { ...drafts }; delete next[key]; return next; });
      setter(nextUm);
    },
    'aria-label': label,
    onBlur: () => {
      const draft = dimensionDrafts[key];
      if (draft === undefined) return;
      try { const nextUm = dimFromValue(draft); if (Number.isSafeInteger(nextUm) && nextUm > 0) setter(nextUm); } catch { /* Leave the last valid stored dimension intact. */ }
      setDimensionDrafts(drafts => { const next = { ...drafts }; delete next[key]; return next; });
    },
  });
  const restoreImportFocus = () => document.getElementById('replace-project-json')?.focus();
  return <>
    <ConfirmationDialog open={pendingReplacement !== null} title="Replace project from JSON?" description={`Replace the current project “${project.name}” with “${pendingReplacement?.name ?? ''}”? This replaces all its saved Design and Cutlist contents and cannot be undone.`} confirmLabel="Replace project" onOpenChange={open => { if (!open) setPendingReplacement(null); }} restoreFocus={restoreImportFocus} onConfirm={() => {
      if (!pendingReplacement) return;
      update(restoreProjectDocument(project, pendingReplacement));
      setPriceDraftResetGeneration(value => value + 1);
      setBackupErrorState(null);
      setPendingReplacement(null);
      setDimensionDrafts({});
      window.setTimeout(restoreImportFocus, 0);
    }} />
    <ProjectInfoDialog open={projectInfoOpen} onOpenChange={setProjectInfoOpen} project={project} draft={projectInfoDraft} onDraftChange={setProjectInfoDraft} error={projectInfoError} onSave={() => saveProjectInfo(project)} />
    <DeleteConfirmationDialog deletion={deletionTarget} onOpenChange={open => { if (!open) setPendingDeletion(null); }} restoreFocus={() => { const triggerId = deletionTriggerId.current; if (triggerId) document.getElementById(triggerId)?.focus(); }} onConfirm={() => {
      const deletion = pendingDeletion;
      if (!deletion) return;
      const current = all.find(item => item.id === projectId);
      deletionTriggerId.current = null;
      setPendingDeletion(null);
      if (!current) return;
      if (deletion.kind === 'part') {
        const target = current.parts.find(item => item.id === deletion.id);
        if (!target) return;
        const currentOrder = resolveEditorOrder(current.parts, current.editorOrder?.parts);
        const index = currentOrder.findIndex(item => item.id === target.id);
        const survivor = currentOrder[index === 0 ? 1 : index - 1];
        update({ ...current, parts: current.parts.filter(item => item.id !== target.id), editorOrder: withEditorOrder(current.editorOrder, { parts: removeEditorId(currentOrder.map(item => item.id), target.id) }) });
        setOrderAnnouncement(`${target.name} deleted.`);
        window.setTimeout(() => (survivor ? document.getElementById(`part-name-${survivor.id}`) : document.getElementById('add-part'))?.focus(), 0);
      } else if (deletion.kind === 'material') {
        const target = current.materials.find(item => item.id === deletion.id);
        if (!target) return;
        const currentMaterials = resolveEditorOrder(current.materials, current.editorOrder?.materials);
        const index = currentMaterials.findIndex(item => item.id === target.id);
        const survivor = currentMaterials[index === 0 ? 1 : index - 1];
        const remainingParts = current.parts.filter(part => part.materialId !== target.id);
        const currentParts = resolveEditorOrder(current.parts, current.editorOrder?.parts);
        update({ ...current, materials: current.materials.filter(item => item.id !== target.id), parts: remainingParts, editorOrder: withEditorOrder(current.editorOrder, { materials: removeEditorId(currentMaterials.map(item => item.id), target.id), parts: currentParts.filter(part => part.materialId !== target.id).map(part => part.id) }) });
        setOrderAnnouncement(`${target.name} deleted.`);
        window.setTimeout(() => (survivor ? document.getElementById(`material-name-${survivor.id}`) : document.getElementById('add-material'))?.focus(), 0);
      } else {
        const material = current.materials.find(item => item.stocks.some(stock => stock.id === deletion.id));
        const target = material?.stocks.find(stock => stock.id === deletion.id);
        if (!material || !target) return;
        const stocks = resolveEditorOrder(material.stocks, current.editorOrder?.stocks?.[material.id]);
        const index = stocks.findIndex(stock => stock.id === target.id);
        const survivor = stocks[index === 0 ? 1 : index - 1];
        const ids = removeEditorId(stocks.map(stock => stock.id), target.id);
        update({ ...current, materials: current.materials.map(item => item.id === material.id ? { ...item, stocks: item.stocks.filter(stock => stock.id !== target.id) } : item), parts: current.parts.map(part => part.stockId === target.id ? { ...part, kind: partKind(part, current), stockId: undefined, materialId: '' } : part), editorOrder: withEditorOrder(current.editorOrder, { stocks: { ...current.editorOrder?.stocks, [material.id]: ids } }) });
        setOrderAnnouncement(`${target.name} deleted.`);
        window.setTimeout(() => (survivor ? document.getElementById(`stock-name-${survivor.id}`) : document.getElementById(`add-stock-${material.id}`))?.focus(), 0);
      }
    }} />
    {hasConflict && <section className="cutlist-conflict" aria-label="Saved copy conflict" aria-describedby="cutlist-conflict-message"><p id="cutlist-conflict-message" role="alert">Newer saved copy available. Export your edits before reloading.</p>{!reloadConfirm ? <button ref={reloadButtonRef} type="button" className="secondary compact" onClick={() => { setReloadConfirm(true); setReloadError(''); window.setTimeout(() => cancelReloadRef.current?.focus(), 0); }}>Reload saved copy</button> : <div><p>Discard local edits and replace this tab’s edits with the saved copy?</p><button ref={cancelReloadRef} type="button" className="secondary compact" onClick={cancelReload}>Cancel</button> <button type="button" className="secondary compact" disabled={reloadPending} onClick={() => void confirmReload()}>{reloadPending ? 'Reloading…' : 'Discard local edits'}</button></div>}{reloadError && <p role="alert">{reloadError}</p>}</section>}
    <CutlistManager lists={project.cutlists} activeId={activeCutlist?.id ?? ''} onActiveChange={id => { setActiveCutlistId(id); setDimensionDrafts({}); if (!planningSelection || planningSelection.kind === 'cutlist') { setPlanningSelection({ kind: 'cutlist', cutlistId: id }); setSharedSourceAcknowledgment(null); } }} onCreate={name => manageCutlist('create', '', name)} onRename={(id, name) => manageCutlist('rename', id, name)} onDuplicate={(id, mode) => { manageCutlist('duplicate', id, undefined, undefined, false, mode); }} onDelete={(id, destinationId, deleteParts, resolutions, reviewedConflicts, allocations) => manageCutlist('delete', id, undefined, destinationId, deleteParts, 'independent', resolutions, reviewedConflicts, allocations) ?? { kind: 'done' }} linkedPartCount={id => project.parts.filter(part => part.cutlistId === id && !!project.design?.partLinks[part.id]).length} designReview={activeCutlist && <DesignProjectionReview project={project} cutlistId={activeCutlist.id} editSequence={editSequence} localGeneration={localGeneration} saveStatus={saveStatus || 'Saved locally'} onApply={applyReviewedProjection} />} />
    <PlanningScopeControls key={project.id} project={project} activeCutlistId={activeCutlist?.id ?? ''} selection={effectiveSelection} onSelectionChange={selection => { setPlanningSelection(selection); setSharedSourceAcknowledgment(null); }} onSaveGroup={savePlanningGroup} onDeleteGroup={deletePlanningGroup} />
    {planningGroupError && <p className="planning-scope-error" role="alert">{planningGroupError}</p>}
    {!!scopedPlanning?.scope.sharedDesignSources.length && <aside className="planning-scope-warning" aria-labelledby="shared-design-warning-title"><strong id="shared-design-warning-title">Some design sources appear in more than one selected cutlist.</strong><p>Review shared components before treating this combined plan as independent work.</p><ul>{scopedPlanning.scope.sharedDesignSources.map(source => <li key={source.key}>{source.sourceId} · {source.partIds.map(id => project.parts.find(part => part.id === id)?.name ?? id).join(', ')}</li>)}</ul><label><input type="checkbox" checked={!scopedPlanning.scope.acknowledgmentRequired} onChange={event => setSharedSourceAcknowledgment({ fingerprint: scopeFingerprint, acknowledged: event.target.checked })} />I reviewed the shared design sources for this planning scope.</label></aside>}
    <div className="workspace-head cutlist-workspace-head">
      <div className="workspace-actions cutlist-action-row"><div className="cutlist-export-actions"><button className="secondary compact" aria-describedby={backupError ? 'cutlist-backup-error' : undefined} onClick={downloadBackup}>Export JSON</button><label className="secondary compact import-backup">Replace from JSON<input id="replace-project-json" type="file" accept="application/json,.json" aria-label="Replace project from JSON" onChange={e => { void importBackup(e.target.files?.[0]); e.currentTarget.value = ''; }}/></label><button className="secondary compact" disabled={!csvAvailable} aria-describedby="cutlist-csv-help" onClick={downloadCsv}>Export CSV</button><button className="secondary compact" disabled={dimensionIssues.length > 0} onClick={() => window.print()}>Print / Save PDF</button></div><p id="cutlist-csv-help" role={csvHelpIsAlert ? 'alert' : undefined} style={{ flexBasis: '100%', minWidth: 0, margin: 0, color: 'var(--pp-text)', fontSize: 11 }}>{csvHelp}</p>{backupError && <p className="warning" id="cutlist-backup-error" role="alert" style={{ flexBasis: '100%', minWidth: 0 }}>{backupError}</p>}</div>
    </div>
    {importError && <p className="warning" role="alert">{importError}</p>}
    {dimensionIssues.length > 0 && <div className="warning" role="alert"><p>Correct these stock dimensions in Set your stock and price before planning, exporting CSV, or printing. Each dimension must be greater than zero.</p><ul>{dimensionIssues.map(issue => { const material = project.materials.find(item => item.id === issue.materialId); const stock = material?.stocks.find(item => item.id === issue.stockId); return <li key={issue.path}>{material?.name ?? issue.materialId} · {stock?.name ?? issue.stockId} · {issue.field === 'widthUm' ? 'Width' : 'Thickness'}</li>; })}</ul></div>}
    <div className="planning-scope-output">
      <div className="planning-scope-output-title">
        <strong>Cut plan for {scopedPlanning?.scope.cutlists.map(list => list.name).join(' + ') ?? 'selected cutlists'}</strong>
        <span className="planning-scope-output-count">{scopedPlanning?.scope.cutlists.length ?? 0} cutlist{(scopedPlanning?.scope.cutlists.length ?? 0) === 1 ? '' : 's'}{(scopedPlanning?.scope.cutlists.length ?? 0) > 1 ? ' · shared stock optimized together' : ''}</span>
      </div>
      <span className="print-plan-metadata">Updated {project.updatedAt.slice(0, 10)} · {project.unitSystem === 'imperial' ? 'Inches' : 'Millimetres'}</span>
    </div>
    <div className={`workspace-grid ${planExpanded ? 'plan-expanded' : ''}`}><section className="editor-column">
       <PartsEditor project={project} projectSessionId={sessionId} priceDraftResetGeneration={priceDraftResetGeneration} update={update} dimensionProps={dimensionProps} dropProps={dropProps} dragHandle={dragHandle} quickActions={quickActions} moveItem={moveItem} announceMove={announceMove} setOrderAnnouncement={setOrderAnnouncement} deletionTriggerId={deletionTriggerId} setPendingDeletion={setPendingDeletion} projectSettingsExpanded={projectSettingsExpanded} toggleProjectSettings={toggleProjectSettings} newPartMaterialId={newPartMaterialId} setNewPartMaterialId={setNewPartMaterialId} stockOptions={stockOptions} addPart={addPart} settingsTab={settingsTab} setSettingsTab={setSettingsTab} setDimensionDrafts={setDimensionDrafts} orderedParts={orderedParts} orderAnnouncement={orderAnnouncement} />
      <MaterialsStockEditor project={project} projectSessionId={sessionId} priceDraftResetGeneration={priceDraftResetGeneration} update={update} dimensionProps={dimensionProps} dropProps={dropProps} dragHandle={dragHandle} quickActions={quickActions} moveItem={moveItem} announceMove={announceMove} setOrderAnnouncement={setOrderAnnouncement} deletionTriggerId={deletionTriggerId} setPendingDeletion={setPendingDeletion} materialFormOpen={materialFormOpen} setMaterialFormOpen={setMaterialFormOpen} closeMaterialForm={closeMaterialForm} orderedMaterials={orderedMaterials} orderedStocks={orderedStocks} collapsedMaterialIds={collapsedMaterialIds} setCollapsedMaterialIds={setCollapsedMaterialIds} collapsedStockIds={collapsedStockIds} setCollapsedStockIds={setCollapsedStockIds} stockFormMaterialId={stockFormMaterialId} setStockFormMaterialId={setStockFormMaterialId} updateMaterial={updateMaterial} updateStock={updateStock} />
    </section>
    {displayPlanningProject && <CutPlan project={displayPlanningProject} mixedResult={mixedResult} expanded={planExpanded} onExpandedChange={setPlanExpanded} />}</div>
  </>;
}
