# Triage record: design tool review

Date: 2026-12-12 · Report: `docs/plans/design-tool-review/astra-review.md` · Report commit `c29dde7` · Current commit `c29dde7` (same, re-anchor skipped).

User picks: fix all findings and plan the improvement ideas. Grouping confirmed as proposed.

| ID | Title | Severity | Decision | Reason |
|---|---|---|---|---|
| D1 | Removing the new half of a split deletes the retained row | Critical | act, group 1 `design-review-data-safety` | Confirmed data loss. |
| D4 | Review can overwrite a manual width without showing values | High | act, group 1 | Confirmed; shares decision logic with D1 and D5. |
| D5 | Unchanged links require fresh decisions | Medium | act, group 1 | Confirmed; same files as D1. |
| D3 | Sheet review overstates usable stock | High | act, group 1 | Confirmed against `docs/ARCHITECTURE.md` §5; separable phase. |
| D2 | Exact transforms can resize a locked shared definition | High | act, group 2 `design-workspace-edit-safety` | Confirmed by code. |
| D6 | Undo can leave the old name in Entity Info | Medium | act, group 2 | Reported suspected; confirmed by verifier subagent (`DesignWorkspace.tsx:301`, `history.ts:11,16-19`). |
| I2 | Explain the scope of a dimension edit | S idea | act, group 2 | User asked to plan improvement ideas. |
| I1 | Make review matching scale with source count | M idea | act, group 3 `design-review-matching-perf` | User asked to plan improvement ideas; runs after group 1. |

Deferred: none. Rejected: none. Investigations: none.

Scopes (plan order):
1. `docs/plans/design-review-data-safety/design-review-data-safety-orc-brainstorm.md`
2. `docs/plans/design-workspace-edit-safety/design-workspace-edit-safety-orc-brainstorm.md`
3. `docs/plans/design-review-matching-perf/design-review-matching-perf-orc-brainstorm.md`
