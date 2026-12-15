---
name: plankplan-next-release
type: brainstorm
status: PLANNED
ready_for_planning: yes
created: 2026-12-15
plans:
  - docs/plans/plankplan-next-release/plankplan-next-release-orc-plan.md
---
# Brainstorm: PlankPlan Studio next release

## Source and scope
Work Queue Item 24, “PlankPlan Studio next release plan,” requests a next-release plan choosing scope across the existing Design review and Cutlist/price candidates, not re-deriving them. Its 2026-12-11 snapshot requires a current-state check. The owner requested a coordinated candidate and evidence gates; this document and its [proposal plan](plankplan-next-release-orc-plan.md) are planning only.

## Ledger
- Proposed: include verified Design groups 1–3 and Cutlist/price groups 4–10 as one candidate, conditional on their separate implementation, verification, and integration. Existing plans remain authoritative for implementation.
- Settled: Design stays beta; preserve local data, independent manual cutlist, explicit review and honest verification. Do not widen Design. The vision and current strategy support the candidate.
- Evidence still needed: actual target-browser, accessibility and performance results, relevant data-safety journeys, group-specific verification and integrated release checks. Record an owner acceptance of specific remaining limits if applicable under strategy; it is not evidence of passing.
- Parked: release execution, release date, dated changelog text, owner acceptance of limits, and any smaller candidate if the full candidate cannot meet gates. No deployment, implementation, Git mutation or vault changes are authorized by this proposal.
- Recommended scope: a single candidate spanning all groups, conditional on verification. If gaps remain at release time, the owner can choose a smaller coherent set with explicit residual risks and prerequisites; no immediate scope confirmation is needed.
