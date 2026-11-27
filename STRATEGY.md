# PlankPlan Studio Strategy

<!-- strategy: author-approved 2026-11-27 -->

Serves `VISION.md`. The vision decides what is allowed; this file decides what is wanted now.

## Current focus
Reach a first honest release of the local-only planner, with the Design workspace labeled beta.
The cutlist and optimizer are the stable core; Design is being hardened, not widened.

## Bets
### Make price entry unambiguous
Serves: "The user owns every number".
Why now: new stock from a preset has a blank price, the stepper can invent a price on a blank field, and a price of 0 and no price behave the same; the owner raised this on 2026-11-27.
Done when: a blank price is never filled in by a control, and the UI tells the user plainly that stock without a price can only come from owned quantity.

### Close the release evidence gaps
Serves: "The plan minimizes cost, and says when it cannot be trusted".
Why now: `docs/plans/3d-workspace/phase-7-evidence.md` is partial (target browsers, assistive technology and performance are open); nothing is tagged or versioned past 0.1.0.
Done when: Phase 7 gates are recorded as passed or explicitly accepted as limits, and `CHANGELOG.md` has a first version heading.

### Keep Design usable and maintainable
Serves: "The cutlist works without a model" and Scope ("grows only where modeling changes what to buy or cut").
Why now: commits `4211eab` through `120f72a` rework tool rails, drawer, status bar and annotations; the hub Todo lists splitting the dense Design files.
Done when: `DesignScene` and `DesignWorkspace` are split into focused modules, and no new Design tool is added until Phase 7 gates close.

## Not now
- Lasso selection tool: aligns with the vision, but it is a convenience tool and Design is not being widened yet.
- Alternative materials per part: valid optimizer work, deferred until the first release.
- Downloadable PDF: browser print to PDF covers the need for now.
- Accounts and cloud sync (roadmap Phase 3): allowed only as an explicit opt-in under "Projects belong to the user"; it needs its own architecture review first.
- Tiers and billing (roadmap Phase 4): depends on Phase 3.

## Change triggers
- Phase 7 testing finds a Design defect that corrupts saved projects: pause every other bet.
- Users report losing projects to cleared browser data: move opt-in sync up.
- A target browser cannot run the Design workspace acceptably: reconsider keeping Design in the first release.

## Current facts
- No release has been tagged; `package.json` is 0.1.0 and the changelog has only `[Unreleased]`.
- The Design workspace is labeled beta in the README and changelog.
- Pushing to `main` deploys to Cloudflare Pages (`docs/HOW-TO-DEPLOY.md`); no CI runs before a deploy.
- All data is local to the browser; there are no accounts or cloud services.
- Node 22.22.2 or newer in 22.x, or 24.15 or newer, is required for development.

## Backlog
The vault project note `PlankPlan Studio.md` holds the active todo list and `PlankPlan Studio Backlog.md` holds ideas (currently an empty template).
