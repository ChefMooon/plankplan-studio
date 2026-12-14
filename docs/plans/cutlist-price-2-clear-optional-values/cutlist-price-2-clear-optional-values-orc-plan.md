---
name: cutlist-price-2-clear-optional-values
type: orc-plan
status: APPROVED
source_brainstorm: docs/plans/cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-brainstorm.md
planner: gpt-6.3-astra/low
implementer: none
dispatch: none
created: 2026-12-14
phases: 0/2
size: M
files: 5
plan_time: 2m28s
plan_usage: '+6% session, +1% weekly (Codex, approximate across sessions through approval)'
review: none
reviewer: n/a
review_rounds: 0
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-2-clear-optional-values

## Plan (approved)

### Scope

Work Queue 18, group 5. [Brainstorm and ledger](cutlist-price-2-clear-optional-values-orc-brainstorm.md) · [Review F2/P2](../cutlist-price-review/cutlist-price-review-review-plan.md). Clearing a stock price, purchase limit or project tax rate must allow the next save and JSON backup. Keep explicit zero distinct from absence. Show export failures where the user can retry.

**Aligned and in strategy.** Reliable local saves protect project ownership and preserve user-entered prices under the price-entry bet. Keep manual editing independent of Design. No new defaults, eligibility changes, optimizer work, migration, remote storage or schema changes. Exclude F1 and F3–F7, including blank stepping, parsing policy, currency, basis, CSV, count and dimension changes. Leave print, modifiers, deployment and package internals alone.

**Prerequisite.** Implement [group 4, preserve drafts](../cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-plan.md) first. At dev b642ad9 it is APPROVED, 0/2, and its route suite is absent. Before P1 verify both phases landed, locate the resulting test harness and recheck save, conflict and export paths. If missing, report the dependency and defer implementation. Do not implement group 4 here.

### Overview

| ID | Goal | Files | Steps | parallel_safe | Effort hint | Size |
|---|---|---:|---:|---|---|---|
| P1 | Persist cleared fields and explicit zeros | 4 | 3 | no | medium | M |
| P2 | Report failed backups and support retry | 3 | 3 | no | medium | M |

Size M · 2 phases · 5 files · 0 parallel_safe · longest chain P1 → P2 · risk medium (save validation and recovery of unsaved work)

### Evidence and shared UI spec

R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx` from group 4, H = `CHANGELOG.md`. Both phases modify T and H sequentially. Current editor callbacks write own undefined properties. The route cleans parts only. IndexedDB save and exportProject both normalize through the model and canonical serialization rejects undefined. Keep these safeguards intact. Follow docs/ARCHITECTURE.md and docs/DESIGN.md shared controls.

Keep existing field groups, labels, IDs, help associations, keyboard behavior, visible focus and shared controls including NumberStepper. The separate price-control redesign belongs to F3. Use existing theme styles and normal flow without overlays, portals, sticky elements or new layers. For each phase inspect its specified states in a local browser at 320×480 and desktop in light and dark themes with long material and stock names. Verify wrapping, reachable help and actions, no horizontal clipping and no obscured focus. Record observed results separately from jsdom tests.

### P1 · Persist cleared fields and explicit zeros

depends_on: group 4 complete · parallel_safe: no · effort hint: medium · ui: yes
Modify `src/components/cutlist/MaterialsStockEditor.tsx`, `src/components/cutlist/PartsEditor.tsx`, T, H.
docs: H Unreleased, explain that clearing optional values no longer blocks later saves or backups.

1. Extend T with isolated real repository cases following `src/cutlist-drag.test.tsx`. Avoid group 4 mock save successes. Use distinct IDs for a fresh createProject v3 and a v1 fixture passed through importProject per model.test.ts. Populate valid stocks and tax before editing. Use user-event and scoped labels Stock price, Stock purchase limit and Tax rate. Reproduce each failure independently, then exercise combined clears followed by a stock name edit.
2. In MaterialsStockEditor route typed empty strings and null step results through the same per-field omission logic. Clone the current stock inside updateStock and delete only price or quantityLimit. In PartsEditor clone the project and delete taxRate on the same signals. Preserve existing nonempty rounding, clamping, flooring and step conversions. Test explicitly for empty or null so zero is retained. Never mutate previous snapshots or strip undefined globally.
3. Capture save arguments before serialization and assert own-key absence. Wait for successful persisted revisions with the unrelated edit, read via projectRepository.get, remount and verify blank fields. Export the edited snapshot, import the actual JSON and reopen the restored document independently. For both versions verify unrelated fields and adjacent stock with price { cents: 0 } and limit 0 survive. Include a separate tax 0 case and a populated control. Exercise null via the shared callback path where reachable, otherwise use a narrow test-only stepper wrapper to pass null, keeping real controls for interaction tests.

**Acceptance.** Both round trips preserve absence and zero without validation errors. In browser check cleared and adjacent zero fields after reload and keyboard traversal. Preserve existing price step expectations. Run each command separately in order, including migration, durability and workflow ripple tests.

~~~sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/lib/planner/model.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/repository.test.ts
npx vitest run --maxWorkers=2 src/planner-workflow.test.tsx
~~~

### P2 · Report failed backups and support retry

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: yes
Modify R, T, H.
docs: H Unreleased, describe inline JSON backup failure feedback.

1. In downloadBackup serialize the displayed working copy inside a narrow try/catch before constructing a Blob. On throw set a project-scoped backup error and return immediately. Keep the existing successful filename, download and URL cleanup. Clear the error after success and on project replacement or switch. Preserve save status, generation, dirty state, conflict explanation and discard controls.
2. Render “Backup failed. Check unsaved fields.” once as an inline role=alert adjacent to Export JSON in the export action group. Give it a stable ID referenced by the button via aria-describedby while present. Keep focus on the button and allow retry with Enter or Space. Use wrapping text and existing error styles. No raw exception details.
3. In T make exportProject throw once with a scoped spy, then restore real serialization. Assert no Blob, object URL or download click on failure, one alert even on repeated failure, and one valid download on successful retry with the alert cleared. Check the JSON contains current edits, including P1 omissions. Exercise a group 4 conflict with unsaved edits and verify both messages independently by text, retained draft and unchanged reload protection. Check project switching clears stale feedback. Restore all spies and globals.

**Acceptance.** Inspect failure alongside the conflict warning and successful retry in the browser using a temporary debugger exception at export for failure injection. Verify focus, wrapping and access to both retry and reload. Run sequentially for route and workflow ripple coverage.

~~~sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/planner-workflow.test.tsx
~~~

### Overall acceptance and checks

Run `npm run test -- --maxWorkers=2`, `npm run lint`, `npm run build` and `npm run capture:readme-screenshots` sequentially after implementation. Inspect screenshot diffs and report any unexpected changes outside the five owned files. Check git diff and status for scope. Keep future authorized commits local to dev. No push, merge or release.

### Risks and open questions

- JSON.stringify can hide undefined before assertions. Check own keys on live snapshots as well as durable documents. A mocked save alone cannot establish persistence.
- Group 4 may change alert locations and selectors. Preserve its assertions by scoping them to the relevant message. No tests are retired.
- No unresolved owner decisions, ADR candidates or owner-only checks identified. Explicit zero persistence makes no claim about real-core parity.

## Run log

### 1. Planned (2026-12-14)
- Planner: gpt-6.3-astra/low (Codex worker). Scouts: none.
- plan_time: 2m28s (draft and linkage)
- plan_usage: +6% session, +1% weekly (Codex, approximate across sessions through approval)

<!-- run-log-end -->
