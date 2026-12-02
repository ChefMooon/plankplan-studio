---
name: fix-ts2578-unused-directives
type: orc-plan
status: COMPLETED
source_brainstorm: none
planner: sonnet
implementer: antigravity gemini-3.8-flash-high (medium)
dispatch: ctx_b0ea43b15d40
created: 2026-11-16
---

# Plan: fix-ts2578-unused-directives

## Plan (approved)

**Summary:** `tsc -b` fails because three `@ts-expect-error` directives in `src/components/design/scene/AnnotationPlacement.test.tsx` (lines 16, 18, 214) no longer suppress any error. Node's ambient types are now visible to the app program, so the guarded lines type-check cleanly. The fix is to delete those three comment lines and change nothing else.

**Findings** (from `npx tsc -b`, `npx tsc -p tsconfig.app.json --explainFiles`, and a read of the config and git history):
- `tsconfig.app.json` sets `"types": ["vite/client"]`, so Node types were not meant to be ambient there. That is why the directives were correct when written (commit d554280).
- The brand-asset commit 095303e added `src/lib/brand-assets.test.ts` and the `sharp` devDependency. `--explainFiles` shows `node_modules/@types/node/index.d.ts` is now pulled in via a `/// <reference types="node" />` in `node_modules/sharp/dist/index.d.mts`.
- With `@types/node` loaded, `node:fs`, `node:path` and the global `process` resolve, so the directives are unused (TS2578).

### Design decisions
- Delete all three directive lines, with no cast or replacement. TS2578 means the next line already has no error, so nothing real is suppressed.
- Do not add `"node"` to `tsconfig.app.json` `types`. It changes global typing for all of `src`, outside a minimal fix.
- Do not switch to `@ts-ignore` or `@ts-nocheck`. That would hide real errors.
- Do not touch the `sharp` import, `brand-assets.test.ts`, or any brand file.
- Keep the existing imports and the `process.cwd()` call; only the comment lines go.

### Phases

#### P1: Remove the unused directives
- **Goal:** `tsc -b` passes and no behavior changes.
- **depends_on:** none
- **Files owned:** `src/components/design/scene/AnnotationPlacement.test.tsx` only.
- **Steps:**
  1. Delete line 16, `// @ts-expect-error Node file access is limited to this CSS source-order regression test.`
  2. Delete line 18, `// @ts-expect-error Node path resolution is limited to this CSS source-order regression test.`
  3. Delete line 214, `// @ts-expect-error process is used only to locate source CSS for this regression check.`
  4. Leave `import { readFileSync } from 'node:fs';`, `import { resolve } from 'node:path';` and `const cssPath = resolve(process.cwd(), 'src/index.css');` unchanged. Keep two-space indentation and leave no stray blank lines.
  5. Re-run the checks below. If a new error appears on one of these lines, do not re-add a directive; report it instead (not expected).
- **Acceptance criteria:**
  - The diff is exactly three deleted lines in one file.
  - `npx tsc -b` reports no errors.
  - The "keeps the filled dimension pill rule…" test still passes.
- **Checks for the phase:** `npx tsc -b`, then `npx vitest run src/components/design/scene/AnnotationPlacement.test.tsx`.
- **parallel_safe:** yes (single phase)
- **Effort hint:** low

### Acceptance criteria (overall)
- `npm run build`, `npm run lint` and `npm run test` all exit 0.
- `git diff --stat` shows only `AnnotationPlacement.test.tsx`, with 3 deletions.
- No new `@ts-expect-error`, `@ts-ignore` or `@ts-nocheck` is added anywhere.

### Checks (overall)
Run from the repo root; all can be run.
1. `npm run build` passes when `tsc -b` is clean and `vite build` completes (writes `dist/`, a normal build output).
2. `npm run lint` passes when it exits 0 (unaffected, no code changes).
3. `npm run test` passes when the full vitest run is green, including `src/lib/brand-assets.test.ts`. If it fails for environmental reasons (for example a missing `sharp` binary), report that separately; it is unrelated to this change.
4. `git diff --stat` confirms the diff is limited to the one file.

### Risks and open questions
- Fragility: Node types reach the app program only through `sharp`'s type reference. If `sharp` is removed or changes that reference, `node:fs` and `process` would fail to type-check in `AnnotationPlacement.test.tsx`. Sturdier follow-ups (not in this fix): add `"node"` to `types` in `tsconfig.app.json`, or move test files to a separate test tsconfig.
- ESLint: none expected; `typescript-eslint` does not enable `no-undef` for TS files.
- Open questions: none that affect this fix.

### Assumptions to confirm
None.

### Out of scope / do not touch
- Brand assets: `public/brand/*`, `scripts/generate-brand-pngs.mjs`, `src/lib/brand-assets.test.ts`, `src/assets/brand/*`, the web manifest, `docs/brand-assets.md`.
- `package.json`, `package-lock.json`, and every tsconfig file.
- `vitest.config.ts`, `eslint.config.js`, and all other source files.

## Run log

### 1. Implementer started (2026-11-16)
Harness antigravity, model gemini-3.8-flash-high, effort medium (the configured `implement_simple` default, confirmed on a card). Dispatch `ctx_b0ea43b15d40`, run `run_ac6c8a616c17`, kept open.

### 2. Implementer report (2026-11-16)
STATUS done. DELEGATION direct (simple plan, 1 phase). PHASES P1 direct, pass. FILES CHANGED `src/components/design/scene/AnnotationPlacement.test.tsx` (3 unused `@ts-expect-error` lines removed). CHECKS RUN `npx tsc -b` pass; targeted vitest pass (25/25); `npm run build` pass; `npm run lint` pass; `npm run test` pass (78 files, 431 tests); `git diff --stat` 1 file, 3 deletions. DEVIATIONS none. OPEN ISSUES none. MODELS Gemini 3.8 Flash (High), medium, no subagents.
Coordinator check: `git diff` shows exactly the 3 deleted directive lines; `npx tsc -b` re-run clean.

### 3. Wrap-up (2026-11-16)
Review skipped by the user (trivial diff, already verified). Built: removed 3 unused `@ts-expect-error` directives in `AnnotationPlacement.test.tsx`. Checks: build, lint, and full test suite pass per the worker; `tsc -b` re-verified by the coordinator. Open issues: none. Follow-up noted in the plan's risks: Node types reach the app program only via `sharp`'s type reference.

### 4. Completed (2026-11-16)
Completion date recorded retrospectively on 2026-12-02 from the implementer report and wrap-up above.

<!-- run-log-end -->
