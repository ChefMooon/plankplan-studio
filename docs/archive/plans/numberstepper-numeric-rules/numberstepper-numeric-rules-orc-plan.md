---
name: numberstepper-numeric-rules
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: sonnet/medium
implementer: antigravity gemini-4-neon high
dispatch: ctx_0de6dca0a144
created: 2026-11-27
phases: 5/5
impl_time: ~16m
impl_usage: +1% weekly Gemini
models: [antigravity/gemini-4-neon, flash, claude/sonnet (review)]
size: M
files: 10
plan_time: 1m11s
plan_usage: n/a
---
# Plan: NumberStepper owns numeric rules

## Plan (approved)

**Gate:** valid, not now. Serves "The user owns every number" but is not a current STRATEGY bet. Implementation waits for the "Make price entry unambiguous" fix and follows the first release. P3 must not start before the price fix lands.

**Summary:** `stepValue` becomes the one tested place for step size, clamping and blank handling. `NumberStepper` calls it and emits the next value in display units. Six call sites stop doing their own arithmetic: stock price, owned quantity, purchase limit (`MaterialsStockEditor.tsx`), tax rate, part quantity (`PartsEditor.tsx`), custom cross-section (`PartSizeSettings.tsx`, two instances). The dimension caller (`dimensionProps` in `src/routes/projects.$projectId.cutlist.tsx`) stays on the legacy `onStep(steps)` path.

### Overview

| id | goal | files | parallel_safe | effort | size |
|---|---|---|---|---|---|
| P1 | Pure `stepValue` helper plus tests | 2 | no | low | S |
| P2 | Stepped mode and held drag value in `NumberStepper` | 3 | no | medium | M |
| P3 | Migrate price, owned quantity, purchase limit | 1 | yes (with P4) | medium | S |
| P4 | Migrate tax rate, part quantity, custom cross-section | 2 | yes (with P3) | low | S |
| P5 | Update docs | 2 | no | low | S |

Size M · 5 phases · 10 files · 2 parallel_safe · longest chain P1 → P2 → P3 → P5 · risk medium (the price path can invent a value and the drag change can lose steps; both get regression tests).

### Design decisions
1. **Two modes on `NumberStepper`, discriminated by `step`.** A numeric `step` gives stepped mode: `onStep(next)` receives a display-unit number or `null`. No `step` gives legacy mode: `onStep(steps)` unchanged. Props are a union (`step?: never` in legacy mode). `editorTypes.ts` points at the exported legacy props type so `dimensionProps` still type-checks. Stepped mode takes numeric `min`, `max`, `step`; callers passing `min="0"` strings convert.
2. **`stepValue({ value, steps, step, min?, max?, emptyStepFrom? }): number | null`.** Pure, no React. `value` is blank (null, undefined, `''`, NaN) or a number. `steps` is a signed integer, since a drag can apply several at once.
3. **Decimal safety.** `places = max(decimals(step), decimals(value), decimals(min), decimals(max))`; do the arithmetic as `Math.round(x * 10^places)` integers and divide once at the end. Count decimals from `String(n)`, handling exponent notation. Off-grid values are never snapped; 0.01 stepped 10000 times does not drift.
4. **Blank semantics.** Blank stepping down returns `null`. Blank stepping up returns `null` unless `emptyStepFrom` is set; then it returns `emptyStepFrom` (clamped), and later steps apply normally. This keeps today's behavior: price blank → 0 → 0.01 (`emptyStepFrom=0`); limit blank → 1 (`emptyStepFrom=1`). The default is "blank stays blank".
5. **Clamping.** Clamp to `[min, max]` after stepping. A value already out of range is clamped on the next step. A `step` that is not finite or is ≤ 0 throws `RangeError`.
6. **`max` is kept.** Tax rate already uses `max=100`.
7. **Held drag value.** At pointer-down the component parses the display value into a ref `{id, y, steps, held}`. Each move applies `stepValue(held, delta)`, stores the result in `held`, and emits `onStep(held)` when it changed. It does not read the `value` prop mid-drag. Buttons and arrow keys read the prop as today.
8. **Unit conversion stays in callers.** Price: `onStep(next) => next === null ? undefined : { cents: Math.round(next * 100) }`.
9. **Parsing the display value.** `''` or non-numeric is blank; otherwise `Number(value)`.
10. **No visual change.** `min`, `max`, `step` are still forwarded to the `<input>`. Accessible names (`Increase X`, `Decrease X`, `Drag to adjust X`) are unchanged.
11. **No ADR.** `docs/decisions/` covers storage and hosting only; this is not an architectural decision.

### Phases

#### P1: `stepValue` helper
- depends_on: none (the price-fix gate applies only to P3)
- files: `src/lib/step-value.ts`, `src/lib/step-value.test.ts`
- steps: (1) decimal counting and scaled-integer arithmetic; (2) blank handling and `emptyStepFrom`; (3) clamping to `min` and `max`; (4) invalid-step guard.
- acceptance: tests cover blank (up, down, `emptyStepFrom`, `''`, NaN, undefined); bounds (min, max, out-of-range input, multi-step overshoot); decimals (0.01 stepped 1000 times equals exactly 10, 0.1+0.2 style cases, step 0.125, integer steps); negative steps.
- checks: `npx vitest run src/lib/step-value.test.ts`
- parallel_safe: no · effort: low · docs: none

#### P2: `NumberStepper` stepped mode
- depends_on: P1
- files: `src/components/ui/number-stepper.tsx`, `src/components/ui/number-stepper.test.tsx`, `src/components/cutlist/editorTypes.ts`
- ripple tests: `src/planner-workflow.test.tsx` (cases around lines 271 and 452-480) and `number-stepper.test.tsx`; found by searching `Increase `, `Decrease `, `Drag to adjust`, `NumberStepper`.
- steps: (1) union props, exporting both types; (2) `emit(steps)` helper: stepped mode calls `stepValue` then `onStep(next)`, legacy calls `onStep(steps)`; (3) held drag value; (4) keep keyboard, button and grip markup and labels identical; (5) point `editorTypes.ts` at the legacy props type; (6) rewrite the test harnesses to stepped mode and keep one legacy-mode test.
- new component tests: buttons and arrow keys honoring min and max; blank stays blank on down and on up, becomes `emptyStepFrom` on up when given; no drift over many 0.01 clicks; drag emits absolute values and keeps the 8px / direction / cancel / tap-adds-no-steps math; rapid drag moves batched without re-render lose no steps and the prop is not read mid-drag; legacy-mode call still emits `onStep(steps)`.
- acceptance: existing assertions still pass; `tsc` is clean for `dimensionProps` consumers.
- checks: `npx vitest run src/components/ui/number-stepper.test.tsx`, then `npx tsc -b`
- parallel_safe: no · effort: medium · docs: none (P5)

#### P3: Migrate stock price, owned quantity, purchase limit
- **Gate:** the price fix must have landed. Rebase on it and read its blank-price decision first.
- depends_on: P2 plus the gate
- files: `src/components/cutlist/MaterialsStockEditor.tsx`
- ripple tests: `src/planner-workflow.test.tsx` (stock workflow around lines 445-460, blank-steps case around 461). Adjust expectations only if the price fix changed blank-price behavior.
- steps: (1) price: `step={0.01}`, `min={0}`, `emptyStepFrom` as the price fix specifies (default `0`); `onStep` converts to cents and maps `null` to `undefined`; keep `onChange`, placeholder and `aria-required`. (2) owned quantity: `step={1}`, `min={0}`, `onStep` uses `next ?? 0`. (3) purchase limit: `step={1}`, `min={0}`, `emptyStepFrom={1}`, `quantityLimit: next ?? undefined`. (4) remove inline `Math.max`/`steps`/`cents + steps` arithmetic from the `onStep` handlers; typed `onChange` parsing stays, with a comment saying so.
- acceptance: blank down-step leaves price and limit blank; up from blank gives 0 for price and 1 for limit; price shows 0.01 on the next step up; the "no positive purchase price" help text behavior is unchanged.
- checks: `npx vitest run src/planner-workflow.test.tsx -t "stock"`
- parallel_safe: yes (disjoint from P4) · effort: medium · docs: none

#### P4: Migrate tax rate, part quantity, custom cross-section
- depends_on: P2
- files: `src/components/cutlist/PartsEditor.tsx`, `src/components/cutlist/PartSizeSettings.tsx`
- ripple tests: `src/planner-workflow.test.tsx` (part quantity around line 271 and the tax rate cases); also `npx vitest run src/components/cutlist`.
- steps: (1) tax rate: `step={0.01}`, `min={0}`, `max={100}`, `taxRate: next ?? undefined`; remove the manual rounding and `Math.min`. (2) part quantity: `step={1}`, `min={1}`, `quantity: next ?? p.quantity`. (3) custom cross-section: `step={0.125}`, `min={0.001}`; `onStep(next)` converts `um = Math.max(1, Math.round(next * factor))`; remove the `steps * factor / 8` arithmetic. (4) check metric: the 0.125 mm step must keep today's 125 µm step.
- acceptance: no `steps` arithmetic remains in these two files except for dimension callers; behavior unchanged.
- checks: `npx vitest run src/planner-workflow.test.tsx -t "part|tax"`
- parallel_safe: yes · effort: low · docs: none

#### P5: Docs
- depends_on: P3, P4
- files: `docs/DESIGN.md`, `docs/ARCHITECTURE.md`
- steps: (1) `docs:` add a `NumberStepper` row to the shared controls table in `docs/DESIGN.md` describing the stepped API (`step`, `min`, `max`, `emptyStepFrom`, `onStep(next)`) and the legacy `onStep(steps)` mode for dimension fields. (2) `docs:` add `src/lib/step-value.ts` to the `src/lib/` description in `docs/ARCHITECTURE.md`; verify the wording first, since that file lists `number-stepper` at line 24.
- CHANGELOG: no entry, because this is an internal refactor with no user-visible change.
- checks: none (docs only)
- parallel_safe: no · effort: low

### Acceptance criteria (overall)
- No caller outside the dimension caller does its own step, clamp or blank arithmetic.
- A 0.01 price stepped repeatedly never drifts; a blank field never gets a value unless `emptyStepFrom` is set.
- Rapid drag steps are not lost.
- Existing tests pass; new tests cover the helper (blank, bounds, decimals) and the component.
- No visual or accessible-name change; `dimensionProps` untouched.

### Checks (overall)
- `npm run test`
- `npm run lint`
- `npm run build`

### Risks and open questions
- **Blocking for P3 only:** the price blank behavior from the price fix. If it changes `emptyStepFrom` for price, set that value and adjust the blank-steps test (about line 461 of `planner-workflow.test.tsx`).
- **Legacy-mode debt:** dimension fields keep the old `onStep(steps)` contract; migrating them is a separate follow-up.
- **Typed vs stepped input:** typed `onChange` parsing stays in callers, so the two paths could diverge (e.g. a typed tax rate of 100.5 clamps in `onChange`, not in `stepValue`). Accepted for now.
- **Drag held value:** if the field changes externally during a drag, the held value wins, as scoped.
- **Rate limiting for the grip:** deferred.

### Out of scope / do not touch
- `dimensionProps` in `src/routes/projects.$projectId.cutlist.tsx` and the dimension `NumberStepper` sites.
- Rate limiting for the drag grip.
- Price blank-field semantics and UI copy (the price bet).
- New controls or visual changes; `src/routeTree.gen.ts`.

## Run log

### 1. Planned (2026-11-27)
- Planner: sonnet, medium effort (native subagent)
- plan_time: 1m11s
- plan_usage: n/a (usage probe not run)
- Scouts: none


### 2. Implementer started (2026-11-27)
- Gate waived by owner (price fix treated as landed, 0ee57f1); all phases run.
- Requested: antigravity gemini-4-neon high; dispatch ctx_0de6dca0a144
- Pre-start usage: antigravity Gemini weekly 26%, five-hour 0%

### 3. Implementer report (2026-11-27)
- STATUS done, delegated (P1,P4,P5 flash; P2,P3 inherit); all 10 files changed as planned; no deviations.
- Checks: step-value 35/35, number-stepper 8/8, cutlist 36/36, lint, build pass; full suite had 1 load-timeout flake in planner-workflow, passed 22/22 standalone.
- cost: stage=implement harness=antigravity model=gemini-4-neon/high time=~16m usage=+1% weekly, +7% five-hour (Gemini)

### 4. Review round 1 (2026-11-27)
- Reviewer: orc-phase-verifier subagent, sonnet/medium. VERDICT: passed with minor notes. tsc, lint, full suite (79 files, 471 tests, flake did not reproduce) pass; build not run by reviewer; no out-of-scope changes; VISION resist tests clear.
- F1 (minor) PartsEditor.tsx ~251: blank tax rate used to step to 0.01 up and 0 down; now stays blank. Fix if wanted: emptyStepFrom={0}.
- Dropped: places cap (no practical impact), mid-drag external change untested (as designed).
- cost: stage=review harness=claude model=sonnet/medium time=~2m10s usage=n/a

### 5. Final summary (2026-11-27)
- Built: stepValue helper, NumberStepper stepped mode with held drag value, six call sites migrated, docs updated. 10 files. Review F1 declined by user (blank tax rate stays blank).
- Checks: tsc, lint, full suite 471/471 (reviewer), build (implementer) pass.
- Cost summary: plan sonnet/medium 1m11s usage n/a; implement antigravity gemini-4-neon/high ~16m, +1% weekly; review claude sonnet/medium ~2m10s usage n/a. Size M.

### 6. Completed (2026-11-27)
Completion date recorded retrospectively on 2026-12-02 from the implementer report, review, and final summary above.

<!-- run-log-end -->
