# Design tool review

Starting branch `dev` · commit `c29dde7` · clean (empty porcelain output). Reviewer Codex, GPT-6 family. Exact model variant and reasoning effort were unavailable to the reviewer.

## Summary

One critical and three high-severity paths affect reviewed rows, stock fit and shared dimensions.  
Two medium findings concern review friction and stale editor values.  
The 33 focused tests passed. Findings below are source traces, without interactive reproduction.

## Findings

### D1 · Removing the new half of a split deletes the retained row — Critical · Data loss

**Evidence.** `src/lib/planner/design/projection.ts:47-65,81-92,95-111` gives the first sorted split child the original part ID. The second gets a reserved ID but still lists the original in `relatedPartIds`. Choose Apply for the first and Remove for the second. Line 92 deletes every linked related part, including the just-updated first child. Choosing Keep for the first also leaves its link eligible for deletion. The retained source can remain included with no part. `src/components/design/DesignProjectionReview.tsx:60-70,84-93` offers these decisions and submits the result. `src/components/design/DesignWorkspace.tsx:243-248` resets history after saving.

**Impact.** A user can lose a saved row, including manual notes, and omit a needed cut. The other child's decision gives no indication that it deletes both.

**Fix.** Treat removal of an unallocated split child as exclusion of its own sources only. Restrict deletion of related rows to explicit merge cleanup and test Apply/Remove and Keep/Remove with a note on the original.

**Confidence** confirmed by code. **Vision fit** aligns with “The cutlist works without a model” and “Projects belong to the user”.

### D2 · Exact transforms can resize a locked shared definition — High · Geometry

**Evidence.** `src/components/design/DesignWorkspace.tsx:268-276,278,302-304` disables normal dimension editing when locked but leaves Exact value enabled. A locked board skips the guarded Rotate branch. Entering 90 in Rotate falls through to `lengthUm: n` with n equal to 90, since degrees bypass length conversion. `src/lib/planner/design/commands.ts:143-148,162-163,252-255` rewrites and confirms the primitive definition. There is no instance lock check on that command. Compare the gesture guard in `src/components/design/scene/useTransformInteractions.ts:31-33`.

**Impact.** For a valid rectangle at identity scale this can turn a board into a 90 µm part across every copy. The confirmed length feeds projection at `src/lib/planner/design/projection.ts:22-35`.

**Fix.** Return early on locked targets and disable the exact action. Dispatch each tool explicitly so rejected transforms never reach the length command. Test locked Move, Rotate and Scale with two instances of one definition.

**Confidence** confirmed by code. **Vision fit** aligns with “The user owns every number”.

### D3 · Sheet review overstates usable stock — High · Cut-list fit

**Evidence.** `src/components/design/DesignProjectionReview.tsx:20-30` adds one trim to length and none to width, including after rotation. `docs/ARCHITECTURE.md` §5 specifies trim on all four sheet sides. `src/lib/planner/core-adapter.ts:73-99` passes the raw dimensions and trim separately. For 1000 × 500 mm stock and 5 mm trim, a 995 × 500 mm panel passes preview although only 990 × 490 mm remains.

**Impact.** Review says a 2D fit is possible for a panel that cannot fit the trimmed sheet. This finding concerns preview only.

**Fix.** Deduct twice the trim from both stock axes before checking allowed orientations. Test exact fit and one micrometre over on both axes, with grain locked and unlocked.

**Confidence** confirmed against the documented rule. **Vision fit** aligns with “The plan minimizes cost, and says when it cannot be trusted”.

### D4 · A review can overwrite a manual width without showing either value — High · Review UX

**Evidence.** `src/lib/planner/design/projection.ts:41-42,61-62,95-98` compares both sides to the last model snapshot. With snapshot length 800, manual length 750 and model still 800 mm, length is changed but has no conflict. Apply spreads model fields over the part. `src/components/design/DesignProjectionReview.tsx:84-96` shows proposed quantity and length only, with field choices for conflicts only. A manual sheet width change is invisible altogether. Even when both sides change, selectors name the field without showing its two values.

**Impact.** A user applying a rename can unknowingly revert a manual width. Keeping the whole row also skips the rename.

**Fix.** Show current and proposed values for every changed field, including cross-section, width, grain and material. Offer field-level retention for manual differences and test a rename alongside a manual width edit.

**Confidence** confirmed by code. **Vision fit** aligns with “The cutlist works without a model” and “The shop is where it is read”.

### D5 · Unchanged links require fresh decisions — Medium · Workflow

**Evidence.** `src/lib/planner/design/projection.ts:51-66,72-74` pushes an update even with empty changed fields and conflicts. `src/components/design/DesignProjectionReview.tsx:54-56,92-97` resets decisions and counts every entry. An immediate repeat review of 50 unchanged active links asks for 50 decisions.

**Impact.** Real changes are buried among identical rows. Applying a redundant review also clears undo history (`src/components/design/DesignWorkspace.tsx:243-248`).

**Fix.** Skip exact active links when fields, sources and membership match and no link repair is needed. Keep structural changes explicit and test repeat review after save.

**Confidence** confirmed by code. **Vision fit** aligns with “Keep Design usable and maintainable”.

### D6 · Undo can leave the old name in Entity Info — Medium · State consistency

**Evidence.** `src/components/design/DesignWorkspace.tsx:115-116,131-140,301` uses an uncontrolled name input keyed only by selection ID and commits on blur. `src/lib/planner/design/history.ts:16-22` restores snapshots. Rename A to B, blur, then undo with the same field mounted. Its dirty DOM value can remain B while the model reads A.

**Impact.** A later blur may reapply B and truncate redo (`src/lib/planner/design/history.ts:9-13`).

**Fix.** Synchronize the draft on committed name changes outside active editing. Test rename, undo, refocus and blur with redo still available.

**Confidence** suspected. Confirm the field stays mounted through toolbar Undo and compare its live value and redo state after blur. **Vision fit** aligns with “Keep Design usable and maintainable”.

## Improvement ideas

- **M · Make review matching scale with source count.** Index linked rows by instance and definition instead of traversing both products and repeatedly sorting source IDs (`src/lib/planner/design/projection.ts:44-57`). Benchmark repeat reviews before and after to quantify the benefit.
- **S · Explain the scope of a dimension edit.** Show the number of affected copies and label base versus scaled sizes. The selection uses scaled dimensions while the form edits the definition (`src/components/design/DesignWorkspace.tsx:135,278,302`). This helps users predict the resulting cut.

## Not reviewed

No browser, assistive technology, rendered contrast, timing or large-project measurements. No comprehensive audit of annotation geometry, snap and gesture lifecycles, camera, preview route, schema limits, storage migration, multi-tab races or optimizer mappings beyond sheet inputs. Prioritized destructive edits and decision paths. Excluded other routes, cutlist UI, package internals and existing plan contents. Only folder names were inspected, so overlap with individual plan items could not be ruled out. No proposed change requires a deferred feature.

## Efficiency log

Five distinct gpt-6.1-terra low scouts, in two waves under the concurrency limit.

- A — Where are Design state, commands, history and persistence handled?
- B — Where are pointer, keyboard, snapping, selection and transforms handled?
- C — Where are units, geometry, projection and planner mapping handled?
- D — Which tests import scoped modules, which lack imports, and where are error and loading states?
- E — Where are keyboard, focus, labels, ARIA and color decisions made?

Direct source reads, **26 consolidated ranges** across 15 files, including partial line matches. Adjacent reads merged, repeated matches counted once. Paths relative to src.

- components/design/DesignWorkspace.tsx 48–171, 190–233, 235–282, 301–305, 311 (partial)
- components/design/DesignProjectionReview.tsx 8–34, 50–97
- components/design/ToolMeasurementBox.tsx 12–28, useDesignToolSession.ts 5–22, tool-measurements.ts 21–63
- components/design/scene/useMovePointer.ts 9–45, useTransformInteractions.ts 18–33
- lib/planner/design/history.ts 4–37, geometry.ts 3–24, projection.ts 5–113
- lib/planner/design/commands.ts 91–111, 119, 132, 140, 143–165, 206, 244–258 (isolated lines partial)
- lib/planner/repository.indexeddb.ts 34–51, serialization.ts 5–22, core-adapter.ts 73–105
- routes/projects.$projectId.design.tsx 12–54

Required guidance separate from code budget — VISION.md, STRATEGY.md, AGENTS.md, docs/ARCHITECTURE.md, docs/DESIGN.md, persistence contract headings and lines 17–101 and 117–126, ui-design-system/SKILL.md.

`git rev-parse --abbrev-ref HEAD`, `git log -1 --format=%h`, `git status --porcelain` returned the header baseline. `npx vitest run --maxWorkers=2 src/lib/planner/design/domain.test.ts src/components/design/DesignProjectionReview.test.tsx` passed 33 tests across two files in 21.36 s. No lint or build. No new reproduction tests under the file restriction.

A omitted the session hook. B missed the keyboard handler located by E. C omitted review fit and cutlists.ts and overshot projection's end. D's inventory was incomplete, including missing move-gesture.test.ts and useDesignToolSession.test.ts on directory inspection. E listed out-of-scope global CSS, which was skipped. Next time allow grouped test inventories outside the 15-entry cap and request UI caller plus domain callee for each decision.

## Appendix · Raw scout returns

### A

```
src/lib/planner/design/schema.ts:19-19 | DesignDocumentV1 | core | Defines persisted Design document fields.
src/lib/planner/design/commands.ts:7-41 | DesignCommand, CommandResult | core | Defines command variants and results.
src/lib/planner/design/commands.ts:91-258 | applyDesignCommand, newDesignDocument | core | Applies Design mutations and creates empty documents.
src/lib/planner/design/history.ts:4-24 | DesignHistory, commitSessionCommand, undoSession, redoSession | core | Stores project snapshots and navigates undo history.
src/lib/planner/design/history.ts:26-38 | CommandSession | core | Manages provisional command updates, cancellation, and commit.
src/components/design/DesignWorkspace.tsx:48-116 | working, history, run, undo, redo | core | Owns workspace state and commits commands and history changes.
src/components/design/DesignWorkspace.tsx:235-267 | createBoard, applyReviewedProjection, createCutlistFromModel | core | Creates model content and applies reviewed Cutlist changes.
src/routes/projects.$projectId.design.tsx:12-54 | Design, commit | core | Loads projects, detects conflicts, and queues saves.
src/lib/planner/repository.ts:3-16 | ProjectRepository, ConcurrencyToken | core | Defines project persistence and concurrency contracts.
src/lib/planner/repository.indexeddb.ts:8-21 | openDb | core | Opens and initializes IndexedDB storage.
src/lib/planner/repository.indexeddb.ts:34-51 | IndexedDbProjectRepository.get/create/save | core | Reads and writes project documents in IndexedDB.
src/lib/planner/serialization.ts:5-31 | serializeCanonical, serializeProjectDocument, readBoundedProjectInput | peripheral | Serializes and bounds project input and output.
```

### B

```
src/components/design/scene/DesignScene.tsx:80-90 | DrawingPlane | core | Dispatches drawing, selection, measurement, and transform pointer events.
src/components/design/scene/SceneObject.tsx:46-75 | nearestSubElement, InstanceMesh | core | Resolves object and sub-element selection and routes resize events.
src/components/design/scene/useTransformInteractions.ts:18-197 | useTransformInteractions | core | Starts, updates, commits, and cancels transform gestures.
src/components/design/scene/useMovePointer.ts:9-45 | useMovePointer | core | Maps pointer movement to constrained move gestures.
src/components/design/scene/useRotationGesture.ts:20-73 | useRotationGesture | core | Handles rotation ring pointer drags and placement.
src/components/design/scene/usePushPull.ts:36-143 | usePushPull | core | Handles pointer-driven face extrusion and rectangular resizing.
src/components/design/tool-measurements.ts:21-65 | rotationAngleFromDrag, previewMove, previewRotate, previewScale | core | Calculates snapped movement and transform previews.
src/components/design/planar-gesture.ts:32-48 | buildPlanarGesture | core | Applies snapping and exact measurements to planar gestures.
src/components/design/scene/AnnotationPlacement.tsx:76-230 | AnnotationPlacement | peripheral | Handles annotation pointer placement and keyboard cancellation.
src/components/design/scene/DesignCanvas.tsx:21-43 | DesignCanvas | peripheral | Measures the canvas on window resize and scroll.
```

### C

```
src/lib/planner/design/schema.ts:7-22 | Geometry, CutSpec, ProjectionSnapshot, Instance | core | Defines geometry, dimensions, projection links, and cutlist membership.

src/lib/planner/design/geometry.ts:3-24 | rounding and unit conversion helpers | core | Converts meters and micrometers and rounds scaled dimensions.

src/lib/planner/design/geometry.ts:26-51 | transformLocalPoint, scalePoseKeepingLocalPivot | core | Applies scale, rotation, and position to geometry.

src/lib/planner/design/geometry.ts:89-104 | rectangleGeometry, setExtrusionDistance | core | Constructs rectangular geometry and sets extrusion distance.

src/lib/planner/design/geometry.ts:106-132 | getRectangularProfile, resizeRectangularProfile | core | Resolves and resizes rectangular profile dimensions.

src/lib/planner/design/projection.ts:15-39 | projectEligibleRows | core | Maps eligible design instances into cutlist rows.

src/lib/planner/design/projection.ts:44-69 | createProjectionPreview | core | Computes proposed cutlist changes and conflicts.

src/lib/planner/design/projection.ts:72-130 | createApplyIntent | core | Applies projection decisions to parts and design links.

src/lib/planner/model.ts:1-16 | Dimension, Part, Project | core | Defines project units and cutlist part dimensions.

src/lib/planner/core-adapter.ts:15-46 | toBoardProblem | core | Maps linear material and part dimensions to the planner.

src/lib/planner/core-adapter.ts:73-153 | toSheetProblem, toProjectProblem | core | Maps sheet dimensions and project cutlists to planner inputs.

src/lib/planner/design/format-length.ts:3-5 | formatDesignLength | peripheral | Formats design dimensions in inches or millimeters.
```

### D

```
src/lib/planner/design/domain.test.ts:2-7 | geometry, commands, history, projection, model | core | Exercises Design commands, geometry, history, projection, and project round trips.
src/lib/planner/design/schema.test.ts:1-3 | validateDesignDocument | core | Tests Design document validation.
src/lib/planner/design/annotations.test.ts:2-7 | commands, geometry, history, schema, annotations | core | Tests annotation commands, validation, history, and serialization.
src/lib/planner/design/profile-segment.test.ts:2-6 | commands, profile-segment, history, schema | core | Tests profile edits and command sessions.
src/lib/planner/design/view-preferences.test.ts:9-33 | readDesignViewPreferences, validateDesignViewPreferences | peripheral | Covers saved preferences, invalid data, and defaults.
src/components/design/DesignWorkspace.test.tsx:3-6 | DesignWorkspace, geometry, view-preferences | core | Exercises workspace interactions and preferences.
src/components/design/DesignProjectionReview.test.tsx:3-6 | DesignProjectionReview, commands, storage | core | Exercises reviewed cutlist projection.
src/components/design/scene/DesignScene.test.tsx:7-14 | DesignScene, CameraSetup, TransformPreview | core | Exercises scene rendering and interactions.
src/components/design/scene/AnnotationPlacement.test.tsx:5-15 | AnnotationLayer, AnnotationHoverGraphic, commands, schema | core | Exercises annotation placement and validation.
src/components/design/scene/DesignCanvas.test.tsx:33-82 | DesignCanvas | core | Covers canvas lifecycle and error boundary behavior.
src/lib/planner/model.test.ts:38-60 | importProject, exportProject, copyProjectDocument, restoreProjectDocument | core | Checks absent Design migration and Design snapshot preservation.
src/lib/planner/cutlists.test.ts:59-73 | Design links | core | Checks independent and linked cutlist copies.
src/lib/planner/repository.test.ts:37-37 | unavailable storage | peripheral | Checks storage failure is reported instead of an empty library; no Design-specific fixture.
src/routes/projects.$projectId.design.tsx:18-39 | Design | core | Defines loading skeleton, not-found and open-error states, and retry.
src/routes/design-preview.tsx:6-7 | Preview | peripheral | Displays the standalone illustrative Design preview; no direct test import found.
```

### E

```
src/components/design/DesignWorkspace.tsx:190-232 | keyboard handlers and focus restoration | core | Handles shortcuts, Escape and focus return.
src/components/design/DesignWorkspace.tsx:283-300 | workspace viewport and drawer | core | Defines focusable viewport, canvas controls and tab panel semantics.
src/components/design/DesignViewControls.tsx:29-48 | DesignViewControls | core | Labels camera, projection and framing controls.
src/components/design/ToolMeasurementBox.tsx:12-26 | ToolMeasurementBox | core | Labels measurement inputs and exposes validation state.
src/components/design/scene/AnnotationPlacement.tsx:52-71 | AnnotationEditor | core | Focuses the editor and handles Enter and Escape.
src/components/design/scene/SceneObject.tsx:14-14 | colors | core | Defines model selection, lock and hover colors.
src/index.css:613-613 | .design-annotation-label | core | Defines annotation text color and shadow.
src/index.css:149-149 | :focus-visible | core | Defines the global focus outline.
src/routes/design-preview.tsx:7-7 | Preview | peripheral | Renders the illustrative Design preview and navigation.
```
