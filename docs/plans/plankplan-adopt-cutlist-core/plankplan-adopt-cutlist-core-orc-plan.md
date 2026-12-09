---
name: plankplan-adopt-cutlist-core
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: gemini-4-neon/medium
implementer: codex gpt-6.1-terra medium
dispatch: ctx_dde3ef6c1336
created: 2026-12-09
phases: 5/5
size: M
files: 12
plan_time: 7m
plan_usage: +6% antigravity five-hour, +1% weekly (approximate)
---

# Plan: plankplan-adopt-cutlist-core

## Plan (approved)

### Summary

Replace the in-repo linear and sheet optimizers, independent verifiers, unit/board-foot math, and core CSV row formatting in PlankPlan Studio (`src/lib/planner/`) with `@chefmooon/cutlist-core`, wired locally via `npm link --no-save` for iteration and verified via a packed `.tgz` tarball before the library's first npm publish. A thin adapter (`src/lib/planner/core-adapter.ts`) keeps all existing app types, UI components, and app-only logic (`preparePlanningProject`, cross-material stock reservation, cutlists, tax, persistence, 3D design) unchanged.

**Vision & Strategy alignment:** Aligned with `VISION.md`, not in current `STRATEGY.md` bets (early adoption of a later bet by the owner's choice; no vision conflict).

### Overview

| Phase | Goal | Files | Steps | `parallel_safe` | Effort | Size |
|---|---|---:|---:|---|---|---|
| P1 | Wire local library link, gitignore tarballs, and add local-dep deploy guard | 3 | 4 | no | low | M |
| P2 | Build `core-adapter.ts` and delegate unit/board-foot math in `model.ts` | 3 | 5 | no | medium | M |
| P3 | Delegate `linear.ts` and `sheet.ts` optimizers and verifiers to `cutlist-core` | 2 | 4 | yes | medium | M |
| P4 | Delegate core CSV generation in `exports.ts` to `formatCutCsv` | 1 | 3 | yes | low | S |
| P5 | Run packed-tarball proof, update architecture/deploy docs, and write ADR 0003 | 3 | 5 | no | low | M |

Size M · 5 phases · 12 files · 2 parallel_safe · longest chain P1 → P2 → P3 → P5 · risk medium (local pre-publish dependency must stay out of `package.json`/lockfile so Cloudflare Pages auto-deploy on `main` is never broken; subtle verifier/CSV adapter edges between app types and library API).

### Design decisions

1. **Keep app-facing types unchanged behind `src/lib/planner/core-adapter.ts`** — `CutPlan.tsx`, `SheetCutDiagram.tsx`, `groupCutPlans.ts`, and existing tests rely on `kerfUm`, `costCents`, `usedAreaUm2`, `wasteAreaUm2`, `usedUm`, `wasteUm`, and `totalCostCents`; adapting at the planner boundary guarantees zero UI edits.
2. **Never write `file:` or `link:` into `package.json` or `package-lock.json`** — PlankPlan Studio auto-deploys from `main` to Cloudflare Pages with no CI gate; installing locally with `--no-save` (via `npm link --no-save` during iteration and `npm install --no-save ./.local-packages/*.tgz` for tarball proof) plus a `check:deps` guard script makes accidental commits of local paths impossible.
3. **Keep `combined.ts` sequential reservation loop instead of calling `optimizeProject`** — Verified in `cutlist-core/src/project.ts` that `optimizeProject` runs each material independently without cross-material stock inventory sharing, whereas `combined.ts` must reserve `stock:`-pinned inventory before legacy materials (`part-stock.test.ts:55-62`).
4. **Synthesize `offcuts` when adapting `LinearPlan` into `verifyBoardPlan`** — `LinearPlan` has no `offcuts` property, while `cutlist-core/src/verify-board.ts` checks `plan.offcuts` against `waste > 0 && waste >= minOffcut ? [waste] : []`; synthesizing expected offcuts in `toBoardPlan` keeps `validateLinearPlan` callers working without changing `LinearPlan`.
5. **Pre-filter widthless sheet parts before calling `optimizeSheets` / `verifySheetPlan`** — `cutlist-core` rejects `width < 1` as `invalid-input` and has no `missing-width` warning code; pre-filtering in `core-adapter.ts` preserves PlankPlan Studio's `missing-width` warning without triggering spurious `Part quantity mismatch` errors (`sheet.test.ts:62-64`).
6. **Preserve app warning/verifier message contracts in the adapter** — Enrich `missing-price` warnings with `${material.name}` and `"manual price"` (matching `VISION.md` and `linear.test.ts:80`) and normalize `verifyBoardPlan`'s `"Stock cross-section is "` prefix to `"Stock cross-section "` (`linear.test.ts:65, 73`) so existing tests pass unmodified without weakening assertions.
7. **Retain benchmark helpers (`exactLinearCostCents`, `naiveLinearCostCents`, `naiveSheetCostCents`) in `linear.ts` and `sheet.ts`** — `@chefmooon/cutlist-core` does not export these test/benchmark helpers, and `linear.test.ts`, `sheet.test.ts`, and `release-readiness.test.ts` import them.
8. **Wrap `formatCutCsv` in `exports.ts` rather than replacing `exportProject`** — `exportProject` (`model.ts`) serializes canonical schema-v3 `Project` backups (unrelated to `formatResultJson`, which serializes optimization results); `exports.ts` delegates core 11-column CSV formatting and escaping to `formatCutCsv` and layers only PlankPlan Studio's app-only `um` header suffixes, trailing `Cutlist` column, and `'Unspecified'` buy-cost label for `genericStockIds`.
9. **No `CHANGELOG.md` entry** — `CHANGELOG.md` records user-visible changes only; this adoption is an internal refactor with no UI or user-facing feature change (and public text must not mention learning or a first package).
10. **Record the adoption and local-install policy in ADR 0003** — Replacing the core optimizer/verifier with an external package and enforcing a pre-publish `--no-save` guard meets all ADR criteria.

---

### Phases

#### P1: Local dependency wiring, gitignore, and deploy-safety guard

- **Goal:** Make `@chefmooon/cutlist-core` resolvable in `node_modules` for local iteration via `npm link --no-save` without polluting `package.json` or `package-lock.json`, ignore local tarballs, and add `npm run check:deps` to guard against `file:`/`link:` specifiers.
- **depends_on:** none
- **Files owned:**
  - `.gitignore` (modify)
  - `scripts/check-no-local-deps.mjs` (create)
  - `package.json` (modify — add `"check:deps"` script only; do NOT add `@chefmooon/cutlist-core` to `dependencies`)
- **Ripple tests:** none
- **Steps:**
  1. Confirm the read-only library repo at `C:/Users/justi/Documents/Git/general-dev/libraries/cutlist-core/cutlist-core` already has a built `dist/` (`dist/index.js`, `dist/index.d.ts`). Do NOT edit any file in the library repo. Run `npm link` in the library repo (registers the global symlink without modifying library files; if the library's `dist/` is missing, report blocked to the coordinator).
  2. In PlankPlan Studio, run `npm link @chefmooon/cutlist-core --no-save` and verify `node_modules/@chefmooon/cutlist-core/dist/index.js` and `dist/index.d.ts` resolve and `git diff package.json package-lock.json` is empty.
  3. Add `.local-packages/` and `*.tgz` to `.gitignore` under a `# Local pre-publish packages` comment.
  4. Create `scripts/check-no-local-deps.mjs` (ESM Node script) that reads `package.json` and `package-lock.json` and exits non-zero if any dependency or lockfile entry uses `file:`, `link:`, or a local filesystem path; add `"check:deps": "node scripts/check-no-local-deps.mjs"` to `package.json` scripts.
- **Acceptance criteria:**
  - `node -e "import('@chefmooon/cutlist-core').then(m => console.log(Object.keys(m).length))"` succeeds from PlankPlan Studio.
  - `npm run check:deps` exits 0.
  - `package.json` and `package-lock.json` contain no `file:`, `link:`, or `@chefmooon/cutlist-core` local reference.
- **Checks:**
  - `npm run check:deps`
  - `node -e "import('@chefmooon/cutlist-core').then(m => { if (!m.optimizeBoards || !m.optimizeSheets || !m.formatCutCsv) process.exit(1); })"`
- **parallel_safe:** no
- **effort:** low
- **docs:** `docs/HOW-TO-DEPLOY.md` (Section "Before pushing to `main`" — updated in P5)

---

#### P2: Shared core adapter and unit/pricing delegation in `model.ts`

- **Goal:** Introduce `src/lib/planner/core-adapter.ts` as the single translation layer between PlankPlan Studio types and `@chefmooon/cutlist-core` types, and delegate unit conversions and `boardFootCents` in `src/lib/planner/model.ts` to `@chefmooon/cutlist-core`.
- **depends_on:** P1
- **Files owned:**
  - `src/lib/planner/core-adapter.ts` (create)
  - `src/lib/planner/core-adapter.test.ts` (create)
  - `src/lib/planner/model.ts` (modify)
- **Ripple tests:**
  - `src/lib/planner/model.test.ts`
- **Steps:**
  1. In `src/lib/planner/model.ts`:
     - Import `UM_PER_INCH`, `boardFootPrice`, `inchesFromUm`, `millimetersFromUm`, `umFromInches`, `umFromMillimeters` from `@chefmooon/cutlist-core`.
     - Re-export `umFromInches`, `umFromMillimeters`, `inchesFromUm`, `millimetersFromUm` with identical signatures.
     - Keep `centsFromDollars`, `dollarsFromCents`, `parseFractionalInches`, and all `Project`/validation/serialization exports untouched.
     - Update `boardFootCents` to keep its two existing guard throws (`'Board-foot pricing requires positive stock width, thickness, and length'` and `'Board-foot rate is required'`) and delegate the calculation to `boardFootPrice({ length: stock.length.um, width: stock.widthUm, thickness: stock.thicknessUm, price: stock.price.cents }, UM_PER_INCH)`.
  2. Create `src/lib/planner/core-adapter.ts` (two-space indent, semicolons, `import type` for type-only imports to satisfy `verbatimModuleSyntax`):
     - `toBoardProblem(project: Project, material: Material): BoardProblem` — filters `project.parts` to `material.id`, filters `material.stocks` to `s.length.um > 0`, maps `Dimension`/`Money` fields to plain integers, passes `minOffcut: project.minOffcutLinear.um` and `unitsPerInch: UM_PER_INCH`.
     - `fromBoardPlan(plan: CoreBoardPlan): LinearPlan` — maps `cost -> costCents`, `usedLength -> usedUm`, `wasteLength -> wasteUm`, `cuts: { partId, length } -> { partId, lengthUm }`.
     - `toBoardPlan(plan: LinearPlan, minOffcutUm: number): CoreBoardPlan` — reverse mapping, synthesizing `offcuts: plan.wasteUm > 0 && plan.wasteUm >= minOffcutUm ? [plan.wasteUm] : []`.
     - `toSheetProblem(project: Project, material: Material): { problem: SheetProblem; missingWidthParts: Part[] }` — partitions material parts into valid-width parts (`part.width?.um` > 0) and `missingWidthParts`, filters stocks to `(s.widthUm ?? 0) > 0 && s.length.um > 0`, maps `minOffcut: { shortSide: project.minOffcutSheet.shortSideUm, longSide: project.minOffcutSheet.longSideUm }` and `layout: project.sheetLayout`.
     - `fromSheetCutTree(node: CoreSheetCutTree): SheetCutTree` and `toSheetCutTree(node: SheetCutTree): CoreSheetCutTree` — recursively map `kerf <-> kerfUm` on `type === 'cut'` nodes.
     - `fromSheetPlan(plan: CoreSheetPlan): SheetPlan` and `toSheetPlan(plan: SheetPlan): CoreSheetPlan` — map `cost <-> costCents`, `usedArea <-> usedAreaUm2`, `wasteArea <-> wasteAreaUm2`, and `cutTree`.
     - Warning/error mappers:
       - `mapBoardWarning(warning: CorePlanWarning, materialName: string): PlanWarning` — for `code === 'missing-price'`, format `${materialName} has stock without a positive manual price. Enter a price or provide enough owned quantity.`; otherwise preserve `code`, `message`, and optional `partId`.
       - `mapBoardVerificationError(error: VerificationError): string` — normalize `'Stock cross-section is '` prefix to `'Stock cross-section '` so existing verifier message contracts hold.
       - `mapSheetWarning(warning: CorePlanWarning, materialName: string): PlanWarning` — for `code === 'missing-price'`, format `${materialName} has sheet stock without a positive manual price or remaining owned quantity.`; otherwise preserve `code`, `message`, and optional `partId`.
  3. Create `src/lib/planner/core-adapter.test.ts` covering:
     - `toBoardProblem` filtering non-positive stock lengths and setting `unitsPerInch === 25400`.
     - `fromBoardPlan` / `toBoardPlan` round-trip including `offcuts` synthesis (`wasteUm > 0 && wasteUm >= minOffcut` vs zero waste).
     - `toSheetProblem` separating `missingWidthParts` and mapping `minOffcut` / `layout`.
     - `fromSheetCutTree` / `toSheetCutTree` recursive `kerf` <-> `kerfUm` round-trip.
     - Warning and verification error mappers (`missing-price` manual price wording, `cross-section-undersize`/`unverified` normalization).
- **Acceptance criteria:**
  - `model.ts` delegates `umFromInches`, `umFromMillimeters`, `inchesFromUm`, `millimetersFromUm`, and `boardFootCents` to `@chefmooon/cutlist-core`.
  - `core-adapter.ts` compiles cleanly under `tsconfig.app.json` (`verbatimModuleSyntax`, `noUnusedLocals`, `erasableSyntaxOnly`).
  - `core-adapter.test.ts` and `model.test.ts` pass.
- **Checks:**
  - `npx vitest run src/lib/planner/core-adapter.test.ts src/lib/planner/model.test.ts`
- **parallel_safe:** no
- **effort:** medium
- **docs:** none

---

#### P3: Replace linear and sheet optimizers and verifiers with `@chefmooon/cutlist-core`

- **Goal:** Replace the packing, optimization, and verification logic in `src/lib/planner/linear.ts` and `src/lib/planner/sheet.ts` with `@chefmooon/cutlist-core`'s `optimizeBoards`, `verifyBoardPlan`, `optimizeSheets`, and `verifySheetPlan`, keeping all exported signatures and benchmark helpers intact.
- **depends_on:** P2
- **Files owned:**
  - `src/lib/planner/linear.ts` (modify)
  - `src/lib/planner/sheet.ts` (modify)
- **Ripple tests (run and verify; expected to pass without modification unless an allowed library difference changes an assertion):**
  - `src/lib/planner/linear.test.ts`
  - `src/lib/planner/linear.performance.test.ts`
  - `src/lib/planner/sheet.test.ts`
  - `src/lib/planner/combined.test.ts`
  - `src/lib/planner/part-stock.test.ts`
  - `src/lib/planner/release-readiness.test.ts`
  - `src/components/cutlist/CutPlanSummary.test.tsx`
  - `src/components/cutlist/LinearCutDetails.test.tsx`
  - `src/components/cutlist/SheetCutOrder.test.tsx`
- **Steps:**
  1. Refactor `src/lib/planner/linear.ts`:
     - Remove internal `pack`, `permutations`, `planForOrder`, `selectStockMix`, `usedLength`, `crossSectionFit`, `fitsPart`, and hand-rolled `validateLinearPlan` body.
     - Keep `exactLinearCostCents` and `naiveLinearCostCents` (and their tiny `Unit`, `priceOf`, `fits` helpers) for benchmarks and tests.
     - Implement `validateLinearPlan(project, materials, plans)` using `verifyBoardPlan` from `@chefmooon/cutlist-core`:
       - Partition `plans` by which linear material owns `plan.stockId`. Any plan whose `stockId` is not found in any linear material adds `'Unknown stock or invalid stock count'`.
       - For each linear material, build `toBoardProblem(project, material)`, convert its plans via `toBoardPlan(plan, project.minOffcutLinear.um)`, call `verifyBoardPlan(problem, corePlans)`, and push `mapBoardVerificationError(error)` for each error.
     - Implement `optimizeLinear(project, materials)` using `optimizeBoards` from `@chefmooon/cutlist-core`:
       - Skip `material.type === 'sheet'`.
       - For each linear material with at least one part (`quantity > 0`), call `optimizeBoards(toBoardProblem(project, material))`, map `result.plans.map(fromBoardPlan)`, map `result.warnings.map(w => mapBoardWarning(w, material.name))`, and track `allValid &&= result.verification.valid`.
       - Return `{ plans, warnings, totalCostCents, valid: allValid }`.
  2. Refactor `src/lib/planner/sheet.ts`:
     - Keep exported types `Rect`, `SheetCutTree`, `SheetPlan`, `SheetResult` (identical shapes, keeping `kerfUm`, `costCents`, `usedAreaUm2`, `wasteAreaUm2`, `totalCostCents`, `valid`) and keep `naiveSheetCostCents`.
     - Remove internal `tryPlacement`, `pack`, `packStrips`, `replaceTree`, `cutCount`, and hand-rolled `validateSheetPlan` body.
     - Implement `validateSheetPlan(project, material, plans)` using `verifySheetPlan` from `@chefmooon/cutlist-core`:
       - Build `{ problem }` via `toSheetProblem(project, material)` (which excludes widthless parts, preserving `sheet.test.ts:62-64`).
       - Convert `plans` via `toSheetPlan`, call `verifySheetPlan(problem, corePlans)`, and return `verification.errors.map(error => error.message)`.
     - Implement `optimizeSheets(project, materials = project.materials)` using `optimizeSheets as coreOptimizeSheets` from `@chefmooon/cutlist-core`:
       - For each `material` where `material.type === 'sheet'`:
         - Call `{ problem, missingWidthParts } = toSheetProblem(project, material)`.
         - If `missingWidthParts.length > 0`: push `{ code: 'missing-width', message: `${material.name} has parts without a width.` }` (when any missing-width part has `quantity > 0`), plus per-part `{ code: 'missing-width', message: `${part.name} needs a width for sheet planning.`, partId: part.id }`, and continue (skipping `coreOptimizeSheets` for this material; note `valid` stays `true` when there are no `invalid-plan` errors, matching current `sheet.ts:204, 247-249`).
         - If `problem.parts.every(p => p.quantity === 0)` (no active parts), continue.
         - Call `coreOptimizeSheets(problem)`, map `result.plans.map(fromSheetPlan)`, map `result.warnings.map(w => mapSheetWarning(w, material.name))`, and track `allValid &&= result.verification.valid`.
       - Return `{ plans, warnings, totalCostCents, valid: allValid }`.
  3. Run all ripple tests listed above. If any test fails due to one of the four allowed differences (code-point sorting, sheet tie-breaks, positive-area offcut filter, per-partId removal fix), document the exact reason and update only that expectation; if a failure is an adapter bug, fix the adapter.
  4. Verify `src/lib/planner/combined.ts` and `src/lib/planner/part-stock.ts` require zero changes and pass `combined.test.ts` and `part-stock.test.ts`.
- **Acceptance criteria:**
  - `linear.ts` and `sheet.ts` contain no in-repo packing/guillotine/strip/verifier implementations; all optimization and verification delegate to `@chefmooon/cutlist-core`.
  - Every ripple test passes, including `linear.performance.test.ts` (< 2000ms) and `release-readiness.test.ts`.
  - `combined.ts` and `part-stock.ts` continue to handle `stock:` reservation, generic stock zero-pricing, unresolved parts, and tax unchanged.
- **Checks:**
  - `npx vitest run src/lib/planner/linear.test.ts src/lib/planner/linear.performance.test.ts src/lib/planner/sheet.test.ts src/lib/planner/combined.test.ts src/lib/planner/part-stock.test.ts src/lib/planner/release-readiness.test.ts src/components/cutlist/CutPlanSummary.test.tsx src/components/cutlist/LinearCutDetails.test.tsx src/components/cutlist/SheetCutOrder.test.tsx`
- **parallel_safe:** yes (independent of P4 after P2)
- **effort:** medium
- **docs:** `docs/ARCHITECTURE.md` (Section 3 "Optimize", Section 5 "Boundaries and invariants", Section 6 "External dependencies" — updated in P5)

---

#### P4: Delegate CSV generation in `exports.ts` to `@chefmooon/cutlist-core`

- **Goal:** Replace core CSV row generation and quoting in `src/lib/planner/exports.ts` with `formatCutCsv` from `@chefmooon/cutlist-core`, preserving PlankPlan Studio's 12-column CSV output (`Length um`, `Width um`, `X um`, `Y um`, `Cutlist`, and `'Unspecified'` buy cost for generic stocks).
- **depends_on:** P2
- **Files owned:**
  - `src/lib/planner/exports.ts` (modify)
- **Ripple tests:**
  - `src/lib/planner/exports.test.ts`
  - `src/lib/planner/part-stock.test.ts`
- **Steps:**
  1. Refactor `src/lib/planner/exports.ts` to import `formatCutCsv` from `@chefmooon/cutlist-core` and `toBoardPlan` / `toSheetPlan` from `./core-adapter`:
     - Keep `preparePlanningProject(project)` to resolve stock/material names and `genericStockIds`, and build `cutlistNames` from `project.cutlists`.
     - For each `LinearPlan`, call `formatCutCsv({ kind: 'board', problem, plans: [toBoardPlan(plan, project.minOffcutLinear.um)], materialName: entry?.material ?? '' })` (building a minimal `BoardProblem` with the stock name and matching project part names) and extract its data rows (`lines.slice(1)`).
     - For each `SheetPlan`, call `formatCutCsv({ kind: 'sheet', problem, plans: [toSheetPlan(plan)], materialName: entry?.material ?? '' })` (building a minimal `SheetProblem` with the stock name and matching project part dimensions/names) and extract its data rows (`lines.slice(1)`).
     - Apply PlankPlan Studio's app-only CSV extensions cleanly using a small RFC-4180 quoted-row helper (`parseQuotedCsvRow` + `escapeCsvCell`):
       - Emit the app header: `['Material', 'Stock', 'Stock count', 'Owned', 'Buy cost', 'Part', 'Length um', 'Width um', 'X um', 'Y um', 'Rotated', 'Cutlist']`.
       - For each data row: if `prepared.genericStockIds.has(plan.stockId)`, replace column index 4 (`Buy cost`) with `'Unspecified'`; append the part's cutlist name (`cutlistNames.get(part?.cutlistId ?? '') ?? ''`) as column 12; re-join with `\r\n`.
  2. Verify `exportCutCsv` handles embedded commas and quotes in part/material/stock/cutlist names (such as `'Panel, "wide"'` in `exports.test.ts`).
  3. Run `exports.test.ts` and `part-stock.test.ts`.
- **Acceptance criteria:**
  - `exports.ts` calls `formatCutCsv` from `@chefmooon/cutlist-core` for both linear and sheet rows.
  - Output format matches PlankPlan Studio's existing 12-column CSV (including `um` header suffixes, `Cutlist` column, `'Unspecified'` for generic stock, and `\r\n` line endings).
  - `exports.test.ts` and `part-stock.test.ts` pass unchanged.
- **Checks:**
  - `npx vitest run src/lib/planner/exports.test.ts src/lib/planner/part-stock.test.ts`
- **parallel_safe:** yes (independent of P3 after P2)
- **effort:** low
- **docs:** `docs/ARCHITECTURE.md` (Section 3 "Import and export" — updated in P5)

---

#### P5: Tarball proof, architecture/deploy docs, and ADR 0003

- **Goal:** Prove `@chefmooon/cutlist-core` as a packed tarball (testing its `exports` map, `.d.ts` declarations, and `files` list), update `docs/ARCHITECTURE.md` and `docs/HOW-TO-DEPLOY.md`, and record ADR 0003.
- **depends_on:** P3, P4
- **Files owned:**
  - `docs/ARCHITECTURE.md` (modify)
  - `docs/HOW-TO-DEPLOY.md` (modify)
  - `docs/decisions/0003-adopt-cutlist-core-library.md` (create)
- **Ripple tests:** none (overall checks run after P5)
- **Steps:**
  1. Pack `@chefmooon/cutlist-core` from the read-only library repo into PlankPlan Studio's gitignored `.local-packages/` directory without writing inside the library repo:
     - `mkdir -p .local-packages` (or PowerShell `New-Item -ItemType Directory -Force .local-packages`)
     - `npm pack "C:/Users/justi/Documents/Git/general-dev/libraries/cutlist-core/cutlist-core" --pack-destination "./.local-packages"`
     - Unlink the iteration symlink and install the packed tarball without touching `package.json` / `package-lock.json`:
       `npm unlink --no-save @chefmooon/cutlist-core` (if linked) and `npm install --no-save "./.local-packages/chefmooon-cutlist-core-0.1.0.tgz"`
     - Verify `node_modules/@chefmooon/cutlist-core` is a real extracted directory (not a symlink) and `git status` shows no `.tgz` tracked and no `file:`/`link:` in `package.json` or `package-lock.json`.
  2. Update `docs/ARCHITECTURE.md`:
     - Section 3 (`Optimize` and `Import and export`): note that `linear.ts`, `sheet.ts`, and `exports.ts` delegate optimization, verification, and core CSV row generation to `@chefmooon/cutlist-core` through `src/lib/planner/core-adapter.ts`, while `part-stock.ts`, `combined.ts` stock reservation, tax, cutlists, and `exportProject` stay app-side.
     - Section 5 (`Boundaries and invariants`): remove the stale line 65 claim that `VISION.md` is missing (it exists at `VISION.md`).
     - Section 6 (`External dependencies`): add `@chefmooon/cutlist-core` (board/sheet optimization, verification, unit math, core CSV formatting; installed locally via `--no-save` tarball on `dev` until published).
     - Section 8 (`Decisions`): add `- [0003](decisions/0003-adopt-cutlist-core-library.md): adopt @chefmooon/cutlist-core behind an adapter and guard local pre-publish installs`.
  3. Update `docs/HOW-TO-DEPLOY.md`:
     - In "Before pushing to `main`", add `npm run check:deps` alongside `npm run test`, `npm run lint`, `npm run build`, and add a short note that `@chefmooon/cutlist-core` must be a published registry semver range in `package.json` (never a local link or tarball) before fast-forwarding `main`.
  4. Create `docs/decisions/0003-adopt-cutlist-core-library.md` following the exact format of `0001` and `0002` (`# <Title>`, `**Status:** Accepted`, `## Context`, `## Decision`, `## Consequences`):
     - Cover the adoption of `@chefmooon/cutlist-core` behind `src/lib/planner/core-adapter.ts` (keeping app-only domain logic and UI types isolated) and the pre-publish local install policy (`npm link --no-save` for iteration, `npm pack` + `npm install --no-save` for tarball proof, `npm run check:deps` guard, switching to `npm install @chefmooon/cutlist-core@^0.1.0` after publish before merging to `main`).
  5. Run the overall checks (`npm run check:deps`, `npm run lint`, `npm run build`, `npm run test`) against the installed tarball.
- **Acceptance criteria:**
  - `node_modules/@chefmooon/cutlist-core` is installed from the packed `.tgz` tarball (not a symlink) and passes TypeScript (`tsc -b`), Vite (`vite build`), ESLint, and Vitest.
  - `docs/ARCHITECTURE.md`, `docs/HOW-TO-DEPLOY.md`, and `docs/decisions/0003-adopt-cutlist-core-library.md` are accurate and consistent with the code.
  - `git status` shows no `.local-packages/` or `.tgz` files tracked, and `package.json`/`package-lock.json` contain no local dependency specifiers.
- **Checks:**
  - `npm run check:deps`
  - `npm run lint`
  - `npm run build`
  - `npm run test`
- **parallel_safe:** no
- **effort:** low
- **docs:** updates `docs/ARCHITECTURE.md`, `docs/HOW-TO-DEPLOY.md`, and adds `docs/decisions/0003-adopt-cutlist-core-library.md` (no `CHANGELOG.md` entry).

---

### Acceptance criteria (overall)

1. `src/lib/planner/linear.ts`, `src/lib/planner/sheet.ts`, `src/lib/planner/exports.ts`, and `src/lib/planner/model.ts` (unit/board-foot helpers) delegate to `@chefmooon/cutlist-core` through `src/lib/planner/core-adapter.ts`.
2. Zero UI files (`src/components/`, `src/routes/`) or `src/routeTree.gen.ts` are modified; app-only features (`preparePlanningProject`, `combined.ts` stock reservation, cutlists, planning groups, tax, currency, 3D design, persistence) behave identically.
3. All existing planner, optimizer, export, component, and workflow tests pass against the packed `.tgz` tarball of `@chefmooon/cutlist-core`.
4. `package.json` and `package-lock.json` contain no `file:` or `link:` dependency, `.local-packages/` and `*.tgz` are gitignored, and `npm run check:deps` passes.
5. `docs/ARCHITECTURE.md`, `docs/HOW-TO-DEPLOY.md`, and `docs/decisions/0003-adopt-cutlist-core-library.md` reflect the new architecture and pre-publish guard.

### Checks (overall)

Run once after P5 against the installed `.tgz` tarball:
- `npm run check:deps` — passes when `package.json` and `package-lock.json` contain no `file:`, `link:`, or local path specifiers.
- `npm run lint` — passes with 0 ESLint errors.
- `npm run build` — passes `tsc -b` (verifying `@chefmooon/cutlist-core`'s `.d.ts` declarations and `exports` map) and `vite build` into `dist/`.
- `npm run test` — passes the full Vitest suite (unit, performance, component, and `planner-workflow.test.tsx`).

### Manual checks (owner)

1. **Confirm no local dependency is staged before pushing `dev`:**
   - Run `git status` and `git diff package.json package-lock.json` to confirm no `.tgz`, `file:`, or `link:` dependency is tracked.
   - Run `npm run check:deps`.
2. **Clean-checkout tarball verification (optional extra proof before publishing the library):**
   - In a temporary copy of `dev`, run `npm ci`, then `npm install --no-save <path-to-chefmooon-cutlist-core-0.1.0.tgz>`, then `npm run build && npm run test` to confirm the packed tarball works on a clean `node_modules`.
3. **Post-publish transition (after `@chefmooon/cutlist-core` is published to npm, before merging `dev` to `main`):**
   - Remove `.local-packages/` and run `npm install @chefmooon/cutlist-core@^0.1.0` on `dev`.
   - Confirm `package.json` and `package-lock.json` record the published registry version, run `npm run check:deps && npm run lint && npm run build && npm run test`, commit on `dev`, verify the Cloudflare Pages preview, and only then fast-forward `main`.

### Risks and open questions

- **Library findings for the owner (read-only repo; no edits planned inside `cutlist-core`):**
  1. **`formatCutCsv` lacks extensibility for app-only columns/labels:** `cutlist-core/src/output.ts` hardcodes 11 unitless headers (`Length`, `Width`, `X`, `Y`) and numeric `plan.cost`, with no option for trailing columns (`Cutlist`), unit suffixes (`Length um`), or string overrides (`'Unspecified'` for generic stock). PlankPlan Studio works around this by parsing and enriching `formatCutCsv`'s rows in `exports.ts`.
  2. **`verifyBoardPlan` omits `quantity: 0` parts from `expected`:** In `cutlist-core/src/verify-board.ts` (`lines 23, 51, 91-93`), `expected` skips `part.quantity === 0` while `parts` includes it, so a tampered plan containing a cut for a `quantity: 0` part would not be flagged as a quantity mismatch.
  3. **`verifySheetPlan` emits duplicate `grain-lock-violated` errors:** In `cutlist-core/src/verify-sheet.ts` (`lines 57, 68`), a rotated grain-locked placement is reported twice (once during placement check and once during cut-tree leaf check). Harmless for `valid: false` checks, worth tidying in a future library release.
  4. **`optimizeProject` does not share stock inventory across materials:** `cutlist-core/src/project.ts` maps materials independently, so PlankPlan Studio cannot replace `combined.ts`'s `stock:`-first inventory reservation loop with `optimizeProject`.
  5. **Minor wording deltas:** `board.ts` uses `"positive price"` (vs app's `"manual price"`) and `verify-board.ts` uses `"Stock cross-section is undersized/unverified:"` (vs app's `"Stock cross-section undersized/unverified:"`); handled cleanly in `core-adapter.ts`.
  6. **No `missing-width` warning code in `cutlist-core`:** `validateSheetProblem` requires `width >= 1`, so `core-adapter.ts` pre-filters widthless parts before calling `optimizeSheets`/`verifySheetPlan`.
- **`docs/ARCHITECTURE.md` disagreement found:** Line 65 states `VISION.md` is missing, but `VISION.md` exists (author-approved `2026-11-27`); P5 fixes this.
- **Unlinked `dev` checkout before publish:** Because `@chefmooon/cutlist-core` is intentionally omitted from `package.json` until published, a fresh `npm ci` on `dev` will fail `tsc -b` until the local tarball is installed with `npm install --no-save` (or the package is published and added to `package.json`). This is intentional to protect `main` from ever auto-deploying a broken `file:` dependency.
- **Open questions:** none.

### ADR candidates

1. **ADR 0003 (`docs/decisions/0003-adopt-cutlist-core-library.md`): Adopt `@chefmooon/cutlist-core` behind a local adapter and guard pre-publish installs**
   - **Tests met:** Hard to reverse (establishes an external dependency boundary for the app's core planning engine); rules out obvious alternatives; a future agent would otherwise reopen why app types weren't replaced directly, why `optimizeProject` isn't used in `combined.ts`, or why `@chefmooon/cutlist-core` isn't a `file:` dependency on `dev`.
   - **Alternatives ruled out:** Keeping duplicate optimizer/verifier/CSV logic in-repo; coupling UI components directly to `cutlist-core` types; committing a `file:`/`link:` dependency to `package.json` on `dev`.
   - **Scheduled in:** P5.

### Assumptions to confirm

none

### Out of scope / do not touch

- Editing any file inside `C:/Users/justi/Documents/Git/general-dev/libraries/cutlist-core/cutlist-core` (read-only).
- Publishing `@chefmooon/cutlist-core` to npm or creating git tags/releases.
- Any UI changes (`src/components/`, `src/routes/`, `src/index.css`) or editing `src/routeTree.gen.ts`.
- SVG rendering, MCP server, CLI, `STRATEGY.md` changes, or `CHANGELOG.md` entries.
- Touching `main`, committing, pushing, or creating worktrees.

## Run log

### 1. Planned (2026-12-09)

- Planner: gemini-4-neon, medium (worker, Antigravity); scouts: Gemini 4 Flash (2), Gemini 4 Pro (1)
- plan_time: 7m
- plan_usage: +6% antigravity five-hour, +1% weekly (approximate)

### 2. Implementer started (2026-12-09)

- Requested: codex gpt-6.1-terra medium (user pick); dispatch ctx_dde3ef6c1336; usage probe n/a

### 3. Implementer report (2026-12-09)

- STATUS done; PHASES P1-P5 via luna subagents; all checks passed (check:deps, lint, build, full vitest 80 files / 480 tests against extracted tarball).
- Deviation: exports.test.ts gained new coverage (quoted/multiline names, unknown stock). Manual owner checks pending.
- cost: stage=implement harness=codex model=gpt-6.1-terra/medium time=n/a usage=n/a
- MODELS: reported unverified.

### 4. Review started (2026-12-09)

- Reviewer: antigravity gemini-4-neon medium (user pick)

### 5. Review round 1 (2026-12-09)

- Reviewer antigravity gemini-4-neon/medium; VERDICT fixes-needed; checks (check:deps, lint, build, vitest 480) pass.
- F1 major exports.ts:66-119: mixed legacy + stock-pinned parts sharing one stock lose pinned parts (raw partId, blank dims) because first matching material is used; build problem.parts from project.parts directly and add regression test.
- F2 minor sheet.ts:39-43: skips optimizing when only zero-quantity parts lack width; continue only if some missing part has quantity > 0.
- F3 minor check-no-local-deps.mjs:37-42: also flag lockfile entry.link === true.
- F4 minor ARCHITECTURE.md:106: "Only two ADRs so far" is stale.
- Awaiting owner choice of fixes (none sent yet). cost: stage=review harness=antigravity model=gemini-4-neon/medium time=n/a usage=n/a

### 6. Fixes round 1 (2026-12-09)

- Owner chose all of F1-F4; sent to implementer (dispatch ctx_7b0a0cedc7ee). Result: all fixed (exports.ts + test, sheet.ts + test, check-no-local-deps.mjs, ARCHITECTURE.md); vitest 83 files... 483 tests pass, lint/typecheck/check:deps pass. link:true guard case not executed synthetically.
- cost: stage=fixes harness=codex model=gpt-6.1-terra/medium time=n/a usage=n/a

### 7. Review round 2 started (2026-12-09)

- Reviewer antigravity gemini-4-neon/medium

### 8. Review round 2 (2026-12-09)

- VERDICT clean; no findings. F1-F4 verified; link:true guard verified with a scratchpad lockfile; check:deps, lint, build, vitest (483 tests) pass; package.json and lockfile have no library, file: or link: reference.
- cost: stage=review harness=antigravity model=gemini-4-neon/medium time=n/a usage=n/a

### Completed (2026-12-09)

- Fixes F1-F4 applied by the implementer; second review clean. Coordinator checks: check:deps pass; vitest 80 files, 483 tests pass; build pass. Committed on dev with the implementation and ADR 0003. Not pushed.

<!-- run-log-end -->
