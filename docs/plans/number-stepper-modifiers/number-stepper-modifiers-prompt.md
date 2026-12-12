You are improving the common number input (`NumberStepper`) and its usage in PlankPlan Studio (React, TypeScript, Vite, Vitest 5, jsdom). Your job is to find the best improvements to its arrow-button steps, drag-to-adjust and keyboard stepping, add modifier-key step control (Shift, Alt, Ctrl/Cmd), and implement them in the most efficient way you can. This is an implementation task: you edit code, and you write a short report.

The control: a numeric field with up/down arrow buttons on the right and a grip button (glyph ⠿) at the far right that changes the value by click and vertical drag. Example: field "Length (in)" showing 23.938.

## Hard rules
- No git write commands: no commit, no push, no branch, no stash, no tag. Leave all changes uncommitted in the working tree.
- No package installs and no change to package.json or package-lock.json.
- Do not hand-edit `src/routeTree.gen.ts`.
- You may modify only: the files under "In scope" below, their tests, and `docs/DESIGN.md` (the NumberStepper row at line 91 and the keyboard text at line 77 only, if behaviour changes). Create new test files only next to the code they test. The only other file you create is `docs/plans/number-stepper-modifiers/number-stepper-modifiers-report.md`.
- Allowed commands: read-only git (status, log, rev-parse, diff), `npm run lint`, `npx vitest run --maxWorkers=2 <test file path>` (always pass `--maxWorkers=2`; it overrides the config value of 4), and `npm run build` once at the very end only (it runs `tsc -b && vite build` and writes build output; afterwards `git status --porcelain` must show no tracked file changed by the build). Never run `npm run test:watch`, `npm run dev`, any command with `--watch` or `-u`/`--update`, `npm run capture:readme-screenshots`, or any server. There is no `typecheck` script; type errors surface through `npm run build`.
- Before anything else, record the branch, `git log -1 --format=%h` and whether `git status --porcelain` is empty. Expected start: branch `dev`, commit `ee2fe14`, clean. If it is not clean, note the changed files in the report and do not touch them.
- Read `AGENTS.md` first and follow it. It requires reading VISION.md and STRATEGY.md first and stopping to ask the owner on a conflict. If a change would conflict with them, do not implement it; list it in the report under "Conflicts, not done".

## Scope
In scope (verified paths):
- `src/components/ui/number-stepper.tsx`: the component. `emit` lines 36-49, drag `onPointerDown`/`onPointerMove`/`finish` 51-85 (8 px of vertical travel per step, `Math.trunc((y0 - clientY) / 8)` at line 61), keyboard handler 92-95 (ArrowUp and ArrowDown only), arrow and grip buttons line 96, `parseHeldValue` 27-31.
- `src/lib/step-value.ts`: pure stepping helper (`stepValue` 54-92, `parseNumericValue`, `countDecimalPlaces`, `clampToBounds`).
- `src/index.css`: `.number-stepper` rules at 145, 147, 1013-1014, 1039, 1058, 1176-1187 (change only if needed, for example a hint or a focus state).
- Tests: `src/components/ui/number-stepper.test.tsx` (drag test at line 107, legacy mode at 153) and `src/lib/step-value.test.ts`.
- Call sites that decide step size: `src/routes/projects.$projectId.cutlist.tsx:347-370` (`dimensionProps`: imperial step is 25400/16 µm = 1/16 in, metric step is 1000 µm = 1 mm; display `(um/25400).toFixed(3)` for imperial; legacy mode has no `step` prop and rounds with `Math.round(base + incrementUm * steps)`), `src/components/cutlist/PartsEditor.tsx` (kerf 177, trim 188, min offcut 201, tax 233-239, part length 316, width 340, quantity 361-366), `src/components/cutlist/MaterialsStockEditor.tsx` (stock length 297, sheet width 311, board width 327, thickness 340, price 373-382, owned quantity 403-409, purchase limit 427-433), `src/components/cutlist/PartSizeSettings.tsx:38` (step 0.125).
- `src/components/cutlist/CutlistManager.tsx:164`: native `type="number"` input (move-allocation quantity). Migrate it to `NumberStepper` only if that is a small, safe change.
Out of scope: everything under `src/components/design/` (the native inputs at `DesignWorkspace.tsx:302`, `:304` and `ToolMeasurementBox.tsx:26` are reported, not changed; the Design tool has its own review plans), `@chefmooon/cutlist-core` (call sites only; conversion functions come from it via `src/lib/planner/model.ts:13-14`), and all other routes.

## Read first (you, directly)
1. `VISION.md` (headings: Vision; The plan minimizes cost, and says when it cannot be trusted; The user owns every number; The cutlist works without a model; Projects belong to the user; The shop is where it is read; Scope) and `STRATEGY.md` (Current focus; Bets, with sub-bets Make price entry unambiguous, Close the release evidence gaps, Keep Design usable and maintainable; Not now; Change triggers; Current facts). A change aligns if it makes entering or adjusting a number faster or clearer without changing the number the user typed. It conflicts if it moves a value the user did not ask to move, hides a value, or matches anything under "Not now". `STRATEGY.md:14` says the stepper must not invent a price on a blank field: keep `emptyStepFrom` behaviour. Mark any conflicting idea "conflicts with vision", name the principle, and do not implement it.
2. `AGENTS.md` (testing guidelines at 37-41), `docs/DESIGN.md` (`### Shared controls` line 81, the NumberStepper row at 91, keyboard operation at 77, `## Voice and accessibility` at 101, review checklist at 110), `docs/ARCHITECTURE.md:24` and `:28`. Read only those parts.
3. Design standard for UI changes: use the `ui-design-system` skill only if you change visible UI. Prefer no visual change.
Skip anything under `docs/plans/`; the stepper rules plan is archived at `docs/archive/plans/numberstepper-numeric-rules/numberstepper-numeric-rules-orc-plan.md` (read it once: it holds the earlier numeric decisions, which you must not regress).

## Work method (mandatory)
Your time is expensive. Read and decide yourself; delegate bulk and bounded work.

Step 1, understand (you): read `number-stepper.tsx`, `step-value.ts`, both test files and the `dimensionProps` block directly. That is about 6 ranges. Findings must come from this reading, not from guessing.

Step 2, scouts (optional, only if you need breadth): at most three read-only subagents on `gpt-6.1-terra` at medium effort, one narrow question each, returning at most 15 lines in the format `path:startLine-endLine | symbol | reason`. The usage list above was already located; do not re-scout it.

Step 3, decide: write down (in your head or in the report) the behaviour you will implement before editing. Cover at least:
- Arrow buttons: click steps by the field's base step; hold behaviour as it exists today (check `parseHeldValue`); modifiers apply at click time.
- Modifier convention (change only with a stated reason): Shift = 10 times the step, Alt = one tenth of the step, Ctrl or Cmd = one tenth of the step as well on platforms where it does not trigger a browser action; PageUp and PageDown = 10 times the step. Apply the same multipliers to ArrowUp and ArrowDown, to arrow-button clicks, and to drag (read the modifier live on each pointer move; when it changes mid-drag, re-anchor so the value does not jump).
- Step sizes: judge whether fixed 1/16 in and 1 mm are the best base steps for each field kind (lengths, widths, thickness, kerf, trim, price, quantity), and what a fine step (modifier) should be so it stays exact in integer µm in legacy mode and in the three-decimal imperial display. Stepping from an off-grid value such as 23.938: decide whether the first step should snap to the next grid multiple or add the step, and keep it consistent with `stepValue` in stepped mode.
- Drag: sensitivity (8 px per step), direction, cursor, drag across the screen edge (pointer capture is already used), Escape to cancel back to the starting value if cheap.
- Accessibility: the input is a native spinbutton by `type="number"`; keep keyboard and labels working (`Increase {label}`, `Decrease {label}`, `Drag to adjust {label}`). Add a tooltip or `aria-keyshortcuts` only if it helps and is cheap.
- Unit handling, `min`/`max` clamping, `emptyStepFrom`, drafts until blur (`dimensionDrafts` at route `:365-370`) and legacy versus stepped mode must keep working exactly as the existing tests require.

Step 4, implement, efficiently:
- You edit directly: the core logic in `step-value.ts` and `number-stepper.tsx`, and any change touching more than one concern at once, since these decide correctness.
- You may delegate to subagents on `gpt-6.1-terra` at medium effort (at most three, running in parallel only on disjoint files) the larger or repetitive parts: writing the new test cases, updating call-site props in the cutlist files, and the DESIGN.md text. Give each a self-contained brief with exact file paths, the behaviour decided in step 3, the allowed commands above, and the rule that it must not touch other files. Read each result's diff yourself before accepting it.
- Do not use subagents for changes under about 30 lines; edit them yourself.
- Keep the public props of `NumberStepper` backward compatible unless a call-site update in scope covers every caller.

Step 5, verify: run `npx vitest run --maxWorkers=2 src/components/ui/number-stepper.test.tsx` and `npx vitest run --maxWorkers=2 src/lib/step-value.test.ts`, then `npm run lint`, then `npm run build` once. Add tests for: each modifier on ArrowUp/ArrowDown, on arrow-button clicks and on drag (including a mid-drag modifier change), PageUp/PageDown, clamping at `min`/`max` with a modifier, legacy mode µm rounding with the fine step, and blank-field behaviour with `emptyStepFrom`. Fix failures you caused; if something fails that you did not cause, report it with the output. Note that no test imports `PartsEditor`, `MaterialsStockEditor`, `PartSizeSettings` or the cutlist route, so call-site changes need a test of the pure step logic or a small render test of the changed props.

## What to look for
Steps that jump to surprising values (off-grid starts, rounding, three-decimal display); no modifier support; fixed step regardless of field kind; drag too coarse or too sensitive; modifier keys that trigger browser actions; value jumping at drag start; clamping bugs; fields that bypass the component; inconsistent step props between similar fields (compare PartsEditor and MaterialsStockEditor); keyboard users unable to make large or fine changes.

## Severity (for the report's list of issues found)
- High: a step produces a wrong number or loses the user's typed value; a keyboard user cannot complete a core task.
- Medium: friction in a common workflow (coarse steps, no modifiers, inconsistent fields).
- Low: polish.

## Report format
Write `docs/plans/number-stepper-modifiers/number-stepper-modifiers-report.md`:
0. Header: branch, commit, clean or not, your model and effort, and whether scouts and implementers ran on `gpt-6.1-terra` (or what you used instead).
1. Summary: five lines at most.
2. Decisions: the behaviour table you implemented (input, modifier, result), with the reason for each choice and the vision fit (aligns, neutral, conflicts).
3. Changes: per file, what changed and why, with line ranges; which parts you edited yourself and which a subagent wrote.
4. Issues found and not fixed: id, title, severity, evidence (file and lines), suggested fix; include the native inputs outside scope and any "Conflicts, not done".
5. Verification: each command run and its result; test counts before and after; `git status --porcelain` after the build.
6. Efficiency log: subagents spawned (count, model and effort actually used, one line per task); line ranges read directly with the count; what you would change in this prompt.

## Rules
- Plain, exact, evidence-first. Every claim about existing behaviour cites file and lines read in this run.
- If you cannot spawn subagents on `gpt-6.1-terra`, say so in the header and use the cheapest available option, or do the work directly.
- If the scope is larger than you can finish, stop at the highest-value changes, leave the working tree passing lint and tests, and list the rest under "Issues found and not fixed".
- Machine limits: always `--maxWorkers=2` for vitest, one vitest run at a time, no parallel test runs by subagents.
