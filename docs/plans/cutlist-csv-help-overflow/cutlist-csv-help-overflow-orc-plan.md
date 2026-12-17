---
name: cutlist-csv-help-overflow
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: session/n/a
implementer: codex gpt-6.1-terra medium
dispatch: ctx_6cda6ed3c16a
created: 2026-12-17
phases: 1/1
size: S
files: 2
plan_time: n/a
plan_usage: n/a
review: clean
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 1
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---
# Plan: cutlist-csv-help-overflow

## Plan (approved)
## Summary
At 320x480 the CSV help paragraph (p#cutlist-csv-help) and backup error (p#cutlist-backup-error) overflow the container and cause horizontal page scroll, because inline flexBasis:100% inside the column-direction, wrapping .cutlist-action-row makes them wrap into a second column. Owner decision via Gina, 2026-12-17.

## Overview
| Phase | Files | Steps | parallel_safe | Effort | Size |
|---|---|---|---|---|---|
| P1 | 2 | 4 | no | medium | S |

Overall size: S · 1 phase · 2 files · risk low

## Design decisions
- Move the inline styles of both paragraphs to a CSS class in src/index.css; in the <=760px media rule make them not use flex-basis:100% (e.g. width:100%/flex:0 0 auto) so they stay in the single column. Desktop (1280x800) keeps help text on its own line under the buttons.

## Phases
### P1. Fix paragraph overflow
- depends_on: none
- files: src/routes/projects.$projectId.cutlist.tsx (~line 657), src/index.css (~line 553 and ~line 901); existing tests asserting help text, role, aria-describedby must keep passing.
- steps: 1. Replace inline style on #cutlist-csv-help with a class (flexBasis 100%, minWidth 0, margin 0, color var(--pp-text), fontSize 11 preserved on desktop). 2. Replace inline style on #cutlist-backup-error with a class (flexBasis 100%, minWidth 0 on desktop; keep className warning). 3. In the max-width:760px block make both not wrap into a second column (flex:0 0 auto; width:100%). 4. Verify in a real browser with Playwright (Edge channel msedge if available, otherwise Chromium), at 320x480 and 1280x800, light and dark, BEFORE finishing; report which browser. Measure document.documentElement.scrollWidth vs 320 in states: eligible, no selection, plan invalid, stock dimension error; also trigger backupError and check it is inside the container. Do not edit src/lib/planner/core-adapter.ts; do not stage anything.
- acceptance: at 320x480 help text and backup error fully inside container, scrollWidth <= 320 in all four states; 1280x800 unchanged (help text own line under buttons); light and dark ok; existing tests pass.
- checks: npm run test; npm run lint; npm run build (one command at a time).
- parallel_safe: no
- effort hint: medium

## Acceptance criteria
As P1. Report browser used and scrollWidth/bounding measurements at 320 and 1280 in both themes.

## Checks
npm run test; npm run lint; npm run build

## Risks
Shared .cutlist-action-row used elsewhere; keep CSS scoped to the two paragraphs.

## Assumptions to confirm
none

## Out of scope
Stock stepper fix; core-adapter.ts (line-ending noise, never stage); docs/images churn (restore); any commit, push, merge, tag, release or deploy. The coordinator commits.

## Run log
### 1. Delegated (2026-12-17)
Brief captured from the session by /orc-delegate; no planner. Approved by coordinator dispatch.
### 2. Implementer started (2026-12-17)
codex gpt-6.1-terra medium, dispatch ctx_6cda6ed3c16a. Pre-start usage: codex session 34%, weekly 87%.
### 3. Implemented, reviewed, committed (2026-12-17)
Codex Terra reported partial (own full run incomplete); worker browser: Edge 159. Hydrogen review clean. Coordinator full suite 688 passed. Committed d84d0de by coordinator-dispatched worker.
<!-- run-log-end -->
