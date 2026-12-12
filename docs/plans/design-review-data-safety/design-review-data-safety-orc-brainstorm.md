---
name: design-review-data-safety
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-12
plans: [docs/plans/design-review-data-safety/design-review-data-safety-orc-plan.md]
---

# Brainstorm Scope: design-review-data-safety

## Goal

Make the Design projection review safe and honest. A user applying a review must not lose a saved row (D1), must see every value the review will change (D4), must not be asked to decide on unchanged links (D5), and must get a stock-fit preview that matches the trimmed sheet (D3).

Fit with the project: aligns with "The cutlist works without a model", "Projects belong to the user", "The shop is where it is read" (D1, D4), "Keep Design usable and maintainable" (D5) and "The plan minimizes cost, and says when it cannot be trusted" (D3). Source: `docs/plans/design-tool-review/astra-review.md`.

## In Scope

- **D1 · Removing the new half of a split deletes the retained row (Critical, data loss).** Fix: treat removal of an unallocated split child as exclusion of its own sources only. Restrict deletion of related rows to explicit merge cleanup. Edge cases: Apply on the first child with Remove on the second; Keep on the first with Remove on the second; a manual note on the original row must survive.
- **D4 · A review can overwrite a manual width without showing either value (High).** Fix: show current and proposed values for every changed field, including cross-section, width, grain and material. Offer field-level retention for manual differences. Edge cases: rename alongside a manual width edit; both sides changed (selectors must show both values); keeping the whole row must not silently skip the rename.
- **D5 · Unchanged links require fresh decisions (Medium).** Fix: skip exact active links when fields, sources and membership match and no link repair is needed. Keep structural changes explicit. Edge cases: repeat review after save with 50 unchanged links yields zero decisions; a redundant apply must not clear undo history.
- **D3 · Sheet review overstates usable stock (High).** Fix: deduct twice the trim from both stock axes before checking allowed orientations. Edge cases: exact fit and one micrometre over on both axes, grain locked and unlocked, rotated panels. Preview only, no optimizer change.

## Out of Scope

- Group `design-workspace-edit-safety`: D2, D6, I2.
- Group `design-review-matching-perf`: I1 (indexing and benchmarking review matching).
- Optimizer or `core-adapter.ts` behaviour changes (D3 concerns preview only).
- No behaviour change beyond the listed fixes.

## Repository Context

Report: `docs/plans/design-tool-review/astra-review.md`, commit `c29dde7`, branch `dev`. Current commit is the same, so all anchors are `unchanged` (re-anchor scout skipped). All four findings are `confirmed` by code trace in the report. They were not reproduced interactively.

**D1 evidence (verbatim).** `src/lib/planner/design/projection.ts:47-65,81-92,95-111` gives the first sorted split child the original part ID. The second gets a reserved ID but still lists the original in `relatedPartIds`. Choose Apply for the first and Remove for the second. Line 92 deletes every linked related part, including the just-updated first child. Choosing Keep for the first also leaves its link eligible for deletion. The retained source can remain included with no part. `src/components/design/DesignProjectionReview.tsx:60-70,84-93` offers these decisions and submits the result. `src/components/design/DesignWorkspace.tsx:243-248` resets history after saving. Impact: a user can lose a saved row, including manual notes, and omit a needed cut. The other child's decision gives no indication that it deletes both.

**D4 evidence (verbatim).** `src/lib/planner/design/projection.ts:41-42,61-62,95-98` compares both sides to the last model snapshot. With snapshot length 800, manual length 750 and model still 800 mm, length is changed but has no conflict. Apply spreads model fields over the part. `src/components/design/DesignProjectionReview.tsx:84-96` shows proposed quantity and length only, with field choices for conflicts only. A manual sheet width change is invisible altogether. Even when both sides change, selectors name the field without showing its two values. Impact: a user applying a rename can unknowingly revert a manual width. Keeping the whole row also skips the rename.

**D5 evidence (verbatim).** `src/lib/planner/design/projection.ts:51-66,72-74` pushes an update even with empty changed fields and conflicts. `src/components/design/DesignProjectionReview.tsx:54-56,92-97` resets decisions and counts every entry. An immediate repeat review of 50 unchanged active links asks for 50 decisions. Impact: real changes are buried among identical rows. Applying a redundant review also clears undo history (`src/components/design/DesignWorkspace.tsx:243-248`).

**D3 evidence (verbatim).** `src/components/design/DesignProjectionReview.tsx:20-30` adds one trim to length and none to width, including after rotation. `docs/ARCHITECTURE.md` §5 specifies trim on all four sheet sides. `src/lib/planner/core-adapter.ts:73-99` passes the raw dimensions and trim separately. For 1000 × 500 mm stock and 5 mm trim, a 995 × 500 mm panel passes preview although only 990 × 490 mm remains. Impact: review says a 2D fit is possible for a panel that cannot fit the trimmed sheet.

Not reviewed by the report: browser, assistive technology, rendered contrast, large-project measurements, optimizer mappings beyond sheet inputs.

## Acceptance Criteria

- **D1:** Apply on the first split child and Remove on the second keeps the first child's part and its manual note. Keep on the first and Remove on the second keeps the retained row. The retained source never ends included with no part. Regression test: Apply/Remove and Keep/Remove with a note on the original.
- **D4:** Every changed field (including cross-section, width, grain, material) shows current and proposed values, and the user can retain a manual value per field. Regression test: rename alongside a manual width edit leaves the width untouched when retained and applies the rename.
- **D5:** A repeat review after save with unchanged active links shows no decisions and a redundant apply does not clear undo history. Structural changes still need an explicit decision. Regression test: review, save, review again.
- **D3:** Preview deducts 2 × trim from both axes. Regression tests: exact fit passes and one micrometre over fails on both axes, with grain locked and unlocked (995 × 500 mm panel on 1000 × 500 mm stock with 5 mm trim fails).

## Assumptions and Decisions

- Triage picks: user chose to fix all findings (D1 to D6) and plan the improvement ideas; grouping confirmed as proposed.
- D3 is independent of D1, D4 and D5 and may be a separate phase.
- Order within the group: D1 first (data loss), then D5 and D4 (shared decision logic), then D3.
- Open decisions: none blocking. Field-level retention UI should follow `docs/DESIGN.md` shared controls (reuse `SegmentedControl` where it fits).

## Authorization and Handoff

Implement through the orc workflow; no push. `ready_for_planning: yes`.

## Ledger

- Settled: act on D1, D4, D5, D3 in this group; group order 1 of 3.
- Open: none blocking.
