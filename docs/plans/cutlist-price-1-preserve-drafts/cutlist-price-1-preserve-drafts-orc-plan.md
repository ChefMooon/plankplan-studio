---
name: cutlist-price-1-preserve-drafts
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-brainstorm.md
planner: gpt-6.3-astra/low
implementer: codex gpt-6.1-terra medium
dispatch: ctx_8caa42b950a2
created: 2026-12-14
phases: 2/2
size: M
files: 4
plan_time: n/a
plan_usage: '+17% session, +2% weekly (Codex, approximate across sessions through approval)'
review: clean
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 3
findings: 3
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-1-preserve-drafts

## Plan (approved)

### Scope

Work Queue 17, [brainstorm](cutlist-price-1-preserve-drafts-orc-brainstorm.md) and [review F1/P1](../cutlist-price-review/cutlist-price-review-review-plan.md). No prerequisites. Keep the current cutlist working copy and its last successful generation together when a competing tab saves. Only the user can discard a dirty snapshot. No merge, forced write, new storage, schema change, Design implementation, general navigation protection, print, deployment or F2–F7 work. Preserve manual editing, explicit projection review and local schema 3 projects.

Aligned, not in current strategy. This protects “Projects belong to the user” and supports the stable cutlist core. Persistence first is the review sequence, separate from the named strategy bets.

### Overview

| ID | Goal | Files | Steps | parallel_safe | Effort | Size |
| --- | --- | ---: | ---: | --- | --- | --- |
| P1 | Guard project reads and serialize snapshot writes | 3 | 4 | no | medium | M |
| P2 | Recover explicitly from a competing save | 4 | 4 | no | medium | M |

Size M · 2 phases · 4 files · 0 parallel_safe · longest chain P1 → P2 · risk high (a stale completion can discard edits or authorize a stale overwrite)

### Evidence and file ownership

At dev 2a77d77, R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, A = `docs/ARCHITECTURE.md`, H = `CHANGELOG.md`. Recheck anchors before editing.

- R lines 72–76 unconditionally adopt subscription reads. Retry at 233 separately sets the token. Both write paths at 88–120 read a mutable token at execution. Reviewed saves additionally install the returned document.
- `src/lib/planner/repository.indexeddb.ts` 25–30, 46–55 sends changed keys to other tabs, checks expected generation atomically and increments on success. A notification carries no usable token. Leave this contract intact.
- R passes status to the shell and DesignProjectionReview. The latter tests prefixes Saving and Conflict before review and apply. Preserve those prefixes separately from the inline explanation. Export JSON already calls exportProject on the displayed project.

### P1 · Protect the working copy

depends_on: none · parallel_safe: no · effort hint: medium · ui: no

Modify R and A. Create T.
docs: A §4 Persistence, document cutlist read invalidation, deferred notifications, dirty revisions and token ownership separately from Design.

1. In T follow `src/cutlist-drag.test.tsx` for routeTree, ThemeProvider and memory history at `/projects/p/cutlist`. Use createProject with id p, a named part in its real cutlist, saved revisions A and B with distinct generations, and project q. Control get/save promises and capture the synchronous subscribe listener and unsubscribe. Restore spies after each case. Drive the real part name input with user-event. Demonstrate the stale-read failure before fixing it.
2. Give each project mount a distinct session, including p → q → p. Own its token, queue, pending count, local and persisted revisions, read epoch and deferred-change flag there. Unsubscribe and invalidate reads on cleanup. Isolate previously accepted writes to their original key and queue so navigation cannot redirect them or publish stale state. Route initial load, Retry and refresh through one guarded read. Check session, key, latest epoch, unchanged revision and clean idle state before automatic adoption, including after await. Ignore stale failures too. Install document, active cutlist fallback, token and localGeneration together.
3. Share a typed queue in R. Capture key, immutable snapshot, sequence and session at enqueue, count queued work immediately and invalidate outstanding reads. Ordinary edits publish immediately and increment local revision. Reviewed changes stay staged until successful and resolve their existing boolean promise on every exit. Track staged attempts separately so a failed review alone cannot dirty an unchanged document. Chain expected tokens from the session baseline and preceding successful writes only. A success acknowledges only its captured revision. Never replace a later edit with an earlier reviewed result or let an old status mask newer work. Cover a manual edit during a reviewed save with a controlled completion test. Keep the later working snapshot intact and avoid introducing automatic merging.
4. Filter unrelated keys. Coalesce notifications while writes are outstanding and reconsider once the queue drains. Recheck a refresh interrupted by an edit after settlement. Refresh only clean idle state. On quota/storage failure retain the working copy, last successful token and existing feedback. On conflict or a dirty external change freeze writes, including queued retries, retain later edits locally and expose Conflict status. Settle skipped reviews false. Always release pending counts, including error exits.

**Acceptance and checks.** In T prove reversed reads, Retry after failure, an edit during get, late get/save after project switch, unrelated keys, clean refresh and deferred notification after success versus quota. Two rapid edits starting at generation 4 must send 4 then 5, keep the second text during the first completion and stay dirty if the second fails. A conflict on the first suppresses the second save. Exercise reviewed success and failure through the review controls using the existing projection test fixture pattern. Verify stale results cannot replace a newer snapshot. Run each command sequentially. Ripple tests cover real schema 3 reopening, stale save/delete rejection and review guards.

~~~sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/lib/planner/repository.test.ts
npx vitest run --maxWorkers=2 src/components/design/DesignProjectionReview.test.tsx
~~~

### P2 · Make discard explicit

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: yes

Modify R, T, A and H.
docs: A §4 describe confirmed replacement and failed reload. H Unreleased record the visible recovery flow. Existing DESIGN.md independent action patterns suffice.

1. **UI spec.** Show one inline role=alert message near CutlistManager in the normal content flow, “Newer saved copy available. Export your edits before reloading.” Keep Export JSON reachable. Place a secondary compact “Reload saved copy” button next to the message. Use existing button styles, theme colors, visible focus, a stable message ID and aria-describedby. Allow text and actions to wrap. No modal, portal, sticky position or new layer.
2. Reveal inline “Discard local edits” and “Cancel” actions on request. Explain that discard replaces this tab’s edits. Focus Cancel first, support Tab and Enter/Space, and return focus to Reload on cancellation. Cancel performs no read or write and keeps the warning, token, export and edits. New edits invalidate earlier confirmation.
3. On explicit discard only, run a fresh read while idle, disabling repeat submission. Allow this read to replace the confirmed dirty revision only. Recheck session, request epoch, revision and intervening notifications after await. A stale, missing or failed result retains the draft and conflict, with accessible failure feedback and retry. On valid success adopt B atomically, clear obsolete dimension drafts and stale selection/review state, reset dirty and conflict flags, restore normal saving and move focus to a stable cutlist control.
4. Extend T with quota → broadcast, direct conflict, cancel, confirmation, failed reload and typing during reload. Assert the displayed input and exported JSON still contain A before discard, no automatic write uses B’s token, and the next edit after successful discard uses B’s generation. Verify keyboard order and that the warning clears only on success.

**Acceptance and checks.** Run sequentially. Existing workflow and drag tests cover normal editing, backup and reorder persistence. No existing assertions should be retired.

~~~sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/planner-workflow.test.tsx
npx vitest run --maxWorkers=2 src/cutlist-drag.test.tsx
~~~

During implementation run `npm run dev` and inspect the warning, confirmation, cancellation and recovery at 320×480 and 1280×800 in light and dark themes. Use a disposable long-name project and two tabs, pausing delivery to one tab in browser debugging tools until the other saves, then editing the stale copy before refresh. Check wrapping, reachable export/help, unclipped controls and unobscured keyboard focus. Record actual results. Run `npm run capture:readme-screenshots` per repository guidance and report any generated differences separately from the four owned files.

### Overall acceptance and checks

A dirty snapshot survives competing writes and failed recovery until explicit successful discard. Clean tabs still refresh. No stale completion changes another project, acknowledges a later revision or borrows a competing token. Run `npm run test -- --maxWorkers=2`, `npm run lint`, `npm run build` and `git diff --check` sequentially. Require passing tests, clean lint, successful typecheck/bundle and no whitespace errors. Inspect the final diff for scope and generated churn.

### Manual checks (owner)

None required. The browser checks belong to P2.

### Risks and open questions

- No unresolved owner decisions in the ledger. Keep recovery limited to the mounted project snapshot. Existing optional-field serialization failures remain F2, so use valid exportable fixtures for F1.
- Notifications can also signal deletion. A missing saved copy must leave the dirty local document available. Test real repository rejection separately from mocked route timing.
- ADR candidates: none. The existing local optimistic concurrency contract remains unchanged.

## Run log

### 1. Planned (2026-12-14)
- Planner: gpt-6.3-astra/low (Codex worker). Scouts: none.
- plan_time: n/a
- plan_usage: +17% session, +2% weekly (Codex, approximate across sessions through approval)

### 2. Implementer started, P1 only (2026-12-16)
- codex gpt-6.1-terra medium, dispatch ctx_17d60092adb1. Pre-start probe: codex session 4%, weekly 44%. HEAD 41246fc; plan anchors rechecked, still valid.
- Phase gating: one commit per verified phase; P2 sent after P1 is reviewed and committed.

### 3. P1 implementer report (2026-12-16)
- STATUS done. P1 via luna_phase_1 (gpt-6-luna medium). Files: cutlist route, src/test/cutlist-route.test.tsx (new), docs/ARCHITECTURE.md. Checks: route vitest 14 pass, repository 4 pass, projection review 10 pass, lint, tsc -b, git diff --check pass. Negative controls verified except project-switch stale read (navigation unmounts the route). No deviations.
- cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=~58m usage=+50% session, +8% weekly (approximate)

### 4. P1 review round 1 (2026-12-16)
- Reviewer antigravity gemini-4-hydrogen medium, dispatch ctx_81292668f1f4. Verdict fixes-needed, 3 minor: (1) route file converted LF to CRLF (confirmed); (2) save queue duplicated between update and applyReviewedProjection, clone not at enqueue; (3) interrupted notification refresh + failed save does not promote to Conflict. Checks run by reviewer: 3 vitest files and lint pass; VISION and ARCHITECTURE ok.
- All three sent to the implementer (same Codex worker).

### 5. P1 fixes and commit; stopped on coordinator wind-down (2026-12-16)
- Codex fixed all 3 findings (LF restored, shared typed queue, interrupted-read Conflict promotion plus tests). Re-verified by coordinator worker: route vitest 16 pass, lint, tsc -b, git diff --check, eol lf. Short Hydrogen re-review NOT run (wind-down); P1 committed after review round 1 only.
- P1 committed. P2 not started. Resume: send P2 to dispatch ctx_b21595f07a34 (Codex worker still open and idle), then review, commit.

### 6. Resumed (2026-12-16)
- Status STOPPED set back to IN_REVIEW. Owner approval via Gina item 474 ("Resume."). Probe: codex session 0%, weekly 53%; antigravity Gemini weekly 46%. Running the missing short Hydrogen re-review of P1 fix round (commit 5bc80ae, tree clean), then fresh Codex dispatch for P2.

### 7. P1 Hydrogen re-review (2026-12-16)
- Reviewer antigravity gemini-4-hydrogen medium, dispatch ctx_f7721d257c9d. VERDICT clean, no findings. All 3 fixes confirmed in 5bc80ae, LF endings, route vitest 16 pass, VISION resist tests ok. P1 closed at 5bc80ae; no fix commit needed.
- cost: stage=review harness=antigravity model=gemini-4-hydrogen/medium time=n/a usage=n/a

### 8. P2 implementer started (2026-12-16)
- Fresh codex gpt-6.1-terra medium, dispatch ctx_8caa42b950a2 (earlier idle Codex session not reused). Pre-start probe: codex session 4%, weekly 53%.

### 9. P2 implementer report 1 (2026-12-16)
- STATUS partial: code, tests and docs done (route, cutlist-route test, ARCHITECTURE, CHANGELOG, plus owner-approved shell fix in ProjectWorkspaceShell.tsx and new src/test/project-workspace-shell.test.tsx). Worker reports route 26 pass, shell pass, workflow 22, drag 3, tsc/lint/build pass, negative controls. Browser checks not run; full suite and build not rerun after final cancel fix. docs/images/home-*.png regenerated (churn, not to be committed).
- DEVIATIONS: ProjectWorkspaceShell.tsx and its test added outside the four owned files; approved by owner via Gina (answer to worker question): hide Reload project only when active is cutlist, Design unchanged.
- cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=n/a usage=n/a (probe at end)
- Sent follow-up: browser checks and final suite/lint/build/diff check.

### 10. P2 follow-up report and review start (2026-12-16)
- Worker (dispatch ctx_6ce442d39937): browser flow checked at 320x480 and 1280x800, light and dark, two Edge contexts, long-name project (conflict, confirm, cancel focus return, failed reload via injected failure, draft kept, successful discard); NOT verified: visual wrapping, visible focus ring, Export JSON interaction, help reachability; failure was injected, not real storage. Checks: npm run test 581 pass, lint pass (1 existing warning), build pass, git diff --check pass. Home screenshots restored to HEAD bytes.
- Codex probe now: session 35%, weekly 58%.
- Review started: antigravity gemini-4-hydrogen medium, dispatch ctx_33f25df94af6; asked to also cover the unverified visual checks if it can.

### 11. P2 review, commit and wrap-up (2026-12-16)
- Reviewer antigravity gemini-4-hydrogen medium, dispatch ctx_33f25df94af6: VERDICT clean, no findings. Reviewer ran route (26) and shell (1) tests and a light-theme two-tab Playwright check at 320x480 and 1280x800 (wrapping, no overflow, Export JSON download, help reachable, Cancel/Reload focus cycle). Unverified by reviewer: dark theme, live :focus-visible outline (implementer covered dark flow and bounds, not visual focus ring).
- Coordinator re-ran: npm run test 581 pass, lint 0 errors (1 pre-existing exhaustive-deps warning at route line 154 from P1), build pass, git diff --check clean.
- P2 committed 57e0a8c by explicit paths (6 files). Plan file left uncommitted. Not pushed.
- cost: stage=review harness=antigravity model=gemini-4-hydrogen/medium time=n/a usage=n/a

<!-- run-log-end -->
