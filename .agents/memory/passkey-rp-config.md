---
name: Passkey RP config
description: How RP_ID and RP_ORIGIN are determined for WebAuthn in this project.
---

## Config resolution (api-server/src/routes/passkey.ts)

```typescript
const RP_ID = process.env.RELYING_PARTY_ID ?? (process.env.REPLIT_DEV_DOMAIN ?? 'localhost');
const RP_ORIGIN = process.env.RELYING_PARTY_ORIGIN ?? 
  (process.env.REPLIT_DEV_DOMAIN ? `https://${REPLIT_DEV_DOMAIN}` : 'http://localhost');
```

- In Replit dev: `REPLIT_DEV_DOMAIN` is auto-set (e.g. `abc.pike.replit.dev`). rpID becomes that domain; origin becomes `https://` + domain. WebAuthn works because the portal runs on that exact origin.
- In bank DMZ deployment: set `RELYING_PARTY_ID=verify.bankname.com.bd` and `RELYING_PARTY_ORIGIN=https://verify.bankname.com.bd`.
- WebAuthn challenge store is in-memory Map with 5-minute TTL — not suitable for multi-instance deployments without Redis.

**Why:** WebAuthn requires rpID to match the eTLD+1 of the page origin. If they don't match, registration/authentication silently fails with a confusing DOMException.
