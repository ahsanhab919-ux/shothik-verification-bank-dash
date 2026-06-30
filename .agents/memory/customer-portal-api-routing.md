---
name: Customer portal API routing bug
description: Why inline apiFetch calls in the customer portal must use /api/... not ${BASE_URL}/api/...
---

## The Rule

Any manual `fetch` call in the customer portal must use `/api/...` directly — NOT `${BASE_URL}/api/...`.

**Why:** The shared proxy routes by longest matching prefix. The customer portal has `BASE_PATH=/portal/`, so `${BASE_URL}` = `/portal/`. A fetch to `/portal/api/auth/...` matches the `/portal/` prefix first (longer than `/api`) and routes to the customer portal's Vite dev server, not the API server. The Vite SPA fallback returns `index.html` (status 200), so `!res.ok` doesn't catch it — `res.json()` then throws a parse error.

**How to apply:** Whenever adding a manual `fetch` in `artifacts/customer-portal/src/` that needs to reach `/api/...`, skip the base prefix entirely. The generated `customFetch` hooks (via `@workspace/api-client-react`) already do this correctly since they build paths like `/api/cases` without any base prefix — follow the same pattern.

Files where this mattered: `PasskeyPrompt.tsx`, `status.tsx`.
