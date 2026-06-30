---
name: geoip-lite esbuild external
description: geoip-lite must be marked external in esbuild or it crashes at startup
---

## Rule
Always add `"geoip-lite"` to the `external` array in `artifacts/api-server/build.mjs`.

**Why:** geoip-lite loads binary MaxMind `.dat` files using `path.join(__dirname, 'data', ...)` relative to its own module directory. When esbuild bundles it, `__dirname` resolves to the output bundle's directory (e.g. `dist/`), not `node_modules/geoip-lite/`. The `.dat` files are never copied to `dist/data/`, so the server crashes on startup with ENOENT.

**How to apply:** Any time geoip-lite is added as a dependency in api-server, ensure `"geoip-lite"` appears in the `external` list in `build.mjs`. The same pattern applies to any package that reads sibling data files via `__dirname` (e.g. geoip2-reader, maxmind, mmdb-reader).
