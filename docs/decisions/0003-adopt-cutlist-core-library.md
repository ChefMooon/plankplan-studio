# Adopt cutlist-core behind an app adapter

**Status:** Accepted

**Update (2026-12-10):** `@chefmooon/cutlist-core` 0.1.0 is now published and installed from the npm registry. The pre-publish install steps and clean-install limitation below are historical; the app now installs with `npm ci`.

## Context

PlankPlan Studio had its own linear and sheet optimizers, plan verifiers, unit and board-foot calculations, and core CSV formatting. These responsibilities are now provided by `@chefmooon/cutlist-core`. The app still needs its existing UI-facing plan types and app-specific behavior, including stock reservation across materials, cutlists, tax, persistence, and JSON project export. Before the library's first npm publish, the app needs to use and verify its built package without recording a local path dependency that could break Cloudflare Pages deployment from `main`.

## Decision

Use `@chefmooon/cutlist-core` for linear and sheet optimization and verification, unit and board-foot math, and core CSV formatting. Keep the integration in `src/lib/planner/core-adapter.ts`, which translates library types at the planner boundary and leaves app-facing types and UI unchanged. Keep app-only domain behavior, including `part-stock.ts`, cross-material stock reservation in `combined.ts`, tax, cutlists, persistence, and `exportProject`, in PlankPlan Studio.

Until the library is published, use `npm link --no-save` for local iteration. Prove the packed package with `npm pack` and `npm install --no-save` from its `.tgz` tarball. Run `npm run check:deps` to prevent local filesystem dependencies in `package.json` or `package-lock.json`. After publication, switch to `npm install @chefmooon/cutlist-core@^0.1.0` on `dev` and commit the registry dependency before merging to `main`.

## Consequences

- Optimizer, verifier, unit, pricing, and CSV formatting logic is shared through a single package boundary while the app retains its current types and app-specific rules.
- Local pre-publish work can be tested against both the library's built package and its actual packed contents without adding a local dependency to the manifests.
- Until the package is published, a clean `npm ci` checkout needs the local tarball installed before TypeScript checks and the build can resolve the package.
- The app must adapt to library API changes at `core-adapter.ts`; registry dependency updates need the dependency guard and full project checks before release.
