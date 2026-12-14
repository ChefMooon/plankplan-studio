# Cutlist price review and implementation plan

**Baseline** · dev · 6f9f4da · dirty before review. Only untracked file was `docs/plans/cutlist-price-review/cutlist-price-review-prompt.md`. Reviewer gpt-6.3-astra, low effort. All seven scouts ran on gpt-6.1-terra, medium.

## Summary

Clearing optional numbers can prevent subsequent saves and JSON backup. Another tab can replace unsaved edits.  
The price editor can manufacture a penny, change a rate's meaning silently and label euros as dollars.  
The screen qualifies partial totals, but CSV loses that qualification and presents cents without units.  
Fix persistence first, then entry and output. No schema change is needed.

## Findings by severity

Paths below use C = `src/components/cutlist/`, L = `src/lib/planner/`, R = `src/routes/projects.$projectId.cutlist.tsx`. All findings below are confirmed by source inspection. Tests listed in the phases are proposed regression cases unless explicitly reported as run.

### F1 · Another tab can discard unsaved work · persistence · Critical · P1

R:72–76,88–100 subscribes with `void load()` and replaces both `setAll([result.value])` and the token even after a failed save promises “Your edits remain here.” L/repository.indexeddb.ts:25–30,46–55 broadcasts other writers and compares generations. After a quota failure in A, save in B and A silently loses its draft. A queued snapshot can also pick up a newer token at execution.

Keep a per-project dirty revision and reject stale read completions. Preserve the working copy on external changes until explicit reload, without adopting the remote generation. **Confirmed. Aligns** with Projects belong to the user.

### F2 · Clearing optional inputs breaks save and backup · persistence · High · P2

C/MaterialsStockEditor.tsx:385–398,440–453 assigns `price: undefined` and `quantityLimit: undefined`. C/PartsEditor.tsx:242–251 does the same for tax. R:88–100,250–251,323–326 removes undefined only from parts and calls export directly. L/model.ts:105–113 calls serialization, L/serialization.ts:10–14 throws “Undefined value”, L/repository.indexeddb.ts:46–50 returns validation before writing. Subsequent unrelated edits inherit the bad key and a reload restores older values.

Delete cleared keys on fresh copies before update. Keep canonical serialization strict and report backup failure inline. **Confirmed. Aligns** with Projects belong to the user.

### F3 · Blank stepping creates a rate and invalid typing changes amounts · price entry · High · P3

C/StockCreationForm.tsx:40–59 and L/stock-presets.ts:163–173 create unpriced stock with zero owned. C/MaterialsStockEditor.tsx:369–400,458–460 sets `emptyStepFrom={0}`, formats to two decimals on render and clamps negatives while rounding sub-cent input. src/components/ui/number-stepper.tsx:47–65 delegates to src/lib/step-value.ts:66–91. Two upward actions yield 0 then 0.01. The first changes missing to explicit zero. The second supplies a positive purchase price without typing. The existing owned-only hint is accurate but disconnected from the always-required accessible field.

Use a decimal text draft and exact cent parsing with explicit validation. Remove price stepping, retain the shared stepper for counts and distinguish missing from entered zero in connected help. **Confirmed. Aligns** with The user owns every number.

### F4 · Currency and basis change the meaning of existing prices silently · money · High · P4

C/PartsEditor.tsx:217–229 immediately calls `update({ ...project, currency: … })`. C/MaterialsStockEditor.tsx:351–376 spreads the prior stock into a new basis and labels every currency “Manual price ($)”. L/core-adapter.ts:28–45,86–97 forwards cents plus board basis and piece-only sheet cents. L/model.ts:40–44 delegates board-foot math. A 12 × 1 × 96 inch board at 500 cents per piece becomes 500 cents per board foot, meaning 4000 cents per board. CAD defaults in L/storage.ts:7–9 and L/model.ts:90–95. The portable schema requires explicit currency relabel confirmation.

Stage currency changes and require confirmation without exchange conversion. Require confirmation to clear an existing rate when changing basis and label the current currency and unit. **Confirmed. Aligns** with The user owns every number.

### F5 · CSV loses plan status and monetary units · output · High · P5

R:328–331,437 passes plan arrays even when verification failed. C/CutPlan.tsx:278–284,530–555 explicitly qualifies partial results. L/exports.ts:8–10,63–76 emits “Buy cost” with `row.buyCost`, no currency and no status. L/exports.test.ts:96–118 expects “2500” for 2500 cents and only the fitting rail from a failed result. A detached file can appear complete and 100 times as expensive.

Block invalid and empty downloads with an explanation. Keep the existing numeric cells for verified plans and label the unit and project currency before download and in the file. **Confirmed. Aligns** with The plan minimizes cost, and says when it cannot be trusted and The shop is where it is read.

### F6 · Quantity coercion hides mistakes and permits unsaveable rows · input · Medium · P6

C/PartsEditor.tsx:358–387 and C/MaterialsStockEditor.tsx:402–455 use `Math.floor(Number(...))` with lower clamps and no upper bound. L/model.ts:56,72–74 caps rows at 10000. A pasted 2.9 becomes 2, and 10001 reaches update then fails storage validation. Repeated generic accessible names give no row context.

Keep typed counts as drafts until valid and enforce the model bounds on steps. Associate errors with row-specific controls. **Confirmed. Aligns** with The user owns every number.

### F7 · Imported stock dimensions can bypass pricing prerequisites · validation · Medium · P7

L/model.ts:40–44,72,82–109 checks safe integers but uses truthiness for board-foot dimensions and only integer presence for sheet width. A width of −1 survives both checks. L/core-adapter.ts:28–36,86–94 forwards negative board dimensions and filters out nonpositive sheet widths. Validated projects can thus lose stock during planning. Switching an undimensioned linear piece to board-foot also creates an invalid draft through C/MaterialsStockEditor.tsx:351–367.

Reject nonpositive supplied stock dimensions with field paths during import. Preserve readable existing records for explicit correction and prevent selecting an unusable basis. **Confirmed. Aligns** with The plan minimizes cost, and says when it cannot be trusted.

## Plan

### Summary

Work on dev with one local commit per phase. Keep work in the current checkout. No pushes, merges, tags, additional worktrees.  
Keep schema 3, core ownership and existing valid projects intact. Use the actual editor callbacks and repository boundary in regression tests.

### Overview

| ID | Goal | Files | Steps | parallel_safe | effort hint | Size |
|---|---|---:|---:|---|---|---|
| P1 | Preserve drafts across tabs | 4 | 3 | no | heavy | M |
| P2 | Clear optional values safely | 5 | 3 | no | medium | M |
| P3 | Require intentional price entry | 5 | 3 | no | medium | M |
| P4 | Confirm monetary meaning | 5 | 3 | no | medium | M |
| P5 | Protect shop exports | 6 | 3 | no | heavy | L |
| P6 | Bound count entry | 6 | 3 | no | medium | L |
| P7 | Validate stock dimensions | 7 | 3 | no | medium | L |

Size XL · 7 phases · 14 files · 0 parallel_safe · longest chain P1 → P2 → P3 → P4 → P5 → P6 → P7 · risk high (concurrent writes, persisted values and CSV compatibility)

### Design decisions

- Keep edits local during conflicts. Automatic merging risks overwriting another generation.
- Store absent price as an omitted key and explicit zero as { cents: 0 }. Collapsing them erases intent. Both authorize owned use only. L/core-adapter.ts:36,94 sends explicit zero separately from absence. The editor treats them alike for eligibility, while persistence distinguishes them. Existing missing-price tests do not establish real-core zero parity.
- Keep synthetic one-cent costs private. L/part-stock.ts:23–36 supplies both generic sizes, L/combined.ts:51–67 zeroes their returned cost before tax, C/CutPlan.tsx:210–215,530–555 explains exclusions and L/exports.ts:63–66 writes Unspecified. Removing the placeholder would change generic planning. Keep pool verification and core rates per ADRs 0003 and 0004.
- Keep partial results visible in the editor. A detached partial CSV lacks the surrounding warnings. Keep CSV column order and put currency in the existing cost heading to avoid shifting downstream fields.
- Use the portable schema and L/model.ts:55–56 as count and dimension authorities. Reject silent truncation. Preserve valid legacy IDs and values.

**UI spec** · Inline controls in existing field groups, no overlays, portals, sticky elements, new layers. Keep shared Select, MaterialTypeToggle, MaterialTypeIcon and SegmentedControl. Use NumberStepper for counts. Price is the deliberate exception because stepping from unknown must never manufacture money. Use visible labels, stable IDs, described help and role=alert errors, visible focus, keyboard confirmation and cancellation. At 320×480 and desktop, check each affected panel with long names, wrapping actions, no horizontal clipping, no covered focus and reachable help in both themes. For each UI phase run the named interaction tests and inspect its specified state at both sizes in a local browser during implementation. No browser work was done in this review.

File shorthand below adds T = `src/test/cutlist-route.test.tsx`, D = `docs/DESIGN.md` Shared controls, H = `CHANGELOG.md` Unreleased. All phase checks use `npx vitest run --maxWorkers=2 <path>` once per named file, sequentially, expanding shorthand. Ripple tests are read-only checks unless listed as owned.

### P1 · Preserve dirty snapshots (F1)

depends_on: none · parallel_safe: no · effort hint: heavy (queued writes and asynchronous reads share route state) · ui: yes  
Modify R, H, docs/ARCHITECTURE.md. Create T.  
docs: H conflict recovery, architecture §4 notification and generation policy.

1. At R:72–100 introduce project-scoped request epoch, local revision and persisted revision refs. Invalidate reads on cleanup. Capture the edit revision and project identity with each queued snapshot. Advance the token only from the prior successful write in that queue. Route reviewed writes at R:102–120 through the same guard, keeping their existing promise result.
2. On external notification reload only a clean idle project. Recheck epoch, identity and clean state after await. During pending writes defer notification until settled. On dirty failure keep the snapshot and frozen token, suspend queued retries on conflict and show “Newer saved copy available. Export your edits before reloading.” Add inline Reload saved copy with explicit Discard local edits and Cancel. Ignore older status completions.
3. In T mount the real route through a memory router at /projects/p/cutlist with controlled repository get/save/subscribe promises, a valid createProject fixture with id p and two revisions. Drive actual controls with user-event.

Acceptance and UI check · Quota then broadcast preserves A, cancel retains edits, confirmed reload adopts B. An in-flight read crossing a keystroke cannot replace it. Two rapid writes use consecutive generations. Inspect conflict actions at 320×480 and desktop.  
Checks and ripple tests · T for those races and late completion after project switch, L/repository.test.ts for stale generation rejection.

### P2 · Omit cleared keys (F2)

depends_on: P1 · parallel_safe: no · effort hint: medium · ui: yes  
Modify C/MaterialsStockEditor.tsx, C/PartsEditor.tsx, R, T, H.  
docs: H cleared values and backup errors.

1. At F2 callbacks clone the stock, delete price on blank, delete quantityLimit on blank, retain explicit zero. Apply identical omission on null step callbacks. Clone project and delete taxRate when empty. Keep unrelated keys and existing part cleanup.
2. Catch exportProject failure in downloadBackup before Blob creation. Show “Backup failed. Check unsaved fields.” near R:437–439 and clear on success.
3. In T load normalized v1 alongside fresh v3, clear each populated value, edit another field, save through real normalization, export, import and reopen. Exercise explicit zero in adjacent rows and failed export.

Acceptance and UI check · Keys are absent after reopen, zero remains present, backup failure creates no download. Inspect error wrapping at 320×480 and desktop.  
Checks and ripple tests · T, L/model.test.ts migration, L/repository.test.ts durable saves.

### P3 · Intentional price drafts (F3)

depends_on: P2 · parallel_safe: no · effort hint: medium · ui: yes  
Create C/StockPriceField.tsx. Modify C/MaterialsStockEditor.tsx, T, D, H.  
docs: D price exception and blank state, H intentional price entry.

1. Replace C/MaterialsStockEditor.tsx:369–401,458–460 with StockPriceField keyed by project and stock IDs. Pass stock, material name, currency, unit and onCommit through updateStock. Render text with inputMode decimal. Format integer cents by string splitting and padding. Initialize on focus, keep raw text while editing and show “Editing price · plan uses last saved input” until committed.
2. On blur and Enter accept blank via P2, digits with up to two fractional digits, leading decimal fractions and trailing decimal point. Pad cents and compare integer digits with Number.MAX_SAFE_INTEGER using BigInt before conversion. Reject signs, exponents, extra decimals and overflow without mutation. Escape restores the committed display. Avoid duplicate blur commits. Use “Stock price · [material] · [stock] · [currency] per [unit]”. Remove aria-required. Connect “Price unknown” and “Zero entered” to “Only owned quantity can be used without a positive price.” No arrow, wheel, grip, button creates a price.
3. In T exercise preset and custom stock, keyboard edits, pasted invalid strings and reopen. Run real optimizeMixedProject for absent, zero and positive piece prices on boards and sheets, with owned counts 0, 1 and one short. Check positive board-foot rates against boardFootCents. Require owned-only use for zero and missing, positive purchase after ownership is exhausted and no generic penny in totals.

Acceptance and UI check · Blank survives repeated ArrowUp, 1.05 commits 105 cents, .5 commits 50, −1 and 1.005 show errors with prior price intact. Inspect help and tab order at 320×480 and desktop.  
Checks and ripple tests · T, C/StockCreationForm.test.tsx defaults, src/components/ui/number-stepper.test.tsx unchanged blank behavior, L/release-readiness.test.ts missing prices.

### P4 · Confirm currency and basis (F4)

depends_on: P3 · parallel_safe: no · effort hint: medium · ui: yes  
Modify C/PartsEditor.tsx, C/MaterialsStockEditor.tsx, T, D, H.  
docs: D confirmation patterns, H relabel and rate clearing.

1. Stage the selected currency in PartsEditor at 217–229. Show “Relabel CAD as EUR without conversion?” using actual codes. Confirm relabel updates only currency on the latest project. Cancel and Escape reset selection. Reset pending state on project change.
2. At MaterialsStockEditor:351–367 keep sheets locked to piece. For a present rate including zero stage a different basis with “Change basis and clear this price?” Confirm updates basis and deletes price atomically. Cancel retains both. Missing price permits immediate switch. Restore focus to the select after resolution. Use per sheet, per stock piece and per board foot in P3.
3. Exercise CAD, USD, EUR and GBP in T with priced legacy and fresh stocks. Verify cancellation queues no write, relabel keeps all cents and tax, basis confirmation persists absence and ownership.

Acceptance and UI check · A 500-cent rate never silently becomes an eight-board-foot purchase rate. Inspect both confirmations with keyboard at 320×480 and desktop.  
Checks and ripple tests · T, L/core-adapter.test.ts board basis and sheet mapping, L/combined.test.ts unchanged tax.

### P5 · Export verified rows with explicit units (F5)

depends_on: P4 · parallel_safe: no · effort hint: heavy (route interaction, output contract and exact fixtures) · ui: yes  
Modify R, L/exports.ts, L/exports.test.ts, T, D, H.  
docs: D export availability, H CSV header compatibility and verification gate.

1. At R:224–232 distinguish thrown optimization from empty selection. At 328–331 and 437 use one predicate requiring planningProject, mixedResult.valid and at least one cut across boards and sheets. Disable Export CSV and guard downloadCsv. Connect a visible reason for no selection, no cuts, planning failure and invalid verification. Keep JSON available.
2. At L/exports.ts:8–10,68–76 generate a fresh header per invocation with fifth column “Buy cost (CAD cents)” using project.currency. Preserve escaping, CRLF, cutlist, Unspecified and numeric minor units. Retain the lower-level row formatter for partial arrays since the route owns eligibility.
3. Update exact HEADER expectations in L/exports.test.ts including lines 96–102. Retain lines 105–118 as formatter coverage. In T assert zero Blob downloads for oversize plus fitting rail, missing prices, thrown planner, empty scope and failed pool validity. Verify valid mixed generic and paid rows download with correct currency.

Acceptance and UI check · A failed plan retains partial on-screen warnings and cannot generate shop CSV. Inspect disabled explanations at 320×480 and desktop.  
Checks and ripple tests · T, L/exports.test.ts, L/part-stock.test.ts unspecified rows, C/CutPlanSummary.test.tsx partial and generic labels.

### P6 · Validate counts (F6)

depends_on: P5 · parallel_safe: no · effort hint: medium · ui: yes  
Create C/CountField.tsx. Modify C/PartsEditor.tsx, C/MaterialsStockEditor.tsx, T, D, H.  
docs: D count limits and field errors, H invalid quantity handling.

1. Wrap NumberStepper with a string draft, type text and inputMode numeric. Use min 1 for part quantity and 0 for owned and purchase limit, max 10000, step and fineStep 1. Keep blank limit unlimited and emptyStepFrom 1 only there.
2. Replace F6 callbacks with field commits on blur, Enter and valid step. Accept digits only within bounds. Restore on Escape. Reject invalid drafts before stepping, prevent duplicate blur writes and keep prior plan with explicit inline error. Include part name and row position for parts, material and stock plus position for stock fields in accessible labels.
3. Exercise blank required counts, unlimited limit, 0, 1, 2.9, −1, 10000, 10001 and a very long digit string in T. Verify adjacent legacy rows and fresh rows survive round trip.

Acceptance and UI check · Invalid input never enters save queue. At maximum, repeated increment stays bounded. Inspect repeated names and error wrapping at 320×480 and desktop.  
Checks and ripple tests · T, src/components/ui/number-stepper.test.tsx shared step behavior, L/linear.test.ts ownership and limits.

### P7 · Guard invalid stock dimensions (F7)

depends_on: P6 · parallel_safe: no · effort hint: medium · ui: yes  
Modify R, L/model.ts, L/model.test.ts, C/MaterialsStockEditor.tsx, T, H, docs/plankplan-studio-data-persistence-contract.md.  
docs: H dimension checks and contract Validation and draft readiness for existing-record handling.

1. Add stockDimensionIssues(project) returning indexed paths for nonpositive supplied widthUm and thicknessUm. Call after normalization in importProject at L/model.ts:113, retaining raw source on rejection. Keep normalizeProjectDocument compatible for existing IndexedDB reads and JSON backup. Do not silently alter dimensions.
2. In R before optimizePlanningScope block planning when that helper returns issues and display affected material, stock and dimension. In MaterialsStockEditor disable board-foot selection until both actual dimensions are positive and identify missing measurements. Allow correction and backup of stored invalid data.
3. Test v1, v2 and v3 input with −1, zero, valid positive dimensions and omitted optional piece dimensions. Confirm rejection points to the offending stock, failed replacement leaves original intact and stored invalid data stays exportable.

Acceptance and UI check · No invalid width reaches optimization. Correcting the stored width restores planning. Inspect the named error at 320×480 and desktop.  
Checks and ripple tests · L/model.test.ts, T, L/recovery.test.ts preservation of rejected bytes, L/core-adapter.test.ts valid stock mapping.

### Acceptance criteria overall

A failed save survives another tab's write. Clearing optional values survives reload. Only deliberate positive rates enable purchases. Counts remain within model limits. Currency and basis require explicit handling. Invalid dimensions cannot feed the cutlist planner. CSV always identifies minor units and originates from a verified nonempty selection.

### Checks overall

For the future implementer, run sequentially on dev after integration. These were outside this review's permitted checks.

- `npx vitest run --maxWorkers=2` passes the full suite once, including all added regressions.
- `npm run lint` exits cleanly.
- `npm run build` completes TypeScript and production bundling.
- `npm run capture:readme-screenshots` after visible changes. Inspect both generated images and include changed tracked captures in the final local commit. Capture paths were outside the review scope and excluded from source-file counts.

### Manual checks (owner)

None required for phase acceptance. For release evidence with the owner's assistive technology, open two similarly named stocks, tab through price and quantities, clear one price, enter zero in the other and confirm the reader announces row identity, basis, currency and the two distinct owned-only descriptions.

### Needs investigation

- **S1 · Aggregate precision · Medium · suspected · aligns with The user owns every number.** L/combined.ts:53–65 and C/CutPlan.tsx:121,175–182 sum and tax with Number. L/model.ts:72 permits safe cent amounts individually. Confirm with separate independently priced materials whose sum exceeds MAX_SAFE_INTEGER and check whether the installed core rejects the result before a valid UI total. A rounded valid display would confirm it. No phase pending that evidence.

### Risks and open questions

Real package internals and browser events were excluded. Recheck blank versus zero parity through P3 before relying on it. Confirm NumberStepper text-mode integration against its actual prop type during P6. CSV header consumers must update their column match. P7 deliberately keeps historical IndexedDB reads compatible while explicitly rejecting malformed new imports. An exported malformed backup requires correction before reimport. Test fixture paths and affected symbols come from scout returns, with no exhaustive browser selector inventory.

### ADR candidates

None. Existing ADRs 0003 and 0004 retain library ownership, pools and row mapping. No new storage format or infrastructure decision.

### Assumptions to confirm

- The owner prefers blocking incomplete CSV because a detached file can lose warnings. The rejected alternative adds a partial flag while still allowing shop use.
- A changed basis clears the old rate after confirmation because only the user supplies rates. Automatic conversion would generate a new price.
- Price stepping is retired for populated prices too. Keeping it adds another numeric path that must preserve decimal drafts.

### Out of scope / do not touch

No package internals, Design implementation, print changes, modifier behavior, deployment, remote storage, schema rewrite or strategy expansion. No recommendation conflicts with vision.

## Improvement ideas

- **S** · Show a read-only derived piece equivalent under a positive board-foot rate using L/model.ts:40–44. This makes basis mistakes easier to spot.
- **M** · Use the existing mixed result tax and subtotal in C/CutPlan.tsx:121,175 instead of duplicating L/combined.ts:53–65. This keeps the two displays consistent as rounding evolves.

## Not reviewed

No browser, assistive technology, screenshot, build, lint, full suite, package internals, actual multi-tab reproduction, print, modifier changes, excluded plans or Design inspection. Prioritized price, persistence and output within the reading budget. Skipped detailed diagrams, disclosure, ordering, scope and cutlist management, quick actions, styles, linear and sheet standalone baselines, recovery migration leases, repository interface and unrelated route ranges. No conclusion on full indirect test coverage.

## Efficiency log

- Reviewer gpt-6.3-astra low. Seven gpt-6.1-terra medium workers settled successfully. Initial launch used a model as agent alias and failed before spawning. Retried using Codex with explicit model and effort.
- a · Where are prices created, interpreted and exported?
- b · Where do stock, quantity and blank stepping edits occur?
- c · Where are core results and verification mapped?
- d · Where do load, save, migration and recovery run?
- e · Which tests import the modules and check price selectors?
- f · Which consumers gate invalid plans and CSV?
- g · Which tests cover editor inputs and save conflicts?
- Direct guidance reads: VISION.md, STRATEGY.md, AGENTS.md, ADRs 0003 and 0004, architecture §4, persistence Portable project schema, Validation and draft readiness, Versions and migration, DESIGN Shared controls.
- Ten whole source files: C/StockCreationForm.tsx, src/lib/step-value.ts, L/combined.ts, L/part-stock.ts, L/exports.ts, L/model.ts, L/serialization.ts, L/repository.indexeddb.ts, L/core-adapter.ts, L/storage.ts.
- Fifteen targeted ranges: C/MaterialsStockEditor.tsx 348–460, C/PartsEditor.tsx 210–252 and 355–390, R 72–124, 224–254, 318–350 and 437–451, L/stock-presets.ts 163–175, src/components/ui/number-stepper.tsx 38–68, C/CutPlan.tsx 98–119, 118–238, 238–315 and 530–555, L/release-readiness.test.ts 56–88, L/exports.test.ts 96–119.
- Commands: git rev-parse --abbrev-ref HEAD, git log -1 --format=%h, git status --porcelain and -uall yielded the header. PowerShell file reads and listing, Orca worker-start, help and check for dispatch and raw returns. Orca agents list was unavailable. `npx vitest run --maxWorkers=2 src/lib/planner/release-readiness.test.ts` passed 3/3 in 19.21 seconds. No proposed regression was run.
- Scout a omitted combined zeroing, c cited the panel caveat for plan validity, d included excluded dashboard paths (unused), e supplied selected assertions instead of the complete import matrix. Gap scouts resolved the CSV gate and editor direct import questions. Future prompts should separate the full test inventory from the 15-line scout cap and explicitly permit read-only file inspection and orchestration alongside test commands.

## Appendix · Raw scout returns

### a

```text
src/lib/planner/storage.ts:7-9 | createProject | core | Initializes CAD currency and empty materials.
src/lib/planner/model.ts:3-21 | Money, StockOption, Project | core | Defines cents, price basis, currency, tax, and plan costs.
src/lib/planner/model.ts:40-72 | boardFootCents, validateProjectDocument | core | Converts board-foot rates and validates monetary fields.
src/lib/planner/model.ts:82-113 | normalizeProjectDocument, exportProject, importProject | core | Defaults currency and serializes validated project data.
src/lib/planner/stock-presets.ts:163-172 | copyStockPreset | core | Copies optional manual price and board-foot basis.
src/components/cutlist/StockCreationForm.tsx:18-56 | StockCreationForm | core | Initializes stock price basis by material kind.
src/components/cutlist/MaterialsStockEditor.tsx:352-397 | stock price controls | core | Edits price basis and converts entered dollars to cents.
src/components/cutlist/PartsEditor.tsx:213-251 | currency and tax controls | core | Updates project currency and tax rate.
src/lib/planner/part-stock.ts:7-100 | preparePlanningProject | core | Prepares generic stock and identifies unspecified prices for planning.
src/lib/planner/core-adapter.ts:15-53 | toBoardProblem, fromBoardPlan | core | Maps board prices and costs across core boundary.
src/lib/planner/core-adapter.ts:73-94 | toSheetProblem | core | Maps sheet prices into core planning input.
src/lib/planner/linear.ts:7-9 | priceOf | peripheral | Converts board-foot rates for benchmark cost calculations.
src/lib/planner/sheet.ts:17-49 | naiveSheetCostCents, optimizeSheets | core | Computes baseline and aggregates sheet plan costs.
src/components/cutlist/CutPlan.tsx:121-178 | CutPlan totals | core | Aggregates purchase costs, estimates tax, and formats currency.
src/lib/planner/exports.ts:9-74 | exportCutCsv | core | Exports buy cost and unspecified generic prices with cut rows.
```

### b

```text
src/routes/projects.$projectId.cutlist.tsx:245-251 | addPart, updateStock | core | Creates parts with quantity one and updates stock through material state.
src/components/cutlist/StockCreationForm.tsx:38-59 | submit | core | Creates custom or preset stock with owned quantity zero.
src/lib/planner/stock-presets.ts:163-172 | copyStockPreset | core | Copies stock with optional price and zero owned quantity.
src/components/cutlist/MaterialsStockEditor.tsx:89-99 | material onCreate | core | Adds material with its initial stock.
src/components/cutlist/MaterialsStockEditor.tsx:370-399 | stock price handlers | core | Converts typed and stepped dollar values into optional cents.
src/components/cutlist/MaterialsStockEditor.tsx:403-455 | stock quantity handlers | core | Edits owned quantity and optional purchase limit.
src/components/cutlist/MaterialsStockEditor.tsx:481-488 | stock onCreate | core | Adds stock to an existing material.
src/components/cutlist/PartsEditor.tsx:358-386 | part quantity handlers | core | Handles typed and stepped part quantity.
src/components/ui/number-stepper.tsx:38-64 | NumberStepper | core | Passes current value and blank initialization to stepValue.
src/lib/step-value.ts:11-19 | parseNumericValue | core | Treats blank text as absent numeric value.
src/lib/step-value.ts:52-71 | stepValue | core | Controls stepping from an empty value.
src/components/ui/number-stepper.test.tsx:72-91 | blank stepping tests | peripheral | Exercises blank stepping with and without initialization.
src/components/cutlist/StockCreationForm.test.tsx:6-32 | creation tests | peripheral | Covers custom and preset stock defaults.
src/lib/planner/model.ts:4-5 | Part, StockOption | peripheral | Defines quantity and optional stock price fields.
```

### c

```text
src/routes/projects.$projectId.cutlist.tsx:225-225 | optimizePlanningScope | core | Route invokes scoped planning.
src/lib/planner/planning-scope.ts:67-84 | optimizePlanningScope | core | Scopes project and invokes mixed optimization.
src/lib/planner/combined.ts:7-66 | optimizeMixedProject | core | Calls optimizeProject and verifyProjectPools and maps results and warnings.
src/lib/planner/core-adapter.ts:15-154 | toBoardProblem, toSheetProblem, toProjectProblem | core | Maps app inputs into core problems.
src/lib/planner/core-adapter.ts:155-207 | plan conversion | core | Converts board and sheet plans across the boundary.
src/lib/planner/core-adapter.ts:209-247 | warning and verification mapping | core | Maps missing-price and cross-section-unverified messages.
src/lib/planner/linear.ts:18-35 | validateLinearPlan | core | Calls verifyBoardPlan.
src/lib/planner/linear.ts:72-83 | optimizeLinear | core | Calls optimizeBoards and maps warnings.
src/lib/planner/sheet.ts:10-12 | validateSheetPlan | core | Calls verifySheetPlan.
src/lib/planner/sheet.ts:33-49 | optimizeSheets | core | Calls core sheet optimizer and maps warnings.
src/components/cutlist/CutPlan.tsx:228-235 | warning rendering | peripheral | Displays unverified status and mapped warnings.
src/lib/planner/linear.test.ts:94-109 | unverified fit and pricing | peripheral | Exercises missing dimensions and price behavior.
src/lib/planner/release-readiness.test.ts:60-84 | missing prices | peripheral | Exercises missing board and sheet prices.
src/lib/planner/core-adapter.test.ts:151-159 | warning mapping | peripheral | Checks price and unverified diagnostic text.
```

### d

```text
src/lib/planner/repository.ts:7-20 | ProjectRepository | core | Defines persistence results, concurrency tokens, and repository operations.
src/lib/planner/repository.indexeddb.ts:5-28 | openDb | core | Defines IndexedDB stores and transaction helpers.
src/lib/planner/repository.indexeddb.ts:29-55 | IndexedDbProjectRepository | core | Lists, loads, creates, saves, deletes, and broadcasts project changes.
src/lib/planner/repository.indexeddb.ts:56-98 | recovery operations | core | Preserves, restores, archives, and exports recovery records.
src/lib/planner/recovery.ts:5-45 | migrateLegacyProjects | core | Migrates legacy local storage with preserved recovery copies.
src/lib/planner/recovery.ts:47-77 | migration lease and watcher | core | Coordinates migration attempts and observes legacy changes.
src/lib/planner/model.ts:46-113 | validateProjectDocument and normalizeProjectDocument | core | Validates and migrates project documents at import and storage boundaries.
src/lib/planner/storage.ts:1-3 | importProjectAsNew | peripheral | Converts imported projects into new copies.
src/routes/projects.$projectId.cutlist.tsx:72-120 | load and save | core | Loads project state and persists edits using concurrency tokens.
src/routes/projects.$projectId.cutlist.tsx:324-351 | export and import | core | Exports projects and stages imported replacements.
src/routes/index.tsx:44-63 | reload and recovery actions | peripheral | Consumes migration and recovery through the project library UI.
src/routes/index.tsx:171-183 | recovery popover | peripheral | Exposes restore, export, and archive actions.
src/lib/planner/repository.test.ts:1-40 | repository tests | peripheral | Exercises project persistence and concurrency.
src/lib/planner/recovery.test.ts:1-55 | migration tests | peripheral | Exercises recovery preservation and migration races.
src/lib/planner/model.test.ts:27-42 | document migration tests | peripheral | Covers saved preference defaults and legacy document migration.
```

### e

```text
src/components/cutlist/CutPlanSummary.test.tsx:73-88 | plan-card selectors | core | Checks summary excludes price labels.
src/components/cutlist/CutPlanSummary.test.tsx:132-146 | cost shopping materials selectors | core | Checks prices remain in appropriate sections.
src/components/cutlist/CutPlanSummary.test.tsx:296-321 | partial priced stock | core | Checks generic prices and shopping row selectors.
src/components/cutlist/CutPlanSummary.test.tsx:357-376 | generic stock names | core | Checks unspecified price placement.
src/lib/planner/exports.test.ts:99-102 | CSV generic stock | core | Asserts exact unspecified price export.
src/lib/planner/core-adapter.test.ts:150-154 | warning mapping | core | Asserts exact missing price warnings.
src/lib/planner/release-readiness.test.ts:60-84 | missing-price | core | Checks mixed project warning codes.
src/lib/planner/linear.test.ts:104-108 | missing manual prices | core | Checks warning and owned stock behavior.
src/lib/planner/part-stock.test.ts:41-41 | generic panels | peripheral | Exercises unspecified price export indirectly.
src/lib/planner/sheet.ts:1-3 | core optimizer imports | core | Adapts external sheet optimizer and verifier.
src/lib/planner/planning-scope.ts:1-2 | optimizeMixedProject | core | Calls combined planner through scope boundary.
src/components/cutlist/SheetCutOrder.test.tsx:4-5 | optimizeMixedProject | peripheral | Exercises planner through sheet UI.
src/components/cutlist/LinearCutDetails.test.tsx:4-5 | optimizeMixedProject | peripheral | Exercises planner through linear UI.
```

### f

```text
src/routes/projects.$projectId.cutlist.tsx:223-232 | scopedPlanning and mixedResult | core | Missing selection or optimization error yields null results.
src/routes/projects.$projectId.cutlist.tsx:328-331 | downloadCsv | core | Requires non-null results and planning project but does not check validity.
src/routes/projects.$projectId.cutlist.tsx:437-451 | export actions and CutPlan | core | CSV button remains available and CutPlan receives nullable result.
src/routes/projects.$projectId.cutlist.tsx:193-193 | quickActions factory | peripheral | Creates editor row actions independently of plan state.
src/components/cutlist/QuickActions.tsx:9-19 | QuickActions | peripheral | Receives row action callbacks rather than plan or export state.
src/components/cutlist/CutPlan.tsx:66-90 | result and isPartialPlan | core | Null results become empty groups and are classified partial.
src/components/cutlist/CutPlan.tsx:117-121 | stockMap and combinedCost | core | Cost sums both results with zero defaults.
src/components/cutlist/CutPlan.tsx:145-175 | shopping and tax | core | Aggregates planned stock and computes estimated tax.
src/components/cutlist/CutPlan.tsx:216-233 | unresolved and warnings | core | Shows unresolved parts and optimizer warnings.
src/components/cutlist/CutPlan.tsx:277-283 | plan section gate | core | Existing plans render with a partial warning when invalid.
src/components/cutlist/CutPlan.tsx:530-555 | cost breakdown | core | Labels partial costs and excludes unspecified prices.
src/components/cutlist/CutPlanSummary.test.tsx:178-205 | partial board summary | core | Exercises partial plan and shopping cost labels.
src/components/cutlist/CutPlanSummary.test.tsx:236-323 | partial unspecified pricing | core | Exercises partial and unspecified price qualifiers.
src/lib/planner/exports.ts:65-75 | exportCutCsv | core | Builds CSV rows from supplied linear and sheet plans.
src/lib/planner/exports.test.ts:105-117 | partial board CSV | core | Checks export contains placed parts and excludes unplanned parts.
```

### g

```text
src/components/cutlist/MaterialsStockEditor.tsx:350-422 | priceBasis and ownedQuantity | core | Stock basis and quantity editor; no direct test import found.
src/components/cutlist/PartsEditor.tsx:213-251 | currency and taxRate | core | Project currency and tax editors; no direct test import found.
src/routes/projects.$projectId.cutlist.tsx:90-117 | save status | core | Save conflict status selectors; no direct route test import found.
src/components/cutlist/StockCreationForm.test.tsx:12-32 | stock creation | peripheral | Indirect default owned quantity coverage.
src/lib/planner/linear.test.ts:35-61 | optimizeLinear | peripheral | Quantity limits and owned stock affect planning.
src/lib/planner/combined.test.ts:75-87 | taxCents | peripheral | Combined plan tax calculation coverage.
src/lib/planner/repository.test.ts:15-24 | stale save | peripheral | Repository conflict behavior covered independently of route.
src/components/cutlist/CutlistManager.test.tsx:99-131 | conflict resolutions | peripheral | Cutlist move selectors and allocations tested separately from save conflict.
```
