You are reviewing and then improving the cutlist "Print / Save PDF" setup in PlankPlan Studio (React, TanStack Router, Vite, Vitest, @chefmooon/cutlist-core). Your job is to find real defects and high-value improvements in how the cutlist prints and saves to PDF through the browser, then implement the ones that fit the vision, as efficiently as possible. Output is code changes plus a report.

## Hard rules
- You may edit only the files listed under "Scope: may edit". You may create the report file docs/plans/cutlist-print-improve/cutlist-print-improve-report.md and new test files next to the tests listed in scope.
- No git write commands (no add, commit, stash, checkout, reset), no package installs, no commits. Read-only git is allowed (status, log, rev-parse, diff, blame).
- Do not add a PDF library or a PDF generator. STRATEGY.md "Not now" says: "Downloadable PDF: browser print to PDF covers the need for now." Improvements stay within browser printing: the print stylesheet, @page rules, print layout and markup, and the button's behaviour.
- Allowed commands: `npm run lint`; `npx vitest run --maxWorkers=2 <path>` for one test file or folder at a time; `npx vitest run --maxWorkers=2` once at the end; `npm run build` once at the end (it writes the ignored dist folder; that is fine). Never run `npm run test:watch`, `npm run dev`, `npm run preview`, `npm run brand:png`, `npm run capture:readme-screenshots`, and never pass a worker count above 2 (the project default of 4 is too high for this machine).
- Before anything else, record the branch, `git log -1 --format=%h` and `git status --porcelain`. Expected start: branch `dev`, commit `22ae8fb`, tree clean except the untracked folder docs/plans/cutlist-print-improve/ (this prompt). The earlier number-stepper work is committed. If the tree has other changes, list them at the top of the report, treat them as someone else's work, and never revert or reformat them. Take `git diff --stat` after your last edit so the report shows exactly what you changed.

## Scope: may edit
Line numbers below were taken before the latest commit; the cutlist route file and some components changed since. Re-find each location by its text (for example `window.print()`) before editing.
- src/routes/projects.$projectId.cutlist.tsx: the "Print / Save PDF" button (line 430, `onClick={() => window.print()}`), next to "Export CSV" (`downloadCsv`, line 321) and "Export JSON". Route `/projects/$projectId/cutlist`. Component `Cutlist` starts at line 34.
- src/index.css: the `@media print` blocks at lines 164, 545, 570, 593-611, 883, 1171, 1227-1230 (hides chrome, forces white background, overrides `.dark` variables, hides dialogs and cut actions, disables animations).
- src/components/cutlist/planning-scope.css (`@media print` at line 27).
- src/components/cutlist/CutPlan.tsx (line 43 comment: one set of sections serves screen and "complete printout"; renders the diagram components).
- src/components/cutlist/LinearCutDiagram.tsx and src/components/cutlist/SheetCutDiagram.tsx (`beforeprint` listeners at lines 84-86 and 68-70 that cancel animations).
- Tests: src/planner-workflow.test.tsx (lines 490-504 assert `window.print` is called once), and the cutlist component tests src/components/cutlist/LinearCutDiagram.test.tsx, SheetCutOrder.test.tsx, CutPlanSummary.test.tsx, LinearCutDetails.test.tsx, PlanPresence.test.tsx.
Known facts: the only `@page` rule is `@page{margin:14mm}` inside the `@media print` block at src/index.css line 164 (no paper size or orientation is set), and there is no print option UI. Snapshot files do not exist.
Out of scope, do not edit: src/lib/planner/exports.ts and the CSV or JSON export, src/lib/planner/core-adapter.ts, any other src/lib/planner file, @chefmooon/cutlist-core, other routes, docs other than the report. Report an out-of-scope problem only if a print code path triggers it.

## Read first (you, directly)
1. VISION.md and STRATEGY.md. VISION.md headings: "The plan minimizes cost, and says when it cannot be trusted", "The user owns every number", "The cutlist works without a model", "Projects belong to the user", "The shop is where it is read", "Scope". STRATEGY.md headings: "Current focus", "Bets" (with "Make price entry unambiguous", "Close the release evidence gaps", "Keep Design usable and maintainable"), "Not now", "Change triggers", "Current facts". A recommendation aligns if it serves "The shop is where it is read" (VISION.md line 30: results are readable on a phone, in print and as CSV or JSON) or a Bet. It conflicts if it matches an item under "Not now" (for example a downloadable PDF). Mark conflicting recommendations "conflicts with vision" and name the line. Do not implement a conflicting recommendation; list it.
2. AGENTS.md (read VISION and STRATEGY first; run `npm run test`, `npm run lint`, `npm run build` before finishing; never push, merge or tag), docs/ARCHITECTURE.md, docs/DESIGN.md (print and theme sections only; the file has uncommitted changes from other work, read only).
3. docs/plankplan-studio-product-spec.md lines 205 and 226-229 (print-friendly view in the MVP; the post-MVP PDF download is the "small custom PDF writer" idea and is not being built now).
Do not read other docs unless a finding needs them. Skip anything already planned under docs/plans/ (3d-workspace, design-review-data-safety, design-review-matching-perf, design-tool-review, design-workspace-edit-safety, number-stepper-modifiers, plankplan-adopt-cutlist-core, plankplan-adopt-cutlist-core-features, plankplan-published-cutlist-core, skills); glance at their folder names only.

## Context-gathering pattern (mandatory)
Your time is expensive. Use cheap subagents for breadth and for the larger implementation work, and read code yourself only where judgment is needed.

Step 1, breadth, delegated: spawn subagents on model gpt-6.1-terra at medium effort, in parallel, one narrow question each, limited to the scope paths above. Each scout returns at most 15 entries, each in this exact format:
  path:startLine-endLine | signature or symbol | core|peripheral | one-line reason
No opinions, verdicts or correctness summaries. Scouts (at most five):
  a. Every `@media print` and `@page` rule in src/index.css and src/components/cutlist/*.css, with the selectors each one targets.
  b. Every element or component rendered on the cutlist route (`src/routes/projects.$projectId.cutlist.tsx` and `CutPlan.tsx` and what they render) that has no print rule at all, or sets `overflow`, `position: fixed|sticky`, fixed heights, or `100vh`/`100dvh`, which can clip or misplace content in print.
  c. Every use of `break-inside`, `break-before`, `break-after`, `page-break-*`, `print-color-adjust` or `-webkit-print-color-adjust`, `display: none` inside print rules, and `<details>`/collapsible content on the cutlist route.
  d. Every `window.print`, `beforeprint`, `afterprint`, `matchMedia('print')` and document title or heading setting on the cutlist route and its components.
  e. Test files that touch print (planner-workflow.test.tsx lines 490-504 and the cutlist component tests), the modules each imports, and any cutlist component with no test.

Step 2, depth, you: from the scout lists, read the `core` entries that decide what the printed page looks like and whether the print button works. Read the given line ranges, not whole files. Do not re-search what scouts located. If a scout result looks wrong or thin, say so and spot-check it yourself. Budget: read at most about 40 line ranges directly; past that, stop and list the rest under "Not reviewed".

Step 3, verify: confirm each defect by reading the actual code path. There is no real print preview available to you, so reason from the CSS cascade and markup, and say plainly when a finding rests on reasoning about browser print behaviour (Chrome and Edge) rather than on a run. Every finding, confirmed or suspected, needs a file and line citation.

Step 4, implement, efficiently. Decide for each accepted finding who does the work:
- You edit directly: small changes (a few lines of CSS or markup), and changes whose correctness you must judge yourself (for example @page size and margins, page-break rules on diagrams, colour handling, the print button behaviour).
- Spawn an implementer subagent (model gpt-6.1-terra, medium effort) for larger or mechanical work (for example restructuring several print rules, adding a print-only header block with the project name and date, writing several tests). Give each implementer a brief with: the exact files it may edit (from the scope list), the exact change wanted, the acceptance check, the allowed commands above, and the rule that it must not touch any file outside its list. Run implementers on non-overlapping files in parallel; never let two edit the same file. Read each implementer's diff yourself before accepting it.
- Skip: anything that conflicts with vision, anything needing a file outside the "may edit" list, and anything you cannot verify. List these in the report.
Order the work by value. Stop implementing when the remaining findings are Low severity or the effort outweighs the print improvement; list the rest.
After implementing, run `npm run lint`, then the affected test files with `--maxWorkers=2`, then the full `npx vitest run --maxWorkers=2` once, then `npm run build` once. Allow one fix attempt per failure; if a failure remains, say so in the report and do not hide it.

## What to look for
Printed page correctness and quality:
- `@page` sets only a 14mm margin: paper size and orientation are left to the browser defaults. Check whether sheet diagrams and tables fit and split sensibly on Letter and A4, portrait and landscape.
- Page breaks: diagrams, cut-order steps, part tables and shopping list rows split across pages or leave large gaps.
- Colour and contrast in print: the `.dark` variable overrides, background colours and diagram fills that are dropped by the browser unless `print-color-adjust: exact` is set; legibility in greyscale.
- Content: what is printed versus hidden (collapsed `<details>`, cut actions, project info dialog); whether the printout identifies the project, date, units, and warnings about trust in the plan ("says when it cannot be trusted"); whether the page title becomes a sensible PDF file name.
- The button: label and behaviour ("Print / Save PDF" calling `window.print()`), whether animations or lazily rendered content could be mid-state when printing, keyboard and screen-reader behaviour, focus, and whether the test at planner-workflow.test.tsx:490-504 actually proves something useful.
- Responsive and overflow problems that only show in print (fixed heights, sticky or fixed elements, clipped overflow, wide tables).
- Maintainability: duplicated or conflicting print rules spread over seven `@media print` blocks in src/index.css, missing tests for print behaviour.

## Severity
- Critical: data loss or a printout that omits or corrupts the plan (wrong or missing parts, cuts or prices).
- High: the printout is unusable in the shop (diagram clipped or unreadable, content missing, button fails).
- Medium: friction in a common print (bad page breaks, wasted pages, poor contrast, missing project identification), a missing test on the print button or rules.
- Low: polish, minor inconsistency, small maintainability cost.

## Report format
Write docs/plans/cutlist-print-improve/cutlist-print-improve-report.md:
0. Header: branch, commit, clean or not, any pre-existing uncommitted files, your model and effort, and (if any) the note that you could not spawn scouts or implementers on gpt-6.1-terra.
1. Summary: five lines at most.
2. Findings, ranked by severity. Each: id, title, category, severity; evidence (file, line range, minimal snippet or behaviour); why it matters (user-visible impact); what you did (implemented directly, implemented by a subagent, skipped, or deferred) and the files and lines changed; confidence (confirmed, or suspected with what would confirm it); vision fit (aligns, neutral, or conflicts with vision, naming the line).
3. Changes made: per file, a one-line summary, who made it (you or a subagent), and the result of the checks. Include the final `git diff --stat`.
4. Improvement ideas not done, at most 5, each with value and size (S, M, L). Include a browser print-preview checklist the owner should do by hand (Letter and A4, portrait and landscape, light and dark theme, a plan with several sheets).
5. Not reviewed: what you deliberately skipped and why.
6. Efficiency log: subagents spawned (count, model and effort actually used, one line per question or implementation task, with the files each edited); files and line ranges read directly, with the count; commands run and results; anything a scout or implementer missed or got wrong; what you would change in this prompt.
7. Appendix: the raw scout returns, unedited, one block per scout.

## Rules
- Plain, exact, evidence-first. No speculation presented as fact.
- If the scope is larger than you can cover, stop at the highest-value areas and list the rest under "Not reviewed".
- Do not commit. Leave all changes uncommitted for the owner to review.
- If you cannot spawn subagents on gpt-6.1-terra, say so in the header, continue with the cheapest available alternative, and do the small changes yourself.
- Machine limits: never run tests with more than 2 workers (`--maxWorkers=2`); the project config default of 4 maxes out the owner's computer.
