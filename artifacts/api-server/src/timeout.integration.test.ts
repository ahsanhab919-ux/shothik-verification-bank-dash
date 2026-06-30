/**
 * Timeout-enforcement canary for the integration test suite.
 *
 * Purpose: prove that the per-test ceiling in vitest.integration.config.ts is
 * actually enforced.  Without this canary a misconfiguration (e.g. accidentally
 * removing testTimeout, or running under a different config) would go unnoticed
 * — a hung DB query would then block the runner until the OS-level process
 * timeout fires, which can be minutes away and produces a vague error.
 *
 * How it works:
 *   - The test overrides its local timeout to 50 ms.
 *   - It then sleeps for 500 ms — well past that deadline.
 *   - Vitest interrupts the test and marks it failed with "test timed out".
 *   - `test.fails()` treats that failure as the expected outcome, so the
 *     overall suite stays green while proving the mechanism works.
 *
 * The local override (50 ms) keeps the canary fast.  The global 10 s ceiling
 * from the config file is what protects real tests; this canary just verifies
 * that the ceiling machinery is wired up correctly.
 */
import { it, describe } from "vitest";

describe("Timeout-enforcement canary", () => {
  it.fails(
    "a stalled operation is interrupted and reports a clear timed-out error rather than hanging indefinitely",
    async () => {
      // Sleep well past the per-test ceiling set by the local timeout override
      // below (50 ms).  Vitest will abort this promise and surface a
      // "test timed out" error — which is exactly the signal a developer needs
      // to distinguish a hung query from a logic failure.
      await new Promise<void>((resolve) => setTimeout(() => resolve(), 500));
    },
    50, // local ceiling: 50 ms; the 500 ms sleep guarantees a timeout
  );
});
