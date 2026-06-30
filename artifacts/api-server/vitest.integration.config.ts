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
    // Give DB-backed tests more time than the default 5 s.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    // Run test files sequentially; the test schema is shared across them.
    fileParallelism: false,
  },
});
