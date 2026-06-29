---
name: SimpleWebAuthn v13 API changes
description: Breaking changes in @simplewebauthn/server v13 vs prior versions — registrationInfo shape and verifyAuthenticationResponse credential param.
---

## registrationInfo shape (verifyRegistrationResponse)

In v9–v12:
- `registrationInfo.credentialID` — `Uint8Array`
- `registrationInfo.credentialPublicKey` — `Uint8Array`
- `registrationInfo.counter` — `number`

In v13:
- `registrationInfo.credential.id` — `Base64URLString` (already a base64url string, NOT Uint8Array)
- `registrationInfo.credential.publicKey` — `Uint8Array`
- `registrationInfo.credential.counter` — `number`

To store in DB: use `credential.id` directly for credentialId text column; use `Buffer.from(credential.publicKey).toString('base64url')` for publicKey text column.

## verifyAuthenticationResponse credential param

In v9–v12:
```typescript
verifyAuthenticationResponse({ ..., authenticator: { credentialID: Uint8Array, credentialPublicKey: Uint8Array, counter } })
```

In v13:
```typescript
verifyAuthenticationResponse({ ..., credential: { id: Base64URLString, publicKey: Uint8Array<ArrayBuffer>, counter } })
```

- `credential.id` is a string (base64url), not Buffer/Uint8Array — pass `storedCredential.credentialId` directly.
- `credential.publicKey` must be `Uint8Array<ArrayBuffer>` (strict, not ArrayBufferLike) — use `new Uint8Array(Buffer.from(stored, 'base64url'))`.

**Why:** SimpleWebAuthn v13 was a breaking refactor aligning to the WebAuthn spec more closely. Got burned when all the examples online still show the v9-style `authenticator` object.

**How to apply:** Any time @simplewebauthn/server >=13 is installed, use `credential` not `authenticator`, and treat `registrationInfo.credential.id` as already-encoded string.
