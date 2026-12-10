---
name: plankplan-published-cutlist-core
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: session/n/a
implementer: codex gpt-6.1-terra
dispatch: ctx_9506127b9102
created: 2026-12-10
phases: 1/1
size: M
files: 8
plan_time: n/a
plan_usage: n/a
review: fixed
reviewer: antigravity/gemini-4-neon
review_rounds: 1
findings: 3
fixed: 3
dropped: 0
fix_cats: {docs: 1, test: 1, conv: 1}
fix_roots: {model: 2, skill: 1}
impl_time: 25m
impl_usage: +2% session
models: [codex/gpt-6.1-terra, codex/gpt-6-luna, antigravity/gemini-4-neon]
---
# Plan: plankplan-published-cutlist-core

## Plan (approved)
## Summary
Use the published `@chefmooon/cutlist-core` 0.1.0 from npm instead of the local `--no-save` tarball, confirm the app adapter handles 0.1.0 behaviour (especially partial plans and their warnings), and prove it from a clean install.

## Overview
| Phase | Files | Steps | parallel_safe | Effort | Size |
|---|---|---|---|---|---|
| P1 | ~8 | 6 | no | medium | M |

Overall size: M · 1 phase · ~8 files · risk medium

## Design decisions
- Dependency is `^0.1.0` from the npm registry (task requirement).
- Keep the `check:deps` guard while it still protects against `file:`/`link:`/local path references; adjust only if it rejects the registry dependency.
- Work stays on branch `dev`; `main` auto-deploys and is never touched.

## Phases
### P1. Switch to the published cutlist-core and verify the adapter against 0.1.0
- depends_on: none
- files: `package.json`, `package-lock.json`, `docs/HOW-TO-DEPLOY.md` (line 26 workaround text), `docs/ARCHITECTURE.md` (line 82 "locally installed with --no-save"), `CHANGELOG.md` only if user or contributor visible; as needed: `src/lib/planner/core-adapter.ts`, `core-adapter.test.ts`, `linear.ts`, `sheet.ts`, `combined.ts`, `src/components/cutlist/CutPlan.tsx` and their tests; `scripts/check-no-local-deps.mjs` only if needed.
- steps:
  1. Add `@chefmooon/cutlist-core` at `^0.1.0` to `dependencies` with a normal `npm install` from the registry; confirm the lockfile `resolved` points at the registry.
  2. Remove the local tarball install step and workaround text in `docs/HOW-TO-DEPLOY.md` and any other current doc or script that mentions it. Keep `check:deps`. Decision record `docs/decisions/0003-adopt-cutlist-core-library.md` is history: at most add a short note that the package is now published, do not rewrite it.
  3. Read `README.md` and `docs/CODES.md` in `node_modules/@chefmooon/cutlist-core` after the registry install (if `docs/CODES.md` is not in the published package, say so in the report and use the README, CHANGELOG and types).
  4. Check `core-adapter.ts` and its callers against these 0.1.0 behaviours: `optimizeBoards` returns partial plans when a part is oversize or stock runs out (oversize/capacity warnings, `verification.valid` false); sheets warn `capacity` only when a part that fits some stock is left unplaced; with empty sheet stock, sheets give `no-stock` plus `invalid-plan` and no `oversize`; guillotine cut trees stay valid at kerf-narrow edges.
  5. Make sure the app shows partial board results as partial, not complete (`isPartialPlan` in `CutPlan.tsx`, totals and shopping list, exports), and that warning messages still map. Add or update tests for these behaviours. Keep any UI change minimal and within the existing patterns in `docs/DESIGN.md`; ask before any new UI design choice.
  6. Clean-install proof: delete `node_modules`, run `npm ci`, then typecheck, lint, tests, build and `check:deps`.
- docs: `docs/HOW-TO-DEPLOY.md`, `docs/ARCHITECTURE.md`, `CHANGELOG.md` (only where the change is user or contributor visible)
- acceptance:
  - `package.json` lists `@chefmooon/cutlist-core: ^0.1.0` and the lockfile resolves it from the registry.
  - No current doc or script tells the reader to install a local tarball or says a fresh `npm ci` fails.
  - Partial board and sheet results are shown as partial with their warnings; behaviours in step 4 are covered or confirmed.
  - After deleting `node_modules`, `npm ci`, typecheck, lint, tests, build and `check:deps` all pass.
- checks: `npm ci`; `npx tsc -b`; `npm run lint`; `npm run test`; `npm run build`; `npm run check:deps`
- parallel_safe: no
- effort hint: medium

## Acceptance criteria
A fresh clone of `dev` installs, typechecks, lints, tests and builds with only `npm ci`, and the app reports partial cut plans correctly under cutlist-core 0.1.0.

## Checks
`npm ci`, `npx tsc -b`, `npm run lint`, `npm run test`, `npm run build`, `npm run check:deps`

## Risks
- The published 0.1.0 may differ from the local tarball the app was built against, so existing tests may need updates.
- Deleting `node_modules` on Windows can fail if a dev server holds files open.

## Assumptions to confirm
- Typecheck means `npx tsc -b` (there is no `typecheck` script).
- The final single local commit on `dev` is made at wrap-up only after asking; nothing is pushed.

## Out of scope
- The `main` branch, any push, merge or tag.
- Changes to the cutlist-core library itself.
- New features or UI redesign.

## Run log
### 1. Delegated (2026-12-10)
Brief captured from the session by /orc-delegate; no planner. Approved on the delegate card (by the coordinator, msg_fefe3a97d3f7: keep any CutPlan.tsx change minimal, in existing UI patterns, and list it in the report).
### 2. Implementer started (2026-12-10)
Requested codex gpt-6.1-terra medium (from the user instruction). Dispatch ctx_9506127b9102, task task_a0f514b4fd95, run run_e0f3cc356c23. Usage before start: codex session 18%, weekly 3%.
### 3. Implementer report (2026-12-10)
STATUS: done.
PHASES: P1 luna_phase_1, gpt-6-luna medium (runtime identity unverified by the worker), succeeded.
FILES CHANGED: package.json, package-lock.json (registry dependency); docs/ARCHITECTURE.md, docs/HOW-TO-DEPLOY.md (install guidance); docs/decisions/0003-adopt-cutlist-core-library.md (dated update note); tests: CutPlanSummary.test.tsx, exports.test.ts, linear.test.ts, sheet.test.ts.
CHECKS RUN (worker): npm install, npm ci, npx tsc -b, npm run lint, npm run test (maxWorkers 2; rerun 80 files / 502 tests), npm run build, npm run check:deps, git diff --check: all passed.
DEVIATIONS: sheet.test.ts oversize-only capacity assertion updated (0.1.0 no longer emits capacity for oversize-only parts). No CutPlan.tsx change was needed. Published package has no docs/CODES.md; README, CHANGELOG and types used.
OPEN ISSUES: no manual checks in the plan; nothing committed.
cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=19m usage=+2% session
### 4. Review started (2026-12-10)
antigravity gemini-4-neon high, dispatch ctx_4159071bb773. Usage before start: Gemini Models max 79%.
### 5. Review round 1 (2026-12-10)
Verdict: fixes-needed. Checks passed for the reviewer (clean npm ci not rerun, read-only).
- F1 major docs root=model CHANGELOG.md no entry for user-visible planning behaviour or registry install -> add an Unreleased entry
- F2 major test root=model src/lib/planner/sheet.test.ts:96 kerf-narrow test never produces a kerf-narrow remainder -> change dimensions and assert a zero-size offcut leaf
- F3 minor conv root=skill package.json, package-lock.json CRLF in working copy, repo wants LF -> normalize to LF
Dropped: none.
cost: stage=review harness=antigravity model=gemini-4-neon/high time=7m usage=+0% session
### 6. Fixes sent (2026-12-10)
Apply all (F1, F2, F3); owner chose all (relayed by the coordinator). Sent to the implementer as follow-up dispatch ctx_64a355fbb529. Usage before: codex session 21%.
### 7. Fix report (2026-12-10)
STATUS: done. F1 CHANGELOG Unreleased entry (no unverified behaviour claims), F2 grain-locked kerf-narrow fixture with zero-size offcut assertion, F3 package files back to LF. Subagent luna_fix_1 (gpt-6-luna medium, runtime unverified). Checks: focused sheet test 10 passed, tsc, lint, check:deps, git diff --check, full tests 80 files / 502 passed.
cost: stage=fixes harness=codex model=gpt-6.1-terra/medium time=6m usage=+1% session

### 8. Completed (2026-12-10)
Built: registry dependency @chefmooon/cutlist-core ^0.1.0, tarball workaround text removed, tests for 0.1.0 partial plans and warnings, CHANGELOG entry. No app source or CutPlan.tsx change was needed. 10 files changed. Checks passed: npm ci (implement round), tsc, lint, tests, build (implement and review rounds), check:deps. One review round, 3 findings, all fixed; no re-review. Open: published package has no docs/CODES.md; not committed yet.
Cost summary: plan n/a (session); implement codex terra medium 19m +2% session; review antigravity neon high 7m +0%; fixes codex terra medium 6m +1% session. Total 32m. Plan size M.
<!-- run-log-end -->
