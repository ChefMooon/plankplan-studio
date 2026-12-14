# Cutlist price review triage

Date: 2026-12-13  
Source report: `docs/plans/cutlist-price-review/cutlist-price-review-review-plan.md`  
Report commit: `6f9f4da`  
Current commit: `6f9f4da`

| Finding | Decision | Reason |
|---|---|---|
| F1 · Another tab can discard unsaved work | Act in group `cutlist-price-1-preserve-drafts` | Preserve dirty snapshots across tabs before later persistence and entry work. |
| F2 · Clearing optional inputs breaks save and backup | Act in group `cutlist-price-2-clear-optional-values` | Omit cleared keys while retaining explicit zero and strict serialization. |
| F3 · Blank stepping creates a rate and invalid typing changes amounts | Act in group `cutlist-price-3-price-entry` | Require intentional, exact price entry without manufacturing rates. |
| F4 · Currency and basis change the meaning of existing prices silently | Act in group `cutlist-price-4-currency-basis` | Require explicit handling before currency or rate meaning changes. |
| F5 · CSV loses plan status and monetary units | Act in group `cutlist-price-5-csv-export` | Gate shop downloads on verified nonempty plans and identify minor units. |
| F6 · Quantity coercion hides mistakes and permits unsaveable rows | Act in group `cutlist-price-6-count-entry` | Keep count drafts until valid and enforce model limits. |
| F7 · Imported stock dimensions can bypass pricing prerequisites | Act in group `cutlist-price-7-stock-dimensions` | Reject malformed new imports while preserving existing records for correction. |
| S1 · Aggregate precision | Investigate | The report lists suspected aggregate precision as needing evidence and assigns it no phase. |
