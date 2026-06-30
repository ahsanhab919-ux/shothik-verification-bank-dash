---
name: Scoping concurrency/race integration tests
description: Why a "two simultaneous requests" test usually can't prove a specific DB lock, and how to scope its claim.
---

A test that fires two near-simultaneous requests with `Promise.all` against a
route that has BOTH an application-level pre-check and a DB-level optimistic lock
(`UPDATE ... WHERE status = 'pending'`) cannot reliably prove the DB lock in
isolation. In a single-process test (supertest + one pool), the two requests
often serialize: the first commits before the second's pre-check runs, so the
loser is rejected by the *app-level* check, never reaching the lock path. The test
still passes whether or not the lock exists.

**Why this matters:** don't write a comment/title claiming such a test "proves the
optimistic lock." That overclaims coverage — a reviewer will (correctly) flag that
removing the lock alone wouldn't fail the test.

**How to apply:**
- Scope the claim to the user-facing guarantee the test *does* enforce: exactly
  one winner (200) + one rejection (409), persisted state matches the winner, and
  a later attempt is also refused. Note that if BOTH guards were removed the pair
  would both return 200 and the test would fail — that's the real regression value.
- Keep the loser-error assertion permissive (match either guard's message, e.g.
  `/already|no longer|pending/i`) so timing variation doesn't make it flaky.
- Only add a test-only barrier/delay hook in the route to force the lock path if
  lock-specific coverage is genuinely required — usually not worth polluting
  production code for it.
