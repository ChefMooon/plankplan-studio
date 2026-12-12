# NumberStepper modifiers

dev · ee2fe14 · tracked tree clean at start. Porcelain showed only `?? docs/plans/number-stepper-modifiers/` (provided prompt, untouched). Codex GPT-6, effort setting unavailable. Direct implementation, no Terra scouts or implementers.

## Summary

Added large and fine adjustments to keys, clicks and drag without changing layout.
Kept additive stepping, draft handling and blank rules. All 54 targeted tests, lint and build passed.

## Decisions

| Input | Result | Reason and fit |
| --- | --- | --- |
| Arrow Up/Down or ▲/▼ click | Add/subtract one base step, modifiers sampled per event. No button hold timer. | Aligns with user control. Preserve off-grid starts such as 23.938 and native key repeat. Original stepper 27–49, 92–96 and step-value 75–92. |
| Shift or Page Up/Down | Ten base steps. Page always wins. | Aligns by reducing repeated actions without stacking multipliers. |
| Alt, Ctrl or Cmd where delivered | Fine wins over Shift. Default one tenth, including tax 0.001 percentage points (PartsEditor 233–251). | Aligns by offering alternatives for OS-reserved shortcuts. |
| Length, width, thickness, kerf, trim, minimum offcut | Keep 1/16 in or 1 mm. Fine 0.005 in or 0.1 mm. | Aligns by keeping familiar defaults while allowing smaller cuts. A literal imperial tenth is 158.75 µm. 127 and 100 µm fit both storage and display. Route 347–372, PartsEditor 178/189/203/317/341, MaterialsStockEditor 298/312/328/341. |
| Custom cross-section | Keep 0.125, fine 0.01 in either unit. | Aligns. 254 or 10 µm avoids half-micrometre rounding (PartSizeSettings 38). |
| Price and counts | Base and fine both one cent or one item. Shift still gives ten. | Aligns. Avoid invisible sub-cent changes and fractional counts. MaterialsStockEditor 378–399/408–410/432–436 and PartsEditor 364–367. |
| Blank or bounded | Clamp after addition. Blank down remains blank. First up uses only configured seed (price 0, limit 1, tax remains blank). | Aligns with ownership. No automatic positive price. Step-value 54–92 and callers above. |
| Grip | Up increases, down decreases every 8 px. Re-anchor on mode change, retain held value. Tap does nothing. | Neutral sensitivity and ns-resize cursor (index.css 145). Capture continues outside grip, no screen wrapping. Original stepper 51–85. |

## Changes

All edits mine. Paths under src unless indicated. Line numbers below refer to resulting files.

- components/ui/number-stepper.tsx 4–6, 29–127 adds fineStep, shared event handling, live drag mode and Page keys. Preserves labels, input type and caller veto. Original 92–96 handled only arrow keys without modifiers (medium friction).
- lib/step-value.ts 11 exports the existing parser for held values.
- routes/projects.$projectId.cutlist.tsx 351–352 selects exact fine ratios while leaving conversion and drafts local.
- components/cutlist/PartsEditor.tsx 367 and MaterialsStockEditor.tsx 381/410/435 enforce count and price precision. PartSizeSettings.tsx 38 sets exact custom increments.
- components/ui/number-stepper.test.tsx 9–39, 210–290 covers all modifier paths, reversal, anchors, bounds, seed and representative caller props. lib/step-value.test.ts 140–142 covers off-grid tax.
- docs/DESIGN.md 91 documents controls and override units.

## Issues found and not fixed

| ID | Severity | Evidence and follow-up |
| --- | --- | --- |
| N1 Native allocation | Low | CutlistManager.tsx 164 maps empty to zero while min is one. Test clearing and layout before replacing its labeled input with three more buttons. |
| N2 Native Design fields | Low | DesignWorkspace.tsx 302/304 and ToolMeasurementBox.tsx 26 use native inputs. Review separately with form submission and exact-entry validation. |
| N3 Imperial rounding | Medium | Route 347–372 rounds 1587.5 µm per base action. One up then down can add 1 µm. Evaluate residual storage separately to preserve existing conversion rules. |
| N4 Escape rollback | Low | Stepper 47–96 emits legacy deltas and route 355–366 clears drafts. Safe undo needs a caller snapshot including draft and unclamped starting value. |
| N5 Native validity | Low | Stepper 99–117 forwards base step. Fine tax or cross-section values can have native stepMismatch. Review native validation before changing the forwarded step contract. |

### Conflicts, not done

Automatic positive price initialization conflicts with vision, “The user owns every number” (VISION 13–15, STRATEGY 12–15). No such behavior added.

## Verification

- `git rev-parse --abbrev-ref HEAD`, `git log -1 --format=%h`, `git status -sb` and `git status --porcelain` confirmed header.
- `npx vitest run --maxWorkers=2 src/components/ui/number-stepper.test.tsx` passed 8 before and 18 after.
- `npx vitest run --maxWorkers=2 src/lib/step-value.test.ts` passed 35 before and 36 after. Runs serialized.
- `npm run lint` passed. `git diff --check` passed. Git warned about CRLF normalization.
- `npm run build` once passed with plugin timing and >500 kB chunk warnings. Pre/post `git diff` identical. Afterward fixed only the encoding of a test title and reran the component command, 18 passed.
- No full suite, browser, screen reader, physical keyboard or screen-edge checks. Caller tests simulate props and conversion without rendering the route.

`git status --porcelain` after build

```
 M docs/DESIGN.md
 M src/components/cutlist/MaterialsStockEditor.tsx
 M src/components/cutlist/PartSizeSettings.tsx
 M src/components/cutlist/PartsEditor.tsx
 M src/components/ui/number-stepper.test.tsx
 M src/components/ui/number-stepper.tsx
 M src/lib/step-value.test.ts
 M src/lib/step-value.ts
 M src/routes/projects.$projectId.cutlist.tsx
?? docs/plans/number-stepper-modifiers/
```

## Efficiency log

Zero subagents. One direct task covering core, consumers, tests and report.
Eleven primary direct reads excluding brief and targeted matches above, counted by file (two architecture lines grouped). VISION and STRATEGY complete, AGENTS 37–41 plus supplied instructions, DESIGN 77–end, ARCHITECTURE 24/28, archived numeric plan 1–157, both original stepper and helper modules and both tests complete, route 347–375. Additional focused reads included PartsEditor 233–252, MaterialsStockEditor 378–400, index.css 145/1013/1176–1187 and native inputs listed above.
Specify precision exceptions and distinguish the tracked baseline from the untracked prompt in future briefs.
