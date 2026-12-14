---
name: cutlist-price-2-clear-optional-values
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-13
plans:
  - docs/plans/cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-plan.md
---

# Brainstorm Scope: cutlist-price-2-clear-optional-values

## Goal

Make cleared optional values save and export reliably without retaining invalid undefined keys. This fixes F2 for the user and aligns with the report's vision heading, “Projects belong to the user,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F2 · Clearing optional inputs breaks save and backup · persistence · High · P2**.
- Report fix: “Delete cleared keys on fresh copies before update. Keep canonical serialization strict and report backup failure inline.”
- Design decisions that apply:
  - “Store absent price as an omitted key and explicit zero as { cents: 0 }. Collapsing them erases intent. Both authorize owned use only. L/core-adapter.ts:36,94 sends explicit zero separately from absence. The editor treats them alike for eligibility, while persistence distinguishes them. Existing missing-price tests do not establish real-core zero parity.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “At F2 callbacks clone the stock, delete price on blank, delete quantityLimit on blank, retain explicit zero. Apply identical omission on null step callbacks. Clone project and delete taxRate when empty. Keep unrelated keys and existing part cleanup.”
  2. “Catch exportProject failure in downloadBackup before Blob creation. Show “Backup failed. Check unsaved fields.” near R:437–439 and clear on success.”
  3. “In T load normalized v1 alongside fresh v3, clear each populated value, edit another field, save through real normalization, export, import and reopen. Exercise explicit zero in adjacent rows and failed export.”
- Edge cases: normalized v1 alongside fresh v3; cleared populated values followed by unrelated edits; explicit zero in adjacent rows; failed export; null step callbacks.

## Out of Scope

- F1 · Another tab can discard unsaved work · P1.
- F3 · Blank stepping creates a rate and invalid typing changes amounts · P3.
- F4 · Currency and basis change the meaning of existing prices silently · P4.
- F5 · CSV loses plan status and monetary units · P5.
- F6 · Quantity coercion hides mistakes and permits unsaveable rows · P6.
- F7 · Imported stock dimensions can bypass pricing prerequisites · P7.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “C/MaterialsStockEditor.tsx:385–398,440–453 assigns `price: undefined` and `quantityLimit: undefined`. C/PartsEditor.tsx:242–251 does the same for tax. R:88–100,250–251,323–326 removes undefined only from parts and calls export directly. L/model.ts:105–113 calls serialization, L/serialization.ts:10–14 throws “Undefined value”, L/repository.indexeddb.ts:46–50 returns validation before writing. Subsequent unrelated edits inherit the bad key and a reload restores older values.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, H = `CHANGELOG.md`.
- Owned files: modify `C/MaterialsStockEditor.tsx`, `C/PartsEditor.tsx`, R, T, H.
- Ripple tests: `L/model.test.ts migration, L/repository.test.ts durable saves.`
- `docs:` line: “H cleared values and backup errors.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “Keys are absent after reopen, zero remains present, backup failure creates no download. Inspect error wrapping at 320×480 and desktop.”
- “Checks and ripple tests · T, L/model.test.ts migration, L/repository.test.ts durable saves.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: `docs/plans/cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-brainstorm.md` implemented first.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Store absent price as an omitted key and explicit zero as `{ cents: 0 }`; keep canonical serialization strict.
- Delete cleared keys on fresh copies and report backup failure inline.

### Open

- None.
