You are reviewing the cutlist tool and its price entry in PlankPlan Studio (a local-only React 19 + TypeScript + Vite + TanStack Router + Vitest planner for woodworking cutlists). Find real defects and high-value improvements, and return one report that is also an implementation plan a different engineer agent, with no other context, can build without reading the repository again. Do not implement anything.

Focus: the current release bet in STRATEGY.md, "Make price entry unambiguous" (serves the vision principle "The user owns every number"), and the cutlist tool as the stable core of a first honest release. Correctness and trust of cost numbers come first, then usability and accessibility of the cutlist screens, then maintainability.

## Hard rules
- Modify no existing file. The only file you may create is docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md (create the folder if needed; the prompt file next to it already exists).
- No git write commands, no installs, no commits, no code changes anywhere.
- Allowed commands: read-only git (status, log, rev-parse, diff, blame), `npm run lint`, and `npx vitest run --maxWorkers=2 <path>` for one test file or folder at a time. Never run `npm run build`, `npm run test:watch`, `vitest` without `run`, `vite`, or any dev server. Never pass `-u`, `--update`, `--coverage`, `--watch` or `--ui`. Run at most one test command at a time.
- First record the branch, `git log -1 --format=%h` and whether `git status --porcelain` is empty. Expected: branch dev, commit 6f9f4da, clean. If not clean, list the changed files in the header and continue.

## Scope
In scope:
- src/components/cutlist/ (CutPlan.tsx 651 lines, CutlistManager.tsx, LinearCutDiagram.tsx, MaterialTypeIcon.tsx, MaterialTypeToggle.tsx, MaterialsStockEditor.tsx 497, PartDisclosure.tsx, PartSizeSettings.tsx, PartsEditor.tsx 564, PlanningScopeControls.tsx, QuickActions.tsx, SheetCutDiagram.tsx, StockCreationForm.tsx, cutPlanMotion.ts, editorTypes.ts, groupCutPlans.ts, cutlist-manager.css, planning-scope.css)
- route: src/routes/projects.$projectId.cutlist.tsx (453 lines), path /projects/$projectId/cutlist
- src/lib/planner: combined.ts, core-adapter.ts, cutlists.ts, exports.ts, linear.ts, model.ts, part-stock.ts, sheet.ts, stock-presets.ts, storage.ts, planning-scope.ts, editor-order.ts, serialization.ts, recovery.ts, repository.ts, repository.indexeddb.ts
In scope only at the boundary: @chefmooon/cutlist-core 0.1.0. It owns optimization, verification, unit and board-foot math and cut rows. Review how the app calls it and maps data (src/lib/planner/core-adapter.ts, combined.ts, exports.ts, linear.ts, model.ts, sheet.ts), not the package internals.
Out of scope: the Design workspace and 3D scene (src/components/design/, src/lib/planner/design/, route projects.$projectId.design.tsx), the design-preview and about routes, src/components/ui/ except where the cutlist uses it, and src/index.css. Report an out-of-scope problem only if an in-scope code path triggers it.
Skip work already planned, glance at folder names only: docs/plans/3d-workspace, design-review-data-safety, design-review-matching-perf, design-workspace-edit-safety, design-tool-review, cutlist-print-improve, number-stepper-modifiers, plankplan-adopt-cutlist-core, plankplan-adopt-cutlist-core-features, plankplan-published-cutlist-core. The print view and NumberStepper steps and modifier keys were just changed (commits 6f9f4da and 246eec0); do not re-review those changes.

## Read first (you, directly)
1. VISION.md and STRATEGY.md. VISION.md headings: "The plan minimizes cost, and says when it cannot be trusted", "The user owns every number", "The cutlist works without a model", "Projects belong to the user", "The shop is where it is read", "Scope". STRATEGY.md headings: "Current focus", "Bets" (with "Make price entry unambiguous", "Close the release evidence gaps", "Keep Design usable and maintainable"), "Not now", "Change triggers", "Current facts". A recommendation aligns if it serves a VISION heading or one of the three bets. It conflicts if it matches a bullet under "Not now" (lasso selection, alternative materials per part, downloadable PDF, accounts and cloud sync, tiers and billing) or contradicts a VISION heading. Mark conflicts "conflicts with vision" and name the heading or bullet; do not drop them silently.
2. AGENTS.md; docs/ARCHITECTURE.md section "4. Data and storage"; docs/plankplan-studio-data-persistence-contract.md sections "Portable project schema", "Validation and draft readiness", "Versions and migration" (its schema states `price?: Money; // missing means unknown, not zero`); docs/DESIGN.md section "Shared controls" (SegmentedControl, MaterialTypeToggle, MaterialTypeIcon, NumberStepper) for the cutlist UI. Read only the parts needed. docs/decisions/ holds ADRs 0001 to 0004; read one only if a finding touches its decision.
Known facts to verify, not to assume: STRATEGY.md says new stock from a preset has a blank price, the stepper can invent a price on a blank field, and a price of 0 and no price behave the same; src/lib/planner/part-stock.ts uses a placeholder "price unspecified" stock with price {cents: 1}; src/lib/planner/combined.ts zeroes cost for generic stock. Confirm or refute each with code.

## Context-gathering pattern (mandatory)
Your time is expensive. Gather context only this way.
Step 1, breadth, delegated: spawn at most five subagents on gpt-6.1-terra at medium effort, in parallel, one narrow location question each, limited to the in-scope paths. Each returns at most 15 lines in exactly this format and nothing else:
  path:startLine-endLine | signature or symbol | core|peripheral | one-line reason
No opinions or verdicts. Scouts:
  a. Price and money flow: every place a price, cost or Money value is created, defaulted, parsed, validated, displayed or zeroed (UI inputs, presets, models, adapter, combined cost, exports).
  b. Stock and parts entry: components and handlers where the user creates or edits stock, parts and quantities (MaterialsStockEditor, StockCreationForm, PartsEditor, NumberStepper call sites in the cutlist area).
  c. Core boundary and computation: where the app calls @chefmooon/cutlist-core and maps its results, and where missing-price or unverified plan states are produced and shown.
  d. Persistence: where cutlist and stock state is saved, loaded, migrated or recovered (storage, serialization, recovery, repository files) and the route's load and save calls.
  e. Tests as locations: test files for the in-scope modules with the modules each imports, and in-scope modules no test imports (known candidates: MaterialsStockEditor, PartsEditor, PartSizeSettings, QuickActions, SheetCutDiagram, editorTypes, the route file).
Step 2, depth, you: choose the critical files yourself from the scout lists (the `core` entries plus any file you judge decisive). Read those directly and fully if a file is under about 400 lines; for longer files read the decisive ranges, never more than needed. Budget: about 40 ranges or 12 whole small files in total; past that, stop and list the rest under "Not reviewed". Reading critical code yourself is expected: scouts locate, you judge. Do not re-search what scouts located.
Step 2b, gaps (optional, once): if reading shows a missing caller, test or data path, spawn at most two more scouts on gpt-6.1-terra with one narrow question each, same line format and cap. Do not do this search yourself.
Step 3, verify: confirm each defect by reading the actual code path and, where cheap, running one allowed lint or test command. Every finding, confirmed or suspected, cites file and lines.
Step 4, decide, then write for the implementer: you make every design decision. A phase never says "either", "or", "consider", "TBD" or "if desired". For each decision give the choice and one line on the alternative you rejected. For each finding you keep, record what a builder needs so it never re-reads for context: file, line range, current behaviour, the change to make, and the test that would have caught it. Cite the signatures and call sites you already read.

## What to look for
- Price correctness: a price that can be invented, defaulted or silently zero; 0 versus missing treated the same; currency handling (default CAD); board-foot and per-sheet price math at the app boundary; cost shown for a plan that cannot be trusted.
- The cutlist's honesty: states where a plan or cost is shown without saying it is unverified or missing prices (VISION: "says when it cannot be trusted").
- Input handling: parsing, units, negative, blank, very large and fractional values, in stock, part and quantity entry; stale or lost edits; keyboard use and focus; labels and accessible names for price and quantity fields; error messages.
- Persistence: lost or corrupted cutlist state on save, load, migration or recovery; legacy projects next to new ones.
- Test gaps on critical paths, especially the untested modules listed in scout e.
- Maintainability only where it blocks the fixes above (large components mixing state and layout).

## Severity
Critical: data loss or corruption, or a crash in a common workflow. High: wrong results in a core function (wrong cost or a plan shown as trustworthy when it is not); a common workflow broken or blocked; keyboard users blocked from a core task. Medium: friction in a common workflow, edge-case failure, missing test on a critical path. Low: polish, minor inconsistency, small maintainability cost.

## Report format
Write docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md with these parts, in order:
0. Header: branch, commit, clean or not, your model and effort, and whether you could not spawn scouts on gpt-6.1-terra.
1. Summary: five lines at most.
2. Findings, by severity: id, title, category, severity; evidence (file, line range, minimal snippet); impact; the fix in two or three sentences; confidence (confirmed, or suspected with what would confirm it); vision fit (aligns, neutral, or conflicts with vision and the heading or bullet). Name the phase that fixes each.
3. Plan, in the format below. Phases only for confirmed findings; suspected ones go under "Needs investigation" with their citations and what would confirm them. The plan is for a different agent to implement in this repository on branch dev; it makes local commits only, never pushes.
4. Improvement ideas: at most 5, each with value and size (S, M, L). Not phases.
5. Not reviewed: what you skipped and why.
6. Efficiency log: subagents spawned (count, model and effort actually used, one line per question); line ranges and whole files read directly (count, and name each file); commands run and results; anything a scout missed or got wrong; what you would change in this prompt. State your own effort.
7. Appendix: the raw scout returns, unedited, one block per scout.

### Plan format (from the orc-plan planner brief; follow it exactly)
7. Plan rules (each is checked at review):
   - Foundation first: when phases add layered UI (modals, portals, toasts, popovers, sticky or fixed elements), an early phase defines the layer scale (z-index including tooltip and toast) and portal behavior before its consumers.
   - Every layout spec states a check at the smallest supported viewport (for example 320x480).
   - A sticky or fixed element names the existing UI it could collide with (toasts, titlebar, status bars) and the existing tests or specs that scroll or click in that area, listed as ripple tests.
   - A data change adds acceptance cases for mixed old and new data (legacy records next to new ones) and for the failure cases.
   - Parity work names the source of truth and lists its edge cases.

## Size rubric (for the Overview)
- Phase: **S** = 1-2 files, narrow, fully specified; **M** = 3-5 files or crosses modules; **L** = 6 or more files, or a migration, security, or cross-cutting change.
- Overall: **S** = 2 or fewer phases, all S; **M** = 3-5 phases, or any M phase; **L** = 6-9 phases, or any L phase; **XL** = 10 or more phases, or several L phases. When the rules disagree, take the larger.

## Return the plan as text in this format
- Summary: 2-3 lines.
- Overview: a table with one row per phase (id, goal, file count, step count, `parallel_safe`, effort hint `low | medium | heavy`, size S/M/L), then one line: `Size <S|M|L|XL> · <n> phases · <n> files · <n> parallel_safe · longest chain <P1 → P3 → P5> · risk <low|medium|high> (why)`. Use the size rubric below. `files` is the count of distinct files the whole plan creates or modifies.
- Design decisions: each with a one-line reason. When the brief has UI standards, include a **UI spec** here in the format the standards define.
- Phases: ordered, each independently implementable and verifiable by a different agent with no other context. For each phase: id (`P1`, `P2`...), goal, depends_on, files it owns (create/modify, no overlap with other phases unless dependent; include any entry or barrel module its new files must be imported from; plus the existing tests and fixtures the change will invalidate, found by searching the repo for the touched symbols, strings, and selectors, listed as "ripple tests" and owned by the phase that causes the break), steps (what to change), acceptance criteria, checks for the phase (the focused tests for its own files and ripple tests, not the full suite; name the tests or behaviours to test, such as "rejects a legacy record without id", never just "add tests"), `parallel_safe: yes | no` (default no), effort hint `low | medium | heavy` (low only for narrow, fully specified work; `heavy` only with a short stated reason, for a phase that changes a shared primitive or token with many consumers, changes layout or interaction covered by existing UI tests, or is cross-cutting across about 6 or more files; at most about a third of a plan's phases are heavy), and `docs:` (always present when the repo has any of these files, `docs: none` when nothing is stale; the existing project docs this phase's change makes stale and the section to update: a `CHANGELOG.md` Unreleased entry for a user-visible change, the `docs/ARCHITECTURE.md` section whose truth changes, `docs/DESIGN.md` for UI; `none` when nothing; omit the line when the repo has none of these files; the doc files count in the phase's `files` and the phase that changes the code does the update). UI phases are marked `ui: yes` and carry UI acceptance criteria and a UI check; with no project design guide, the UI spec carries the needed decisions and no guide phase is added unless the scope requests or the user agreed to guide creation. Small plans may have one phase.
- Acceptance criteria (overall): observable results mapped to the scope.
- Checks (overall): exact commands to run (tests, lint, build; the full suite such as `verify` or all e2e belongs here, once, not in every phase) and what passing means; say if any cannot be run. When a check or pattern depends on real-world data (file or asset names, API shapes), say it was verified against the real thing or put it under Risks and open questions.
- Manual checks (owner): a check that needs the user or their environment (a window state such as Orca minimized, a login, hardware, a live interaction no script can drive) is not phase acceptance and has no "or visual check not run" escape hatch (this overrides that wording in the UI standards). List it once in a "Manual checks (owner)" section with exact steps; phases cover only what a script or worker can verify. A worker never runs it, and it never blocks a phase.
- Decisions that say "apply X to every Y" (every CLI call, every old test) list the exceptions found while reading, or the phase's first step verifies the claim (for example a flag that one command rejects). A "port the old tests" decision says which old cases retire when the new design drops what they cover.
- Risks and open questions.
- ADR candidates (only when `docs/decisions/` exists; each: the decision, which test it meets, the alternative it rules out; "none" if none). Each candidate that the planner recommends gets a final phase that writes `docs/decisions/NNNN-<kebab-title>.md` (next free number, Status Accepted, Context, Decision, Consequences; the phase never edits an Accepted ADR, a new one supersedes) so the user can approve or drop it with the plan.
- Assumptions to confirm (only for a wrapped task description; user-visible behavior assumed, each with why and the alternative; "none" if none).
- Out of scope / do not touch.

## Rules
- Plain, exact, evidence-first. No speculation presented as fact. No code changes and no patches pasted as final code; short illustrative snippets are allowed inside steps.
- If the scope is larger than you can cover, stop at the highest-value areas and list the rest under "Not reviewed".
- If you cannot spawn subagents on gpt-6.1-terra, say so in the header and use the cheapest available alternative.
- Machine limits: run tests with --maxWorkers=2 (the project default is 4, which this machine should not use), one test command at a time.
