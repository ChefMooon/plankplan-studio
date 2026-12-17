---
name: cutlist-price-6-count-entry
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-brainstorm.md
planner: gpt-6.1-terra/medium
implementer: codex gpt-6.1-terra medium
dispatch: ctx_75250d6e0c19
created: 2026-12-15
phases: 2/2
size: L
files: 8
plan_time: n/a
plan_usage: +0% session (approximate)
review: fixed
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 4
findings: 9
fixed: 9
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-6-count-entry

## Plan (approved)

### Summary and scope

Work Queue item 22, group 9, fixes F6: preserve count drafts, reject coercion and constrain accepted quantities to the model. The [source brainstorm](cutlist-price-6-count-entry-orc-brainstorm.md) and [F6 review](../cutlist-price-review/cutlist-price-review-review-plan.md) define scope. Aligned and in strategy. The plan follows VISION.md's user-owned numbers, local data and verifiable manual cutlist, and supports STRATEGY.md's price-entry bet. No vision conflict.

### Overview

| ID | Goal | Files | Steps | parallel_safe | Effort | Size |
| --- | --- | ---: | ---: | --- | --- | --- |
| P1 | Implement bounded count drafts and integrate editors | 6 | 4 | no | medium | L |
| P2 | Prove route, persistence and optimizer behavior | 2 | 3 | no | medium | S |

Size L · 2 phases · 8 files · 0 parallel_safe · longest chain P1 → P2 · risk medium (draft and save timing, optional property serialization and shared stepping)

### Prerequisites and evidence

[Group 8 F5](../cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-plan.md) is the explicit prerequisite, following groups 4–7 F1–F4. At planning time all five plans are APPROVED with 0/2 phases; current code still has price stepping and basis changes without clearing price. Before P1 verify all five are implemented and their checks passed, inspect changed code and harness, and stop if missing; do not implement prerequisites here. Preserve F3's retired populated-price stepping, F4's confirmed basis change clearing rate, and F5's block on partial CSV. The planned `src/test/cutlist-route.test.tsx` does not exist yet and must be supplied by F1. Group 10 owns dimensions; it must preserve this count path.

Current `model.ts` count authority requires safe integers 1–10000 for parts and 0–10000 for owned and optional limits. `NumberStepper` accepts string value and input props including `type`, but `stepValue` parses via Number and clamps before `onStep`; its drag maintains a held value. `onKeyDown` runs before its key step and honors preventDefault; buttons prevent pointer-down focus loss, while drag captures pointer. Route optimization derives from committed project and catches failures; invalid drafts never change it. Route `update` queues each change; stock optional fields currently can carry undefined, so F2 canonical removal is essential. Existing review's line numbers and test path are historical.

### Design decisions

- Create a cutlist-local `CountField` adapter; leave shared `NumberStepper`, `stepValue`, modifier and dimension semantics unchanged. Use `type="text"`, `inputMode="numeric"`, `step={1}`, `fineStep={1}`, `max={10000}`, proper min, and `emptyStepFrom={1}` only for optional limit.
- A draft is valid only if ASCII digits exclusively and converted value is a safe integer in range; optional empty means absent, never zero. Do not trim, floor, clamp typed input, or accept exponents, signs, decimal, spaces or huge strings. Render raw invalid input and a row-associated actionable error on blur, Enter or step; no project update or save. A valid but uncommitted draft steps from that draft, commits the stepped result once; optional blank increment initializes 1 and decrement stays blank. Required blank cannot step. Bounds clamp valid steps, including modifiers and drag; no duplicate write for unchanged results.
- Validate the current draft *before accepting* every shared `onStep` result, including pointer buttons and each drag event, because NumberStepper already computes a potentially coerced value. On grip pointer-down capture, if draft is invalid, prevent default and stop propagation before NumberStepper starts drag, show error and retain input; this prevents a stale held candidate after an invalid-start drag. Valid drags continue through shared plumbing. End or invalidate an active gesture on draft reset or external replacement so stale captured candidates cannot commit. For keyboard steps prevent default before shared handling on invalid draft and show error. Validate callback result as well. Keep synchronous draft and last-committed refs updated on every input/commit so multiple drag callbacks and Enter followed by blur cannot double-write or use stale closures. Escape restores the latest committed value and clears error, prevents propagation. On parent updates synchronize pristine fields; retain dirty draft while refreshing the latest committed baseline, so Escape restores the latest value. Key by stable row ID, never row index. Connect to the landed F1/F3 reset signal so successful explicit discard or same-ID replacement resets draft, error and baseline; failed or cancelled reload retains them. If that mechanism cannot cross the editor boundary without expanding ownership, stop and report it.
- Show visible pending feedback following landed F3: “Editing quantity · plan uses the previous value” (adapt quantity to owned quantity or purchase limit). Describe the field with it while dirty and retain error description when both apply. Invalid or in-progress edits leave the committed project and currently derived plan intact; other legitimate project edits may recalculate that plan. Do not snapshot or assert the plan represents the invalid text. An inline error identifies the unresolved draft; F5 eligibility continues to use the committed verified plan and retains its partial-plan block.
- Part label includes name and 1-based displayed position; stock labels include material name and displayed material position plus stock name and displayed stock position. IDs remain based on stable IDs; repeat names remain distinguishable after reorder. Omit the optional property when clearing via the F2 canonical mechanism.

### UI spec

Source: `docs/DESIGN.md`, especially Shared controls: “Use NumberStepper for counts” and “Preserve visible focus, keyboard operation”; responsive rules prevent page-level horizontal overflow. This is a web planner using existing React, Tailwind and `src/index.css` semantic `--pp-*` theme tokens. Reuse NumberStepper and its existing arrow/grip controls; existing icons use Phosphor and the shared tooltip, neither requires changes. Visible Qty, Owned quantity and Purchase limit labels stay; stepper buttons retain their accessible names generated from the contextual field label. No new icon or tooltip.

Keep controls and labels in their existing grid/card slots; use tabular numbers and allow error text to wrap in its own field group without clipping nearby controls, reserving boundary/focus footprint. Explicit error expansion may reflow that row. At 320×480 and 1280×800, both themes, long and repeated names and digit boundaries must remain readable and reachable. No new layer, overlay, portal, fixed or sticky element. Default, hover, focus, disabled and step states follow existing control tokens; error uses existing danger styling plus text and `aria-invalid`, `aria-describedby` pointing to a stable, unique `role="alert"` message. Example: “Enter a whole number from 1 to 10000.” For optional blank show existing “No limit”; invalid limit message says “Enter a whole number from 0 to 10000, or leave blank for no limit.” Keep input on error. Tab, Enter, Escape, arrows, Page Up/Down, pointer and drag work as specified; focus stays visible. No new motion: this is an existing tool view. Honor reduced motion and zoom. Aim for WCAG 2.2 AA contrast (4.5:1 text, 3:1 boundaries/focus), semantic labels, and no color-only status. Avoid side accent borders, gradient text, neon fills, glass, nested cards, emoji icons, decorative glows or excessive rounding; no exceptions.

### P1 · Bounded count drafts

depends_on: groups 4–8 implemented · parallel_safe: no · effort hint: medium · ui: yes
Own create `src/components/cutlist/CountField.tsx` and `src/components/cutlist/CountField.test.tsx`; modify `src/components/cutlist/PartsEditor.tsx`, `src/components/cutlist/MaterialsStockEditor.tsx`, `docs/DESIGN.md`, `CHANGELOG.md`. Ripple tests: `src/components/ui/number-stepper.test.tsx`, `src/lib/step-value.test.ts`, and existing route harness T as of F1.
docs: DESIGN Shared controls, count draft/limits/errors; CHANGELOG Unreleased, invalid count handling.

1. Verify prerequisite implementations and current prop contracts, parent update mechanisms and test selectors. Build adapter and implement validation, synchronization, error, commit and step rules above without editing shared stepper. Ensure a non-mutating no-op when an invalid step callback receives a clamped value and during repeated max increments.
2. Replace only the part quantity, owned and purchase-limit handlers, passing stable IDs, current display positions and labels. Use the current project/stock update mechanism; remove the optional limit property rather than assigning undefined. Preserve other editor behavior, price and dimension fields.
3. Add focused CountField interaction tests with user-event and pointer capture as supported, covering valid draft step, invalid keyboard/button and invalid-start drag, captured gesture reset, bounded increment, Enter then blur, Escape and pending/error associations. Guard Enter/Escape and stepping across both keyboard and pointer/drag flows. Ensure valid step commits the stepped value directly once, not the intermediate typed value followed by the step. Invalid draft remains visible with an error and no write; cleanup follows row unmount. Preserve latest parent value during a dirty draft, reset error after correction/commit.
4. Update docs. Compare both editors and shared stepper without changing other consumers.

Acceptance: all three counts obey exact range and blank rules; real keyboard, pointer and drag interactions never silently coerce; error announces and describes its own field; controls remain anchored through digit changes, focus visible, no clipping/overlap or forbidden patterns in either theme. No writes on invalid or unchanged values, including Enter→blur. Existing labels identify repeated rows by position.

Checks, sequentially:

```sh
npx vitest run --maxWorkers=2 src/components/cutlist/CountField.test.tsx
npx vitest run --maxWorkers=2 src/components/ui/number-stepper.test.tsx
npx vitest run --maxWorkers=2 src/lib/step-value.test.ts
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
```

UI check: run `npm run dev`; at 320×480 and 1280×800 in light and dark, inspect each affected panel with long duplicate names, valid and invalid entries, 9→10 and 9999→10000, wrapping errors, Tab focus, arrows, Enter, Escape, buttons and drag. Check no horizontal clipping, covered focus, or inaccessible help; exercise reduced-motion and record actual observations.

### P2 · Route, storage and real-core proof

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: no
Own modify `src/test/cutlist-route.test.tsx`, `src/lib/planner/combined.test.ts`. Ripple tests: `src/lib/planner/model.test.ts`, `src/lib/planner/storage.test.ts`, `src/lib/planner/repository.test.ts`, `src/lib/planner/linear.test.ts`, `src/lib/planner/core-adapter.test.ts`, `src/lib/planner/exports.test.ts`.
docs: none.

1. Extend F1's route harness with user-event for each field: blank required, optional blank, 0, 1, 2.9, -1, 10000, 10001, very long digits, repeated names; verify text, associated error and exact save calls/project values. Test valid typed draft then arrow/button/drag steps, invalid stepping, max repetition, Enter→blur, Escape, parent update while dirty, same-ID successful discard and failed/cancelled reload, and row reorder/removal. Assert invalid drafts keep committed current plan and no save; independent edits can update it. Check F3 price entry, F4 confirmed basis clear and F5 partial CSV still blocked.
2. Using the real repository and JSON/serialization pathways in the harness, round-trip adjacent valid legacy and fresh rows with IDs and values preserved; optional limit absent as a missing property, explicit zero retained. Confirm no invalid draft reaches persistence and reload returns the committed values. Include invalid above-bound/fractional data rejection at validation boundaries.
3. In combined.test use real `optimizeMixedProject` and real core, not a mock: owned quantity, zero and absent purchase limits, finite limits, part count and insufficient capacity cases, including mixed legacy/fresh rows. Assert actual counts, owned usage, purchase availability and warning/verification outcome. Current real-core tests in combined.test.ts include “reserves owned stock for a pinned group even when the legacy group comes first and purchases are forbidden” (explicit zero), “accounts for owned boards and separately limited purchases across materials”, and “allows unlimited purchases when the shared stock has no quantity limit”; linear.test.ts includes “combines stock choices when one option is quantity limited” with zero purchase limit and one owned board. Extend these established semantics: zero forbids purchases but allows owned stock; absence permits unlimited purchases. Confirm fixtures against the installed real core contract after prerequisites land. Demonstrate targeted negative controls: temporarily disable count validation, optional-key removal, and limit/owned transfer respectively; each corresponding new assertion must fail. Restore fixes before final checks; report control outcomes.

Acceptance: observed saves and reloads preserve exact valid values and omission, legacy and fresh rows coexist, actual core honors counts/limits and capacity, and earlier price/basis/CSV behavior survives. Negative controls fail for their intended reasons.

Checks, sequentially, one file at a time:

```sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/lib/planner/combined.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/model.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/storage.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/repository.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/linear.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/core-adapter.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/exports.test.ts
```

### Overall acceptance and checks

The user owns every accepted count; invalid drafts are visible and never saved, valid counts and optional absence round-trip without loss, and planning uses committed counts while respecting stock limits. Run focused checks above in order, then `npm run capture:readme-screenshots` and inspect both captures; report generated differences separately. Run `npm run test -- --maxWorkers=2`, `npm run lint`, `npm run build`, and `git diff --check` sequentially once. Report actual results and any unrun checks. No product suites were run during planning.

### Manual checks (owner)

None required. Browser checks above are implementation verification; report any that cannot be performed.

### Risks and open questions

Predecessor implementation may change APIs, tests and layout; preflight is mandatory and stop if material assumptions no longer hold. Shared stepper computes its next value before invoking callbacks and drag accumulates held values, making invalid pointer/drag guarding and synchronous state essential. No architecture boundary changes are planned. No material owner question is currently open.

### ADR candidates

None: the cutlist-local draft adapter follows existing boundaries and does not impose a hard-to-reverse architectural decision.

### Out of scope / do not touch

Other findings F1–F5/F7, shared stepper modifier behavior, dimensions (group 10), model/schema rewrite, package internals, Design, print, deployment, remote storage and strategy expansion. No implementation or git mutation as part of planning.

## Run log

### 1. Planned (2026-12-15)

- Native planner requested: gpt-6.1-terra / medium. Spawn accepted. Runtime model and effort metadata unavailable.
- Coordinator configured: gpt-6.2-sol / low. Plan approved under the owner's delegated planning authority.
- Plan time: n/a. Account usage change: +0% session at displayed precision (approximate).

### 2. Implementer started (2026-12-16)

- Preflight: F1-F5 committed (HEAD a067a57); route harness exists; reset signal priceDraftResetGeneration/projectSessionId exists. No conflict. Owner approval via Gina 2026-12-16.
- codex gpt-6.1-terra medium, dispatch ctx_75250d6e0c19, P1 first then P2. Usage before: codex session 77%, weekly 80%.

### 3. P1 done, reviewed, committed (2026-12-16)

- Attempt 1 failed (spliced edit corrupted a file, restored, no changes); retry ctx_206d7262f821 done. Models: codex gpt-6.1-terra medium (admitted), Luna runtime unverified.
- Review 1 (antigravity gemini-4-hydrogen high, ctx_478a819ddf24): fixes-needed; planner-workflow.test.tsx ripple, field-help/Qty layout, invalid border. Fixed (ctx_893708d49200). Re-review (ctx_0e5641abfd73): two CSS layout defects (mobile Qty column, stock-fields align); fixed (ctx_b4895d37b36e). Optional test-strength notes not sent.
- Deviations: src/index.css, src/planner-workflow.test.tsx, route prop for session identity. Open: browser/layout checks unverified (no browser host). Committed P1 locally.

### 4. P2 done, reviewed, committed; final checks (2026-12-16)

- P2 committed 4e67af2 (P1 d0d84a9). Review: ctx_9d44e36baad1 fixes-needed (4 test defects, fixed via ctx_a567c26831ad); re-review ctx_337ff9d367c2 clean (3 optional notes not sent). Negative controls run and restored.
- Final checks (ctx_90b6327f42fc): readme screenshots ok (docs/images churn restored), 85 files / 661 tests pass, lint pass (existing warning), build pass, git diff --check pass. core-adapter.ts shows M with empty diff (stat noise).
- Open: browser/responsive UI checks unverified (no browser host).

<!-- run-log-end -->