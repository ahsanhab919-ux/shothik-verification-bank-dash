---
name: Auto-assign run history retention
description: How/why the auto_assign_runs audit table is capped so the nightly scheduler can't grow it without bound.
---

The `autoAssignRuns` audit table is pruned on every insert inside `persistAndReturn`
(in `assignmentRules.ts`), keeping only the newest N rows. N comes from
`AUTO_ASSIGN_RUN_RETENTION` (read at call time via `getRunHistoryRetention()`,
default 500).

The prune is a raw `DELETE ... WHERE id NOT IN (SELECT id ... ORDER BY createdAt DESC, id DESC LIMIT N)`.

**Why:** the nightly scheduler inserts a run row every night; without a cap the
table grows forever. The `id DESC` secondary sort is essential — rows inserted in
the same request can share a `createdAt`, and without the tiebreak the prune (and
the history endpoint ordering) would be non-deterministic, making the retention
integration test flaky.

**How to apply:** any new code path that inserts into `autoAssignRuns` must go
through `persistAndReturn` (or replicate the prune) or the cap silently stops
working. The prune is intentionally NOT wrapped in a transaction with the insert —
under read-committed it's self-correcting and eventual; don't "fix" it by adding a
txn unless a real over-deletion bug is observed.
