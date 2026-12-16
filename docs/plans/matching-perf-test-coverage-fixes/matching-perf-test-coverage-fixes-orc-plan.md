---
name: matching-perf-test-coverage-fixes
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: session/n/a
implementer: codex gpt-6.1-terra medium
dispatch: ctx_53ba8ae3e395
created: 2026-12-15
phases: 1/1
size: S
files: 2
plan_time: n/a
plan_usage: n/a
review: fixed
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 2
findings: 4
fixed: 4
dropped: 0
fix_cats: {}
fix_roots: {}
---
# Plan: matching-perf-test-coverage-fixes

## Plan (approved)
## Summary
Test-only follow-up to 6ca6b2d, bad1529, 250fe7a, 1dfd96f (indexed projection-review matching). An independent read-only review (Codex Astra; it ran nothing) found no High issue, no indexed-matcher divergence from the oracle and no circular expected preview; the optimization stays. Two findings remain, both UNVERIFIED: re-verify each first, then fix or disprove with evidence.

## Overview
| Phase | Files | Steps | parallel_safe | Effort | Size |
|---|---|---|---|---|---|
| P1 | 2 | 5 | no | medium | S |

Overall size: S · 1 phase · 2 files · risk low

## Design decisions
- Owner approved on 2026-12-15 (via Gina, owner-delegated). Scope is test and benchmark-script files only; no production source change. If a fix needs production changes, stop and report.

## Phases
### P1. Re-verify and fix the two findings
- depends_on: none
- files: src/lib/planner/design/domain.test.ts, scripts/bench-projection-review.mjs
- steps:
  1. Finding 1 (Medium, domain.test.ts ~87-102): the seeded coverage repeats the fixed split, merge and unset fixtures (buildSplit, buildMerge, current-unset) 80 times. Verify that. If confirmed, generate split, merge and unset-current shapes inside randomized projects (random extra boards/links) with shuffled tied links, run them through the existing oracle comparison (`compare`), and count the oracle outcomes (split, merge, update-from-unset kinds) there, asserting each occurs.
  2. Finding 2 (Low, bench-projection-review.mjs ~151-165): checksums are summed across runs without checking parity. Verify that. If confirmed, once per size, outside the timed section, compare the full previews (deep equality of rows and changes, plus row counts) of the reference and indexed implementations and fail loudly on mismatch; keep timing logic unchanged.
  3. If a finding is disproved, change nothing for it and record the evidence.
  4. Run checks separately, one at a time.
  5. Run `npm run bench:projection` once and record medians for 100/500/1000/2000 rows; the 1.3x gate must hold (500 rows was about 4.9x earlier).
- acceptance: each finding is confirmed-and-fixed or disproved with evidence; randomized split/merge/unset shapes counted by oracle outcome; bench verifies full-preview parity once per size outside timing; tests, lint, build pass; bench gain holds.
- checks: npm run test; npm run lint; npm run build (separately; one test or build command at a time machine-wide, at most two test workers, NODE_OPTIONS=--max-old-space-size=4096 if needed); npm run bench:projection
- parallel_safe: no
- effort hint: medium

## Acceptance criteria
As P1 acceptance. Only the two listed files change.

## Checks
npm run test, npm run lint, npm run build, npm run bench:projection (each separately).

## Risks
Randomized shapes could be flaky: keep the seeded PRNG deterministic.

## Assumptions to confirm
none

## Out of scope
Any production source under src/ other than test files; pushing, merging, tagging, releasing.

## Run log
### 1. Delegated (2026-12-15)
Brief captured from the session by /orc-delegate; no planner. Approved by owner delegation (task text), no card.
### 2. Implementer started (2026-12-15)
Codex gpt-6.1-terra medium (Luna subagents), dispatch ctx_53ba8ae3e395. Pre-start usage: codex session 26%, weekly 32%. Reviewer: antigravity gemini-4-hydrogen (given).
### 3. Implementer report (2026-12-15)
STATUS done. Both findings confirmed and fixed (randomized split/merge/unset shapes with shuffled tied links, counts 68/34/80; bench full-preview parity once per size outside timing). Checks: test 82 files 554 pass, lint pass, build pass; bench 100/500/1000/2000 rows ref/indexed ms 1.96/2.13, 24.59/5.81, 88.56/8.92, 445.89/15.11 (500 rows 4.23x). Luna runtime identity unverified.
cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=see worker-show usage=codex session 26%->30%, weekly 32%->33%
### 4. Review started (2026-12-15)
Antigravity gemini-4-hydrogen medium, dispatch ctx_b301ba082fcb.
### 5. Review round 1 (2026-12-15)
Hydrogen (gemini-4-hydrogen medium, ctx_b301ba082fcb): fixes-needed, bench script clean. F1 constant part-ID callbacks collide (half of samples never split/merge), F2 tautological Number.isInteger, F3 pinned counts, F4 non-transitive sort shuffles. All four sent to implementer (followup ctx_a6ae35f639df).
### 6. Fixes applied (2026-12-15)
F1-F4 fixed by the implementer (followup ctx_a6ae35f639df): counts now 160 split, 80 merge, 80 unset; full test 554 pass, lint and build pass. Re-review by Hydrogen started.
### 7. Re-review and wrap-up (2026-12-15)
Hydrogen re-review (ctx_8b5900259188): clean. Coordinator re-ran test (554 pass), lint, build (pass, chunk warning), bench (500 rows 4.09x). Committed 6e2db6f (two files); plan folder left untracked.
<!-- run-log-end -->
