---
name: Passkey revoke invalidates ALL officer sessions
description: Why deleting any officer passkey kills the live session, and how E2E tests must cope.
---

Revoking ANY officer passkey credential deletes **every** active session for that
officer (server matches sessions by `officerName`, not by the specific credential).
So a session token goes dead the instant you delete one of that officer's
credentials — even a different, stale one.

**Why:** the revoke handler intentionally wipes all of the officer's sessions so a
revoked/locked-out officer can't keep using an existing token. It also enforces a
last-passkey guard (409) — you cannot delete an officer's only remaining credential.

**How to apply (E2E / scripts that prune credentials):**
- You cannot batch multiple deletes with one session token. The first delete
  invalidates the token; subsequent deletes 401. Re-authenticate after every delete.
- To re-auth in a virtual-authenticator test, the credential you KEEP must be the
  one resident in that authenticator (i.e. the one you just registered = highest
  auto-increment id). Delete only the *other* (stale, prior-run) credentials.
- After a delete: `localStorage.clear()`, reload `/`, click "Sign in with Passkey"
  (present on cold login load), get a fresh token.
- This pattern makes a "guard fires on the last passkey" test idempotent against a
  shared dev DB that accumulates credentials across runs (each run leaves the
  officer with one credential because the guard blocks the final revoke).

**Shared-DB accumulation trap:** the passkey credentials table is never reset
between E2E runs, so the officer's credential list grows. Never assume list order
(e.g. `credentials[0]`) corresponds to the credential the current run just created.
Capture the specific id you care about right after registering it (the max id at
that instant is the newest row) and act on that id explicitly. A test that deleted
`officerCreds[0]` silently revoked an OLD credential, so the resident-key sign-in
still succeeded and the "no passkey found" recovery assertion failed.
