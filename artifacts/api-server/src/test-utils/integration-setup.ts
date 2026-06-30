/**
 * Vitest setupFile for integration tests (runs once per test worker, per file).
 *
 * Replaces @workspace/db with a Drizzle instance backed by a real PostgreSQL
 * connection whose search_path is forced to the isolated test schema created
 * by the globalSetup.  Every query in a test file therefore runs inside the
 * ephemeral schema and never touches live data.
 */
import { vi, afterAll } from "vitest";

// The async factory is evaluated lazily when a test first imports @workspace/db.
// All work (pool creation, drizzle setup) happens inside the factory so it
// runs AFTER process.env is fully populated by the globalSetup.
vi.mock("@workspace/db", async () => {
  const { default: pg } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  // Import table definitions only — no database connection.
  const schemaModule = await import("@workspace/db/schema");

  const baseUrl = process.env.DATABASE_URL;
  const testSchema = process.env.TEST_SCHEMA;

  if (!baseUrl || !testSchema) {
    throw new Error(
      "Integration test environment is not configured. " +
        "DATABASE_URL and TEST_SCHEMA must both be set. " +
        "Ensure the Vitest globalSetup ran successfully.",
    );
  }

  // Use PostgreSQL's startup-options mechanism to set search_path for every
  // connection this pool opens. This is the earliest possible point —
  // before any application query executes.
  const pool = new pg.Pool({
    connectionString: baseUrl,
    // -c search_path=<schema> is a PostgreSQL startup option; the pg driver
    // forwards the `options` field verbatim in the startup packet.
    options: `-c search_path="${testSchema}"`,
  });

  const db = drizzle(pool, { schema: schemaModule });

  return {
    db,
    pool,
    ...schemaModule,
  };
});

// End the pool after each test file so the Vitest process can exit cleanly.
afterAll(async () => {
  // Import the mocked module to get the pool reference.
  const { pool } = await import("@workspace/db");
  await (pool as import("pg").Pool).end();
});
