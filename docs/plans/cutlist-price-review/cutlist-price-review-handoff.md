# Triage handoff: PlankPlan Studio cutlist and price entry

Date: 2026-12-13
Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`
Commit: `6f9f4da`
Triage record: `docs/plans/cutlist-price-review/cutlist-price-review-triage.md`

## Summary

Seven confirmed findings are split into the report's linear P1–P7 chain, from persistence protection through validation and output.
Each group has a ready-for-planning brainstorm scope; S1 remains investigation-only.

## Plan groups (in order)

| # | Group | Scope file | Findings | Size | Depends on | Next command |
|---:|---|---|---|---|---|---|
| 1 | `cutlist-price-1-preserve-drafts` | `docs/plans/cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-brainstorm.md` | F1 | M | none | `/orc-plan docs/plans/cutlist-price-1-preserve-drafts/cutlist-price-1-preserve-drafts-orc-brainstorm.md` |
| 2 | `cutlist-price-2-clear-optional-values` | `docs/plans/cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-brainstorm.md` | F2 | M | P1 | `/orc-plan docs/plans/cutlist-price-2-clear-optional-values/cutlist-price-2-clear-optional-values-orc-brainstorm.md` |
| 3 | `cutlist-price-3-price-entry` | `docs/plans/cutlist-price-3-price-entry/cutlist-price-3-price-entry-orc-brainstorm.md` | F3 | M | P2 | `/orc-plan docs/plans/cutlist-price-3-price-entry/cutlist-price-3-price-entry-orc-brainstorm.md` |
| 4 | `cutlist-price-4-currency-basis` | `docs/plans/cutlist-price-4-currency-basis/cutlist-price-4-currency-basis-orc-brainstorm.md` | F4 | M | P3 | `/orc-plan docs/plans/cutlist-price-4-currency-basis/cutlist-price-4-currency-basis-orc-brainstorm.md` |
| 5 | `cutlist-price-5-csv-export` | `docs/plans/cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-brainstorm.md` | F5 | L | P4 | `/orc-plan docs/plans/cutlist-price-5-csv-export/cutlist-price-5-csv-export-orc-brainstorm.md` |
| 6 | `cutlist-price-6-count-entry` | `docs/plans/cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-brainstorm.md` | F6 | L | P5 | `/orc-plan docs/plans/cutlist-price-6-count-entry/cutlist-price-6-count-entry-orc-brainstorm.md` |
| 7 | `cutlist-price-7-stock-dimensions` | `docs/plans/cutlist-price-7-stock-dimensions/cutlist-price-7-stock-dimensions-orc-brainstorm.md` | F7 | L | P6 | `/orc-plan docs/plans/cutlist-price-7-stock-dimensions/cutlist-price-7-stock-dimensions-orc-brainstorm.md` |

## Not actioned

- S1 investigation pending: “**S1 · Aggregate precision · Medium · suspected · aligns with The user owns every number.** L/combined.ts:53–65 and C/CutPlan.tsx:121,175–182 sum and tax with Number. L/model.ts:72 permits safe cent amounts individually. Confirm with separate independently priced materials whose sum exceeds MAX_SAFE_INTEGER and check whether the installed core rejects the result before a valid UI total. A rounded valid display would confirm it. No phase pending that evidence.”
- Improvement idea: “**S** · Show a read-only derived piece equivalent under a positive board-foot rate using L/model.ts:40–44. This makes basis mistakes easier to spot.”
- Improvement idea: “**M** · Use the existing mixed result tax and subtotal in C/CutPlan.tsx:121,175 instead of duplicating L/combined.ts:53–65. This keeps the two displays consistent as rounding evolves.”

## Open checks

- Confirm at P3 planning time that price stepping is retired for populated prices too.
- Confirm at P4 planning time that a basis change clears the old rate after confirmation.
- Confirm at P5 planning time that partial-plan CSV export remains blocked; the rejected alternative is a partial flag.
- Line numbers may drift between phases and must be rechecked as each earlier phase lands.
