/**
 * Vitest globalSetup for integration tests.
 *
 * Runs ONCE in the main process before any test worker starts.
 * Creates a fresh, isolated PostgreSQL schema, applies the Drizzle table
 * definitions to it (via getTableConfig — so the DDL always tracks the live
 * schema), stores the schema name in process.env, and tears it all down
 * after every test file finishes.
 */
import pg from "pg";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";

// Import only table definitions — not the database connection.
// @workspace/db/schema is the sub-export that skips lib/db/src/index.ts.
import * as schema from "@workspace/db/schema";

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Detect a Drizzle SQL expression object (e.g. the value produced by
 * `sql\`now()\`` inside `defaultNow()`).  These cannot be emitted as JSON
 * literals in a DDL DEFAULT clause.
 */
function isDrizzleSQL(val: unknown): boolean {
  if (val === null || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return "queryChunks" in obj || "shouldInlineParams" in obj;
}

/**
 * Build a `CREATE TABLE IF NOT EXISTS "<schemaName>"."<tableName>" (…)` SQL
 * string from a Drizzle PgTable definition.
 *
 * Column names and SQL types are read directly from the live Drizzle schema
 * object at the time the tests run.  If a column is renamed (e.g.
 * `applicant_name` → `name`), this function produces a CREATE TABLE with
 * `name`, and any route that still references `applicant_name` in raw SQL
 * will fail with a PostgreSQL "column does not exist" error — which is
 * exactly what the integration tests are designed to surface.
 */
function buildCreateTableSql(table: PgTable, schemaName: string): string {
  const config = getTableConfig(table);

  const colDefs = config.columns.map((col) => {
    const rawType = col.getSQLType(); // e.g. "text", "integer", "serial", "jsonb", "real", "timestamp with time zone", "text[]"
    const lower = rawType.toLowerCase();

    // ── Type normalisation ───────────────────────────────────────────────
    let pgType: string;
    if (lower === "serial") {
      // SERIAL implies NOT NULL + auto-increment; PRIMARY KEY is added below.
      return `"${col.name}" SERIAL PRIMARY KEY`;
    } else if (lower.startsWith("timestamp")) {
      pgType = "TIMESTAMP WITH TIME ZONE";
    } else {
      // text, integer, jsonb, real, text[], boolean — pass through as-is.
      pgType = rawType.toUpperCase();
    }

    // ── Constraints ──────────────────────────────────────────────────────
    const notNull = col.notNull ? " NOT NULL" : "";
    const pk = col.primary ? " PRIMARY KEY" : "";

    // ── DEFAULT clause ────────────────────────────────────────────────────
    // Emit a DEFAULT only for compile-time defaults.
    // Runtime JS function defaults (`.$default(fn)`) have col.defaultFn set
    // and are handled by Drizzle at the application layer — no SQL DEFAULT.
    let defaultClause = "";

    if (col.hasDefault && col.defaultFn == null) {
      const d = col.default;

      if (isDrizzleSQL(d)) {
        // SQL expression defaults (e.g. defaultNow() → sql`now()`).
        // Map to the appropriate PostgreSQL literal.
        if (lower.startsWith("timestamp") || lower === "date") {
          defaultClause = " DEFAULT NOW()";
        }
        // For other SQL expression defaults (rare), omit the clause —
        // Drizzle will supply the value when it builds the INSERT.
      } else if (typeof d === "string") {
        defaultClause = ` DEFAULT '${d.replace(/'/g, "''")}'`;
      } else if (typeof d === "number") {
        defaultClause = ` DEFAULT ${d}`;
      } else if (typeof d === "boolean") {
        defaultClause = ` DEFAULT ${d}`;
      } else if (Array.isArray(d) && d.length === 0) {
        // Empty-array default: works for both TEXT[] and JSONB arrays.
        // PostgreSQL accepts '{}' for empty TEXT[] and '[]' for JSONB.
        if (lower.includes("[]")) {
          defaultClause = ` DEFAULT '{}'`; // TEXT[] empty array
        } else {
          defaultClause = ` DEFAULT '[]'`; // JSONB empty array
        }
      } else if (d !== null && typeof d === "object") {
        // JSON object default (e.g. {} for jsonb columns).
        defaultClause = ` DEFAULT '${JSON.stringify(d)}'`;
      }
    }

    return `"${col.name}" ${pgType}${notNull}${pk}${defaultClause}`;
  });

  return [
    `CREATE TABLE IF NOT EXISTS "${schemaName}"."${config.name}" (`,
    colDefs.map((d) => `  ${d}`).join(",\n"),
    `);`,
  ].join("\n");
}

// ── Tables to provision ───────────────────────────────────────────────────────
//
// Only the tables actually queried by the integration-tested routes are
// provisioned.  This keeps the setup self-contained and avoids having to
// replicate Postgres enum types or foreign-key ordering for tables that are
// not exercised by these tests.
//
// Routes covered:
//   POST /api/cases                    → casesTable
//   GET  /api/cases                    → casesTable
//   GET  /api/cases/:id                → casesTable
//   PATCH /api/cases/:id               → casesTable + notificationsTable (fire-and-forget)
//   GET  /api/analytics                → casesTable (raw SQL)
//   POST /api/cases/:id/appeals        → appealsTable + notificationsTable (fire-and-forget)
//   PATCH /api/appeals/:id/review      → appealsTable + notificationsTable (fire-and-forget)
//   POST /api/assignment-rules         → assignmentRulesTable
//   GET  /api/assignment-rules         → assignmentRulesTable
//   DELETE /api/assignment-rules/:id   → assignmentRulesTable
//   POST /api/cases/auto-assign        → casesTable + assignmentRulesTable + autoAssignRunsTable
//   GET  /api/cases/auto-assign/history → autoAssignRunsTable
const TABLES: PgTable[] = [
  schema.casesTable,
  schema.notificationsTable,
  schema.appealsTable,
  schema.assignmentRulesTable,
  schema.autoAssignRunsTable,
];

// ── Lifecycle ─────────────────────────────────────────────────────────────────

export async function setup(): Promise<void> {
  const baseUrl = process.env.DATABASE_URL;
  if (!baseUrl) {
    throw new Error(
      "DATABASE_URL must be set to run integration tests. " +
        "These tests require a real PostgreSQL connection and will NOT silently skip.",
    );
  }

  const testSchema = `test_int_${Date.now()}`;
  const pool = new pg.Pool({ connectionString: baseUrl });

  try {
    await pool.query(`CREATE SCHEMA "${testSchema}"`);

    for (const table of TABLES) {
      const ddl = buildCreateTableSql(table, testSchema);
      try {
        await pool.query(ddl);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Failed to create table "${getTableConfig(table).name}" in schema "${testSchema}":\n${msg}\n\nDDL:\n${ddl}`,
        );
      }
    }
  } finally {
    await pool.end();
  }

  // Propagate to Vitest workers — they inherit process.env from the
  // main process after globalSetup completes.
  process.env.TEST_SCHEMA = testSchema;
}

export async function teardown(): Promise<void> {
  const baseUrl = process.env.DATABASE_URL;
  const testSchema = process.env.TEST_SCHEMA;
  if (!baseUrl || !testSchema) return;

  const pool = new pg.Pool({ connectionString: baseUrl });
  try {
    await pool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
  } finally {
    await pool.end();
  }
}
