---
name: cutlist-price-3-price-entry
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/cutlist-price-3-price-entry/cutlist-price-3-price-entry-orc-brainstorm.md
planner: gpt-6.3-astra/low
implementer: codex gpt-6.1-terra medium
dispatch: ctx_f8154f40ce74
created: 2026-12-14
phases: 2/2
size: L
files: 6
plan_time: n/a
plan_usage: n/a
review: fixed
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 4
findings: 4
fixed: 4
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-3-price-entry

## Plan (approved)

### Scope

**APPROVED.** Work Queue 19, group 6, [brainstorm](cutlist-price-3-price-entry-orc-brainstorm.md), [review F3/P3](../cutlist-price-review/cutlist-price-review-review-plan.md). Keep typed prices local until valid confirmation. Preserve the difference between an unknown price and an entered zero, and demonstrate the purchasing rule through the real planner.

**Aligned and in strategy** — VISION keeps every number under user control. STRATEGY explicitly prioritizes unambiguous entry and owned-only help. Preserve local projects, manual planning and verification. Exclude F1/F2 fixes, currency or basis confirmation, CSV, counts, imported dimensions, package changes, schema, Design, print, modifiers and deployment. No new ADR proposed. Preserve ADRs 0003 and 0004 and the existing UI/planner boundary.

**Prerequisite.** [Group 4](../cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-plan.md) → [group 5](../cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-plan.md) → this plan. Both predecessors are APPROVED 0/2 at dev a425405. The route suite is absent and clearing still writes undefined. Before implementation verify the landed conflict/discard and backup retry flows, route harness and immutable omission of cleared properties. Defer if missing. Recheck changed selectors and callbacks after both land. Approval alone does not start work.

### Overview

| ID | Goal | Files | Steps | parallel_safe | effort hint | Size |
|---|---|---:|---:|---|---|---|
| P1 | Establish purchase eligibility with the real planner | 1 | 3 | no | medium | S |
| P2 | Replace price stepping and verify durable editing | 6 | 5 | no | medium | L |

Size L · 2 phases · 6 files · 0 parallel_safe · longest chain P1 → P2 · risk medium (decimal boundaries, draft lifetime and unverified zero behavior)

The queue estimates M. The sixth file is required because src/planner-workflow.test.tsx:445–490 explicitly exercises the old spinbutton and manufactured prices. Run each listed command separately in order.

### P1 · Prove the purchasing rule

depends_on: group 5 · parallel_safe: no · effort hint: medium · ui: no
Modify `src/test/cutlist-route.test.tsx` from group 4.
docs: none

1. In a separate describe block use real optimizeMixedProject from src/lib/planner/combined.ts and typed Project fixtures, bypassing any route mocks. Use release-readiness.test.ts as a fixture guide. For each of board and sheet, give one real stock option and three identical parts sized to fit exactly one per stock after trim and kerf. Avoid generic substitution and purchase caps. Check the positive control actually needs three units.
2. Cross omitted price, { cents: 0 } and positive piece rate with owned counts 0, 1, 2 (one short) and 3. Inspect warnings, ownedUsed, purchase counts and cost. Missing and zero must never buy, must signal insufficient supply below three and must satisfy all three from sufficient ownership at zero cost. Positive buys only the shortfall at the exact rate. Assert on observable results without requiring partial layouts for failed jobs.
3. Check a dimensioned board with a non-unit board-foot volume against boardFootCents from model.ts. Add unspecified board and sheet cases alongside priced stock and assert no placeholder penny in subtotal, tax or total. Preserve pool verification and core pricing. The adapter forwards explicit zero separately from omission. If parity fails, report the smallest fixture and actual result before P2. Do not hide the failure with mocks or change core semantics here.

**Acceptance and ripple checks.** All combinations above pass through the actual optimizer. Retain existing missing-price and mixed-plan assertions.

```sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/lib/planner/release-readiness.test.ts
```

### P2 · Commit exact prices from a local text draft

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: yes
Create `src/components/cutlist/StockPriceField.tsx`. Modify `src/components/cutlist/MaterialsStockEditor.tsx`, `src/test/cutlist-route.test.tsx`, `src/planner-workflow.test.tsx`, `docs/DESIGN.md` and `CHANGELOG.md`.
docs: Update Shared controls in DESIGN to remove stock price from NumberStepper consumers and document the exception, blank/zero help and commit rules. Add intentional price entry under Unreleased.

1. Import the field directly into MaterialsStockEditor at the current price group (369–401), replacing the detached hint (458–460). Key by project and stock IDs. Pass stock, material name, currency, unit and typed onCommit. Through updateStock apply only the committed cents to the latest stock or reuse group 5 deletion for blank. Skip unchanged values. Keep counts on NumberStepper and preserve shared selects, material toggles, icons and segmented controls.
2. **UI spec.** Reuse the inline number-field layout and themed text input with inputMode decimal, stable label/help/error IDs and visible focus. Show “Stock price · [material] · [stock] · [currency] per [unit]” as the associated label, using sheet, stock piece or board foot. Remove aria-required and the dollar-only label. Describe committed absence as “Price unknown” and zero as “Zero entered”, each followed by “Only owned quantity can be used without a positive price.” Connect help, edit status and active errors via aria-describedby. Keep these in flow with wrapping and no overlay, portal, sticky element or new layer.
3. Format committed cents by padding the integer string to at least three digits and splitting before the last two. Render absence empty. Initialize on focus, retain raw changes across rerenders and show “Editing price · plan uses last saved input” while pending. Blur or Enter validates once, preventing form submission and duplicate blur writes. Escape restores the current committed display and clears errors without writing. Retain invalid text on blur and refocus for repair without trapping focus. Set aria-invalid and an inline role=alert explaining the decimal rule or maximum. Reset on project/stock replacement and explicit discard, including same-ID reload. Verify against the landed group 4 reset mechanism.
4. Accept empty as deletion, ASCII digits with optional dot and zero to two fraction digits, or dot followed by one or two digits. Right-pad the fraction to two, concatenate whole and fraction, compare via BigInt to BigInt(Number.MAX_SAFE_INTEGER), then convert. No float rounding, clamping or partial parsing. Test 1.05 → 105, .5 → 50, 1. → 100, 000.01 → 1, 0 → 0, 90071992547409.91 round-trip and .92 at that magnitude rejected. Paste lone dot, signs including Unicode minus, exponent, comma, whitespace, 1.005 and multiple dots. Verify prior plan, save and export remain unchanged on rejection or Escape.
5. **Interaction and ripple tests.** In planner-workflow replace both price spinbutton queries with contextual textboxes and user-event confirmation. Retire price button and 0 → 0.01 expectations, retain blank purchase-limit decrement, increment to one and plan outputs. In the route suite adapt group 5 price selectors and clear actions while retaining count/tax coverage. Exercise preset and custom stock, two rows, repeated arrows, Enter then Tab (one mutation), blur, cancel, correction and switching projects. Check real save/export/import/reopen for omitted key, explicit zero and positive cents in adjacent rows, including normalized legacy and fresh projects. Confirm labels follow currency and unit, and the description and error associations match each row.

**Acceptance and UI check.** Verify that ArrowUp, ArrowDown and wheel input leave blank, zero and positive prices unchanged. No price buttons or drag grip appear. Replace a committed amount by direct entry and verify the new cents after reopen. In a local browser inspect light and dark at 320×480 and 1280×800 with long names, blank, zero, invalid and corrected values. Tab through price and counts, confirm help stays reachable, actions wrap, focus remains visible and nothing clips horizontally. Check default unpriced creation and shared stepper behavior remain intact.

```sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/planner-workflow.test.tsx
npx vitest run --maxWorkers=2 src/components/cutlist/StockCreationForm.test.tsx
npx vitest run --maxWorkers=2 src/components/ui/number-stepper.test.tsx
```

### Overall acceptance and checks

Run npm run test, npm run lint, npm run build and npm run capture:readme-screenshots sequentially after implementation. Inspect generated light/dark captures and review git status and git diff --check. Report any generated changes separately from the six planned source, test and documentation files. Record browser results separately from automated checks. Local dev only, no push.

### Risks and open questions

**Owner decision confirmed.** Use direct entry for blank and populated prices, including zero. Retire all price increment and decrement controls. Keep NumberStepper for counts.

**Technical evidence pending.** Real-core zero parity is a P1 check. Reconcile the later route harness with this draft before editing. If same-ID discard cannot reset pending text through the existing editor boundary, report the required integration change before expanding ownership.

## Run log
### 2. Implementer started (2026-12-16)
Plan rechecked vs code: no conflict (groups 4/5 landed; only line numbers drifted: price group 369-411, hint 474-476). Codex weekly 62% at start. codex/gpt-6.1-terra/medium, dispatch ctx_f8154f40ce74, phase by phase (P1 first). Reviewer: antigravity gemini-4-hydrogen.
### 3. P1 implementer report (2026-12-16)
STATUS done. Luna phase 1. File: src/test/cutlist-route.test.tsx (real-planner eligibility matrix, board-foot and placeholder cost tests). Checks: route suite 39 pass, release-readiness 3 pass, tsc pass, lint pass (existing hook warning), diff --check pass. No parity failure.
### 4. P1 review and commit (2026-12-16)
Hydrogen review ctx_521144de3345: fixes-needed (F1 minor: purchase-count assertion). Fix via same Codex dispatch (ctx_df8d00d4a778). Re-review ctx_8106de2010ae: clean. Committed P1 (see git log).
### 5. P2 paused on open decision (2026-12-16)
Codex found same-ID discard cannot reset a pending price draft without a reset-generation prop from the cutlist route (7th file). Asked coordinator; coordinator asked Gina for the owner decision; Codex told to hold, route not edited.
### 6. Owner approved expansion (2026-12-16)
Via coordinator/Gina: option (a), add src/routes/projects.$projectId.cutlist.tsx (reset-generation prop) plus a discard-clears-pending-draft test. Deviation recorded; commit with P2. Codex told to continue.
### 7. P2 implementer report (2026-12-16)
STATUS done (Luna phase 2). Files: StockPriceField.tsx (new), MaterialsStockEditor.tsx, projects.$projectId.cutlist.tsx (approved expansion, deviation), cutlist-route.test.tsx, planner-workflow.test.tsx, docs/DESIGN.md, CHANGELOG.md. Checks: four focused suites, tsc, lint, full suite 612, build passed before review fixes; route 58, workflow 22, tsc, lint after fixes; full suite and build not rerun after fixes. Browser and screenshots pending.
### 8. P2 review round 1 (2026-12-16)
Hydrogen ctx_0906dfc07acf: fixes-needed. F1 major 320px clipping of price label (stock-fields 2-col grid); F2 major JSON replace does not reset price draft; F3 minor test coverage (sheet/board-foot/currency labels, export invariance). Checks by reviewer pass: 4 focused suites, tsc, lint, full test 613, build. Browser: 1280 clean, 320 clipped. All three sent to Codex ctx_49131aa282d7.
### 9. P2 re-review and commit (2026-12-16)
Hydrogen re-review ctx_7dc97638f1c7: clean (60 route tests, lint, tsc; browser 320x480 and 1280x800 light/dark: no clipping or overflow). Committed P2 as dae9d41. Deviations: route file src/routes/projects.$projectId.cutlist.tsx added (owner-approved); no index.css change. Codex full suite 615 and build passed after fixes. Final step: README screenshot capture, to be restored.
### 10. Wrap-up (2026-12-16)
Codex hit its usage limit during the final screenshot step (after both phases were committed); worker ctx_9db4bcfb5d26 stopped; Hydrogen ctx_ec022bd39ce7 ran capture:readme-screenshots (exit 0, home-light/dark clean, docs/images restored). Captures show only the empty Projects home, so the cutlist stock price UI is not in them; browser verification was done in the P2 reviews. Commits: 08e79da (P1), dae9d41 (P2).
<!-- run-log-end -->
