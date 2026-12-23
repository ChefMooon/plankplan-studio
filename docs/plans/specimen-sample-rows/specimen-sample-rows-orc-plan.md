---
name: specimen-sample-rows
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: session/n/a
implementer: none
dispatch: none
created: 2026-12-23
phases: 1/1
size: M
files: unknown
plan_time: n/a
plan_usage: n/a
review: none
reviewer: n/a
review_rounds: 0
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---
# Plan: specimen-sample-rows

## Plan (approved)

## Summary
Fix specimen rows that measure something their sample does not show. Owner approval 2026-12-23: "Nunito and row split, no push yet".

## Phases
### P1. specimen-sample-rows
- steps:
  1. Read docs/plans/title-weight-investigation/report.md.
  2. In docs/design/specimen-content.json, split the Brand and navigation title row into a brand wordmark row and a navigation title row.
  3. Fix the other rows with the same kind of gap (eyebrow, actions, dense fields, cost total, panel title) where a row measures something its sample does not show.
  4. npm run build, da build, da verify (0.2.2), npm run design:check. Screenshots of the typography section before and after, light and dark.
- acceptance: every measured element in those rows is shown by a sample whose label matches its computed style; da verify passes; only the content file and generated page change. src/lib/planner/core-adapter.ts is the owner's uncommitted change: leave it.
- checks: da verify, npm run design:check, git diff --check
- parallel_safe: no
- effort hint: medium

## Out of scope
Uncommitted and untracked files that are not this work. No push, merge, deploy, tag or release.

## Run log
### 1. Delegated (2026-12-23)
Brief captured from the handoff by /orc-delegate; no planner. The owner approved the work, so no delegate card was shown.

### 2. Implemented P1 (2026-12-23, sonnet, medium)
- Status: done, uncommitted.
- Deviation from the brief (coordinator approved by mail): `docs/design/specimen.config.json` also changed, adding 10 measure targets: brand-b, preview-badge, nav-tab, number-stepper-input, field-label, field-help, field-error, stock-field-label, project-info-title, design-status-selection.
- Changes: "Brand & navigation title" split into "Brand wordmark" (PlankPlan 400, Studio 750) and "Navigation title". Actions row gained preview and tabs chips. Eyebrow row gained label, help and error chips. Dense row gained field label and selection chips. Cost row gained a number input sample and chip, stacked under the total. Panel row gained a dialog title sample and chip.
- Checks: `npm run build` pass (with the owner's `core-adapter.ts` change in the tree); `da build` pass, 33/33 measured; `da verify` 0.2.2 pass; `npm run design:check` pass; `git diff --check` pass. Vitest and lint not run (no source code changed). No new test (specimen content only).
- Screenshots: `docs/plans/specimen-sample-rows/screenshots/` (before and after, light and dark, typography section). The page's sticky header covers part of one row in all four (capture artifact).
- Layout differences: one more typography row; changed rows are taller because of the extra chip lines; the generated page differs only in typography rows.
- Files changed: `docs/design/specimen-content.json`, `docs/design/specimen.config.json`, `docs/design-specimen.generated.html`, this Run log.
- Deletions: only this run's `scratch/` folder.
- Open issues: chips marked "css probe" (field help, field error, stock field label, dialog title) are measured on an injected element, not in the running screen; the dialog title measures 400, so no dialog was opened to confirm it. "Estimated buy cost (USD)" (12px) and the sample table text still have no chip; they are not in the row's listed classes.

### 3. Review fix (2026-12-23)
- Fixed (Helium note 1): the cost row's class label is now `.units-row .number-stepper > input`, matching the measured 16px input. It no longer claims stock stepper inputs.
- Not fixed, as instructed (note 2): cost label and sample table text have no chips.
- Checks: `da build` 33/33 pass, `da verify` pass, `npm run design:check` pass, `git diff --check` pass. After screenshots retaken. Uncommitted; only `scratch/` deleted.
<!-- run-log-end -->
