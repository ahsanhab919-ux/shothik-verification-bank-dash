---
name: Orval generated hook options
description: Correct way to pass query options (refetchInterval, enabled, etc.) to Orval-generated React Query hooks.
---

## Pattern

Orval wraps React Query. Generated hooks have signature:
```typescript
useGetCase(id, options?: { query?: UseQueryOptions<...>, request?: ... })
```

**Wrong** (causes TS2741 "queryKey missing"):
```typescript
useGetCase(id, { refetchInterval: 10000 })
```

**Correct:**
```typescript
useGetCase(id, { query: { queryKey: ["case", id], refetchInterval: 10000 } })
```

**Why:** The hook's `options` parameter is `{ query?: UseQueryOptions, request?: ... }`, not a flat `UseQueryOptions`. Flat options go inside the `query` sub-key. The TS error "Property 'queryKey' is missing" is misleading — the real issue is the object shape is wrong.

**How to apply:** Always wrap React Query options in `{ query: { ... } }` when calling Orval-generated hooks.
