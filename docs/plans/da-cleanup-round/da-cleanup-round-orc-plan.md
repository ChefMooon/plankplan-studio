---
name: da-cleanup-round
type: orc-plan
status: COMPLETED
source_brainstorm: none
created: 2026-12-24
size: M
---

# Plan: design-audit cleanup round (Gina item 643, owner approval "Go")

Clear the remaining design-audit findings in three projects. Re-run `da` first and confirm each finding before changing anything.

Order and branches:

1. PlankPlan Studio (this repo, dev): 6 undefined CSS variables; invalid font declaration on the 3D annotation; move-axis gizmo asks for "Inter" instead of "Inter Variable"; cost label and sample table have no chip.
2. CM Modding Tools (`C:\Users\justi\Documents\Git\general-dev\cm-modding-tools\cm-modding-tools`, main): muted text in light mode is 4.35:1; make the smallest colour change that reaches 4.5:1.
3. Travel Toolkit (`C:\Users\justi\Documents\Git\general-dev\travel-toolkit\travel-toolkit`, dev), last: light-mode labels measure 3.1-3.4:1. First find whether this is the app, the design-audit tool or the project's docs/design config. If the app, fix to at least 4.5:1 for small text. If the tool, do not change the tool; report it. Also 2 undefined CSS variables.

Rules:

- One commit per repository (and the plan record) is made by Captain Holt after review. The implementer does not commit, stage, push, merge, tag, release, deploy or reinstall anything globally.
- Do not touch work that is not ours: PlankPlan `src/lib/planner/core-adapter.ts` and `docs/plans/title-weight-investigation/`; Travel Toolkit `docs/plans/power-hour/`, `eslint.config.js`, `package.json`, `package-lock.json` and `docs/plans/eslint-setup/` (another worker's ESLint setup); CM Modding Tools `docs/plans/bounding-shape/`.
- Screenshots, capture scripts, browser snapshots, notes and timing data stay inside each project (`docs/plans/da-cleanup-round/`, not committed); delete scratch when done. Nothing in Pictures or anywhere outside the project.
- Playwright uses Edge, never Chrome. Delete no file the plan does not name; list any deletion.
- Light-mode before and after screenshots for every visible change. Open the local preview pages in Edge.
- No change in one repository may be made to satisfy the audit tool where the app is right; report that instead.

## Run log
### 1. Implemented (2026-12-24, claude, sonnet, medium)
Status: done, uncommitted. No subagents used.

#### Findings
PlankPlan Studio
- 6 undefined CSS variables: fixed. `--color-surface`, `--color-surface-raised`, `--color-text`, `--color-text-muted` in `cutlist-manager.css` and `--pp-surface-raised` in `index.css` now use the matching `--pp-*` tokens; `--pp-font` removed. Visible: the cutlist manager has its surface background and the Design context menu has a hover fill.
- Invalid annotation font: fixed (`font-size:12px; line-height:1.3`). Visible: notes render 12px, not 16px.
- Move-axis gizmo "Inter": fixed (`'Inter Variable'`).
- Cost label and sample table without chips: fixed. The cost label has a chip. The sample table was specimen-only markup the app has no element for, so it was replaced with the app's `.shopping-row` markup, with name, detail and cost chips (css probe).
- `docs/DESIGN.md`: removed the undefined-variable bullet and updated two font-table rows.

CM Modding Tools
- Muted text 4.35:1: fixed. Light `--muted-foreground` and `--app-text-muted` 0.556 -> 0.547 (about 4.5:1). Dark unchanged.

Travel Toolkit
- Light labels 3.1-3.4:1: they are on the generated specimen page (pass toggle, two disclosure summaries, "Proposed" label). Cause: the project's `docs/design/specimen.config.json` mapped `--spec-accent` to `--accent`, a 3:1 UI colour. Now `--topbar-accent` (the app's text accent). A sweep of the specimen's visible text then found 0 failures. No app token changed, design-audit not changed.
- App: a sweep of resting text on /, /countdown, /currency, /timezone, /units, /trip, /forecast and /blog (light) found 0 failures.
- 2 undefined variables: fixed. `--bg-1` -> `--bg` (the split button with groups assigned gets a page-colour fill, was transparent). `var(--card, transparent)` -> `transparent` (no visible change).

#### Files
- PlankPlan: `src/index.css`, `src/components/cutlist/cutlist-manager.css`, `src/styles.test.ts` (new), `docs/design/specimen-content.json`, `docs/design/specimen.config.json`, `docs/design-specimen.generated.html`, `docs/DESIGN.md`.
- CM Modding Tools: `src/index.css`, `src/theme-contrast.test.ts` (new), `docs/design-specimen.generated.html`, `docs/images/builder-light.png` (README capture script).
- Travel Toolkit: `src/index.css`, `src/undefinedVars.css.test.ts` (new), `docs/design/specimen.config.json`, `docs/design-specimen.generated.html`.

#### Checks
- PlankPlan: `npm run build`, `npm run lint` (0 errors, 1 warning in an untouched file), vitest 2 workers 89 files / 708 tests, `design:check`, `da verify` 37/37, `git diff --check`: pass.
- CM: `npm run build`, `npm run lint`, vitest 29 tests, `da verify` 5/6 measured (8 icon sizes unverified), `git diff --check`: pass.
- Travel: `npm run typecheck`, `npm run build`, `npm run lint`, vitest 2 workers 169 files, `da verify` 14/14 (13 icon sizes unverified), `git diff --check`: pass.
- New tests seen failing without the change, then passing.
- Not run: `i18n:check`, `brand:check` (no strings or icons changed); PlankPlan and Travel README captures (home page unaffected); dark-mode screenshots.

#### Screenshots (`docs/plans/da-cleanup-round/screenshots/` in each repository, `-before` / `-after`)
- PlankPlan: `pp-cutlist-manager`, `pp-context-menu`, `pp-annotation`, `pp-move-gizmo`, `pp-specimen-cost`, `pp-specimen-annotation`, `pp-specimen-gizmo`.
- CM: `cm-home`, `cm-builder`.
- Travel: `tt-specimen-pass-toggle`, `tt-specimen-proposed-label`, `tt-specimen-summary`, `tt-split-button` (probe using the app's classes and built CSS, not a saved trip).

#### Deletions
Only this run's `scratch/` folders, three temporary copies I made under `/tmp`, and temporary `docs/zz-*` copies of the old specimen in PlankPlan.

#### Open issues
- PlankPlan: in headless Edge the three move-axis badges had zero size in the running app, before and after, so `pp-move-gizmo` does not show them; the specimen row does. Not checked in a real window.
- Travel: hover text on `.ex-reset-btn`, `.ex-edit-btn`, `.btn-add` and `.add-row-btn` uses `--accent` (likely under 4.5:1; not measured). Not changed.
- Travel: `docs/DESIGN.md` not edited (it does not describe the split button).
- The ESLint work was committed (9c49053) while this ran; no file overlap. `core-adapter.ts`, `title-weight-investigation/`, `bounding-shape/` and `power-hour/` untouched.
### 2. Review fix (2026-12-24)
- CM muted text was 4.48:1 as painted (0.547 -> #717171), and its test passed falsely. Now 0.546 (#707070, 4.54:1); the test uses 8-bit sRGB and failed on 0.547 first. Generated specimen rebuilt; `builder-light.png` and the `cm-*-after` screenshots kept from 0.547 (one 8-bit step, not visible). `npm run build`, lint, vitest 29/29, `da verify`, `git diff --check` pass. Rechecked in 8-bit: CM dark pairs 5.86:1 or better; Travel specimen text accent 5.20:1 or better light, 6.89:1 or better dark. Uncommitted.
### Verified and committed (2026-12-24, Captain Holt)
Antigravity Helium review found one fault (CM muted text 4.48:1 in 8-bit sRGB); fixed to 4.54:1. Holt reran build, lint, tests and git diff --check: pass. Committed per repository; nothing pushed.
<!-- run-log-end -->
