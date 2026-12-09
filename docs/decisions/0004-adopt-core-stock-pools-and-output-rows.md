# Use core project stock pools and cut rows

**Status:** Accepted

## Context

Decision [0003](0003-adopt-cutlist-core-library.md) adopted `@chefmooon/cutlist-core` behind an adapter while retaining cross-material stock reservation in the app. This decision replaces that app-side reservation workaround. The core now supports project-level optimization with explicit shared stock pools, reports aggregate pool usage, and independently verifies that usage and the pool limits. It also exposes plain `CutRow` output for board and sheet plans.

The app still has to preserve its established material ordering and user-facing result types, and it owns project serialization, generic-stock behavior, tax, warning presentation, and cutlist context in CSV output. Duplicating pool allocation and verification in `combined.ts` would leave the core's project-level checks unused and maintain two implementations of stock accounting.

## Decision

Use `optimizeProject` and `verifyProjectPools` from `@chefmooon/cutlist-core` for combined project planning. `core-adapter.ts` translates app data to core project problems and translates core plans, warnings, and diagnostics back to the existing app-facing types. It represents repeated real stock identities with explicit board or sheet pool IDs; stocks in a pool defer their owned quantity and purchase limit to the pool definition. Matching IDs alone do not imply shared inventory, and generic synthetic stock is not pooled.

`combined.ts` orders pinned-stock materials before other materials before calling core so project-level allocation and returned plan ordering preserve the app's established behavior. It retains app-specific presentation and aggregation, including warning messages, unresolved stock handling, generic-stock zero pricing, material result grouping, subtotal and tax.

For CSV output, `exports.ts` obtains plain rows from core's `cutRows` for each plan. It enriches those rows with app-owned cutlist names and generic-stock labels, then assembles and escapes the app's CSV format. Project JSON import and export remain app-owned.

## Alternatives considered

- Keep the app-side reservation loop and verify each material independently. This preserves the old implementation but duplicates shared inventory rules and cannot use core's independent aggregate pool verifier.
- Match repeated stock IDs implicitly in core. Explicit pool references avoid treating coincidental identifiers as shared inventory and make the sharing contract visible in project inputs.
- Move CSV assembly and project JSON serialization into core. The app has project-specific metadata and interchange rules that do not belong in the optimizer library; core supplies reusable cut data rows instead.

## Consequences

- A single core project operation allocates repeated real stock identities across materials and checks aggregate owned inventory and purchase limits.
- The adapter remains the boundary for translating library types, while app-facing planner types and existing UI contracts remain stable.
- Material order is an input to pooled allocation, so the app explicitly preserves pinned-stock-first ordering when building the core problem.
- CSV formatting logic for cut measurements and placements is shared; cutlist names, generic-stock labels, the header and final CSV encoding remain app-specific.
- The pre-publish package verification and local dependency guard from decision 0003 still apply. This decision does not change package manifests or the registry release process.
