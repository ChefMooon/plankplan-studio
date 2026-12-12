---
name: design-review-matching-perf
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-12
plans:
  - docs/plans/design-review-matching-perf/design-review-matching-perf-orc-plan.md
---

# Brainstorm Scope: design-review-matching-perf

## Goal

Make projection review matching scale with source count, so repeat reviews of large projects stay fast. This is an improvement idea, not a reported defect.

Fit with the project: neutral to aligns with "Keep Design usable and maintainable". Source: `docs/plans/design-tool-review/astra-review.md`.

## In Scope

- **I1 · Make review matching scale with source count (M idea).** Index linked rows by instance and definition instead of traversing both products and repeatedly sorting source IDs (`src/lib/planner/design/projection.ts:44-57`). Benchmark repeat reviews before and after to quantify the benefit. Behaviour must not change.

## Out of Scope

- Group `design-review-data-safety`: D1, D3, D4, D5. This group runs after it because it reworks the same matching code.
- Group `design-workspace-edit-safety`: D2, D6, I2.
- No behaviour change beyond the listed work.

## Repository Context

Report: `docs/plans/design-tool-review/astra-review.md`, commit `c29dde7`, branch `dev`. Current commit is the same, so the anchor is `unchanged` (scout skipped). This is an idea, so nothing is marked `confirmed`. The report took no large-project measurements, so the benefit is unquantified.

**I1 evidence (verbatim).** Make review matching scale with source count. Index linked rows by instance and definition instead of traversing both products and repeatedly sorting source IDs (`src/lib/planner/design/projection.ts:44-57`). Benchmark repeat reviews before and after to quantify the benefit.

Note: `projection.ts` lines will move once `design-review-data-safety` lands. Re-anchor before planning.

## Acceptance Criteria

- Review output (entries, conflicts, decisions) is identical before and after for the existing fixtures, including the D1, D4 and D5 regression tests from group 1.
- A recorded before/after benchmark of a repeat review on a large synthetic project (for example 500+ linked rows) shows the matching cost no longer grows super-linearly with source count. If no measurable gain, report that and stop.

## Assumptions and Decisions

- Triage pick: user chose to plan the improvement ideas; grouping confirmed as proposed.
- Depends on `design-review-data-safety` being implemented first.
- Open decision (non-blocking): benchmark size and where the benchmark lives (test file versus script) is left to planning. Avoid adding flaky timing assertions to the test suite.

## Authorization and Handoff

Implement through the orc workflow; no push. `ready_for_planning: yes` (plan after group 1 is implemented).

## Ledger

- Settled: plan I1 as its own group; order 3 of 3.
- Open: none blocking.
