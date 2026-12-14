---
name: cutlist-price-1-preserve-drafts
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-13
plans:
  - docs/plans/cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-plan.md
---

# Brainstorm Scope: cutlist-price-1-preserve-drafts

## Goal

Preserve a user's dirty cutlist snapshot when another tab writes a newer copy, without silently adopting that copy or discarding local edits. This fixes F1 for the user and aligns with the report's vision heading, “Projects belong to the user,” and its strategy bet, “Fix persistence first, then entry and output. No schema change is needed.”

## In Scope

- Finding **F1 · Another tab can discard unsaved work · persistence · Critical · P1**.
- Report fix: “Keep a per-project dirty revision and reject stale read completions. Preserve the working copy on external changes until explicit reload, without adopting the remote generation.”
- Design decisions that apply:
  - “Keep edits local during conflicts. Automatic merging risks overwriting another generation.”
  - “UI spec · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.”
- Report phase steps:
  1. “At R:72–100 introduce project-scoped request epoch, local revision and persisted revision refs. Invalidate reads on cleanup. Capture the edit revision and project identity with each queued snapshot. Advance the token only from the prior successful write in that queue. Route reviewed writes at R:102–120 through the same guard, keeping their existing promise result.”
  2. “On external notification reload only a clean idle project. Recheck epoch, identity and clean state after await. During pending writes defer notification until settled. On dirty failure keep the snapshot and frozen token, suspend queued retries on conflict and show “Newer saved copy available. Export your edits before reloading.” Add inline Reload saved copy with explicit Discard local edits and Cancel. Ignore older status completions.”
  3. “In T mount the real route through a memory router at /projects/p/cutlist with controlled repository get/save/subscribe promises, a valid createProject fixture with id p and two revisions. Drive actual controls with user-event.”
- Edge cases:
  - “Quota then broadcast preserves A, cancel retains edits, confirmed reload adopts B.”
  - “An in-flight read crossing a keystroke cannot replace it.”
  - “Two rapid writes use consecutive generations.”
  - “late completion after project switch”

## Out of Scope

- F2 · Clearing optional inputs breaks save and backup · P2.
- F3 · Blank stepping creates a rate and invalid typing changes amounts · P3.
- F4 · Currency and basis change the meaning of existing prices silently · P4.
- F5 · CSV loses plan status and monetary units · P5.
- F6 · Quantity coercion hides mistakes and permits unsaveable rows · P6.
- F7 · Imported stock dimensions can bypass pricing prerequisites · P7.
- Report list: “No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.”
- No behaviour change beyond the listed fixes.

## Repository Context

- Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`, commit `6f9f4da`.
- Evidence: “R:72–76,88–100 subscribes with `void load()` and replaces both `setAll([result.value])` and the token even after a failed save promises “Your edits remain here.” L/repository.indexeddb.ts:25–30,46–55 broadcasts other writers and compares generations. After a quota failure in A, save in B and A silently loses its draft. A queued snapshot can also pick up a newer token at execution.”
- Report path shorthand: C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, H = `CHANGELOG.md`.
- Owned files: modify R, H, `docs/ARCHITECTURE.md`; create T.
- Ripple tests: `L/repository.test.ts for stale generation rejection.`
- `docs:` line: “H conflict recovery, architecture §4 notification and generation policy.”
- Line numbers may drift when earlier phases land; re-check each cited range at planning and implementation time.

## Acceptance Criteria

- “Quota then broadcast preserves A, cancel retains edits, confirmed reload adopts B. An in-flight read crossing a keystroke cannot replace it. Two rapid writes use consecutive generations. Inspect conflict actions at 320×480 and desktop.”
- “Checks and ripple tests · T for those races and late completion after project switch, L/repository.test.ts for stale generation rejection.”
- Named checks: `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand.

## Assumptions and Decisions

- Depends on: none.

## Authorization and Handoff

Implement through the orc workflow; local commits on dev only; no push.

## Ledger

### Settled

- Keep edits local during conflicts; reject stale read completions and adopt the newer saved copy only after explicit reload confirmation.
- Keep schema 3 and existing valid projects intact.

### Open

- None.
