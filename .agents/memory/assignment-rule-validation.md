---
name: Assignment rule semantic validation
description: Why/how loan-assignment rules are validated per condition type, and the deliberate non-enforcement of officer membership.
---

Assignment rules (`assignmentRules.ts`) are validated in two layers: structural
(`validateRuleInput` / `validateRuleUpdate`) then semantic (`validateRuleSemantics`).
Semantic rules, keyed on `conditionType`:
- `loan_amount_gte` / `loan_amount_lte`: `conditionValue` must match `/^\d+$/`.
- `risk_tier`: `conditionValue` must be a key of `RISK_TIER_RANGES`.
- `loan_amount_gte`/`lte`, `risk_tier`, `catch_all`: `targetOfficer` required.
- `round_robin`: no requirements (distributes across all officers).

**Why:** the engine reads these fields per type and fails *silently* otherwise —
non-numeric threshold → `parseInt` NaN → never matches; misspelled tier → range
lookup miss → never matches; a single-officer rule with no `targetOfficer` → the
engine `continue`s past the match → case skipped. All three leave cases stuck
unassigned with no error. Validating at write time turns these into 400s.

**How to apply:** PATCH must validate the *merged* rule (SELECT existing → merge
patch → validate), not just the patch body, so a condition-type flip (e.g.
round_robin → catch_all) still enforces the new type's requirements.

**Deliberately NOT enforced:** `targetOfficer` membership in the hardcoded
`OFFICERS` list. The frontend already constrains it via dropdown, and many tests
use arbitrary officer names ("Officer Alpha", etc.); coupling the API to that list
would break them. If a bank ever needs server-side officer enforcement, treat it
as a separate change with test + (likely) officer-config migration updates.
