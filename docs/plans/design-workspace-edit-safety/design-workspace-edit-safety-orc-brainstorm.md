---
name: design-workspace-edit-safety
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-12
plans:
  - docs/plans/design-workspace-edit-safety/design-workspace-edit-safety-orc-plan.md
---

# Brainstorm Scope: design-workspace-edit-safety

## Goal

Stop the Design workspace from changing numbers the user did not intend. A locked shared definition must not be resized by Exact value (D2), the Entity Info name must not hold a stale draft after undo (D6), and dimension edits must say how many copies they affect (I2).

Fit with the project: aligns with "The user owns every number" (D2) and "Keep Design usable and maintainable" (D6, I2). Source: `docs/plans/design-tool-review/astra-review.md`.

## In Scope

- **D2 · Exact transforms can resize a locked shared definition (High, geometry).** Fix: return early on locked targets and disable the exact action. Dispatch each tool explicitly so rejected transforms never reach the length command. Edge cases: locked Move, Rotate and Scale with two instances of one definition; degrees must never reach `lengthUm`.
- **D6 · Undo can leave the old name in Entity Info (Medium, state consistency).** Fix: synchronize the draft on committed name changes outside active editing. Edge cases: rename, undo, refocus and blur with redo still available.
- **I2 · Explain the scope of a dimension edit (S idea).** Show the number of affected copies and label base versus scaled sizes. The selection uses scaled dimensions while the form edits the definition. This helps users predict the resulting cut.

## Out of Scope

- Group `design-review-data-safety`: D1, D3, D4, D5.
- Group `design-review-matching-perf`: I1.
- Gesture lifecycles, snapping, camera and annotation geometry (not reviewed by the report).
- No behaviour change beyond the listed fixes.

## Repository Context

Report: `docs/plans/design-tool-review/astra-review.md`, commit `c29dde7`, branch `dev`. Current commit is the same, so anchors are `unchanged` (re-anchor scout skipped). D2 is `confirmed` by code. D6 was reported as suspected and then `confirmed` by a verifier subagent (see below). I2 is an improvement idea, not a defect.

**D2 evidence (verbatim).** `src/components/design/DesignWorkspace.tsx:268-276,278,302-304` disables normal dimension editing when locked but leaves Exact value enabled. A locked board skips the guarded Rotate branch. Entering 90 in Rotate falls through to `lengthUm: n` with n equal to 90, since degrees bypass length conversion. `src/lib/planner/design/commands.ts:143-148,162-163,252-255` rewrites and confirms the primitive definition. There is no instance lock check on that command. Compare the gesture guard in `src/components/design/scene/useTransformInteractions.ts:31-33`. Impact: for a valid rectangle at identity scale this can turn a board into a 90 µm part across every copy. The confirmed length feeds projection at `src/lib/planner/design/projection.ts:22-35`.

**D6 evidence (verbatim).** `src/components/design/DesignWorkspace.tsx:115-116,131-140,301` uses an uncontrolled name input keyed only by selection ID and commits on blur. `src/lib/planner/design/history.ts:16-22` restores snapshots. Rename A to B, blur, then undo with the same field mounted. Its dirty DOM value can remain B while the model reads A. Impact: a later blur may reapply B and truncate redo (`src/lib/planner/design/history.ts:9-13`). Verifier addition (confirmed): `DesignWorkspace.tsx:301` has `key={selection.id}` with `defaultValue={selection.name}`, so undo does not remount the input. The blur guard compares against the current model name, so a later blur dispatches a rename to B and truncates redo (`history.ts:11,16-19`). The report suggested confirming the field stays mounted through toolbar Undo, which a test should check.

**I2 evidence (verbatim).** Explain the scope of a dimension edit. Show the number of affected copies and label base versus scaled sizes. The selection uses scaled dimensions while the form edits the definition (`src/components/design/DesignWorkspace.tsx:135,278,302`). This helps users predict the resulting cut.

## Acceptance Criteria

- **D2:** Exact Move, Rotate and Scale on a locked target change nothing and the exact action is disabled. A locked board never reaches the length command. Regression test: locked Move, Rotate and Scale with two instances of one definition, asserting definition and both instances are unchanged.
- **D6:** After rename A to B, blur, then Undo, the Entity Info field shows A, and a later blur does not truncate redo. Regression test: rename, undo, refocus and blur with redo still available.
- **I2:** The dimension form shows how many copies share the definition and labels base versus scaled sizes. Regression test: a definition with two instances shows "2 copies" and the correct labels. Follow `docs/DESIGN.md` and the `ui-design-system` skill for the UI spec.

## Assumptions and Decisions

- Triage picks: user chose to fix all findings and plan the improvement ideas; grouping confirmed as proposed.
- Exact wording of the copy-count label is left to planning (non-blocking).
- Open decisions: none blocking.

## Authorization and Handoff

Implement through the orc workflow; no push. `ready_for_planning: yes`.

## Ledger

- Settled: act on D2, D6, I2 in this group; group order 2 of 3. D6 confirmed by verifier.
- Open: none blocking.
