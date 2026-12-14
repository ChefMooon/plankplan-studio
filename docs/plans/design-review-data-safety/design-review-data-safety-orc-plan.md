---
name: design-review-data-safety
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/design-review-data-safety/design-review-data-safety-orc-brainstorm.md
planner: sonnet/medium
implementer: antigravity gemini-4-hydrogen high
dispatch: ctx_5b2b1a5c5826
created: 2026-12-12
phases: 6/6
size: M
files: 14
plan_time: pending
plan_usage: pending
review: clean
reviewer: claude/sonnet
review_rounds: 1
findings: 2
fixed: 0
dropped: 2
fix_cats: {}
fix_roots: {}
impl_time: 41m
impl_usage: Gemini weekly 92%->98%
models: [antigravity/gemini-4-hydrogen, gemini-4-hydrogen subagents (inherit P1-P4, flash P5-P6)]
---

# Plan: design-review-data-safety

## Plan (approved)

> Approved by the owner. Coordinator note: the planner listed P5 as parallel_safe but also said it shares `DesignProjectionReview.tsx` with P2/P4; it is treated as sequential (parallel_safe 0), chain P1 → P2 → P3 → P4 → P5 → P6.

### Summary
All four fixes are scoped to the Design projection review. D1 is a pure change to `createApplyIntent` in `projection.ts`. D5 and D4 change `createProjectionPreview` and the review UI. D3 moves the sheet-fit check into a pure helper that deducts 2 x trim on both axes. Order: D1, D5, D4, D3, with D3 split out as its own phase.

### Overview

| id | goal | files | steps | parallel_safe | effort | size |
|---|---|---|---|---|---|---|
| P1 | D1: removing a split child keeps the retained row | 2 | 4 | no | heavy (data-loss branch logic, many decision combinations) | S |
| P2 | D5: skip unchanged exact links, no empty apply | 4 | 5 | no | medium | M |
| P3 | D4 lib: expose manual differences per field | 2 | 5 | no | medium | S |
| P4 | D4 UI: show current and proposed values, retention per field | 5 | 7 | no | medium | M |
| P5 | D3: trim-aware sheet fit | 3 | 3 | no | low | S |
| P6 | Docs sweep (CHANGELOG, ARCHITECTURE, DESIGN) | 3 | 3 | no | low | S |

`Size M · 6 phases · 14 files · 0 parallel_safe · longest chain P1 → P2 → P3 → P4 → P5 → P6 · risk medium (D1 and D4 logic sits in dense one-line code with many decision combinations; UI is checked only in jsdom)`

Distinct files (14): `src/lib/planner/design/projection.ts`, `src/lib/planner/design/domain.test.ts`, `src/components/design/DesignProjectionReview.tsx`, `DesignProjectionReview.test.tsx`, `DesignWorkspace.test.tsx`, `projection-fields.ts`, `projection-fields.test.ts`, `src/lib/planner/design/stock-fit.ts`, `stock-fit.test.ts`, `src/index.css`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `DesignWorkspace.tsx` (conditional, only if the P2 guard is needed there).

### Alignment
Aligned and in strategy: serves "The cutlist works without a model", "Projects belong to the user", the STRATEGY bet "Keep Design usable and maintainable", and the change trigger "a Design defect that corrupts saved projects". No vision conflict.

### Design decisions
1. **D1: only a merge deletes related parts.** In `createApplyIntent`, the `remove` branch (line 92) deletes `relatedPartIds` parts only when `change.kind==='merge'`. For split and add changes, Remove excludes `change.sources.instanceIds` and removes `change.partId`'s part only when the change owns that id. The `lastApplied.sources` exclusion (lines 92 and 103) is limited to non-split kinds, so removing one split child never excludes its sibling's instances.
2. **D1: line 101 unchanged.** It still clears `pending-part-deletion` links among the related ids.
3. **D1: Keep on the first split child** keeps its link (line 84, already there); the second child's Remove no longer deletes that part, so the retained source always has a part.
4. **D5: skip a change in `createProjectionPreview`** when all hold: exact link match; link `active`; `link.cutlistId` defined; `srcKey(link.current)`, `srcKey(lastApplied.sources)` and `srcKey(row.sources)` equal; `lastApplied.fields` equals `row.fields`; the part exists, `changedFields` empty, no related or deleted ids. Mark the part id `reused` before skipping so it is not emitted as a `remove`. Link repair stays visible.
5. **D5: guard against an empty apply.** In `DesignProjectionReview.apply`, if the intent's `parts` and `design` deep-equal the project's, do not call `onApply`; show "Nothing to save." This prevents `setHistory(createDesignHistory())` at `DesignWorkspace.tsx:243-248`. `DesignWorkspace.tsx` is untouched unless the P2 test shows the guard is missing there.
6. **D4: new field `manualFields: FieldName[]` on `RowChange`**: fields where the part differs from `lastApplied` and the part also differs from the row. `conflicts` stays a subset and is still required; `changedFields` unchanged. Covers the manual 750 / snapshot 800 / model 800 case.
7. **D4: default for a manual-only difference is `design`.** An absent field choice means design values (keeps `applyReviewed` and its tests working). The UI shows "Use design" selected next to both values. A conflict has no default and blocks Apply.
8. **D4: relabel "Keep manual values" to "Keep row unchanged"** with helper text that it applies no design values, including renames. Field-level retention is the path to keep one field and take another.
9. **D4: pure formatter `src/components/design/projection-fields.ts`**: `fieldLabel(field)`, `formatFieldValue(project, field, value)` (handles `Part['crossSection']`), `describeChange(project, change, row)`.
10. **D3: pure helper `src/lib/planner/design/stock-fit.ts`**: `sheetFits({stockLengthUm, stockWidthUm, trimUm, lengthUm, widthUm, grainLocked}): boolean`. `effL = stockLength - 2*trim`, `effW = stockWidth - 2*trim`; false if either <= 0. Direct: `effL>=length && effW>=width`. Turned only when not grain-locked: `effL>=width && effW>=length`. Linear fit (`previewStockFit`, lines 13-19) unchanged. `core-adapter.ts` untouched. Source: ARCHITECTURE §5 (trim on all four sides).
11. **No new dependencies.**

**UI spec (P2, P4, P5).**
- Source: `docs/DESIGN.md` (Shared controls, narrow layouts). Styling is global classes in `src/index.css` with `--pp-*` tokens. Review sits in the Design drawer ("Model Info" tab), width `min(280px, 75vw-82.5px)`.
- Tokens: reuse `--pp-*`, light and dark; warnings reuse `.warning` and `.design-empty-hint`; no hard-coded colors.
- Components: `SegmentedControl` (`src/components/ui/segmented-control.tsx`) for the per-field choice ("Keep manual" / "Use design"), `aria-label` `"<Field> choice for <title>"`, className scoped to `.projection-review-row`. Keep `Select` for the disposition. Field list as `<dl>`/list inside each `article`. Text buttons only.
- Layout: each changed field is a block (label, "Current" line, "Proposed" line, control below), one column at any width; `overflow-wrap:anywhere`; `font-variant-numeric: tabular-nums`; no fixed-width columns. Smallest supported viewport 320x480: no horizontal scroll; the two segmented labels must fit at about 200px (allow wrapping or a smaller font in scoped CSS).
- States: default (manual-only fields show "Use design" selected); conflict (nothing selected, inline "Choose one" text hint, not color alone); Apply disabled while any conflict is unresolved or any row lacks a disposition; empty "No changes are needed." (covers D5 zero rows).
- Interaction: Tab reaches each Select and radio group in DOM order; arrows switch the segmented option; existing focus rings; changing a disposition does not move focus.
- Accessibility: each group `aria-label` names field and row; values not color-dependent; unresolved conflicts announced via `role="status"`/inline text.
- Motion: none.
- Content: "Keep manual values" becomes "Keep row unchanged"; helper "Applies no design values, including renames. To keep one field, apply and choose per field."; labels Name, Material, Length, Width, Cross-section, Grain, Quantity.
- Avoid: side-tab accent borders, gradient text or fills, glassmorphism, nested cards, emoji icons, glows or heavy rounding.

### Phases

**P1: D1 data-loss fix** (depends_on: none; parallel_safe: no; effort: heavy — data-loss branches and sibling interactions need careful tracing)
- Files: modify `src/lib/planner/design/projection.ts`; modify `src/lib/planner/design/domain.test.ts` (new `it` in "pure projection preview and atomic intent", ~line 214).
- Ripple tests: `DesignProjectionReview.test.tsx`, `DesignWorkspace.test.tsx`, `cutlists.test.ts`.
- Steps: (1) restrict line 92 related-parts deletion to `merge` (decision 1); (2) make the `lastApplied.sources` exclusion at lines 92 and 103 non-split only; (3) test helper building instances `i1`, `i2`, apply, scale `i2` to force a split, notes on the original part; (4) cover Apply/Remove, Keep/Remove, Remove/Apply, Remove/Keep.
- Acceptance: Apply first + Remove second keeps the first child's part with `notes` and link. Keep first + Remove second keeps the original part and link, `i2` excluded. No `included` instance left without a part. Merge Remove still deletes both prior parts. Mixed data: a project saved before the fix behaves the same. Stale preview still throws `stale-preview`.
- Checks: `npx vitest run src/lib/planner/design/domain.test.ts`.
- docs: CHANGELOG Unreleased "Fixed" (P6).

**P2: D5 skip unchanged links** (depends_on: P1; parallel_safe: no; effort: medium; ui: yes)
- Files: modify `projection.ts`, `DesignProjectionReview.tsx`, `domain.test.ts`, `DesignProjectionReview.test.tsx`; conditionally `DesignWorkspace.test.tsx` (ripple/new test).
- Steps: (1) skip emitting a change in the `rows.forEach` update path per decision 4; (2) keep `reused.add` before the skip; (3) in `apply`, compare intent to project and show "Nothing to save." without `onApply`; (4) tests; (5) adjust "No changes are needed" copy only if needed.
- Acceptance: review, save, review again with 50 unchanged active links gives zero changes. Apply disabled when `changes` is empty. Redundant apply does not call `onApply` and does not clear history. Structural changes (split, merge, add, remove) still need a decision. A link with `pending-*` state, no `cutlistId`, or differing `lastApplied` is still shown. Mixed: 49 unchanged + 1 changed yields exactly one change. Undefined `cutlistId` not skipped. UI check: drawer at 320x480, no overlap or horizontal scroll.
- Checks: `npx vitest run src/lib/planner/design/domain.test.ts src/components/design/DesignProjectionReview.test.tsx src/components/design/DesignWorkspace.test.tsx`.
- docs: CHANGELOG (P6).

**P3: D4 library data** (depends_on: P2; parallel_safe: no; effort: medium)
- Files: modify `projection.ts` (add `manualFields` to `RowChange`), `domain.test.ts`.
- Steps: (1) compute `manualFields` in the `partId` branch (empty for add/remove rows); (2) leave `fieldChoices` semantics per decision 7; (3) test rename + manual width: choose `{width:'manual'}`, expect width 750 and rename applied; (4) test both-changed: `conflicts` includes the field and apply throws `unresolved-projection-conflict` without a choice; (5) test `grainLocked` undefined on the part with `'manual'` (line 96 writes `undefined`; confirm `normalizeProjectDocument` accepts it, fix if not).
- Acceptance: `manualFields` contains width in the scope example and is a superset of `conflicts`. Retained width stays, rename applies, `lastApplied.fields.width` reflects the design value (as existing test ~line 237). Mixed old data: a link with no extra fields yields the same preview.
- Checks: `npx vitest run src/lib/planner/design/domain.test.ts`.
- docs: CHANGELOG (P6).

**P4: D4 UI** (depends_on: P3; parallel_safe: no; effort: medium; ui: yes)
- Files: create `src/components/design/projection-fields.ts` and `projection-fields.test.ts`; modify `DesignProjectionReview.tsx`, `src/index.css` (scoped under `.projection-review-row`), `DesignProjectionReview.test.tsx`.
- Ripple tests: `DesignWorkspace.test.tsx` (the "Keep manual values" label is renamed; grep for uses — unverified).
- Steps: (1) formatter incl. cross-section, grain, material; (2) list every `changedFields` entry with Current and Proposed; (3) `SegmentedControl` for `manualFields` (conflicts no default, manual-only default design); (4) wire `updateDecision` to `fieldChoices`; (5) relabel disposition and helper text; (6) scoped CSS; (7) tests.
- Acceptance: every changed field shows both values; rename + manual width shows both rows. Keep manual on width then Apply gives `onApply` a project with manual width and new name. Conflict group has nothing selected and Apply stays blocked. `radiogroup` names unique per field and row. UI: Tab and arrows work; at 320x480 no horizontal scroll, values wrap; light and dark use tokens only; none of the Avoid patterns.
- Checks: `npx vitest run src/components/design/projection-fields.test.ts src/components/design/DesignProjectionReview.test.tsx src/components/design/DesignWorkspace.test.tsx`.
- docs: DESIGN.md SegmentedControl consumer, CHANGELOG (P6).

**P5: D3 trim-aware sheet fit** (depends_on: P4; parallel_safe: no — shares `DesignProjectionReview.tsx`; effort: low; ui: yes)
- Files: create `src/lib/planner/design/stock-fit.ts` and `stock-fit.test.ts`; modify `DesignProjectionReview.tsx` (`previewStockFit`, lines 20-25), `DesignProjectionReview.test.tsx`.
- Steps: (1) write `sheetFits` (decision 10); (2) replace inline direct/turned logic, keep missing-width/thickness messages; (3) table tests.
- Acceptance: 995 x 500 panel on 1000 x 500 stock with 5 mm trim fails. 990 x 490 fits exactly; 990.001 x 490 and 990 x 490.001 fail (micrometres). Rotated panel fits only when grain unlocked. Zero or negative effective stock fails. Undefined `widthUm` still gives the "incomplete" message. Linear fit messages unchanged. UI: message line wraps at 320x480.
- Checks: `npx vitest run src/lib/planner/design/stock-fit.test.ts src/components/design/DesignProjectionReview.test.tsx`.
- docs: CHANGELOG (P6).

**P6: Docs** (depends_on: P1–P5; parallel_safe: no; effort: low)
- Files: modify `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`.
- Steps: (1) Unreleased "Fixed" bullets for D1/D4/D5/D3 in user terms; (2) ARCHITECTURE §3 (Design view): review hides unchanged links and shows per-field manual differences; add `stock-fit.ts` to the `src/lib/planner/design/` row; (3) add the `SegmentedControl` consumer to the DESIGN.md table.
- Acceptance: each user-visible change has one changelog line; docs match code.
- Checks: none beyond reading; full suite in overall checks.

### Acceptance criteria (overall)
- D1: Apply/Remove and Keep/Remove (note on the original) never delete the retained part; merge still cleans up.
- D4: every changed field shows current and proposed values; a manual value can be kept per field; rename + retained width applies the rename.
- D5: repeat review after save with unchanged active links has zero decisions; redundant apply does not clear history; structural changes still need a decision.
- D3: 2 x trim deducted on both axes; exact fit passes, one micrometre over fails, grain locked and unlocked.
- No behaviour change beyond these.

### Checks (overall)
`npm run test`, `npm run lint`, `npm run build`.

### Manual checks (owner)
- View the Design drawer review at 320x480 and 1440x900 in light and dark.
- With a real project: split a part, Apply and Remove each child; save, reload, confirm the row and note.
- Edit a manual width, rename in Design, review, keep the width.
- Repeat a review after a save: no decisions, undo history survives.
- Keyboard and screen-reader pass on the new radio groups.

### Risks and open questions
- `docs/DESIGN.md` documents `--color-*` tokens but the CSS uses `--pp-*`; the UI spec uses `--pp-*`.
- `projection.ts` is dense one-line code; P1 tests are the safety net.
- Unverified: test names/filters in `DesignWorkspace.test.tsx`; whether any test uses "Keep manual values"; whether `normalizeProjectDocument` accepts an `undefined` retained field (checked in P3); rendering at 320x480.
- Resolved (approved default): the default for a manual-only difference is "Use design" (back-compatible); the rejected alternative is "Keep manual" so nothing is overwritten unless the user opts in (one change in `createApplyIntent` and the UI default).
- Resolved (approved default): the D5 no-op guard lives in the review component only.

### ADR candidates
None.

### Out of scope / do not touch
D2, D6, I2 (`design-workspace-edit-safety`); I1 (`design-review-matching-perf`); `core-adapter.ts` and any optimizer change; linear stock-fit rules; other `DesignWorkspace.tsx` behaviour; `src/routeTree.gen.ts`.

## Run log

### 1. Implementer started (2026-12-14)
Drift check vs c29dde7: no relevant code changes (only an unrelated NumberStepper commit); line refs match. Implementer: antigravity gemini-4-hydrogen high, dispatch ctx_5b2b1a5c5826 (Gemini weekly 92% at start). Reviewer: claude sonnet (read-only).

### 2. Implementer report (2026-12-14)
STATUS done; DELEGATION delegated (P1-P6 sequential subagents; P1-P4 inherit, P5-P6 flash). 14 files + `src/lib/planner/model.ts` (strip undefined grainLocked in normalizeProjectDocument; authorized by plan P3 step 5). Checks (worker-reported): npm run test 82 files/546 tests pass, lint pass, build pass, git diff --check pass. Deviations: P3 Option A (conflicts unchanged, manualFields widened to include part===row!==lastApplied; coordinator-approved); ripple label update in DesignWorkspace.test.tsx:632. Open: five owner manual checks pending.
cost: stage=implement harness=antigravity model=gemini-4-hydrogen/high time=~41m usage=Gemini weekly 92%->98%, five-hour 0%->27%

### 3. Review (2026-12-14)
Reviewer: claude sonnet/medium (orc-phase-verifier subagent). VERDICT: PASSED. Checks: vitest 82 files/546 tests, lint, build, git diff --check all pass. Two minor notes, not fixed (owner scope: no extra changes): (1) exported `deepEqual` in projection.ts replaces JSON-based `eq`, ignoring key order and treating undefined as absent (no regression found); (2) unresolved conflicts block Apply in the UI even for Remove/Keep/Detach dispositions, matching existing createApplyIntent behaviour. 320x480 visual and keyboard checks unverified. cost: stage=review harness=claude model=sonnet/medium time=~6m usage=n/a

### 4. Final summary (2026-12-14)
Built D1 split-child retention, D5 unchanged-link skip and empty-apply guard, D4 per-field manual differences with SegmentedControl UI, D3 trim-aware sheet fit, plus CHANGELOG/ARCHITECTURE/DESIGN updates (15 files incl. model.ts grainLocked normalization). Checks pass. Open: five owner manual checks (narrow viewport 320x480 light/dark, split Apply/Remove on a real project, manual width keep, repeat review undo history, keyboard/screen-reader).
Cost summary: implement antigravity gemini-4-hydrogen/high ~41m, Gemini weekly 92%->98%; review claude sonnet/medium ~6m, usage n/a. Size M.

<!-- run-log-end -->
