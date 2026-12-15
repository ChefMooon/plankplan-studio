---
name: design-review-matching-perf
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/design-review-matching-perf/design-review-matching-perf-orc-brainstorm.md
planner: sonnet/medium
implementer: codex gpt-6.1-terra (medium)
dispatch: ctx_1d933e43b313
created: 2026-12-12
phases: 3/3
size: M
files: 5
plan_time: pending
plan_usage: pending
review: fixed
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 1
findings: 1
fixed: 1
dropped: 0
fix_cats: {test: 1}
fix_roots: {weak-test: 1}
depends_on: design-review-data-safety (group 1) must be implemented first
---

# Plan: design-review-matching-perf

## Plan (approved)

**Dependency (hard): group 1, `design-review-data-safety` (D1, D3, D4, D5), must be implemented before this plan starts.** Both change `src/lib/planner/design/projection.ts`; line numbers and split/removal logic in `createProjectionPreview` move once group 1 lands. Everything below is described by matching semantics, not line numbers. Code read at `c29dde7` is reference only.

**Summary.** Rework matching in `createProjectionPreview` to use indexes by definition/instance so cost scales with source count, not rows x tracked links. Behaviour stays identical, proven by a reference-oracle differential test; a standalone script records before/after numbers. If there is no measurable gain, revert the refactor and report.

**Alignment:** aligned, not in current strategy. Neutral-to-aligned with "Keep Design usable and maintainable"; no behaviour change.

### Overview

| Phase | Goal | Files | Steps | parallel_safe | Effort | Size |
|---|---|---|---|---|---|---|
| P1 | Re-anchor on group 1; add oracle and characterization/differential tests | 2 (`projection.reference.ts` new, `domain.test.ts`) | 5 | no | medium | S |
| P2 | Index-based matching refactor, behaviour-identical | 1 (`projection.ts`) | 5 | no | medium | S |
| P3 | Benchmark script, before/after numbers, keep-or-stop verdict | 2 (`scripts/bench-projection-review.mjs`, `package.json`) | 4 | no | low | S |

Size M · 3 phases · 5 files · 0 parallel_safe · longest chain P1 → P2 → P3 · risk medium (order-dependent matching semantics, `reused` mutation, pending-deletion handling; mitigated by the oracle test)

Reference hot spots at `c29dde7`: `linkedRows` (`rows.flatMap` per tracked link), `rowLinks` (`tracked.filter` per row), `tracked.find` for exact match and by `partId`, `tracked.filter` for deleted ids, and `srcKey` re-sorting `instanceIds` on every comparison.

### Design decisions

- **Frozen oracle in test support.** P1 copies the post-group-1 `createProjectionPreview` verbatim into `src/lib/planner/design/projection.reference.ts` (imported only by tests and the bench script, never the app). The differential test compares the full preview (`rows`, `changes` incl. order and `relatedPartIds` order, `reservedIds`) and the `reserveId` call sequence by deep equality. P2 never edits the oracle.
- **Seeded randomized cases.** Seeded PRNG (no `Math.random`), a few hundred small projects: shared definitions, multi-instance rows, links `active` / `pending-part-deletion` / `current` unset, splits, merges, other-cutlist links, unlinked rows.
- **Index design (semantics).** Compute each link's canonical `srcKey` once (sorted instance ids once). Exact match: map `srcKey` → non-pending links in `cmp` id order; a row takes the first not in `reused`. Pending-deletion: second map `srcKey` → pending ids, id order. Candidates: map `definitionId` → `instanceId` → row indices; a link walks its own instance ids, de-duplicates, sorts indices ascending (same set and order as the `flatMap`). `linkedRows` built from the link side (includes pending); `rowLinks` is its inversion excluding pending, in id order. Split = candidate linked to >1 row; merge = >1 candidate; `related` and primary (lowest id, single-pass minimum) as today; cache sorted sibling keys per link; `trackedById` map replaces `tracked.find`. Final removal loop and `mergedAway` unchanged.
- **Ordering.** `tracked` stays sorted by id with `cmp`; every derived list is built by iterating it in that order, so output never depends on `Map` insertion order.
- **Benchmark is a script, not a test.** `scripts/bench-projection-review.mjs` plus npm script `bench:projection` (not part of test/lint/build); no timing assertions in Vitest. Runner: prefer `vite-node` (ships with Vitest), no new dependency; P3 picks what works. Reference vs new run side by side in one process. Sizes 100, 500, 1000, 2000 linked rows; warm-up then median of N; print ratio and growth between sizes.
- **Stop rule.** If at 500+ rows the gain is not measurable (under about 1.3x and no improvement in growth), revert P2, record the result, stop. P1 tests may still land.

### Phases

#### P1 — Re-anchor, baseline and oracle
- depends_on: group 1 implemented
- Owned files: `src/lib/planner/design/projection.reference.ts` (new), `src/lib/planner/design/domain.test.ts`
- Steps:
  1. Verify group 1 landed (`git log`, its D1/D4/D5 regression tests exist). If not, stop and report.
  2. Re-read all of `createProjectionPreview` and group 1's helpers; record the post-group-1 semantics in a header comment of the reference file.
  3. Copy the implementation verbatim as `referenceCreateProjectionPreview` (import `projectEligibleRows` from the real module).
  4. Add the differential test (seeded generator, deep equality incl. `reserveId` call order) and named cases: exact match, split, merge, pending-part-deletion with same source, link with `current` unset, other-cutlist link ignored, duplicate definition across rows, unsorted `instanceIds`.
  5. Confirm existing suite passes and real and oracle agree (identical code at this point).
- Acceptance: oracle equals real on all generated cases; group 1 regression tests and existing projection tests pass; deterministic, no timing assertions.
- Checks: `npx vitest run src/lib/planner/design/domain.test.ts`
- parallel_safe: no · effort: medium (generator must cover pending/split/merge shapes) · docs: none

#### P2 — Indexed matching
- depends_on: P1
- Owned files: `src/lib/planner/design/projection.ts`
- Steps: (1) precompute per-link `srcKey` and `trackedById`; (2) build the definition→instance→rows index and derive `linkedRows`/`rowLinks`, preserving order and the pending inclusion/exclusion; (3) replace exact-match and pending-deletion lookups with the `srcKey` maps, keeping `reused` semantics; (4) single-pass minimum for primary, cached sibling keys; (5) leave `createApplyIntent`, `projectEligibleRows`, exported types and the `createProjectionPreview` signature untouched.
- Acceptance: P1 differential and characterization tests pass unchanged; no new exports; lint and types clean.
- Ripple tests: `domain.test.ts`, `src/components/design/DesignProjectionReview.test.tsx` (if present), `DesignWorkspace.test.tsx`, `src/lib/planner/cutlists.test.ts`.
- Checks: `npx vitest run src/lib/planner/design/domain.test.ts` plus the ripple tests above that exist; `npx tsc -b`
- parallel_safe: no · effort: medium · docs: none

#### P3 — Benchmark and verdict
- depends_on: P2
- Owned files: `scripts/bench-projection-review.mjs`, `package.json` (script entry only)
- Steps: (1) write the script (synthetic project with N linked rows, some multi-instance, split and merged; reference vs new; warm-up plus median); (2) add `bench:projection`; (3) run at 100/500/1000/2000 rows and record the table in the Run log; (4) apply the stop rule.
- Acceptance: numbers recorded; growth shown sub-quadratic for new code, or a stated "no measurable gain" with P2 reverted; decision in the Run log.
- Checks: run the script once; `npm run lint`
- parallel_safe: no · effort: low · docs: CHANGELOG none (no user-visible change); `docs/ARCHITECTURE.md` only if it describes the matching algorithm (grep first; it currently only mentions projection generally).

### Acceptance criteria (overall)
- Review output (entries, conflicts, decisions, `reservedIds`, ordering) identical to post-group-1 behaviour, proven by the oracle test and group 1's D1/D4/D5 tests.
- Recorded before/after benchmark on 500+ linked rows showing sub-quadratic growth, or a stated no-gain result with the refactor not kept.
- No timing assertions in Vitest; signature and app imports unchanged.

### Checks (overall)
`npm run test`, `npm run lint`, `npm run build`.

### Manual checks (owner)
None required. Optional: open a large design in Design and open the projection review once to confirm it feels no slower.

### Risks and open questions
- Group 1 not landed: plan cannot start; P1 step 1 is the gate.
- Order-sensitive semantics (`reused` mutated while visiting rows): index lists must stay id-sorted; oracle mitigates.
- Oracle drift if group 1 is amended after P1.
- Benchmark runner for TS import (vite-node preferred) is decided in P3; not blocking.
- Possible no-gain outcome at real project sizes; hence the stop rule.
- Confirm `projection.reference.ts` is not bundled and lint accepts it; otherwise move under a test-only path.

### ADR candidates
None.

### Out of scope / do not touch
Group `design-review-data-safety` (D1, D3, D4, D5), group `design-workspace-edit-safety` (D2, D6, I2), `createApplyIntent`, `projectEligibleRows`, any behaviour change, `DesignProjectionReview.tsx`, CHANGELOG entries, pushing.

## Run log

### 1. Implementer started (2026-12-15)
Harness codex, gpt-6.1-terra medium, dispatch ctx_1d933e43b313; reviewer antigravity gemini-4-hydrogen. Pre-start usage: codex session 18%, weekly 19%. Phase-gated: worker asks after each phase; coordinator commits per phase.

### 2. Phases, review, fix (2026-12-15)
P1 6ca6b2d, P2 bad1529, P3 250fe7a; review fix 1dfd96f. Bench medians reference/indexed ms: 100 rows 3.15/1.46 (2.15x), 500 25.11/5.14 (4.88x), 1000 94.79/8.14 (11.64x), 2000 447.78/18.53 (24.17x); worker run was 1.80x/5.98x/10.02x/29.92x. Stop rule not triggered; P2 kept. Review (antigravity gemini-4-hydrogen high): fixes-needed, F1 seeded generator weak (fixed, not re-reviewed). Checks: npm run test 554 passed, lint pass, build pass. Codex usage 18% to 22% session.

<!-- run-log-end -->
