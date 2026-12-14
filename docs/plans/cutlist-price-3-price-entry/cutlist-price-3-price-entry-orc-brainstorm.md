---
name: cutlist-price-3-price-entry
type: brainstorm
status: DRAFT
ready_for_planning: yes
created: 2026-12-13
plans: []
---

# Brainstorm Scope: cutlist-price-3-price-entry

## Goal

Require intentional stock-price entry while preserving exact decimal drafts and distinguishing unknown prices from entered zero. This fixes F3 for the user and aligns with the report's vision heading, “The user owns every number,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F3 · Blank stepping creates a rate and invalid typing changes amounts · price entry · High · P3**.
- Report fix: “Use a decimal text draft and exact cent parsing with explicit validation. Remove price stepping, retain the shared stepper for counts and distinguish missing from entered zero in connected help.”
- Design decisions that apply:
  - “Store absent price as an omitted key and explicit zero as { cents: 0 }. Collapsing them erases intent. Both authorize owned use only. L/core-adapter.ts:36,94 sends explicit zero separately from absence. The editor treats them alike for eligibility, while persistence distinguishes them. Existing missing-price tests do not establish real-core zero parity.”
  - “Keep synthetic one-cent costs private. L/part-stock.ts:23–36 supplies both generic sizes, L/combined.ts:51–67 zeroes their returned cost before tax, C/CutPlan.tsx:210–215,530–555 explains exclusions and L/exports.ts:63–66 writes Unspecified. Removing the placeholder would change generic planning. Keep pool verification and core rates per ADRs 0003 and 0004.”
  - “Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “Replace C/MaterialsStockEditor.tsx:369–401,458–460 with StockPriceField keyed by project and stock IDs. Pass stock, material name, currency, unit and onCommit through updateStock. Render text with inputMode decimal. Format integer cents by string splitting and padding. Initialize on focus, keep raw text while editing and show “Editing price · plan uses last saved input” until committed.”
  2. “On blur and Enter accept blank via P2, digits with up to two fractional digits, leading decimal fractions and trailing decimal point. Pad cents and compare integer digits with Number.MAX_SAFE_INTEGER using BigInt before conversion. Reject signs, exponents, extra decimals and overflow without mutation. Escape restores the committed display. Avoid duplicate blur commits. Use “Stock price · [material] · [stock] · [currency] per [unit]”. Remove aria-required. Connect “Price unknown” and “Zero entered” to “Only owned quantity can be used without a positive price.” No arrow, wheel, grip, button creates a price.”
  3. “In T exercise preset and custom stock, keyboard edits, pasted invalid strings and reopen. Run real optimizeMixedProject for absent, zero and positive piece prices on boards and sheets, with owned counts 0, 1 and one short. Check positive board-foot rates against boardFootCents. Require owned-only use for zero and missing, positive purchase after ownership is exhausted and no generic penny in totals.”
- Edge cases:
  - “Blank survives repeated ArrowUp, 1.05 commits 105 cents, .5 commits 50, −1 and 1.005 show errors with prior price intact.”
  - preset and custom stock; pasted invalid strings and reopen; absent, zero, and positive prices; owned counts 0, 1, and one short; board-foot rates; no generic penny in totals.

## Out of Scope

- F1 · Another tab can discard unsaved work · P1.
- F2 · Clearing optional inputs breaks save and backup · P2.
- F4 · Currency and basis change the meaning of existing prices silently · P4.
- F5 · CSV loses plan status and monetary units · P5.
- F6 · Quantity coercion hides mistakes and permits unsaveable rows · P6.
- F7 · Imported stock dimensions can bypass pricing prerequisites · P7.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “C/StockCreationForm.tsx:40–59 and L/stock-presets.ts:163–173 create unpriced stock with zero owned. C/MaterialsStockEditor.tsx:369–400,458–460 sets `emptyStepFrom={0}`, formats to two decimals on render and clamps negatives while rounding sub-cent input. src/components/ui/number-stepper.tsx:47–65 delegates to src/lib/step-value.ts:66–91. Two upward actions yield 0 then 0.01. The first changes missing to explicit zero. The second supplies a positive purchase price without typing. The existing owned-only hint is accurate but disconnected from the always-required accessible field.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, D = `docs/DESIGN.md`, H = `CHANGELOG.md`.
- Owned files: create `C/StockPriceField.tsx`; modify `C/MaterialsStockEditor.tsx`, T, D, H.
- Ripple tests: `C/StockCreationForm.test.tsx defaults, src/components/ui/number-stepper.test.tsx unchanged blank behavior, L/release-readiness.test.ts missing prices.`
- `docs:` line: “D price exception and blank state, H intentional price entry.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “Blank survives repeated ArrowUp, 1.05 commits 105 cents, .5 commits 50, −1 and 1.005 show errors with prior price intact. Inspect help and tab order at 320×480 and desktop.”
- “Checks and ripple tests · T, C/StockCreationForm.test.tsx defaults, src/components/ui/number-stepper.test.tsx unchanged blank behavior, L/release-readiness.test.ts missing prices.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: `docs/plans/cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-brainstorm.md` implemented first.
- “Price stepping is retired for populated prices too. Keeping it adds another numeric path that must preserve decimal drafts.” — needs owner confirmation at plan time.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Use a decimal text draft and exact cent parsing with explicit validation.
- Remove price stepping; retain NumberStepper for counts.
- Store absent price as an omitted key and explicit zero as `{ cents: 0 }`.

### Open

- Recheck blank versus zero parity through P3 before relying on it.
- Confirm the assumption that price stepping is retired for populated prices too at plan time.
