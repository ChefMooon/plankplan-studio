---
name: cutlist-price-7-stock-dimensions
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/cutlist-price-7-stock-dimensions/cutlist-price-7-stock-dimensions-orc-brainstorm.md
planner: gpt-6.1-terra/medium
implementer: codex gpt-6.1-terra medium
dispatch: ctx_788d48e4e39a
created: 2026-12-15
phases: 3/3
size: XL
files: 16
plan_time: n/a
plan_usage: +0% session (approximate)
review: clean
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 3
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-7-stock-dimensions

## Plan (approved)

### Summary

Reject newly imported supplied nonpositive stock dimensions, guard planning against existing invalid values, and make board-foot eligibility clear while preserving repair and JSON backup. Aligned and in strategy. The plan follows `VISION.md`'s trustworthy plans and user ownership and supports `STRATEGY.md`'s unambiguous pricing bet.

### Overview

| Phase | Goal | Files | Steps | parallel_safe | Effort | Size |
| --- | --- | ---: | ---: | --- | --- | --- |
| P1 | Import boundary and compatible migration | 6 | 3 | no | medium | L |
| P2 | Accessible disabled select option | 3 | 2 | no | medium | M |
| P3 | Planning guard and inline repair guidance | 7 | 3 | no | heavy | L |

Size XL · 3 phases · 16 files · 0 parallel_safe · longest chain P1 → P2 → P3 · risk high (persistence compatibility and shared control keyboard interactions)

### Prerequisite preflight

Before implementation, verify group 9 / Item 22 ([count-entry plan](../cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-plan.md)) is implemented, not merely drafted or approved, and its checks pass. Verify the inherited [group 7 basis-change](../cutlist-price-4-currency-basis/cutlist-price-4-currency-basis-orc-plan.md) confirmation clears an existing rate, [group 8 CSV guard](../cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-plan.md) blocks partial/unverified output, and F2/F3 optional-value and direct price entry behavior are present; do not restore populated price stepping. Reconcile this plan against their actual merged code and tests. Stop and report a missing prerequisite or incompatible behavior rather than overwriting it. No schema or adapter changes are authorized without owner escalation.

### Design decisions

- `stockDimensionIssues` reports each supplied `widthUm` or `thicknessUm` that is <= 0, with indexed paths and stable material/stock identity. Missing optional linear piece dimensions are not issues. Existing model validation continues to enforce required sheet width and board-foot fields and positive length.
- Import uses bounded input and checks supplied numeric nonpositive fields before normalization as well as after it. This is necessary because current normalization rejects zero board-foot dimensions using a generic stock path before a post-normalization check can report the field. Check only structurally safe arrays/records; let normal validation handle all other malformed values. Never coerce, truncate, or mutate the input. Errors identify the exact path; failed imports never alter existing state.
- Keep `normalizeProjectDocument`, IndexedDB read/save and `exportProject` compatible. `migrateLegacyProjects` currently calls `importProject`: switch that internal migration to `normalizeProjectDocument(readBoundedProjectInput(JSON.stringify(candidate)))` so legacy records remain editable while retaining byte limits and the existing whole-library recovery capture. For `restoreRecovery`, use bounded compatible normalization for `legacy-library` and `legacy-project` local recovery records so previously readable projects can be restored for repair; retain strict import for `import` and `unsupported-document` records. Preserve original recovery bytes and existing remaining-entry bookkeeping. Do not rewrite stored values or source bytes.
- Route guard checks all project stocks before `optimizePlanningScope`, matching its shared project materials, including unused stocks. If any issue exists, no optimizer call, plan, CSV, or print result may display stale data; JSON backup and correction remain available. Recompute immediately when project/selection changes. Preserve all inherited output guards.
- Disable only the board-foot option for linear stock lacking positive actual width or thickness; existing selected board-foot values remain readable and user can change to piece. Keep group 7's confirmation and rate-clearing flow on an allowed change. A disabled target cannot trigger confirmation or mutate a rate.

#### UI spec

- **Source:** `docs/DESIGN.md` (“clarity of measurements, labels, warnings, and numeric results ahead of decoration”; “visible focus, keyboard operation, disabled and pressed states”); responsive web, React/Tailwind and `src/index.css` semantic light/dark tokens.
- **Tokens and theme:** reuse existing text, border, danger, focus, surface and spacing styles in both themes; no new palette. Existing Inter and tabular numeric conventions apply.
- **Components:** extend `src/components/ui/select.tsx` for per-option disabled state and `aria-describedby`, preserving all existing consumers; reuse the Select, NumberStepper dimension fields, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Existing Select's inline chevron and project Phosphor icons remain; no new icons, tooltips or dependencies. Labels and error guidance are visible text.
- **Layout and sizes:** inline guidance inside the existing stock field group and a visible planning error in the existing output area; no new overlay, portal, sticky element or layer (existing Select portal remains). At 320×480 and desktop, long names wrap without page overflow, hidden focus, or clipped actions. Reserve guidance space where practical; changes to numbers and errors must not shift unrelated control positions unnecessarily.
- **States:** normal, hover, focus, selected and disabled follow existing styles. The unavailable option remains visible with `aria-disabled`; disabled options cannot be selected by pointer or keyboard. An invalid persisted value is shown unchanged until corrected; errors use text and `role=alert`, with names and dimensions. Clearing or correcting the value immediately removes the relevant error. No false success or discarded input.
- **Interaction:** existing keyboard and focus path remains: Tab to Select, arrows/Home/End skip disabled choices, Enter/Space select enabled choices, Escape closes; focus returns to trigger. Describe the missing width and/or thickness via a stable help ID attached to the trigger; never rely on hover or color. Correcting dimensions enables the option. Preserve current dialog/confirmation behavior for permitted basis changes.
- **Motion:** no new entrance or motion for this working tool; preserve existing reduced-motion behavior.
- **Accessibility:** semantic labels, unique stable IDs and field descriptions, visible keyboard focus, status communicated in text, practical WCAG 2.2 AA contrast targets (4.5:1 text, 3:1 controls/focus), zoom and reflow. Show actionable help such as “Enter a positive board width and thickness to use per board foot.” Identify only the missing/invalid dimensions.
- **Avoid:** side accent borders, gradient text/neon gradients, glassmorphism, nested cards, emoji icons and decorative glows/blobs or heavy rounding; no exceptions.

### P1 · Import boundary and migration

depends_on: prerequisite preflight · parallel_safe: no · effort hint: medium
Own modify: `src/lib/planner/model.ts`, `src/lib/planner/model.test.ts`, `src/lib/planner/recovery.ts`, `src/lib/planner/recovery.test.ts`, `src/lib/planner/repository.indexeddb.ts`, `src/lib/planner/repository.test.ts`. Ripple checks: `src/lib/planner/core-adapter.test.ts`, `src/lib/planner/storage.test.ts`, `src/lib/planner/repository.test.ts`.

1. Implement the dimension issue helper and import boundary above. Preserve field indexes across v1/v2 normalization. Collect all supplied invalid fields without conflating omitted values and zero; expose deterministic indexed paths. Imported valid IDs and dimensions survive normalization.
2. Preserve bounded compatible legacy migration as specified. Preserve recovery restoration behavior by source kind as specified, and untouched source bytes including mixed valid and invalid recovery records; existing IndexedDB normalization, save, backup and explicit repair remain usable.
3. Add table-driven v1/v2/v3 import tests for −1, 0 and positive values for each field, board-foot and sheet cases, missing optional piece fields, multiple paths and mixed valid/invalid stocks. Include a negative control showing the guard would fail if a bad value were accepted. Exercise a readable invalid migrated record and exact original recovery bytes; verify repaired backup can be reimported and unrepaired backup rejected. Cover compatible local recovery restore, strict new-import recovery restore, mixed records and pre-existing valid storage/import behavior in named ripple tests.

Acceptance: every supplied nonpositive dimension is rejected with its field path, including zero board-foot input; missing optional piece fields pass; storage and backup preserve old invalid dimensions until explicit repair.
Checks sequentially: `npx vitest run --maxWorkers=2 src/lib/planner/model.test.ts`, then `npx vitest run --maxWorkers=2 src/lib/planner/recovery.test.ts`, then `npx vitest run --maxWorkers=2 src/lib/planner/storage.test.ts`, then `npx vitest run --maxWorkers=2 src/lib/planner/repository.test.ts`, then `npx vitest run --maxWorkers=2 src/lib/planner/core-adapter.test.ts`.
docs: none.

### P2 · Shared Select option availability

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: yes
Own modify: `src/components/ui/select.tsx`, `src/index.css` (scoped disabled-option styling); create `src/components/ui/select.test.tsx`. Ripple: all Select consumers; specifically `src/test/cutlist-route.test.tsx` `src/components/ProjectInfoDialog.test.tsx`, `src/components/cutlist/CutlistManager.test.tsx`, `src/components/cutlist/PlanningScopeControls.test.tsx`, `src/components/design/DesignProjectionReview.test.tsx`, `src/components/design/DesignWorkspace.test.tsx`, `src/planner-workflow.test.tsx`; search remaining consumers before edits.

1. Add optional per-option `disabled` and trigger `aria-describedby` without changing default behavior. Keep disabled options visible; prevent pointer, Enter and Space activation, skip them with arrows/Home/End, correctly initialize active option and handle no enabled option without looping. Preserve current selected value, dismiss/focus behavior and existing consumers.
2. Test pointer and keyboard navigation, initial disabled selection, all-disabled options, descriptions, Escape/focus and ordinary enabled behavior; include a negative control showing attempts to choose a disabled option do not call `onValueChange`.

Acceptance: accessible disabled option semantics, visible focus, no layout changes or Avoid patterns. Check shared Select in affected screen at 320×480 and desktop, both themes and pointer/keyboard; inspect focus and disabled states, recording unrun checks.
Checks sequentially: `npx vitest run --maxWorkers=2 src/components/ui/select.test.tsx`, then `npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx`, followed sequentially by the named ripple suites above.
docs: none.

### P3 · Planning guard and repair UI

depends_on: P1, P2 and preflight · parallel_safe: no · effort hint: heavy (route interactions and inherited guards) · ui: yes
Own modify: `src/routes/projects.$projectId.cutlist.tsx`, `src/components/cutlist/MaterialsStockEditor.tsx`, `src/test/cutlist-route.test.tsx`, `src/routes/index.tsx`, create `src/test/dashboard-import.test.tsx`, `CHANGELOG.md`, `docs/plankplan-studio-data-persistence-contract.md`. Ripple: `src/lib/planner/core-adapter.test.ts`, `src/lib/planner/recovery.test.ts`; search touched selectors and basis/CSV tests at implementation.

1. Surface indexed dimension paths in both dashboard import and cutlist replacement errors, keeping generic safe messages for other failures and preserving the original file and saved project. Add a dashboard import test for rejection, negative control and valid import. Guard before the optimizer runs, derived from current project. Render all issues with material name, stock name and field plus a correction instruction; dimension errors take priority over generic optimizer/CSV alerts while invalid, and inherited CSV alerts resume when repaired; avoid stale prior results or apparently valid print/CSV output on invalidation. Keep JSON export usable and all inherited group 8 output guards in force. Do not mutate stock or save merely from detecting a problem.
2. Pass disabled board-foot option and visible, described help for missing/nonpositive width and/or thickness. Actual saved dimensions, not displayed fallback or uncommitted draft, determine eligibility. Preserve piece selection and the confirmed basis change/rate clearing from group 7, and all count-entry and direct-price behavior from group 9 and F3.
3. Add route integration tests: valid plan → invalid stored width blocks optimizer and stale CSV/print results → correction restores planning; multiple named fields and stocks including an unused material; failed replacement leaves original project unchanged; invalid existing project remains saveable, reloadable and JSON-exportable; missing, zero and negative dimensions disable board-foot, pointer/keyboard cannot select it or clear rate, correction enables it and permitted confirmed change clears rate. Include cancellation, mixed old/new stocks, and inherited incomplete/unverified CSV behavior. Use a spy or equivalent negative control proving optimizer is not invoked while invalid.

Acceptance: no invalid stock dimension reaches optimization, errors name the correct stock and field, repair restores output, and no old result is presented as current. Focus, descriptions, keyboard behavior, light/dark contrast and reflow meet the UI spec; no Avoid patterns. Run the named test and inspect error, disabled and repaired states in a local browser at 320×480 and desktop in both themes with long names, pointer and keyboard; capture screenshots of each affected state and regenerate the README theme pair using the repository command. Record what was actually observed and any missing checks.
Checks sequentially: `npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx`, then `npx vitest run --maxWorkers=2 src/test/dashboard-import.test.tsx`, then `npx vitest run --maxWorkers=2 src/lib/planner/recovery.test.ts`, then `npx vitest run --maxWorkers=2 src/lib/planner/core-adapter.test.ts`.
docs: `CHANGELOG.md` Unreleased: dimension validation and repair; `docs/plankplan-studio-data-persistence-contract.md` Validation and draft readiness: distinguish import strictness from compatible existing reads, save, backup and legacy migration. The existing Design guide remains authoritative and unchanged.

### Acceptance criteria overall

New v1–v3 imports reject supplied nonpositive dimensions with indexed paths. Existing readable records remain editable, savable and exportable without silent change. Planning never consumes these values, and repair restores output. Missing optional piece dimensions are allowed; unusable board-foot selection explains required measurements. Prior count, price, basis confirmation and output safety behavior remains intact.

### Checks overall

Run phase commands sequentially, then once each `npm run test`, `npm run lint`, `npm run build`, and `npm run capture:readme-screenshots` after UI changes. Passing means all tests and checks pass, generated screenshots have been inspected in both themes, and actual browser interactions and any failures are recorded. No product suite or browser checks were run while drafting this plan.

### Manual checks (owner)

None required beyond the worker-executable browser checks above.

### Risks and open questions

The current model rejects some zero board-foot values before normalization completes; pre-normalization field reporting is essential. Migration and recovery share `importProject` today but serve different compatibility purposes; tests must establish both paths and source-byte preservation. `docs/ARCHITECTURE.md` already notes that the persistence contract is partly stale; limit the contract update to this change. Phase 2 touches a shared primitive, so check all consumers and preserve existing behavior. Prior group implementations are not yet verified as implemented; preflight is mandatory.

### ADR candidates

None: this narrowly implements an existing documented compatibility and validation decision.

### Out of scope / do not touch

Other review findings, package internals, adapter, schema, Design implementation, print changes beyond suppressing stale results, modifiers, deployment, remote storage, strategy expansion, worktrees and pushes. Do not implement before prerequisites and plan authorization.

## Run log
### 1. Planned (2026-12-15)

- Native planner requested: gpt-6.1-terra / medium. Spawn accepted. Runtime model and effort metadata unavailable.
- Coordinator configured: gpt-6.2-sol / low. Plan approved under the owner's delegated planning authority.
- Plan time: n/a. Account usage change: +0% session at displayed precision (approximate).

### 2. Implementer started (2026-12-16)

- Preflight rechecked against code: plans 1-6 COMPLETED and committed, no conflict. Owner approval via Gina 2026-12-16.
- Implementer: codex gpt-6.1-terra medium (heavy P3 on terra low), dispatch ctx_788d48e4e39a. Phase-by-phase: P1 first; P2 and P3 sent as follow-ups after each commit. Reviewer: antigravity gemini-4-hydrogen.
- Pre-start usage: codex session 13%, weekly 84%.

### 3. Phases implemented, reviewed, committed (2026-12-17)

- P1 b061165 (codex terra medium, Luna subagent): full suite 85 files/670 tests; review clean, one optional test-strength note (mixed-stock thicknessUm 0 case in model.test.ts) left as open check.
- P2 31372ed (Luna subagent): 86 files/677 tests; review clean; browser/visual checks unrun (no browser host).
- P3 0035ee4 (terra low subagent): 87 files/688 tests, lint/typecheck/build pass; review clean (hydrogen); browser checks and README capture unrun (no browser host); no docs/images churn.
- Reviews: antigravity gemini-4-hydrogen medium, dispatches ctx_4ffc333285ac, ctx_b2b43dc330a2, ctx_d8ea5c17570f. No fix rounds. Runtime models for Luna subagents unverified.
- Usage: codex weekly 84% to 87%, session 13% to 33%.

<!-- run-log-end -->