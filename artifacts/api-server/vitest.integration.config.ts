import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/*integration.test.ts"],
    // Provision the isolated test schema once before all test files run.
    globalSetup: ["src/test-utils/integration-global-setup.ts"],
    // Mock @workspace/db per worker so every test file uses the test schema.
    setupFiles: ["src/test-utils/integration-setup.ts"],
    // Explicit, bounded per-test timeout. Without this, a hung DB query (lock
    // contention, exhausted pool) would sit on Vitest's default until it
    // eventually reports a vague timeout. A tight, intentional 10 s ceiling
    // surfaces a stalled query quickly with a clear "test timed out" message
    // instead of letting the suite drag. The pg pool is torn down in
    // integration-setup.ts's afterAll so stalled connections never hang the
    // runner after the tests finish.
    testTimeout: 10_000,
    hookTimeout: 10_000,
    // Run test files sequentially; the test schema is shared across them.
    fileParallelism: false,
  },
});
