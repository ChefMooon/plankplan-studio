---
name: cutlist-price-5-csv-export
type: orc-plan
status: COMPLETED
source_brainstorm: docs/plans/cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-brainstorm.md
planner: gpt-6.3-astra/low
implementer: codex gpt-6.1-terra medium
dispatch: ctx_4852c61fb800
created: 2026-12-14
phases: 2/2
size: M
files: 6
plan_time: n/a
plan_usage: n/a
review: clean
reviewer: antigravity/gemini-4-hydrogen
review_rounds: 2
findings: 0
fixed: 0
dropped: 0
fix_cats: {}
fix_roots: {}
---

# Plan: cutlist-price-5-csv-export

## Plan (approved)

### Scope

**Work Queue item 21 · group 8 · F5 High.** Download only verified, nonempty shop plans. Identify project currency and cents before download and in column five. See the [brainstorm](cutlist-price-5-csv-export-orc-brainstorm.md) and [review F5 and P5](../cutlist-price-review/cutlist-price-review-review-plan.md).

**Aligned, not in current strategy.** The vision calls for verifiable shop outputs under local user control. The price-entry bet is related but does not explicitly list CSV. Preserve manual planning, warnings and user-entered amounts. Exclude other findings, schema, package internals, optimization changes, Design, print, modifiers, remote services and deployment.

### Overview

| ID | Goal | Files | Steps | parallel_safe | Effort | Size |
| --- | --- | ---: | ---: | --- | --- | --- |
| P1 | Identify currency and cents in CSV | 3 | 3 | no | low | M |
| P2 | Gate downloads and explain availability | 4 | 4 | no | medium | M |

Size M · 2 phases · 6 files · 0 parallel_safe · longest chain P1 → P2 · risk medium (header compatibility and partial downloads)

### Prerequisites and evidence

At dev 8b1a6c1 the four preceding plans under docs/plans are APPROVED at 0/2 each. Before P1 verify implementation in order, recheck changed anchors and stop for missing prerequisites. Do not implement them here.

- Group 4, cutlist-price-1-preserve-drafts, establishes the route harness and draft protection. T is absent today.
- Group 5, cutlist-price-2-clear-optional-values, adds clear/save and JSON backup failure/retry coverage. Preserve that independent action.
- Group 6, cutlist-price-3-price-entry, establishes real blank/zero and owned-only behavior. Use its proven fixtures.
- Group 7, cutlist-price-4-currency-basis, is the direct dependency. Use the committed project during pending relabel and after cancellation. Confirmed relabel changes the heading without conversion.

R = `src/routes/projects.$projectId.cutlist.tsx`, T = `src/test/cutlist-route.test.tsx`, H = `CHANGELOG.md`. R:224–232 currently collapses throws and absent selection to null. R:328–331 and 437 allow invalid results through. planning-scope.ts scopes parts and combined.ts propagates failed pool verification into mixed validity. Follow docs/ARCHITECTURE.md import/export boundaries. Its test inventory predates the planned harness.

### Design decisions

- Owner decision settled. Keep partial cuts and warnings on screen and block detached partial CSV, including a flagged partial file. Only the route knows verification status. Preserve the formatter's partial-array contract.
- Use one render-derived eligibility result for the button and handler to prevent drift. Require scoped project, mixed validity and some linear cuts or sheet placements. A plan container alone proves nothing. Generic rows with unspecified prices remain eligible when verified.
- Keep all twelve columns in place. Generate `Buy cost (CAD cents)` with the current currency code per call, including USD, EUR and GBP using the same cents convention. Exact header matchers must adapt.

### UI spec

Follow docs/DESIGN.md shared controls. Retain the native secondary compact “Export CSV” button and its position among the four actions. Use native disabled and aria-describedby="cutlist-csv-help". Put one visible, wrapping paragraph with that id inside .cutlist-action-row after .cutlist-export-actions, outside the mobile two-column grid. Use existing utilities for full width, min-width zero, small text and var(--pp-text). Keep it in the existing print-hidden action area. Preserve keyboard order and visible focus. No new CSS file, overlay, portal, sticky element, tooltip-only help or color-only indication.

Always show “CSV buy cost is in CAD cents.” with the committed code substituted. Append the first applicable message in order, clearing obsolete text immediately. Use role="alert" on the failure or invalid message only.

1. No selection — “Select a cutlist to export CSV.”
2. Planner threw — “Planning failed. Check the project before exporting CSV.”
3. Failed verification — “CSV unavailable. Review the plan warnings before exporting.”
4. Verified without cuts — “There are no cuts to export.”
5. Eligible — no additional message.

### P1 · Identify currency and cents in CSV

depends_on: group 7 implemented · parallel_safe: no · effort hint: low · ui: no
Modify `src/lib/planner/exports.ts`, `src/lib/planner/exports.test.ts` and H.
docs: H, Unreleased → Changed, explain the fifth heading change and unchanged values and positions.

1. Update independent exact HEADER expectations including the mixed generic board and paid sheet case. Alternate CAD, USD, EUR, GBP and CAD on successive calls, comparing complete header and unchanged cells. Include empty-array output.
2. Replace the static header at exports.ts:8–10 with a fresh array in exportCutCsv using project.currency. Preserve cutRows, rowToCsv, quoting, CRLF separators and no trailing terminator.
3. Record compatibility in H. Retain partial fitting-rail formatter coverage, pinned and unknown stock, multiline names, rotation and cutlist attribution. Check generic ripple assertions without changing them.

Acceptance — Only column five's heading changes. Paid 2500 remains 2500, numeric zero remains zero and generic cost remains Unspecified. No currency leaks across calls.

Checks, sequentially including ripple coverage

```sh
npx vitest run --maxWorkers=2 src/lib/planner/exports.test.ts
npx vitest run --maxWorkers=2 src/lib/planner/part-stock.test.ts
```

### P2 · Gate downloads and explain availability

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: yes
Modify R, T, `docs/DESIGN.md` and H.
docs: DESIGN Shared controls, document availability and visible units. Extend H's P1 entry with the verification and nonempty requirement.

1. In R's existing memo distinguish no selection, caught failure and success without storing stale results. Preserve dependencies, acknowledgments, filtered planningProject and CutPlan fallback. Derive the ordered UI states above using mixedResult.valid and some board.cuts.length > 0 or sheet.placements.length > 0 across the two plan arrays.
2. Bind disabled and guard downloadCsv before formatting or creating a Blob using that same eligibility result. Pass only the current scoped project and its two arrays. Preserve filename, MIME, URL cleanup, JSON retry, import and print. Apply the UI spec and document it.
3. Extend T via user-event. Exercise deselecting all combined lists, a selected empty list, fitting plus oversize rails, unpriced unowned stock, thrown optimization and failed pool verification with placed cuts. Use real planning where possible, narrowly mock the throw and pool failure, restore after each case. Assert reason, accessible description, disabled state, zero CSV Blob/object URLs and anchor clicks before separately exercising JSON. Check fitting cuts and partial warnings remain. Inspect the handler guard separately since disabled clicks alone cannot prove it.
4. Exercise board-only, sheet-only and mixed generic/paid success. Capture one Blob per activation, read bytes via FileReader, verify MIME, filename, revoked URL, exact heading, Unspecified and 2500, originating list and exclusion of unselected parts. Test valid → blocked → valid scope changes and pending, cancelled and confirmed currency changes. Check the help and downloaded heading agree each time export is available.

Acceptance — All blocked states prevent downloads and retain independent JSON access. Keyboard activation exports the current verified selection once. No stale rows or currency survive changes.

Checks, sequentially including ripple coverage

```sh
npx vitest run --maxWorkers=2 src/test/cutlist-route.test.tsx
npx vitest run --maxWorkers=2 src/components/cutlist/CutPlanSummary.test.tsx
```

UI check — Run npm run dev locally. At 320×480 and 1280×800 in both themes, use long project and list names, inspect empty selection, empty list, partial and ready states. Check wrapping, readable help, reachable JSON, Tab focus without clipping or overlap, no horizontal overflow and Enter download when enabled. Verify injected failures in T.

### Acceptance criteria (overall)

A verified selection with actual cuts downloads labeled, correctly scoped CSV. Empty, failed and partial selections cannot download. The editor still shows available work and warnings. Exact row formatting and JSON backup behavior survive.

### Checks (overall)

Prove new assertions fail before each fix. Run focused commands above one file at a time. After the visible change run `npm run capture:readme-screenshots` and inspect both themes, reporting any generated differences outside the six owned files separately. Run `npm run test -- --maxWorkers=2`, `npm run lint`, `npm run build` and `git diff --check` sequentially once. Require passing tests, clean lint and whitespace, successful type checking and bundle. No release or push.

### Manual checks (owner)

None required.

### Risks and open questions

External consumers matching “Buy cost” literally need the documented update. Their inventory is unknown. Recheck T after prerequisites land. No unresolved owner choices. The brainstorm's partial-export question is closed by the recorded decision.

### ADR candidates

None. Existing app-owned assembly and route eligibility boundaries suffice.

## Run log

### 1. Planned (2026-12-14)

Owner approved the plan. Planner gpt-6.3-astra/low. No scouts. Planning time and usage n/a. Implementation has not started.

### 2. Implementer started (2026-12-16)

Recheck against code: no conflict (plans 1-4 committed; route anchors shifted only). Owner approval via Gina 2026-12-16. Codex gpt-6.1-terra medium, dispatch ctx_4852c61fb800, run run_ab8e1989fded. Pre-start usage: codex session 38%, weekly 74%. Worker told to do P1 only, one commit per verified phase by coordinator. Reviewer: antigravity gemini-4-hydrogen (read-only).

### 3. P1 implementer report (2026-12-16)

STATUS done. P1 via luna_phase_1 (requested gpt-6-luna low; runtime identity unverified). Files: exports.ts, exports.test.ts, CHANGELOG.md. Checks: exports tests 12/12, part-stock 5/5, typecheck, lint (one existing hook warning), diff check pass. Negative control: 8 failures before the change. No deviations. Orchestrator launched as gpt-6.1-terra/medium (matches request).
cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=4m10s usage=+2% session, +1% weekly

### 4. P1 review started (2026-12-16)

Reviewer antigravity gemini-4-hydrogen high, read-only, P1 scope.

### 5. P1 review and commit (2026-12-16)

Hydrogen (gemini-4-hydrogen high, dispatch ctx_082182550bed): VERDICT clean, no findings; ran exports 12/12 and part-stock 5/5, diff check, LF check. P1 committed ab6ab4f.

### 6. P2 sent to implementer (2026-12-16)

Same Codex session, P2 only.

### 7. P2 implementer report (2026-12-16)

STATUS partial. Route gate, help text, DESIGN.md, CHANGELOG done; full suite 84 files/633 tests, build, lint, typecheck, CutPlanSummary 6 passed. Missing: mixed/keyboard/bytes/transition tests, per-behavior negative controls, viewport check (browser host unavailable). Deviation: conflict-alert queries in cutlist-route.test.tsx updated for the new alert role. Screenshot capture changed docs/images/home-dark.png and home-light.png (to restore by coordinator). Fix round 1 sent to the same implementer for the missing acceptance items.
cost: stage=implement harness=codex model=gpt-6.1-terra/medium

### 8. P2 fix round 1 result (2026-12-16)

STATUS partial. Added artifact, blocked-state, transition, keyboard tests; full suite 84 files/635 tests, typecheck, lint, diff check pass. Gaps: handler-guard negative control did not detect guard removal; JSON not proven per blocked case; Blob not spied; transitions not downloaded at every state; negative controls only for validity, empty cuts, help currency. Fix round 2 sent (last before stopping).

### 9. Stopped after second P2 fix round (2026-12-16)

Fix round 2 result: STATUS partial. Handler-guard negative control now fails on guard removal; transition downloads cover all requested states; full suite 84 files/635 tests, route 79, CutPlanSummary 6, typecheck, lint, diff check pass. Remaining gaps: initial and restored-valid downloads do not assert the heading; oversize state does not separately exercise JSON; per-behavior negative controls incomplete; 320x480/1280x800 viewport check not done (browser host unavailable). Stopped per rule (second failed fix). P1 committed ab6ab4f; P2 changes left uncommitted and unreviewed in route, cutlist-route.test.tsx, DESIGN.md, CHANGELOG.md. docs/images home-dark/light pngs changed by the screenshot capture were restored with git checkout.
cost: stage=fixes harness=codex model=gpt-6.1-terra/medium

### 10. Final P2 fix round authorised (2026-12-16)

Coordinator allowed one more round for the three remaining gaps; sent to the open Codex session. Then checks, Hydrogen review, commit by explicit paths if clean.

### 11. Final P2 fix round result, stopped (2026-12-16)

STATUS partial. Added initial/restored heading assertions, oversize JSON and valid-alert checks. Full suite 84 files/635 tests, route 79, CutPlanSummary 6, lint, build, diff check pass. Negative controls shown for empty reason, description wiring, alert role, mixed bytes, duplicate keyboard export, unscoped rows, confirmed currency, guard, invalid gating. Not shown: thrown and failed-verification reason messages, separate board and sheet bytes, pending and cancelled currency. Browser host not retried (UI viewport check open). Stopped per coordinator rule (round left P2 unclean); no Hydrogen review of P2 run, nothing committed for P2.
cost: stage=fixes harness=codex model=gpt-6.1-terra/medium

### 12. P2 review and commit (2026-12-16)

Hydrogen (gemini-4-hydrogen high, ctx_eb4e209d59b2): VERDICT clean, no real defects; route 79/79; optional test-strength notes only. Coordinator re-ran full suite 84 files/635 tests, tsc -b, eslint, diff check clean. P2 committed. docs/images pngs restored.
Open checks: negative controls not shown for thrown/failed-verification reasons, separate board and sheet bytes, pending/cancelled currency; 320x480 and 1280x800 browser check not run (browser host unavailable).

<!-- run-log-end -->
