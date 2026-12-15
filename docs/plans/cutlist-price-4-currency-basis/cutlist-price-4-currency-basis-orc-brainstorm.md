---
name: cutlist-price-4-currency-basis
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-13
plans:
  - docs/plans/cutlist-price-4-currency-basis/cutlist-price-4-currency-basis-orc-plan.md
---

# Brainstorm Scope: cutlist-price-4-currency-basis

## Goal

Prevent currency and basis edits from silently changing the meaning of existing prices. This fixes F4 for the user and aligns with the report's vision heading, “The user owns every number,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F4 · Currency and basis change the meaning of existing prices silently · money · High · P4**.
- Report fix: “Stage currency changes and require confirmation without exchange conversion. Require confirmation to clear an existing rate when changing basis and label the current currency and unit.”
- Design decisions that apply:
  - “The portable schema requires explicit currency relabel confirmation.”
  - “Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “Stage the selected currency in PartsEditor at 217–229. Show “Relabel CAD as EUR without conversion?” using actual codes. Confirm relabel updates only currency on the latest project. Cancel and Escape reset selection. Reset pending state on project change.”
  2. “At MaterialsStockEditor:351–367 keep sheets locked to piece. For a present rate including zero stage a different basis with “Change basis and clear this price?” Confirm updates basis and deletes price atomically. Cancel retains both. Missing price permits immediate switch. Restore focus to the select after resolution. Use per sheet, per stock piece and per board foot in P3.”
  3. “Exercise CAD, USD, EUR and GBP in T with priced legacy and fresh stocks. Verify cancellation queues no write, relabel keeps all cents and tax, basis confirmation persists absence and ownership.”
- Edge cases:
  - “A 500-cent rate never silently becomes an eight-board-foot purchase rate.”
  - CAD, USD, EUR, and GBP; priced legacy and fresh stocks; present zero rates; missing rates; cancellation; project change; all cents and tax retained during relabel.

## Out of Scope

- F1 · Another tab can discard unsaved work · P1.
- F2 · Clearing optional inputs breaks save and backup · P2.
- F3 · Blank stepping creates a rate and invalid typing changes amounts · P3.
- F5 · CSV loses plan status and monetary units · P5.
- F6 · Quantity coercion hides mistakes and permits unsaveable rows · P6.
- F7 · Imported stock dimensions can bypass pricing prerequisites · P7.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “C/PartsEditor.tsx:217–229 immediately calls `update({ ...project, currency: … })`. C/MaterialsStockEditor.tsx:351–376 spreads the prior stock into a new basis and labels every currency “Manual price ($)”. L/core-adapter.ts:28–45,86–97 forwards cents plus board basis and piece-only sheet cents. L/model.ts:40–44 delegates board-foot math. A 12 × 1 × 96 inch board at 500 cents per piece becomes 500 cents per board foot, meaning 4000 cents per board. CAD defaults in L/storage.ts:7–9 and L/model.ts:90–95. The portable schema requires explicit currency relabel confirmation.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, D = `docs/DESIGN.md`, H = `CHANGELOG.md`.
- Owned files: modify `C/PartsEditor.tsx`, `C/MaterialsStockEditor.tsx`, T, D, H.
- Ripple tests: `L/core-adapter.test.ts board basis and sheet mapping, L/combined.test.ts unchanged tax.`
- `docs:` line: “D confirmation patterns, H relabel and rate clearing.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “A 500-cent rate never silently becomes an eight-board-foot purchase rate. Inspect both confirmations with keyboard at 320×480 and desktop.”
- “Checks and ripple tests · T, L/core-adapter.test.ts board basis and sheet mapping, L/combined.test.ts unchanged tax.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: `docs/plans/cutlist-price-3-price-entry/cutlist-price-3-price-entry-orc-brainstorm.md` implemented first.
- The owner confirmed on 2026-12-14 that changing the basis requires explicit confirmation when a rate is present, including zero. Confirmation clears the rate and requires manual re-entry. Cancellation preserves both the basis and the rate.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Require explicit currency relabel confirmation without exchange conversion.
- Clear any present rate, including zero, only after explicit confirmation of a basis change. Require manual re-entry without conversion.
- Keep sheets locked to piece and label the current currency and unit.

### Open

None.
