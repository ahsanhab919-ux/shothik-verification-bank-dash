---
name: Officer enrollment secret gate
description: OFFICER_ENROLLMENT_SECRET gates bank officer passkey registration; what it breaks and how E2E must adapt.
---

## Rule

Bank **officer** passkey registration is gated behind the `OFFICER_ENROLLMENT_SECRET`
env var. When the var is set, the server rejects officer registration with 403 unless
the request supplies the matching secret. The check is enforced on BOTH
`POST /auth/passkey/registration-options` and `POST /auth/passkey/verify-registration`
(so skipping step 1 can't bypass it). **Customer** registration is never gated.

The bank-dashboard login "Register a passkey" panel has an always-rendered password
input (placeholder "Enrollment secret (from administrator)") that carries the secret.

**Why:** the bank wants officer enrollment restricted to people who received the secret
from an administrator; customers self-enroll freely.

**How to apply:** enabling/rotating this secret silently breaks *every* E2E flow that
registers an officer. There are two such Playwright specs — `tests/passkey.spec.ts`
and `tests/appeals.spec.ts` — each with a `fillEnrollmentSecret(page)` helper that reads
`process.env.OFFICER_ENROLLMENT_SECRET` and fills the field before the "Register passkey"
click (no-op when unset, so the suites still pass without the gate). Any NEW spec or flow
that registers an officer must do the same. `passkey-e2e` workflow only runs
`passkey.spec.ts`; `appeals.spec.ts` is not wired to a workflow, so verify it manually.
