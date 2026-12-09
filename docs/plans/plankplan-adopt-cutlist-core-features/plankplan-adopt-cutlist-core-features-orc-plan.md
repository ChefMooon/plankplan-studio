---
name: plankplan-adopt-cutlist-core-features
type: orc-plan
status: COMPLETED
impl_time: 55m47s
impl_usage: +30% session, +5% weekly (codex, approximate)
models: [codex/gpt-6.1-terra, codex/gpt-6-luna, antigravity/gemini-4-neon]
source_brainstorm: none
planner: gpt-6.1-sol/low
implementer: codex gpt-6.1-terra medium
dispatch: ctx_6d5ea8f07825
created: 2026-12-09
phases: 5/5
size: M
files: 11
plan_time: 4m22s
plan_usage: +4% session (codex, approximate)
---

# Plan: plankplan-adopt-cutlist-core-features

## Plan (approved)

### Summary

Adopt the stable diagnostics, shared stock pools, and plain-data cut rows in cutlist-core c7e6bf0 behind the existing app adapter. Preserve pinned-stock allocation and CSV output while removing superseded compatibility code.
Keep the library locally packed and absent from both dependency manifests; verify the completed app against the rebuilt tarball.

### Scope and grounding

This is an early adoption of a later Strategy bet by the owner's choice. It aligns with VISION.md's independently verified plans and the existing adapter boundary; it adds no Design, UI, alternative-material, publishing, or strategy scope.

Read-only scouts reviewed docs/ARCHITECTURE.md first, VISION.md, STRATEGY.md, AGENTS.md, ADR 0003, the earlier adoption plan/run log, deployment guidance, changelog, relevant implementation/tests, and the library public API/docs. The planner read only the supplied brief and this plan. Library branch main and HEAD c7e6bf0 were verified by a scout; the app branch must be checked as dev before execution. No runtime checks were run during planning.

Evidence anchors supplied by scouts:
- `core-adapter.ts:72-76` prefilters widthless sheet parts; `:174` edits verifier wording. `sheet.ts:37` contains app missing-width policy, including zero-quantity coverage in `sheet.test.ts:61` onward.
- `combined.ts:7-38` stably puts `stock:` materials first, then reserves owned and purchased stock separately by stock id. `combined.test.ts` currently has two aggregation tests; the existing shared-owned fixture in `part-stock.test.ts:55-63` does not pin allocation across materials.
- `exports.ts:1-130` parses core CSV, enriches generic cost/cutlist columns, then quotes and rejoins it. Existing exports tests cover seven cases, including quoted names, embedded CRLF, unknown stock, and pinned board/sheet filtering.
- Library `src/types.ts:169-184`, `src/project.ts:22-85`, and `src/verify-pools.ts:34-69` define pool inputs, input-order consumption, and independent aggregate verification. `src/output.ts:29-35,99-135` defines CutRow and CSV formatting.

### Overview

| id | goal | file count | step count | parallel_safe | effort hint | size |
| --- | --- | ---: | ---: | --- | --- | --- |
| P1 | Pin allocation and CSV compatibility before migration | 2 | 3 | no | medium | S |
| P2 | Adopt stable diagnostics and core missing-width handling | 4 | 4 | no | medium | M |
| P3 | Move shared inventory allocation into core project pools | 4 | 5 | no | medium | M |
| P4 | Replace CSV parsing with plain-data cut rows | 2 | 3 | no | low | S |
| P5 | Document the new boundary and complete packed-package validation | 3 | 4 | no | medium | M |

Size M · 5 phases · 11 files · 0 parallel_safe · longest chain P1 → P2 → P3 → P4 → P5 · risk medium (allocation order, missing-dimension validity, and byte-level CSV compatibility)

### Design decisions

- Keep core integration and type conversion in `core-adapter.ts`; consumers retain app-facing result types. Reason: preserves the Accepted ADR 0003 boundary.
- Branch exclusively on stable diagnostic codes and preserve partId; use app-owned text where the app already customizes it. Reason: library wording is presentation, not an integration contract.
- Pass all sheet parts to core without width prefiltering; core decides which positive-quantity parts can be placed and independently marks skipped required parts invalid. Reason: this is the new library behavior explicitly requested.
- Preserve the existing zero-quantity missing-width app warning as a narrow presentation policy without filtering the problem or overriding core validity. Reason: core intentionally emits no warning for zero-quantity parts, while the existing app test requires one; keep the app's warning contract without duplicating allocation.
- Allocate shared pools in the exact stable `stock:`-first order used today, retaining each class's existing order. Reason: core consumes shared inventory in input order and has no built-in pin semantics.
- Represent owned quantities and purchase limits only on pool declarations, omitting both fields entirely from pooled stock entries. Reason: even a local ownedQuantity of zero is invalid alongside poolId.
- Keep unlimited purchase limits absent; decrementing or converting absence to zero changes purchasing behavior. Reason: limits apply to purchases separately from owned units.
- Preserve allocation order, app result order, and CSV order explicitly at their existing boundaries; never sort a core ProjectResult before verifying it. Reason: pool reports include ordered material breakdowns and the verifier compares that structure exactly.
- Consume CutRow objects and retain the current app serializer/header/enrichment contract. Reason: removing CSV parsing must not change a byte of exported CSV.
- Add ADR 0004 as a scoped successor to obsolete workaround details, leaving Accepted ADR 0003 untouched. Reason: core ownership of cross-material reservation rules out reintroducing an obvious app-side allocation alternative.

### Phases

#### P1 — Characterize the old behavior

- goal: establish executable compatibility evidence before removing reservation or CSV parsing code.
- depends_on: none
- files owned (modify): `src/lib/planner/combined.test.ts`, `src/lib/planner/exports.test.ts`.
- ripple tests: `src/lib/planner/part-stock.test.ts` and `src/lib/planner/release-readiness.test.ts`.
- steps:
  1. Inspect fixture builders and touched-symbol callers; add a pinned `stock:` group plus a legacy group in different materials sharing one real stock id, with legacy input first, proving pinned allocation happens first. Exercise board and sheet paths using non-tied deterministic fixtures.
  2. Add allocation cases for owned=1/purchase limit=0, exhausted finite purchase limits, owned plus separately limited purchases, and absent purchase limit. Pin per-material plans, ownedUsed, stockCount, costs, warnings and verification, not just totals. Add a small test-local sequential reservation oracle reproducing the existing loop for these fixtures; it must remain test-only after migration.
  3. Pin exact CSV strings before implementation changes, covering existing cases plus multiple material ordering, generic Unspecified cost, cutlist association, unknown stock fallback, commas/quotes/CRLF, rotated sheets, empty output and no extra trailing newline. Derive expectations from passing current behavior and retain them after migration.
- acceptance: the new characterization cases pass against the existing loop/parser; each scarcity fixture would fail if the pinned-first ordering or purchase-versus-owned accounting changed. Additional edge-case breadth is proposed, not from user.
- checks: `npm run test -- src/lib/planner/combined.test.ts src/lib/planner/exports.test.ts src/lib/planner/part-stock.test.ts src/lib/planner/release-readiness.test.ts`.
- parallel_safe: no
- effort hint: medium
- docs: none; no implementation behavior changes in this phase.

#### P2 — Stable codes and missing dimensions

- goal: remove English-message matching and width prefiltering while preserving app warning presentation.
- depends_on: P1
- files owned (modify): `src/lib/planner/core-adapter.ts`, `src/lib/planner/core-adapter.test.ts`, `src/lib/planner/sheet.ts`, `src/lib/planner/sheet.test.ts`.
- ripple tests: `linear.test.ts`, `linear.performance.test.ts`, `part-stock.test.ts`, `release-readiness.test.ts`, and the three cut-plan component tests listed below, all under their existing paths.
- steps:
  1. Search all adapter/caller branches for diagnostic message comparisons, substring checks, replacements and missing-width side channels. Replace each semantic branch with documented code matching, including cross-section-undersize/cross-section-unverified, missing-price and missing-width. Preserve structured partId and retain app-owned presentation text where needed; do not require library and app wording to match.
  2. Send every sheet part through the core problem conversion; delete missingWidthParts filtering and the sheet early-continue that bypasses core for a required widthless part. Translate the core missing-width warning to the existing app-facing warning exactly once per affected part.
  3. Retain only the zero-quantity widthless app warning policy where core emits none; do not mark that case invalid. For positive-quantity missing dimensions, retain core verification failure and allow valid remaining parts to be planned; do not suppress quantity/verifier errors by parsing messages.
  4. Add tests with changed message wording but the same code, required widthless parts alongside valid parts, zero-quantity widthless parts, missing-length propagation, and stricter zero-quantity/grain-lock verifier diagnostics where reachable through the adapter. Existing display assertions should assert app-owned text or structured codes rather than normalized core English.
- acceptance: no semantic message-text dependence remains in the touched integration; the library receives widthless parts; required skipped parts make verification invalid; zero-quantity compatibility and existing missing-price text remain covered.
- checks: `npm run test -- src/lib/planner/core-adapter.test.ts src/lib/planner/sheet.test.ts src/lib/planner/linear.test.ts src/lib/planner/linear.performance.test.ts src/lib/planner/part-stock.test.ts src/lib/planner/release-readiness.test.ts src/components/cutlist/CutPlanSummary.test.tsx src/components/cutlist/LinearCutDetails.test.tsx src/components/cutlist/SheetCutOrder.test.tsx`.
- parallel_safe: no
- effort hint: medium
- docs: none in this phase; adapter behavior documentation is updated in P5.

#### P3 — Shared project stock pools

- goal: replace app sequential reservation with one core optimizeProject call and independent pool verification.
- depends_on: P2
- files owned (modify): `src/lib/planner/core-adapter.ts`, `src/lib/planner/core-adapter.test.ts`, `src/lib/planner/combined.ts`, `src/lib/planner/combined.test.ts`.
- ripple tests: `src/lib/planner/part-stock.test.ts`, `src/lib/planner/exports.test.ts`, `src/lib/planner/release-readiness.test.ts`, and cut-plan component tests.
- steps:
  1. Trace prepared material/stock identities and record all exceptions before applying pooling to every shared real stock. Use actual stock identity for sharing across pinned and legacy materials; preserve generic synthetic group isolation and board/sheet kind boundaries. Do not merge distinct stock by label or dimensions.
  2. Build ProjectProblem materials through the adapter, using the existing stable stock-first allocation order. Declare one compatible pool per shared inventory identity, copy ownedQuantity and optional quantityLimit there, and strip both local count properties from pooled board/sheet entries. Ensure at most one reference to a given pool within a material and deterministic pool declaration order.
  3. Call optimizeProject once; translate material results back into the app's existing shape and order, including totals and diagnostics. Keep the original core problem/result pair intact for verifyProjectPools; honor core aggregate validity and pool codes. Handle invalid project input returning no material results without crashing or claiming success.
  4. Run the P1 oracle/fixture comparisons against the new path before deleting the production used/reservation loop. Preserve existing order wherever externally observed; do not expose pool report ordering as a new UI or CSV policy.
  5. Add adapter tests for absent purchase limits, zero-owned pooled stock with omitted local counts, pool identity/kind isolation, deterministic report ordering, and invalid pool input. Recheck all optimize callers/imports; no new public barrel is needed because core exports already exist.
- acceptance: production combined.ts contains no cross-material inventory decrement loop; P1 parity passes for both stock kinds, including pinned-first allocation and separate owned/purchased caps; invalid core/pool verification cannot become an app-valid plan.
- checks: `npm run test -- src/lib/planner/core-adapter.test.ts src/lib/planner/combined.test.ts src/lib/planner/part-stock.test.ts src/lib/planner/exports.test.ts src/lib/planner/release-readiness.test.ts src/components/cutlist/CutPlanSummary.test.tsx src/components/cutlist/LinearCutDetails.test.tsx src/components/cutlist/SheetCutOrder.test.tsx`.
- parallel_safe: no
- effort hint: medium
- docs: none in this phase; obsolete reservation descriptions are replaced in P5.

#### P4 — Plain-data CSV enrichment

- goal: delete parse-and-enrich workaround while preserving the exported CSV bytes.
- depends_on: P3
- files owned (modify): `src/lib/planner/exports.ts`, `src/lib/planner/exports.test.ts`.
- ripple tests: `src/lib/planner/part-stock.test.ts`; inspect the route export caller `src/routes/projects.$projectId.cutlist.tsx` without changing its UI/API.
- steps:
  1. Replace formatCutCsv plus local CSV parsing with cutRows/CutRow for each existing export problem/result association. Retain existing plan/material iteration order and pair rows to each plan's cut/placement sequence for cutlist attribution.
  2. Apply generic Unspecified buy cost and existing stock/name fallbacks to row fields; map the eleven core columns plus existing app additions through the current quote-all-cells CRLF serializer. Explicitly convert rotated boolean to existing yes/no and preserve blank board coordinates, header order and newline behavior. Remove parser and unused imports.
  3. Run all P1 exact-string fixtures and existing exports tests; compare exact strings rather than reparsing both outputs, which could hide serialization drift.
- acceptance: CSV is byte-identical for the characterized cases and all existing export behavior; production no longer parses library-generated CSV.
- checks: `npm run test -- src/lib/planner/exports.test.ts src/lib/planner/part-stock.test.ts`.
- parallel_safe: no
- effort hint: low
- docs: none in this phase; export boundary documentation is updated in P5.

#### P5 — Documentation and packed-tarball proof

- goal: explain durable integration changes and verify the complete app against the packed library.
- depends_on: P4
- files owned: modify `docs/ARCHITECTURE.md`, `CHANGELOG.md`; create `docs/decisions/0004-adopt-core-stock-pools-and-output-rows.md`.
- ripple tests: dependency guard and all planner/export consumers via the overall checks.
- steps:
  1. Update Architecture Optimize and Import/export sections to describe code-based translation, core-owned shared pools/verification, retained app presentation policies, and CutRow enrichment. Remove claims that core cannot share inventory. Preserve the app/core boundary and local dependency rule.
  2. Add a concise dated changelog entry using the existing dated-heading style and actual implementation date; do not invent a release/version. No DESIGN.md change: no UI controls or visuals change. No HOW-TO-DEPLOY.md change: existing packed-install steps remain correct and unchanged.
  3. Write ADR 0004 with context, decision, alternatives and consequences; describe core pool allocation plus adapter ordering as the successor to the first-adoption reservation workaround and reference ADR 0003 without editing it. Reconfirm 0004 is unused before writing; if concurrent work claimed it, ask the coordinator for the filename rather than touching other files.
  4. Execute the overall package/install/check procedure below. Inspect final changed-file scope and dependency-manifest diffs read-only; record exact results and any validation gaps in the implementation report/run log when the coordinator permits that normal execution artifact.
- acceptance: docs match verified implementation; Accepted ADR 0003 is unchanged; all overall checks pass with an extracted packed package and unchanged dependency manifests.
- checks: overall commands below; no redundant extra full-suite run.
- parallel_safe: no
- effort hint: medium
- docs: `docs/ARCHITECTURE.md` Optimize and Import/export; `CHANGELOG.md` dated entry; new ADR 0004.

### Overall acceptance criteria

1. Scope 1: stable codes drive all warning/error mapping; no semantic dependency on message wording remains in the adapter/callers.
2. Scope 2: no sheet width prefilter remains; core emits required-part missing-width diagnostics and invalid verification; the app retains its user-facing warning and zero-quantity compatibility policy.
3. Scope 3: stockPools/optimizeProject replace production reservation; focused before/after parity tests prove pinned-first cross-material allocation and owned versus purchase-limit semantics.
4. Scope 4: cutRows replaces CSV parsing; existing and added exact-byte fixtures pass.
5. Scope 5 and dependency constraint: Architecture, changelog and new ADR reflect the boundary; full app tests, lint, build and check:deps pass against the rebuilt packed tarball; package.json and package-lock.json remain unchanged with no local library reference.
6. Additional robustness cases (invalid pool input, deterministic output order, empty CSV, code-preserving wording changes) are proposed, not from user.

### Overall checks and package procedure

Run from the existing app checkout on dev; verify current branch with `git branch --show-current` and inspect `git status --short` before changing anything. Preserve unrelated work. Read-only library inspection should confirm main/c7e6bf0; do not switch branches or modify library source. Building/packing its existing source is the authorized packaging step.

PowerShell, library directory `<path-to-cutlist-core>`:

```powershell
npm run build
```

PowerShell, app directory:

```powershell
New-Item -ItemType Directory -Force .local-packages
npm pack "<path-to-cutlist-core>" --pack-destination "./.local-packages"
```

Only if the currently installed core is linked, run `npm unlink --no-save @chefmooon/cutlist-core`. Then:

```powershell
npm install --no-save "./.local-packages/chefmooon-cutlist-core-0.1.0.tgz"
Get-Item node_modules/@chefmooon/cutlist-core | Select-Object FullName,LinkType,Target
npm run check:deps
npm run test
npm run lint
npm run build
git diff -- package.json package-lock.json
git diff --check
```

Install the packed package before P2 checks that require its new exports; repeat packing/installing only if the installed package is stale. Confirm pack output names the expected version/file and that the installed package is extracted rather than a symlink. Confirm `.local-packages` artifacts are ignored and no tarball is staged; inspect manifest contents and diffs for any `file:`/`link:` dependency reference. Do not commit either manifest or local package artifacts. If npm unexpectedly alters tracked manifests, stop and report the exact diff rather than resetting unrelated state. check:deps passing establishes the deployment dependency guard; tests establish behavior, lint establishes static style, and build establishes TypeScript/bundle integration. Run the full suite once after P4/P5 changes; phase commands remain focused.

Planning performed no install/build/tests, so none of these checks is yet verified. The Node runtime must satisfy repository jsdom requirements (22.22.2+ in 22.x, or 24.15+). No README screenshot regeneration is required because this scope has no visible UI change.

### Manual checks (owner)

None required to authorize implementation or prove algorithm/CSV parity. No publication or production deployment is part of this task; the local-only dependency remains unsuitable for main until the separate published-package path is approved.

### Risks and open questions

- Core intentionally ignores zero-quantity missing dimensions, unlike the app's existing warning policy; retain the narrow app presentation warning without passing filtered problems or changing core validity.
- Core plans valid remaining parts when another required part lacks dimensions and marks verification invalid. Existing tests that expect a whole material to be skipped must be updated specifically for this mandated behavior, retaining the app warning text.
- Pool reports are ordered, include zero-use references, and are independently verified. Reordering a core result before verification can create false mismatches; preserve the original pair.
- Pooled stock cannot also carry local ownedQuantity/quantityLimit, including zero. Duplicate references within a material and mixed board/sheet identities can invalidate the entire project and return empty materials; test defensive translation.
- Library stricter zero-quantity and grain-lock diagnostics may expose existing malformed fixtures. Fix only app translation/fixtures that violate documented contracts; record suspected library defects for the owner, never patch the library here.
- Library source branch/commit and API were scout-verified; app runtime parity and packaging remain unverified until execution. No confirmed library defect was found.
- Open design questions: none. If implementation uncovers a required user-visible choice outside this scope, ask the coordinator instead of guessing or expanding the plan.

### ADR candidates

- ADR 0004: core owns shared inventory allocation/verification and raw cut rows, while the app owns pinned material ordering, presentation and CSV enrichment. Meets the alternative-ruling-out/future-reopening tests: rules out retaining a second app reservation algorithm or parsing formatted CSV. Final phase P5 writes the new ADR; Accepted ADR 0003 remains untouched.

### Assumptions to confirm

None. Existing allocation and CSV behavior is characterized rather than inferred; missing-dimension core behavior is explicitly required by scope, with the existing app warning retained.

### Out of scope / do not touch

No library source edits, publishing, UI/Design changes, strategy changes, dependency declaration/lockfile changes, edits to Accepted ADR 0003, worktrees, commits, pushes, merges, tags, branch switches, stashes, resets or git config changes. Never place a local dependency reference on main, which auto-deploys. Preserve unrelated work. Implementation ownership is limited to the eleven files enumerated above; ask the coordinator before expanding it.

## Run log

### 1. Planned (2026-12-09)
- Planner: gpt-6.1-sol/low (Codex worker); scouts: gpt-6-luna/medium x3
- plan_time: 4m22s
- plan_usage: +4% session (codex, approximate)

### 2. Implementer started (2026-12-09)
- Requested: codex gpt-6.1-terra medium (from instruction); dispatch ctx_6d5ea8f07825
- Pre-start usage: codex session 46%, weekly 86%

### 3. Implementer report (2026-12-09)
- STATUS: done
- PHASES: P1 luna_phase_1 medium; P2 luna_phase_2 medium; P3 luna_phase_3 medium; P4 luna_phase_4 low; P5 luna_phase_5 medium; all completed
- FILES CHANGED: src/lib/planner/{combined,core-adapter,sheet,exports}.ts and their .test.ts files; docs/ARCHITECTURE.md; CHANGELOG.md; docs/decisions/0004-adopt-core-stock-pools-and-output-rows.md
- CHECKS RUN: focused phase suites, typecheck, lint, check:deps, build, diff check passed; full suite passed twice (80 files, 496 tests); an initial P4 build failure (union type) was fixed
- DEVIATIONS: none
- OPEN ISSUES: none (no manual checks in plan); manifests unchanged; changes uncommitted
- MODELS: gpt-6.1-terra medium orchestrator, gpt-6-luna workers (subagent identities reported as unverified at runtime)
- cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=55m47s usage=+30% session, +5% weekly

### 4. Review started (2026-12-09)
- Reviewer: antigravity gemini-4-neon medium (from instruction); dispatch ctx_d1de29ecf539
- Pre-start usage: Gemini Models weekly 71%, five-hour 31%

### 5. Review report (2026-12-09)
- VERDICT: clean; findings: none; nothing dropped
- CHECKS RUN: check:deps, full suite (80 files, 496 tests), lint, build, diff --check all passed; manifests unchanged; ADR 0003 untouched; installed core is extracted
- NOT REVIEWED: re-pack/re-install of the tarball; manual browser check (no UI change)
- Coordinator note: src/routeTree.gen.ts now shows as modified (31/31 lines, import and declaration reordering), written at 16:58 during the review's build; outside the plan's 11 files; sent to the outer coordinator, not yet changed
- cost: stage=review harness=antigravity model=gemini-4-neon/medium time=9m07s usage=+9% session (five-hour), +2% weekly

### 6. Completed (2026-12-09)
- Built: cutlist-core stable diagnostic codes, core-owned missing-width handling, shared stock pools, and CutRow-based CSV export; Architecture, changelog and ADR 0004 updated
- Files changed: 11 (src/lib/planner/{combined,core-adapter,sheet,exports}.ts and tests, docs/ARCHITECTURE.md, CHANGELOG.md, docs/decisions/0004-adopt-core-stock-pools-and-output-rows.md)
- Checks: full suite (80 files, 496 tests), lint, build, check:deps, diff --check passed; package.json and lockfile unchanged
- Review: one round, clean, no fixes. On the outer coordinator's answer (A), src/routeTree.gen.ts (reorder only) was restored with git restore
- Open issues: none. The packed tarball dependency stays local-only and is not suitable for main
- Models: codex gpt-6.1-terra/medium (subagents gpt-6-luna, identities unverified); antigravity gemini-4-neon/medium
- Cost summary (size M):
  - plan: codex gpt-6.1-sol/low, 4m22s, +4% session
  - implement: codex gpt-6.1-terra/medium, 55m47s, +30% session, +5% weekly
  - review: antigravity gemini-4-neon/medium, 9m07s, +9% five-hour, +2% weekly
  - total time: 69m16s
- Commit: approved by the owner and committed on dev (not pushed)

<!-- run-log-end -->
