---
name: cutlist-price-7-stock-dimensions
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-13
plans: [docs/plans/cutlist-price-7-stock-dimensions/cutlist-price-7-stock-dimensions-orc-plan.md]
---

# Brainstorm Scope: cutlist-price-7-stock-dimensions

## Goal

Reject unusable imported stock dimensions and prevent invalid stored or newly selected stock from reaching planning, while preserving readable records for correction. This fixes F7 for the user and aligns with the report's vision heading, “The plan minimizes cost, and says when it cannot be trusted,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F7 · Imported stock dimensions can bypass pricing prerequisites · validation · Medium · P7**.
- Report fix: “Reject nonpositive supplied stock dimensions with field paths during import. Preserve readable existing records for explicit correction and prevent selecting an unusable basis.”
- Design decisions that apply:
  - “Use the portable schema and L/model.ts:55–56 as count and dimension authorities. Reject silent truncation. Preserve valid legacy IDs and values.”
  - “P7 deliberately keeps historical IndexedDB reads compatible while explicitly rejecting malformed new imports. An exported malformed backup requires correction before reimport.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “Add stockDimensionIssues(project) returning indexed paths for nonpositive supplied widthUm and thicknessUm. Call after normalization in importProject at L/model.ts:113, retaining raw source on rejection. Keep normalizeProjectDocument compatible for existing IndexedDB reads and JSON backup. Do not silently alter dimensions.”
  2. “In R before optimizePlanningScope block planning when that helper returns issues and display affected material, stock and dimension. In MaterialsStockEditor disable board-foot selection until both actual dimensions are positive and identify missing measurements. Allow correction and backup of stored invalid data.”
  3. “Test v1, v2 and v3 input with −1, zero, valid positive dimensions and omitted optional piece dimensions. Confirm rejection points to the offending stock, failed replacement leaves original intact and stored invalid data stays exportable.”
- Edge cases: v1, v2, v3; negative one; zero; valid positive dimensions; omitted optional piece dimensions; missing dimensions; failed replacement; stored invalid data remains exportable; correction restores planning.

## Out of Scope

- F1 · Another tab can discard unsaved work · P1.
- F2 · Clearing optional inputs breaks save and backup · P2.
- F3 · Blank stepping creates a rate and invalid typing changes amounts · P3.
- F4 · Currency and basis change the meaning of existing prices silently · P4.
- F5 · CSV loses plan status and monetary units · P5.
- F6 · Quantity coercion hides mistakes and permits unsaveable rows · P6.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “L/model.ts:40–44,72,82–109 checks safe integers but uses truthiness for board-foot dimensions and only integer presence for sheet width. A width of −1 survives both checks. L/core-adapter.ts:28–36,86–94 forwards negative board dimensions and filters out nonpositive sheet widths. Validated projects can thus lose stock during planning. Switching an undimensioned linear piece to board-foot also creates an invalid draft through C/MaterialsStockEditor.tsx:351–367.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, H = `CHANGELOG.md`.
- Owned files: modify R, `L/model.ts`, `L/model.test.ts`, `C/MaterialsStockEditor.tsx`, T, H, `docs/plankplan-studio-data-persistence-contract.md`.
- Ripple tests: `L/recovery.test.ts preservation of rejected bytes, L/core-adapter.test.ts valid stock mapping.`
- `docs:` line: “H dimension checks and contract Validation and draft readiness for existing-record handling.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “No invalid width reaches optimization. Correcting the stored width restores planning. Inspect the named error at 320×480 and desktop.”
- “Checks and ripple tests · L/model.test.ts, T, L/recovery.test.ts preservation of rejected bytes, L/core-adapter.test.ts valid stock mapping.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: `docs/plans/cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-brainstorm.md` implemented first.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Reject nonpositive supplied stock dimensions with indexed field paths during import.
- Preserve readable existing records for explicit correction and keep stored invalid data exportable.
- Prevent board-foot selection for unusable dimensions and block affected planning.

### Open

- None.
