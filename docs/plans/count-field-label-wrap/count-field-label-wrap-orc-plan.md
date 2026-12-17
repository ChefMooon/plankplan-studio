---
name: count-field-label-wrap
type: orc-plan
status: IN_REVIEW
source_brainstorm: none
planner: session/n/a
implementer: codex gpt-6.1-terra medium
dispatch: ctx_2c894d5bbb00
created: 2026-12-17
phases: 0/1
size: S
files: 1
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
# Plan: count-field-label-wrap

## Plan (approved)
## Summary
At 320 px width the stock fields "Owned quantity" and "Purchase limit" labels overrun their narrow columns and touch each other, because `.count-field-control>label` in `src/index.css` (line 148) sets `white-space:nowrap`. Let the label wrap. Owner decision via Gina, 2026-12-17, from the PlankPlan 22 P1 CSS re-review.

## Overview
| Phase | Files | Steps | parallel_safe | Effort | Size |
|---|---|---|---|---|---|
| P1 | 1 | 3 | no | low | S |

Overall size: S · 1 phase · 1 file · risk low

## Design decisions
- Remove nowrap (use `white-space:normal` plus `overflow-wrap:anywhere` or `break-word`) on `.count-field-control>label` only; the label already has `min-width:0`.
- 1280 px layout and the Qty column in the parts editor (`.part-quantity-field .count-field-control`, lines ~1069 and ~1086; label "Qty" is short) must not change.

## Phases
### P1. Allow count-field labels to wrap
- depends_on: none
- files: src/index.css (rule at line 148); ripple tests: unknown (no test references count-field-control by class)
- steps: 1. Edit the `.count-field-control>label` rule to wrap. 2. Check in a real browser (Playwright with Edge, if available) at 320x480 that stock "Owned quantity" and "Purchase limit" labels no longer overlap, and at 1280x800 that layout is unchanged, in light and dark. 3. Run the checks.
- acceptance: labels wrap and do not overlap at 320x480; 1280x800 unchanged; Qty column unchanged; light and dark fine; existing tests pass.
- checks: npm run test; npm run lint; npm run build (one command at a time)
- parallel_safe: no
- effort hint: low

## Acceptance criteria
As P1 acceptance.

## Checks
npm run test, npm run lint, npm run build, run one at a time.

## Risks
Label wrapping could change row heights in the parts editor; verify Qty column.

## Assumptions to confirm
- Browser verification is possible; if no browser host is available, report it as an open check.

## Out of scope
The 1px Stock name offset and the CSV-cents header scroll at 320. src/lib/planner/core-adapter.ts (line-ending noise, never stage). docs/images churn (restore). No push, merge, tag or release; one commit, explicit paths.

## Run log
### 1. Delegated (2026-12-17)
Brief captured from the session by /orc-delegate; no planner. Approved by coordinator task.
### 2. Implementer started and reported (2026-12-17)
Started codex gpt-6.1-terra medium, dispatch ctx_2c894d5bbb00. Report: STATUS done; src/index.css line 148 now `white-space:normal;overflow-wrap:anywhere`; Chromium 320x480 and 1280x800 light/dark passed (Edge unavailable); npm test 87 files/688 tests pass; lint pass (hook warning); build pass (chunk warning); git diff --check pass.
cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=~12m usage=codex session +1%
<!-- run-log-end -->
