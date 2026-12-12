---
name: design-workspace-edit-safety
type: orc-plan
status: APPROVED
source_brainstorm: docs/plans/design-workspace-edit-safety/design-workspace-edit-safety-orc-brainstorm.md
planner: sonnet/medium
implementer: none
dispatch: none
created: 2026-12-12
phases: 0/3
size: M
files: 5
plan_time: pending
plan_usage: pending
review: none
reviewer: n/a
review_rounds: 0
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: design-workspace-edit-safety

## Plan (approved)

**Overview.** Size M, about 5 files (`DesignWorkspace.tsx`, `DesignWorkspace.test.tsx`, `src/index.css`, `CHANGELOG.md`, optional `commands.ts`/`domain.test.ts`), 3 phases.

**Project alignment.** Aligned and in strategy. D2 serves "The user owns every number"; D6 and I2 serve "Keep Design usable and maintainable" (hardening, no new tool). Sibling groups `design-review-data-safety` and `design-review-matching-perf` may also touch `DesignWorkspace.tsx`; do not edit in parallel.

**Re-check of the findings (line numbers have drifted; these are current).**
- **D2 holds.** `applyExact` (`DesignWorkspace.tsx:268-277`): Rotate, Scale and Move branches each require `!target.locked`. A locked target skips all three and falls to the last branch (`instance && def?.cutSpec && n>0`), which runs `set-primitive-dimensions` with `lengthUm:n`. Rotate passes raw degrees (90 becomes 90 µm), Scale passes raw ppm, Move passes an offset as a length. The "Apply exact value" button/input at `:304` is not disabled when locked. `set-primitive-dimensions` (`commands.ts:143`) has no lock check and rewrites the shared definition for every copy.
- **D6 holds (re-verified by the coordinator and the planner).** `:301` has `key={selection.id}` + `defaultValue={selection.name}` (uncontrolled, commits on blur). `undo()` only swaps model state, so the input stays mounted with its dirty value B. The blur guard compares against the current name A, so a later blur dispatches a rename to B and `commitSessionCommand` slices off redo. Existing rename tests (`:579`) do not cover undo. D6 stays in the plan.

### Phase 1: D2, locked exact guard
- **Goal:** Exact value never changes a locked target; degrees or ppm never reach `lengthUm`.
- **Owned files:** `src/components/design/DesignWorkspace.tsx`, `src/components/design/DesignWorkspace.test.tsx` (plus `commands.ts`/`domain.test.ts` only if the owner approves the optional command guard).
- **docs:** CHANGELOG.
- **Steps:**
  1. In `applyExact`, return early when `target?.locked` (after number parse, before any dispatch) with a notice such as "Unlock the selection to apply an exact value".
  2. Dispatch each tool explicitly: Rotate, Scale, Move handled only in their own branches, a failed precondition ends in `return`, never fall-through. Only non-transform tools reach the primitive-length branch, and only for an unlocked instance.
  3. Disable the "Apply exact value" button and input (or `aria-disabled`) when the target is locked; Enter is a no-op when locked; short "Locked" hint.
  4. Optional, recommended to skip: a lock check inside `set-primitive-dimensions` would also block push-pull and definition-edit when any copy is locked (a behaviour change). See Open questions.
- **Effort hint:** medium (dense one-line style makes the edit fiddly).
- **Acceptance criteria:** locked Move, Rotate and Scale with two instances of one definition leave the definition and both instances unchanged and `onCommit` is not called; the exact button is disabled when locked; unlocked Move/Rotate/Scale and unlocked exact length on an eligible primitive behave as before.
- **Focused check:** `npx vitest run src/components/design/DesignWorkspace.test.tsx` (add `src/lib/planner/design/domain.test.ts` if the command guard is added).
- **Ripple tests:** exact-value tests at `DesignWorkspace.test.tsx:184` and `:454` should stay valid; re-run.

### Phase 2: D6, name draft sync
- **Goal:** Entity Info shows the committed name after undo/redo, and a later blur cannot truncate redo.
- **Owned files:** `src/components/design/DesignWorkspace.tsx` (`:301`), `src/components/design/DesignWorkspace.test.tsx`.
- **docs:** CHANGELOG.
- **Steps:** change the key to `` `${selection.id}:${selection.name}` `` so a committed or undone name remounts the input at the model value; keep `renameInputRef` (reassigned on remount); the existing `e.target.value===selection.name` guard then holds. Only commit/undo/redo change `selection.name`, so typing is never interrupted.
- **Effort hint:** small.
- **Acceptance criteria:** rename A to B, blur, toolbar Undo: field shows A; refocus and blur: Redo stays enabled and redo restores B; after Redo the field shows B.
- **Focused check:** `npx vitest run src/components/design/DesignWorkspace.test.tsx`.
- **Ripple tests:** rename tests at `:346` and `:579` (focus after context-menu Rename) must still pass after the remount.

### Phase 3: I2, scope of a dimension edit
- **Goal:** The dimension form says how many copies an edit affects and labels base versus scaled sizes.
- **Owned files:** `src/components/design/DesignWorkspace.tsx`, `src/index.css` (near `:916`), `src/components/design/DesignWorkspace.test.tsx`.
- **docs:** CHANGELOG; `docs/DESIGN.md` only if it describes the Entity Info drawer.
- **UI spec:** in the "Shape dimensions" section, a muted 11px line (same muted token as `.design-shape-dimensions label`) under the heading, instances only: "Edits the shared definition: 2 copies" ("1 copy" singular). Count instances by `definitionId`, including hidden and locked ones. Form labels become "Base length (mm)", "Base width (mm)", "Base depth (mm)". The Entity Info Length/Width/Thickness rows keep their names and gain a "(scaled)" suffix only when an instance scale axis differs from `1_000_000` ppm. Loose objects get no copy line. Text wraps, no truncation, no new control pattern.
- **Effort hint:** small to medium.
- **Acceptance criteria:** two instances show "2 copies" with base labels; a scaled instance shows both base and scaled labels; one instance shows "1 copy"; loose objects show no copy line.
- **Focused check:** `npx vitest run src/components/design/DesignWorkspace.test.tsx`.
- **Ripple tests:** `:300` queries the spinbutton by exact name `Length` (update to the new name/regex); `:347` reads `getByText('Length')` (the dl row, keep unchanged); `:590` uses `/Length/` (still fine).
- **README screenshots:** regenerate with `npm run capture:readme-screenshots` only if the README capture shows Entity Info with a selected instance (likely not); confirm and note in the PR.

### Overall checks
`npm run test`, `npm run lint`, `npm run build`.

### Manual checks (owner)
At 320 px and 375 px wide, open Entity Info with an instance selected: the copy line wraps with no horizontal overflow, the form does not clip, and it reads correctly in light and dark themes.

### Risks
- Dense one-line style of `applyExact` makes the diff error-prone; keep edits minimal.
- A command-level lock check would change shared-definition editing behaviour.
- Remounting on name change could in theory affect focus (covered by the ripple tests).

### Open questions (resolved: recommended defaults accepted)
1. Should `set-primitive-dimensions` itself reject when any copy is locked? Resolved: no, UI guard only ("no behaviour change beyond the fixes").
2. Final copy wording. Resolved: "Edits the shared definition: 2 copies".

### Assumptions to confirm
- Copy count uses `definitionId` matching, including hidden and locked copies.
- CHANGELOG entries go under Unreleased; a "Fixed" heading may be new.

### ADR candidates
`docs/decisions/` exists (0001 to 0004). None needed; these are bug fixes.

## Run log

<!-- run-log-end -->
