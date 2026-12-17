---
name: stock-fields-narrow-layout
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: session/n/a
implementer: codex gpt-6.1-terra medium
dispatch: ctx_a9472284650b
created: 2026-12-17
phases: 1/1
size: S
files: 1
plan_time: n/a
plan_usage: n/a
review: fixed
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 1
findings: 1
fixed: 1
dropped: 0
fix_cats: {bug: 1}
fix_roots: {spec: 1}
---
# Plan: stock-fields-narrow-layout

## Plan (approved)
## Summary
At 320x480, inside `.stock-editor` the 2-column `.stock-fields` grid squeezes the stock steppers (Stock length, Board width, Thickness, Owned quantity, Purchase limit) to an 18px input in a 66px cell; digits are hidden and the drag-grip overlaps the input by 10px. Owner decision (via Gina, 2026-12-17): fix this real defect found in real-browser checks.

## Overview
| Phase | Files | Steps | parallel_safe | Effort | Size |
|---|---|---|---|---|---|
| P1 | 1 | 4 | no | medium | S |

Overall size: S · 1 phase · 1 file · risk low

## Design decisions
- Fix is CSS-only: a narrow-width rule (single-column `.stock-fields`, or a container query) so each stock field gets a readable input. Keep 1280x800 unchanged. Do not change other editors or field behavior.

## Phases
### P1. Readable stock fields at 320px
- depends_on: none
- files: `src/index.css` (`.stock-fields` grid near line 163; related `.number-field`, `.count-field-control`, `.number-stepper` rules near lines 143-150; `.stock-fields .stock-basis-field` near line 968; `.stock-editor.reorderable-row` near line 711). Component for reference only: `src/components/cutlist/MaterialsStockEditor.tsx`. Screenshots of the defect (read them): `C:/Users/justi/AppData/Local/Temp/claude/773e1ddd8813b902/c9b0d528-fc6b-4a7d-8ec7-e737bf42609f/scratchpad/shots/c22-stock-squeezed-320-light.png` and `.../c22-stockview-320-light.png`.
- steps: 1. Reproduce in a real browser at 320x480 and measure the five fields. 2. Add a narrow-width rule (single-column `.stock-fields`, or a container query) in `src/index.css`. 3. Re-measure at 320x480 and 1280x800, light and dark. 4. Run tests, lint, build.
- acceptance: see below
- checks: `npm run test`, `npm run lint`, `npm run build` (one command at a time)
- parallel_safe: no
- effort hint: medium

## Acceptance criteria
At 320x480 each of the five fields shows its digits (input width at least about 64px) with no overlap by the drag grip or neighbouring labels and no new horizontal page scroll. The Qty column in the parts editor, the labels wrap fix from commit 284937e and the CSV help fix from d84d0de still hold. 1280x800 is unchanged. Light and dark. Existing tests pass. Verified in a real browser with Playwright (Edge channel msedge if available, otherwise Chromium) at both sizes and both themes before any commit, with measurements; report which browser.

## Checks
`npm run test`, `npm run lint`, `npm run build`, one at a time. Playwright measurement script goes in the scratchpad, not the repo.

## Risks
Changing the grid could affect the tablet range or the 761px+ layout; keep the rule scoped to narrow widths. Playwright/Edge availability is unknown.

## Assumptions to confirm
- Browsers are installed for Playwright; fall back to Chromium if msedge is missing.

## Out of scope
Other editors, field behavior, `src/lib/planner/core-adapter.ts` (shows M with empty diff, line-ending noise: never stage it), docs/images churn (restore it), any push/merge/tag/release.

## Run log
### 1. Delegated (2026-12-17)
Brief captured from the session by /orc-delegate; no planner. Approved by the owner decision relayed in the task.
### 2. Implementer started (2026-12-17)
requested codex gpt-6.1-terra medium, dispatch ctx_a9472284650b; pre-start usage: codex session 37% weekly 87%
### 3. Review and fix (2026-12-17)
Hydrogen: fixes-needed (F1 breakpoint 420 left 421-450px under 64px). Codex raised it to 480px. Full test 688 pass, committed b50f2be.
<!-- run-log-end -->
