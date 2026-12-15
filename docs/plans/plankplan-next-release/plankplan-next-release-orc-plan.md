---
name: plankplan-next-release
type: orc-plan
status: APPROVED
source_brainstorm: docs/plans/plankplan-next-release/plankplan-next-release-orc-brainstorm.md
planner: gpt-6.1-terra/medium
implementer: none
dispatch: none
created: 2026-12-15
phases: 0/3
size: M
files: 3
plan_time: n/a
plan_usage: +0% session (approximate)
review: none
reviewer: n/a
review_rounds: 0
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---
# Plan: plankplan-next-release

## Plan (approved)

### Summary
Propose a single release candidate of verified Design review groups 1–3 and Cutlist/price groups 4–10, and document readiness and remaining decisions. This is a coordination and evidence plan, not authorization to implement or release any underlying work. Acceptance criteria are proposed, not quoted user requirements.

### Overview
| Phase | Goal | Files | Steps | parallel_safe | Effort | Size |
|---|---|---:|---:|---|---|---|
| P1 | Reconcile candidate and prerequisites | 1 | 3 | no | medium | S |
| P2 | Record integrated evidence and gaps | 1 | 3 | no | medium | S |
| P3 | Prepare owner decision packet | 1 | 3 | no | medium | S |

Size M · 3 phases · 3 files · 0 parallel_safe · longest chain P1 → P2 → P3 · risk medium (multiple evolving plans, saved data and incomplete real-world evidence).

### Scope and decisions
Aligned and in strategy. The proposal serves the current product priorities to make price entry unambiguous, protect verifiable results and data, harden optional Design without widening it. Design remains beta. Candidate membership is conditional: include a group only after its plan is separately authorized, implemented and verified, dependencies met and integration checked. Approval of this proposal grants none of those actions. Do not treat an approved plan as shipped code. If a group fails or is deferred, present the owner a revised coherent candidate and consequences; do not silently call the whole candidate ready.

Snapshot on 2026-12-15: local `dev` at `41cdb6a`, 22 commits ahead of last-known `origin/dev`; local `main` at `67dd707` matching last-known `origin/main`. No fetch was run; remote refs can be stale. Group 1 is COMPLETED 6/6 with local commit `2a77d77`, and has remaining manual checks. Design groups 2 and 3 are APPROVED 0/3 each. Cutlist/price groups 4–8 (F1–F5) are APPROVED 0/2 each. Groups 9–10 (F6–F7) were approved alongside this proposal, 0/2 and 0/3 respectively. Implementation is pending. Recheck current status during preflight. The queue's old blanket claim that no Design work is built is stale. Changelog includes an unreleased core update and group 1 fixes; 2026-12-09 is its newest dated heading, whereas strategy's current-facts sentence says 2026-12-08. Neither proves what is presently deployed. S1 aggregate precision remains an investigation, not an assumed fix.

Candidate inventory (paths relative to `docs/plans/`):
- Design 1 D1/D3/D4/D5: `design-review-data-safety/design-review-data-safety-orc-plan.md` (completed locally; review manual evidence).
- Design 2 D2/D6/I2: `design-workspace-edit-safety/design-workspace-edit-safety-orc-plan.md`; Design 3 I1: `design-review-matching-perf/design-review-matching-perf-orc-plan.md` (group 3 follows group 1; respect group order and each plan's prerequisites).
- Group 4 F1 dirty drafts `cutlist-price-1-preserve-drafts/`; 5 F2 optional clearing `cutlist-price-2-clear-optional-values/`; 6 F3 price entry `cutlist-price-3-price-entry/`; 7 F4 currency/basis `cutlist-price-4-currency-basis/`; 8 F5 CSV `cutlist-price-5-csv-export/`: use each named `*-orc-plan.md` in its folder and recheck prerequisite integration in group order.
- Group 9 F6 counts `cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-plan.md`; 10 F7 stock dimensions `cutlist-price-7-stock-dimensions/cutlist-price-7-stock-dimensions-orc-plan.md`: both are DRAFT and implementation remains pending; require separately approved plans before implementation; queue specifies 8 → 9 → 10. Recheck prerequisites and integration after earlier groups land. F7 depends on direct price entry, confirmed basis changes and blocked partial-plan CSV decisions from earlier scopes.

### P1 — Candidate reconciliation
- depends_on: none. Own/create `docs/plans/plankplan-next-release/candidate-inventory.md`; ripple tests: none. parallel_safe: no. effort: medium. docs: none.
- Steps: (1) Record exact local HEAD, branch, working tree and timestamp; label cached remote refs and do not fetch as part of this plan. (2) Read current plan statuses, phase run logs and relevant commits, including groups 9 and 10; record proof and outstanding prerequisites for every candidate group. (3) Map each group to its independent authorization, tests and implementation evidence, and identify integration conflicts or omitted work. Do not mutate code or Git.
- Acceptance: every group has an evidence-backed status and dependencies, and unverified items are marked pending. Check: manually compare inventory links and status against current files and commits.

### P2 — Evidence ledger
- depends_on: P1. Own/create `docs/plans/plankplan-next-release/readiness-evidence.md`; ripple tests: none. parallel_safe: no. effort: medium. docs: none.
- Steps: (1) For the exact candidate SHA, record group verification and cross-group save/reload/backup, zero versus absent price, owned stock, basis/currency and verified CSV behavior; link test results rather than infer coverage. (2) Reconcile `docs/plans/3d-workspace/phase-7-evidence.md`: target Windows Chrome/Edge, 1440×900, 1024×768 and 390×844, 200% zoom, themes, reduced motion, actual keyboard/screen reader, recovery/conflict and import/export journeys, and large-fixture performance/resource measures; include browser versions, hardware, budgets and results. Record group 1's 320×480 and 1440×900 light/dark drawer and real project review checks. (3) Run local readiness checks below when prerequisites are satisfied, or record not run with reason and exact SHA. Mark each gate pass, fail, not run or owner-accepted limit, with evidence and decision attribution. A historical jsdom or in-app-browser smoke test cannot stand in for target browsers or actual assistive technology.
- Acceptance: no pass without reproducible dated evidence; failures and gaps visible. Strategy permits the owner to explicitly accept specific limits, not to relabel a missing test as passed; a target browser unable to run Design acceptably triggers reconsideration of including Design. Check: reconcile every open Phase 7 category and commands against the ledger.

### P3 — Decision packet
- depends_on: P2. Own/create `docs/plans/plankplan-next-release/owner-decision-packet.md`; ripple tests: none. parallel_safe: no. effort: medium. docs: none.
- Steps: (1) Summarize candidate, exact SHA, evidence and outstanding risks, including any changes since inventory. (2) If a gate or prerequisite cannot be met, offer owner a specific decision: wait and resolve, explicitly accept named limits where strategy permits, or select a smaller coherent release and revisit evidence. Project data corruption pauses other bets. (3) Record future release procedure and unresolved decisions without executing it: reconcile commits and user-visible changes, propose a dated `YYYY-MM-DD` changelog entry with no version or tags; release-site requires owner approval of full changelog before saving, then local checks, separately authorized dev push and preview, phone check and explicit go-live yes before main fast-forward/push and live verification. Current task gives none of those permissions.
- Acceptance: owner can see exact candidate, blockers, possible acceptances, preview and go-live decisions without confusing proposal approval with release authorization. Check: compare packet to the current release-site skill and deployment guide; do not perform their release steps.

### Overall checks
After separately authorized implementation is complete, on supported Node (`node -v`; 22.22.2+ in 22.x or 24.15+), run `npm run check:deps`, `npm run test`, `npm run lint`, `npm run build`, and `npm run brand:check`; each must pass for readiness, with output and SHA recorded. For visible UI changes, `npm run capture:readme-screenshots` and inspect the light/dark captures, recording any generated changes. Use `npm ci` in a suitable clean checkout when a clean installation needs verification; do not overwrite unrelated work. No checks were run for this planning-only draft. Checks do not replace the manual evidence below.

### Manual checks (owner)
On the proposed candidate, exercise the Phase 7 target-browser matrix, real keyboard and screen-reader flows, recovery/conflict and portable project journeys, and the group 1 drawer and split/manual review scenarios listed in P2. Record browser versions, viewport, hardware, dates and outcomes. Perform the release-site phone preview check only in a separately authorized release flow. These checks do not block the documentation phases; unresolved evidence is shown as a release gate or explicitly accepted limit.

### Risks and open questions
Candidate scope is a recommendation, not proof every fix is ready. Large-fixture performance budgets and hardware are not yet owner-approved; agree them before claiming a pass. Owner decision is needed only if candidate composition changes or specific evidence limits remain; acceptance of this draft does not decide either. Remote state and concurrent plans can change. Phase 7's evidence record is dated 2026-10-23, predating later changes. `STRATEGY.md` also calls for splitting DesignScene and DesignWorkspace as a maintainability bet; record its current status separately from the Phase 7 release evidence gates. Do not infer that these refactors are mandatory release blockers or assume they are complete. A precise release date, changelog text and release action are deferred.

### ADR candidates
None: this is a candidate and evidence workflow, not a durable architecture decision.

### Assumptions to confirm
None. The recommended single candidate is conditional on the stated verification; a smaller candidate is an owner option at release time if readiness cannot be reached.

### Out of scope / do not touch
No implementation, changelog edits, version or date selection, push, merge, tag, deployment, worktree, vault edit, or other Git mutation. Preserve other agents' files. Future implementation and release require their own authorization and applicable plan/skill.

## Run log
### 1. Planned (2026-12-15)

- Native planner requested: gpt-6.1-terra / medium. Spawn accepted. Runtime model and effort metadata unavailable.
- Coordinator configured: gpt-6.2-sol / low. Plan approved under the owner's delegated planning authority.
- Plan time: n/a. Account usage change: +0% session at displayed precision (approximate).

<!-- run-log-end -->
