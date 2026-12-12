# Cutlist browser print review

Branch `dev` at `22ae8fb`. Initial porcelain output was `?? docs/plans/cutlist-print-improve/` only. Tracked files were clean. Reviewer gpt-6.3-astra, low effort. Six gpt-6.1-terra workers at medium effort.

## 1. Summary

The shared print view already includes hidden plan sections, cut details and warnings.
Changes target long plans, redundant controls, identification and keyboard coverage.
No confirmed Critical or High defect. No browser preview or physical print was available.
All source references use baseline lines unless marked final.

## 2. Findings

Paths below use CSS for `src/index.css`, route for `src/routes/projects.$projectId.cutlist.tsx`, workflow for `src/planner-workflow.test.tsx` and component names relative to `src/components/cutlist/`.

### P1 · Long cards compete with page boundaries · Pagination · Medium

CSS 164 applies break avoidance to whole cards. CutPlan.tsx 313–345 and 376–422 place the stock heading, SVG, cuts and offcuts in one article. CSS 1171 expands details even when closed. A long card can move to the next page leaving a gap, while an oversized card has no individual step protection. Confirmed rules, suspected Chrome/Edge pagination impact. Compare a nearly full page followed by a sheet with dozens of steps in preview.

Implemented directly in CSS 164 and final 1228–1232. Allow cards to flow, keep headings with following content and protect individual steps, labels, stock rows, warnings and diagrams. Long names can wrap. Existing shopping rows and totals keep their protection. Aligns with VISION.md 30–31.

### P2 · Editing controls consume paper · Content · Medium

Route 425–433 renders management and scope controls above a separate selected-scope summary. planning-scope.css 1–9 uses grid and flex for inputs. cutlist-manager.css 10–22 defines actions and name forms. CSS 164 hides workspace actions but leaves the padded header at 541. Controls can displace the plan and confuse the selected list with the optimized scope. Confirmed CSS coverage gap, exact printed space needs preview.

Implemented directly in CSS final 1228 and planning-scope.css final 27–41. Hide the scope editor, manager actions, name form and empty export header. Retain the manager container because it can carry design messages (cutlist-manager.css 36–37), the separate shared-source warning (route 428), scope output and plan warnings (CutPlan.tsx 226–237). Aligns with VISION.md 9–12 and 30–31.

### P3 · Hard to distinguish saved revisions · Identification · Medium

Route 78 supplies the project name to the shell and CSS 883 prints its title. Dimensions already carry units (CutPlan.tsx 114–115). Route 430–433 supplies neither a revision date nor a route-specific document title. Similar paper copies can be mixed up. Confirmed markup gap. Suggested PDF filenames depend on browser and OS.

Implemented directly in route final 77–82 and 439–443, planning-scope.css final 27–41. Use the stored update date (ISO date portion, UTC for app writes at route 82) and units in print. The browser tab shows the project name plus “- Cutlist” throughout the route, including browser shortcut printing. Restore the prior title on exit. This exposes the project name in the tab and potentially local history. No print timestamp or filename guarantee. Aligns with VISION.md 30–31.

### P4 · Click-only regression coverage · Testing · Medium

Workflow 490–504 correctly checked one call through a native named button, but missed keyboard activation and document identity. A broken title or focus regression could pass. Confirmed. Terra extended workflow final 490–518 with metadata, title capture, Enter, focus and navigation checks. I reviewed the diff. Mock focus is evidence only for jsdom. Aligns with VISION.md 30–31.

### P5 · Distributed print rules · Maintenance · Low

CSS 164, 545, 570, 593–611, 883, 1157, 1171 and 1227–1230 contain eight blocks. The later result-panel rule intentionally relaxes panel avoidance. Confirmed reading cost, no demonstrated conflict requiring a broad rewrite. Deferred to preserve cascade order. Neutral under VISION.md 30–31.

## 3. Changes and checks

| File | Author | Change |
| --- | --- | --- |
| src/index.css | Reviewer | Pagination, wrapping and control visibility |
| src/components/cutlist/planning-scope.css | Reviewer | Print metadata and selected scope layout |
| src/routes/projects.$projectId.cutlist.tsx | Reviewer | Lifecycle title and revision information |
| src/planner-workflow.test.tsx | Terra | Print activation, focus, metadata and title regression checks |
| docs/plans/cutlist-print-improve/cutlist-print-improve-report.md | Reviewer | Findings and evidence, untracked and excluded from Git stat |

`npm run lint` passed. `npx vitest run --maxWorkers=2 src/planner-workflow.test.tsx` passed 22/22. `npx vitest run --maxWorkers=2` passed 513/513 across 80 files. `npm run build` passed. Vitest warned about deprecated Three.js CommonJS imports and Vite warned about the 582 kB Three.js chunk. `git diff --check` passed with a route CRLF normalization notice.

Final `git diff --stat`

```text
 src/components/cutlist/planning-scope.css  | 16 +++++++++++++++-
 src/index.css                              |  7 ++++++-
 src/planner-workflow.test.tsx              | 18 ++++++++++++++++--
 src/routes/projects.$projectId.cutlist.tsx | 13 ++++++++++++-
 4 files changed, 49 insertions(+), 5 deletions(-)
```

## 4. Ideas and manual verification

- Medium value, M. Compare very dense diagrams at actual scale before changing SVG sizing (CSS 158–160, SheetCutDiagram.tsx 73–80).
- Low value, M. Consolidate print rules only with preview comparisons for P5.
- Deferred, L. A direct PDF writer could offer deterministic filenames but **conflicts with vision** under STRATEGY.md 30. Product spec 205 and 226–229 keep this outside MVP.

### Owner preview checklist

- [ ] In Chrome and Edge preview Letter and A4 in portrait and landscape, each in light and dark. Keep default scale first. CSS 164 leaves paper choice open. At 14 mm margins the nominal portrait widths are 187.9 and 182 mm, landscape widths 251.4 and 269 mm respectively. The 480 px sheet cap is about 127 mm, below the shortest nominal printable height of 182 mm. This does not prove label readability or fit with surrounding content.
- [ ] Use multiple sheets, long stock and part names, many board cuts and offcuts. Start in a single tab with details collapsed. Compare counts, order, prices and warnings against the expanded screen. Check boundaries, gaps, split steps and orphan headings.
- [ ] Disable backgrounds and inspect greyscale. Check SVG labels, warning text and boundaries. CSS 164 already requests exact SVG colours and 593–611 resets dark tokens. Printer preferences may override them.
- [ ] Print immediately after edits and check for stale or duplicate cuts. Verify shared-source warnings and the correct combined scope. Check update date and units.
- [ ] Use Enter, click and Ctrl+P. Verify PDF name suggestion, saved content, focus after cancel, screen-reader button announcement and title after leaving.

## 5. Not reviewed

No real print dialog, PDF rendering, native focus, assistive technology, printer drivers or browser-specific fragmentation tests. No optimizer, export internals, unrelated routes, other plans or broad test inventory. No separate HTML part table found in reviewed results. Shopping items use grid rows (CSS 158, CutPlan.tsx 504–529). CSS 1157 and 1171 expose inactive views and hidden details. LinearCutDiagram.tsx 78–87 and SheetCutDiagram.tsx 62–71 cancel active animations, CSS 1227–1230 suppresses exit layers. No verified need for another print handler.

## 6. Efficiency log

Six Orca workers, all gpt-6.1-terra medium, all settled.

- A mapped print selectors, read only.
- B mapped layout and overflow risks, read only.
- C mapped breaks, colours and disclosures, read only.
- D mapped print events and headings, read only.
- E mapped tests and imports, read only.
- F edited only src/planner-workflow.test.tsx for P4.

B omitted the management controls and E only partially covered imports. I spot-checked the manager styles, route and workflow. Disclosure buttons retain useful labels, while CSS 1171 hides their icons. D gave a broad heading range, filtered to relevant markup. Next time ask for matched selectors alongside missing rules, separate test coverage from CSS inventory and provide a preview fixture.

Direct reads grouped into 32 source ranges or targeted excerpts (baseline, repeated reads counted once, some long lines filtered).

- CSS (13) 157–160, 164, 541–545, 570, 593–611, 874, 882–883, 1122–1124, 1157, 1158–1170, 1171, 1175 selector location, 1227–1230.
- Route (7) 75–82, 117–118, 241, 318–324, 347–362, 377, 420–444.
- CutPlan.tsx (4) 114–115, 190–231, 232–253, 286–557.
- LinearCutDiagram.tsx 78–87, SheetCutDiagram.tsx 62–71 and 73–80 (3).
- planning-scope.css 1–9 and 20–27, cutlist-manager.css 1–45 selected rules (3).
- Workflow 490–504 and final diff 491–520 (2).

Guidance read separately in order, VISION.md, STRATEGY.md, AGENTS.md, docs/ARCHITECTURE.md, docs/DESIGN.md 30–55 and print/theme matches, product spec 205 and 226–229, plan directory names only. Git branch, log and porcelain matched the expected baseline. Used PowerShell file reads, scoped searches, patches, Orca worker-start/check/worker-show and Git diff, stat and whitespace checks. No Git writes or installs.

## 7. Raw scout returns

### Scout A

```text
src/index.css:164-164 | @media print; @page; body, app shell, workspace, panels, diagrams, warning, links | core | Defines print layout, visibility, colors, break avoidance and page margin.
src/index.css:545-545 | @media print .cutlist-page .workspace-grid | core | Removes top padding in print.
src/index.css:570-570 | @media print .project-info-overlay, .project-info-dialog | peripheral | Hides project information overlay and dialog.
src/index.css:593-611 | @media print .dark, body, panels, warning | core | Overrides dark theme colors for print.
src/index.css:883-883 | @media print .project-navigation and descendants | core | Prints navigation title and hides controls.
src/index.css:1157-1157 | @media print .cut-plan-tabs, .plan-mode-action, .plan-section, .result-panel, .workspace-grid | core | Hides controls, exposes plan sections and adjusts layout.
src/index.css:1171-1171 | @media print .sheet-cut-actions, .sheet-cut-toggle, hidden sheet and linear details, .cut-details-card | core | Reveals details and removes print controls and decoration.
src/index.css:1227-1230 | @media print cut-plan animation and exit selectors | core | Disables animations and hides exit layers.
src/components/cutlist/planning-scope.css:27-27 | @media print .planning-scope-output and span | core | Formats scope output and avoids a following page break.
src/routes/projects.$projectId.cutlist.tsx:430-430 | window.print | core | Print / Save PDF button opens browser print.
src/planner-workflow.test.tsx:490-503 | print flow test | core | Verifies print button invokes browser print.
```

### Scout B

```text
src/index.css:164-164 | .plan-card break-inside | core | Avoids page breaks within potentially long board and sheet cards.
src/index.css:160-160 | .sheet-diagram max-height | core | Sheet SVG retains a 480px maximum height in print.
src/components/cutlist/CutPlan.tsx:326-331 | board cuts toggle | core | Toggle remains rendered in print while hidden details are revealed.
src/components/cutlist/CutPlan.tsx:403-409 | cut order toggle | core | Toggle remains rendered in print while hidden cut order is revealed.
src/components/cutlist/CutPlan.tsx:417-422 | sheet offcuts toggle | core | Toggle remains rendered in print while hidden offcuts are revealed.
src/routes/projects.$projectId.cutlist.tsx:427-428 | planning scope warning | peripheral | Alert and acknowledgment checkbox have no dedicated print rule.
src/index.css:157-157 | .result-panel position sticky | core | Results panel uses sticky positioning on desktop and resets for print.
src/index.css:151-151 | .app-shell min-height 100vh | peripheral | Viewport minimum height is reset in print.
```

### Scout C

```text
src/index.css:164-164 | print layout | core | Hides controls, avoids panel and card breaks, preserves diagram colors.
src/index.css:545-545 | workspace print padding | peripheral | Removes workspace top padding in print.
src/index.css:570-570 | project information dialog | peripheral | Hides overlay and dialog in print.
src/index.css:593-603 | dark print colors | peripheral | Overrides dark theme colors for print.
src/index.css:883-883 | project navigation | peripheral | Hides navigation controls in print.
src/index.css:1157-1157 | cut plan views | core | Hides tabs and action, reveals sections and permits result panel breaks.
src/index.css:1171-1171 | cut details print | core | Hides bulk actions and chevrons and reveals hidden details.
src/index.css:1227-1230 | animation exit layers | core | Hides transient exit layers in print.
src/components/cutlist/planning-scope.css:27-27 | planning scope output | core | Keeps output visible and avoids a break after it.
src/components/cutlist/CutPlan.tsx:289-345 | board cuts and offcuts | core | Individual and bulk disclosures use hidden state.
src/components/cutlist/CutPlan.tsx:354-422 | sheet cut order and offcuts | core | Individual and bulk disclosures use hidden state.
src/routes/projects.$projectId.cutlist.tsx:50-54 | collapsed state | peripheral | Tracks material, stock and plan expansion.
src/planner-workflow.test.tsx:380-399 | material and stock disclosures | peripheral | Tests independent collapse state.
src/components/cutlist/LinearCutDetails.test.tsx:8-34 | board disclosure tests | core | Tests default hidden and bulk controls.
src/components/cutlist/LinearCutDetails.test.tsx:49-63 | board disclosure mobile test | core | Tests expanded and toggled hidden state.
```

### Scout D

```text
src/routes/projects.$projectId.cutlist.tsx:430-430 | window.print | core | Print button invokes browser printing.
src/routes/projects.$projectId.cutlist.tsx:27-56 | settings state | peripheral | Stores settings expansion and tracks active tab.
src/routes/projects.$projectId.cutlist.tsx:191-195 | toggleProjectSettings | peripheral | Persists settings expansion.
src/components/cutlist/LinearCutDiagram.tsx:84-86 | beforeprint listener | core | Cancels diagram animations before printing.
src/components/cutlist/SheetCutDiagram.tsx:68-70 | beforeprint listener | core | Cancels diagram animations before printing.
src/components/cutlist/CutPlan.tsx:190-218 | plan and stock headings | core | Defines plan heading and stock heading.
src/components/cutlist/CutPlan.tsx:286-557 | section headings | core | Defines diagrams, layouts, subtotals, offcuts, shopping and cost headings.
src/index.css:164-164 | @media print and @page | core | Defines print layout, hidden controls, colors and page margins.
src/index.css:545-570 | @media print | core | Adjusts workspace padding and hides project information dialog.
src/index.css:593-610 | @media print dark variables | core | Sets print color variables for dark theme.
src/index.css:883-883 | project-navigation print | core | Prints navigation title while hiding navigation controls.
src/index.css:1157-1171 | plan and details print | core | Reveals plan sections and hidden cut details for printing.
src/index.css:1227-1230 | print animation rules | core | Disables animations and hides exit layers.
src/components/cutlist/planning-scope.css:27-27 | planning-scope-output | core | Styles planning scope for print.
src/planner-workflow.test.tsx:490-503 | print flow test | peripheral | Asserts print button invokes browser print.
```

### Scout E

```text
src/index.css:164-164 | @media print | core | Defines global print layout and diagram colors.
src/index.css:1157-1157 | cut-plan print rules | core | Exposes all plan sections and hides tabs.
src/index.css:1171-1171 | cut detail print rules | core | Displays hidden sheet and linear details.
src/index.css:1227-1227 | @media print | core | Additional print-specific rules.
src/components/cutlist/planning-scope.css:27-27 | @media print | peripheral | Formats planning scope output.
src/routes/projects.$projectId.cutlist.tsx:430-430 | window.print | core | Print button invokes browser print.
src/components/cutlist/CutPlan.tsx:5-8 | diagram imports | core | CutPlan imports both diagrams and grouping helpers.
src/components/cutlist/CutPlan.tsx:43-43 | CutPlan sections | core | Shared sections serve screen and print.
src/components/cutlist/LinearCutDiagram.tsx:84-86 | beforeprint | core | Cancels active diagram animations.
src/components/cutlist/SheetCutDiagram.tsx:68-70 | beforeprint | core | Cancels active diagram animations; no dedicated SheetCutDiagram test in specified set.
src/planner-workflow.test.tsx:490-503 | print workflow | core | Stubs print and checks button invocation.
src/components/cutlist/LinearCutDiagram.test.tsx:3-7 | LinearCutDiagram | core | Imports diagram and tests animation persistence.
src/components/cutlist/SheetCutOrder.test.tsx:6-8 | CutPlan | core | Tests sheet disclosure controls.
src/components/cutlist/LinearCutDetails.test.tsx:6-8 | CutPlan | core | Tests linear disclosure controls.
src/components/cutlist/PlanPresence.test.tsx:3-7 | PlanPresence | peripheral | Tests outgoing card cleanup.
```
