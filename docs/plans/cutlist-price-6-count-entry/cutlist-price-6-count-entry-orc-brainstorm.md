---
name: cutlist-price-6-count-entry
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-13
plans: [docs/plans/cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-plan.md]
---

# Brainstorm Scope: cutlist-price-6-count-entry

## Goal

Keep typed count values as drafts until valid, reject silent coercion, and enforce model bounds on every accepted count. This fixes F6 for the user and aligns with the report's vision heading, “The user owns every number,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F6 · Quantity coercion hides mistakes and permits unsaveable rows · input · Medium · P6**.
- Report fix: “Keep typed counts as drafts until valid and enforce the model bounds on steps. Associate errors with row-specific controls.”
- Design decisions that apply:
  - “Use the portable schema and L/model.ts:55–56 as count and dimension authorities. Reject silent truncation. Preserve valid legacy IDs and values.”
  - “Use NumberStepper for counts.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “Wrap NumberStepper with a string draft, type text and inputMode numeric. Use min 1 for part quantity and 0 for owned and purchase limit, max 10000, step and fineStep 1. Keep blank limit unlimited and emptyStepFrom 1 only there.”
  2. “Replace F6 callbacks with field commits on blur, Enter and valid step. Accept digits only within bounds. Restore on Escape. Reject invalid drafts before stepping, prevent duplicate blur writes and keep prior plan with explicit inline error. Include part name and row position for parts, material and stock plus position for stock fields in accessible labels.”
  3. “Exercise blank required counts, unlimited limit, 0, 1, 2.9, −1, 10000, 10001 and a very long digit string in T. Verify adjacent legacy rows and fresh rows survive round trip.”
- Edge cases:
  - “Invalid input never enters save queue. At maximum, repeated increment stays bounded.”
  - blank required count; blank unlimited limit; zero; one; fractional count; negative count; maximum; above maximum; very long digit string; adjacent legacy and fresh rows; repeated row names.

## Out of Scope

- F1 · Another tab can discard unsaved work · P1.
- F2 · Clearing optional inputs breaks save and backup · P2.
- F3 · Blank stepping creates a rate and invalid typing changes amounts · P3.
- F4 · Currency and basis change the meaning of existing prices silently · P4.
- F5 · CSV loses plan status and monetary units · P5.
- F7 · Imported stock dimensions can bypass pricing prerequisites · P7.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “C/PartsEditor.tsx:358–387 and C/MaterialsStockEditor.tsx:402–455 use `Math.floor(Number(...))` with lower clamps and no upper bound. L/model.ts:56,72–74 caps rows at 10000. A pasted 2.9 becomes 2, and 10001 reaches update then fails storage validation. Repeated generic accessible names give no row context.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, D = `docs/DESIGN.md`, H = `CHANGELOG.md`.
- Owned files: create `C/CountField.tsx`; modify `C/PartsEditor.tsx`, `C/MaterialsStockEditor.tsx`, T, D, H.
- Ripple tests: `src/components/ui/number-stepper.test.tsx shared step behavior, L/linear.test.ts ownership and limits.`
- `docs:` line: “D count limits and field errors, H invalid quantity handling.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “Invalid input never enters save queue. At maximum, repeated increment stays bounded. Inspect repeated names and error wrapping at 320×480 and desktop.”
- “Checks and ripple tests · T, src/components/ui/number-stepper.test.tsx shared step behavior, L/linear.test.ts ownership and limits.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: `docs/plans/cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-brainstorm.md` implemented first.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Use the portable schema and `L/model.ts:55–56` as the count authority.
- Keep typed counts as drafts, reject silent truncation, and use bounded NumberStepper integration.
- Associate inline errors with row-specific controls.

### Open

- “Confirm NumberStepper text-mode integration against its actual prop type during P6.”
