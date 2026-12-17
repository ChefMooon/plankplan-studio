---
name: cutlist-price-4-currency-basis
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/cutlist-price-4-currency-basis/cutlist-price-4-currency-basis-orc-brainstorm.md
planner: gpt-6.3-astra/low
implementer: codex gpt-6.1-terra medium
dispatch: ctx_9a71b238124d
created: 2026-12-14
phases: 2/2
size: M
files: 5
plan_time: n/a
plan_usage: n/a
review: fixed
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 5
findings: 9
fixed: 9
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-4-currency-basis

## Plan (approved)

### Scope

**Work Queue item 20 · group 7 · F4 High.** Confirm a project currency relabel without converting money. Confirm a linear stock basis change before clearing an existing rate, including zero. Keep committed amounts and units consistent throughout editing.

**Aligned and in strategy.** The user supplies every number. Explicit local choices support unambiguous price entry and leave manual planning independent of Design. See [scope](cutlist-price-4-currency-basis-orc-brainstorm.md) and [review F4 and P4](../cutlist-price-review/cutlist-price-review-review-plan.md).

### Overview

| ID | Goal | Files | Steps | parallel_safe | Effort | Size |
|---|---|---:|---:|---|---|---|
| P1 | Stage and confirm currency relabels | 4 | 4 | no | medium | M |
| P2 | Clear a rate only with a confirmed basis change | 4 | 4 | no | medium | M |

Size M · 2 phases · 5 files · 0 parallel_safe · longest chain P1 → P2 · risk medium (stale confirmation and accidental rate reuse)

### Dependencies and evidence

At dev 4f0ce5c the queue note’s body specifies group 6 despite an empty dependency property. All three predecessor plans are APPROVED at 0/2. Implement in order before F4 and recheck their actual interfaces.

- [Group 4](../cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-plan.md) supplies T, the route save harness and discard/reload behavior.
- [Group 5](../cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-plan.md) supplies optional-key deletion and persistence coverage. Undefined fails canonical serialization.
- [Group 6](../cutlist-price-3-price-entry/cutlist-price-3-price-entry-orc-plan.md) supplies StockPriceField, committed cents, draft reset, contextual labels and real-core purchase checks. T and this field are absent today.

C = src/components/cutlist/, T = src/test/cutlist-route.test.tsx, D = docs/DESIGN.md, H = CHANGELOG.md. PartsEditor.tsx:217–229 writes currency immediately. MaterialsStockEditor.tsx:351–376 preserves the rate on basis change. The cutlist route supplies update and updateStock, and src/lib/planner/core-adapter.ts forwards board basis alongside cents while sheets use piece pricing. Keep those boundaries per docs/ARCHITECTURE.md.

### Design decisions and UI spec

The owner confirmed on 2026-12-14 that changing the basis requires explicit confirmation when a rate is present, including zero. Confirmation clears the rate and requires manual re-entry. Cancellation preserves both the basis and the rate.

- Follow D shared controls. Use existing Select with its trigger ref, existing compact action buttons and themed field, spacing, border, text and focus styles. Leave the Select popup and its keyboard behavior intact. Add no layer. Put each prompt inside its field group after the label, outside the label element. Keep the trigger anchored and wrap actions below the prompt. Never move adjacent values into a different row’s group.
- Show the proposed choice in the trigger only. Keep all price labels, planning and exports on committed values. Selecting the original dismisses without writing. A different proposal replaces the previous one for that control. Keep prompts local and ephemeral. Reset on project replacement or explicit discard including same-ID reload. Do not reset for unrelated edits.
- Use stable project/row-specific IDs and visible labels. Associate prompt text with its action group via aria-describedby and announce politely. Keep focus on the trigger after selection, Tab through Cancel then the explicit commit action, activate with Enter or Space. Escape with the list closed cancels within the group. An open list handles Escape first. Restore focus to the surviving trigger after either action. Leaving the group never confirms. Preserve existing save errors and described role=alert field errors.
- **UI check for both phases.** In the running cutlist at 320×480 and 1280×800 in light and dark, exercise the phase prompt by pointer and keyboard with long material/stock names. Inspect idle, pending, changed selection, cancelled, confirmed and failed-save states. Verify visible focus, reachable help, wrapping, stable trigger position during resolution, no clipping, horizontal scroll or obscured controls. Check zoom/reflow and reduced motion. Require 4.5:1 normal text and 3:1 boundaries/focus. Record observations.
- **Avoid** new overlays, portals, sticky elements, decorative cards, gradients, motion, color-only feedback, icon-only decisions, global CSS overrides and duplicated shared controls.

### P1 · Stage and confirm currency relabels

depends_on: groups 4 → 5 → 6 implemented · parallel_safe: no · effort: medium · ui: yes

Modify C/PartsEditor.tsx, T, D and H.

1. Recheck the landed route reset boundary and T save spy. In T first reproduce immediate mutation with user-event through Currency & tax. Start from a settled save baseline. Exercise CAD → EUR → GBP → USD → CAD with priced legacy and fresh rows together, zero, unknown, positive rates, ownership and nonzero tax.
2. Store only project identity, source and proposed currency locally. For a different code show “Relabel CAD as EUR without conversion?” interpolating actual codes, with “Cancel” and “Confirm relabel”. Keep the current accessible name “Project currency”. Reject stale proposals if the committed currency changes.
3. On confirmation update only currency on the latest project once. Test a tax edit while pending survives, comparing the resulting payload except normal save metadata. Assert unchanged cents, basis, ownership, tax and numeric totals after save/reopen. Verify group 6 labels change only after confirmation. Test cancel, Escape, original selection, project switch and discard with no relabel write after draining the queue. Isolate unrelated writes when counting saves.
4. Extend D’s shared controls guidance with the inline relabel pattern and H’s unreleased changes with the no-conversion behavior. Search T and src/planner-workflow.test.tsx for immediate-currency assumptions after group 6 lands. Adapt T to confirm before checking new labels.

Acceptance: pending choices never mutate the project. Confirm relabel persists exactly once without losing intervening edits. Cancellation restores the committed code. Pass the UI check including accessible prompt, focus return and absence of Avoid patterns.

docs: D and H as above. Ripple tests cover T’s contextual labels and combined display-only tax. Run sequentially.

~~~sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/lib/planner/combined.test.ts
~~~

### P2 · Clear a rate only with a confirmed basis change

depends_on: P1 · parallel_safe: no · effort: medium · ui: yes

Modify C/MaterialsStockEditor.tsx, T, D and H.

1. In T reproduce the hazard on a 12 × 1 × 96 inch board at 500 cents per piece. Exercise both directions, implicit piece, explicit zero, absent price, adjacent stocks and a sheet. Use real editor events and inspect the saved record and planning input. The existing adapter tests exercise board and sheet mapping without explicitly proving this basis transition.
2. Keep “Stock price basis” disabled and fixed to piece for sheets. Ignore unchanged effective basis. For linear stock with absent price apply a different basis immediately via updateStock. For present price including zero stage by project, material and stock IDs with original effective basis and cents. Show “Change basis and clear this price?” with “Cancel” and “Change and clear”. Invalidate if the row disappears, becomes a sheet, or its rate or basis changes. Preserve independent rows through reorder.
3. Confirm once via updateStock on the latest matching stock. Clone it, set the new basis and delete price in the same mutation using group 5 conventions. Keep owned quantity, limits, dimensions and other rows. Preserve group 6 valid blur commits and Escape recovery. Ensure a stale raw draft cannot restore the cleared rate. Check the committed label reads the actual code per sheet, per stock piece or per board foot and cleared input shows Price unknown with owned-only help.
4. Test cancellation and Escape retain both values with zero additional writes. Confirm omission with an own-key assertion after save, backup/import and reopen. Exercise failed save and retry through existing handling. Verify no intermediate save or plan prices the board at 4000 cents and only an explicitly re-entered rate can authorize that purchase. Update D’s inline confirmation guidance and H’s unreleased changes for rate clearing.

Acceptance: a zero rate requires confirmation and manual re-entry after clearing, an absent rate permits an immediate switch, sheets stay locked, stale confirmation cannot clear a replacement rate, and confirmation persists absence with ownership intact. Pass the UI check including keyboard resolution in the correct row and absence of Avoid patterns.

docs: D and H as above. Ripple tests cover T’s group 5 omission and group 6 unit assertions, board/sheet mapping and workflow price entry. Run sequentially.

~~~sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/lib/planner/core-adapter.test.ts
npx vitest run --maxWorkers=2 src/planner-workflow.test.tsx
~~~

### Overall acceptance and checks

Both prompts protect existing money across reload and cancellation. No automatic conversion, invented rate or unrelated data loss. Demonstrate each regression fails before its fix. After focused checks run once in order.

~~~sh
npm run test -- --maxWorkers=2
npm run lint
npm run build
npm run capture:readme-screenshots
git diff --check
git status --short
~~~

Require green checks and inspect the home light/dark pair for unexpected changes. The home surface is unchanged by design. Report any unexpected artifact drift separately.

### Manual checks (owner)

None requiring owner-only access. Browser checks belong to each UI phase.

### Risks and open questions

No owner decisions remain open for F4.

- Recheck group 6 invalid drafts across a unit change. Preserve invalid text and its error without applying it. If the landed field cannot prevent stale commits or the route cannot signal same-ID resets within these files, report the integration gap before expanding scope.
- ADR candidates: none. These editor safeguards preserve the existing portable and core contracts.

### Out of scope

F1–F3 implementation, F5–F7, exchange or basis conversion, automatic pricing, schema or storage changes, package internals, Design, print, modifiers, deployment, remote storage and strategy expansion. No worktree, release or push.

## Run log

### 1. Planned (2026-12-14)

Owner approved the plan. Planner gpt-6.3-astra/low. No scouts. Planning time and usage n/a. Implementation has not started.

### 2. Implementer started (2026-12-16)

Recheck vs code: no conflict (PartsEditor writes currency immediately, MaterialsStockEditor keeps rate on basis change, groups 4-6 COMPLETED; route is src/routes/projects.$projectId.cutlist.tsx). Fallback models (Codex out of allowance): implementer antigravity/gemini-4-hydrogen (dispatch ctx_7d624e3949cb, P1 then P2 in the same session, one phase at a time); reviewer claude:sonnet per phase.

### 3. Stopped, Codex-only rule (2026-12-16)

Owner rule via Gina: only Codex implements; Codex is out until 5:31 p.m. Hydrogen implementer (ctx_7d624e3949cb) was stopped mid-P1, before any report, review or commit. No commits made. Its uncommitted P1 work (PartsEditor.tsx, route, cutlist-route.test.tsx, DESIGN.md, CHANGELOG.md; unverified, unreviewed) was parked as a patch at C:/Users/justi/AppData/Local/Temp/claude/773e1ddd8813b902/f841b1c1-7ff1-40b2-8c02-4e8a41e9b2fe/scratchpad/plankplan20-p1-partial.patch and the source edits reverted by explicit path. Approved deviation that stands for the resume: P1 also edits src/routes/projects.$projectId.cutlist.tsx (pass priceDraftResetGeneration to PartsEditor) with a test that a confirmed reload and a JSON restore with unchanged currency clear a pending relabel. Resume point: start P1 from scratch with Codex (the patch is optional reference only), then P2. phases: 0/2.

### 4. Implementer restarted (2026-12-16)

Recheck vs code: no conflict (PartsEditor.tsx:222 writes currency immediately; MaterialsStockEditor keeps rate on basis change; route has priceDraftResetGeneration at line 64, already passed to MaterialsStockEditor; T exists). Start from scratch at P1, tree clean at 5c692e8. Implementer codex gpt-6.1-terra medium, dispatch ctx_9a71b238124d (P1 first, P2 sent after P1 is reviewed and committed). Reviewer antigravity gemini-4-hydrogen. Approved deviation: P1 passes priceDraftResetGeneration to PartsEditor, with a test for confirmed reload and JSON restore with unchanged currency. Pre-start usage: codex session 0%, weekly 68%.

### 5. P1 and P2 done (2026-12-16)

Implementer codex gpt-6.1-terra medium (dispatches ctx_9a71b238124d P1, ctx_ffae92a191de, ctx_7f3398bef082, ctx_bfc9a1731a0b P2, ctx_7bd929497bc4, ctx_b7c2f6368b5d; Luna subagents requested, runtime identity unverified). Reviewer antigravity gemini-4-hydrogen high, read-only, one fresh dispatch per round (P1: ctx_66469e9f38cf, ctx_85699ef14a83, ctx_9ad3336fc654; P2: ctx_000a6f8a65bb, ctx_c9b43abfc28f).
- P1 3d8b07b: relabel confirmation, with the approved priceDraftResetGeneration prop and a reset test. Review found missing CSS, an Escape test gap and an open-list Escape bug seen only in a browser; all fixed; final verdict clean.
- P2 a3f286c: per-row basis confirmation. Review found mobile layout, shared proposal state, Escape stopPropagation and test gaps, fixed. Two last minor test-only gaps were added by Codex and covered by the full suite, not re-reviewed.
- Deviations: src/index.css added in both phases (scoped styles for the new prompt and basis field).
- Coordinator checks: combined.test.ts 10 pass; full suite 84 files and 625 tests pass; lint 0 errors, 1 existing warning (route:158); build ok; git diff --check clean. capture:readme-screenshots ran and changed docs/images/home-dark.png and home-light.png; both restored with git checkout and not inspected, so the plan's visual inspection of the pair is open (artifact drift to report separately).
- cost: stage=implement harness=codex model=gpt-6.1-terra/medium usage=codex session 0% to about 13%.

<!-- run-log-end -->
