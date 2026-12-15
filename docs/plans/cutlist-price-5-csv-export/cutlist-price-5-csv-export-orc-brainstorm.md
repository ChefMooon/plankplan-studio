---
name: cutlist-price-5-csv-export
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-13
plans:
  - docs/plans/cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-plan.md
---

# Brainstorm Scope: cutlist-price-5-csv-export

## Goal

Ensure shop CSV downloads come only from verified, nonempty plans and identify their monetary units and project currency. This fixes F5 for the user and aligns with the report's vision headings, “The plan minimizes cost, and says when it cannot be trusted” and “The shop is where it is read,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F5 · CSV loses plan status and monetary units · output · High · P5**.
- Report fix: “Block invalid and empty downloads with an explanation. Keep the existing numeric cells for verified plans and label the unit and project currency before download and in the file.”
- Design decisions that apply:
  - “Keep partial results visible in the editor. A detached partial CSV lacks the surrounding warnings. Keep CSV column order and put currency in the existing cost heading to avoid shifting downstream fields.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “At R:224–232 distinguish thrown optimization from empty selection. At 328–331 and 437 use one predicate requiring planningProject, mixedResult.valid and at least one cut across boards and sheets. Disable Export CSV and guard downloadCsv. Connect a visible reason for no selection, no cuts, planning failure and invalid verification. Keep JSON available.”
  2. “At L/exports.ts:8–10,68–76 generate a fresh header per invocation with fifth column “Buy cost (CAD cents)” using project.currency. Preserve escaping, CRLF, cutlist, Unspecified and numeric minor units. Retain the lower-level row formatter for partial arrays since the route owns eligibility.”
  3. “Update exact HEADER expectations in L/exports.test.ts including lines 96–102. Retain lines 105–118 as formatter coverage. In T assert zero Blob downloads for oversize plus fitting rail, missing prices, thrown planner, empty scope and failed pool validity. Verify valid mixed generic and paid rows download with correct currency.”
- Edge cases: no selection, no cuts, planning failure, invalid verification, oversize plus fitting rail, missing prices, thrown planner, empty scope, failed pool validity, valid mixed generic and paid rows, CSV escaping and CRLF.

## Out of Scope

- F1 · Another tab can discard unsaved work · P1.
- F2 · Clearing optional inputs breaks save and backup · P2.
- F3 · Blank stepping creates a rate and invalid typing changes amounts · P3.
- F4 · Currency and basis change the meaning of existing prices silently · P4.
- F6 · Quantity coercion hides mistakes and permits unsaveable rows · P6.
- F7 · Imported stock dimensions can bypass pricing prerequisites · P7.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “R:328–331,437 passes plan arrays even when verification failed. C/CutPlan.tsx:278–284,530–555 explicitly qualifies partial results. L/exports.ts:8–10,63–76 emits “Buy cost” with `row.buyCost`, no currency and no status. L/exports.test.ts:96–118 expects “2500” for 2500 cents and only the fitting rail from a failed result. A detached file can appear complete and 100 times as expensive.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, D = `docs/DESIGN.md`, H = `CHANGELOG.md`.
- Owned files: modify R, `L/exports.ts`, `L/exports.test.ts`, T, D, H.
- Ripple tests: `L/part-stock.test.ts unspecified rows, C/CutPlanSummary.test.tsx partial and generic labels.`
- `docs:` line: “D export availability, H CSV header compatibility and verification gate.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “A failed plan retains partial on-screen warnings and cannot generate shop CSV. Inspect disabled explanations at 320×480 and desktop.”
- “Checks and ripple tests · T, L/exports.test.ts, L/part-stock.test.ts unspecified rows, C/CutPlanSummary.test.tsx partial and generic labels.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: `docs/plans/cutlist-price-4-currency-basis/cutlist-price-4-currency-basis-orc-brainstorm.md` implemented first.
- “The owner prefers blocking incomplete CSV because a detached file can lose warnings. The rejected alternative adds a partial flag while still allowing shop use.” — needs owner confirmation at plan time.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Keep partial results visible in the editor and block their use as detached shop CSV.
- Keep CSV column order and put currency in the existing cost heading.
- Preserve numeric minor units, escaping, CRLF, cutlist, and Unspecified behavior.

### Open

- “CSV header consumers must update their column match.”
- Confirm the incomplete-CSV blocking assumption and rejection of a partial flag at plan time.
