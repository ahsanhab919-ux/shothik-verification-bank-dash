/**
 * Appeals double-review guard — browser end-to-end tests
 *
 * Confirms that when PATCH /api/appeals/:id/review returns 409 (appeal is
 * already resolved), the ReviewForm in the bank dashboard shows a destructive
 * "Review failed" toast whose description contains the server's conflict
 * message.
 *
 * Strategy:
 *   1. Register a virtual-authenticator passkey for "Nusrat Islam" and sign in
 *      so useActiveOfficer() resolves to a real officer.
 *   2. Create a pending appeal via the API with appealingOfficer = "Officer Alpha"
 *      (a name that does NOT match Nusrat Islam), so the ReviewForm renders.
 *   3. Intercept PATCH /api/appeals/:id/review with page.route() and return a
 *      synthetic 409 response, simulating a race or retry scenario.
 *   4. Click the review button and assert the destructive toast appears with:
 *        - title "Review failed"
 *        - description containing "already" or "no longer"
 */

import { test, expect, type CDPSession, type Page } from "@playwright/test";

const devDomain = process.env.REPLIT_DEV_DOMAIN;
const BASE = devDomain ? `https://${devDomain}` : "http://localhost:80";
const DASHBOARD_BASE = BASE;

async function enableVirtualAuthenticator(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  return cdp;
}

// When OFFICER_ENROLLMENT_SECRET is configured on the server, officer passkey
// registration requires it (403 otherwise). Fill the login form's enrollment
// secret field before the officer "Register passkey" click. No-op when the
// secret is unset so the suite still runs in environments without the gate.
const OFFICER_ENROLLMENT_SECRET = process.env.OFFICER_ENROLLMENT_SECRET ?? "";

async function fillEnrollmentSecret(page: Page): Promise<void> {
  if (!OFFICER_ENROLLMENT_SECRET) return;
  await page.getByPlaceholder(/enrollment secret/i).fill(OFFICER_ENROLLMENT_SECRET);
}

/** Register a passkey for the given officer and sign in. Returns the session token. */
async function registerAndSignIn(page: Page, officer: string): Promise<string> {
  await page.goto(`${DASHBOARD_BASE}/`);
  await enableVirtualAuthenticator(page);

  await page.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
  await page.getByRole("combobox").selectOption(officer);
  await fillEnrollmentSecret(page);
  await page.getByRole("button", { name: /register passkey/i }).click();
  await expect(
    page.getByText(new RegExp(`passkey registered for ${officer}|you can now sign in`, "i"))
  ).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: /sign in with passkey/i }).click();
  await expect(
    page.getByRole("heading", { name: /command center/i })
  ).toBeVisible({ timeout: 20_000 });

  const token = await page.evaluate(
    () => localStorage.getItem("shothik_session_token") ?? ""
  );
  expect(token).toBeTruthy();
  return token;
}

/** Create a pending appeal via the API using a rejected case. Returns the appeal id. */
async function createPendingAppeal(
  page: Page,
  appealingOfficer: string
): Promise<number> {
  const apiBase = `${BASE}/api`;

  // Create a case
  const caseRes = await page.evaluate(
    async ({ apiBase, appealingOfficer }: { apiBase: string; appealingOfficer: string }) => {
      const r = await fetch(`${apiBase}/cases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicantName: `Appeal Toast Test ${Date.now()}`,
          nidNumber: `APPEAL_TOAST_${Date.now()}`,
          claimedAddress: "Dhaka, Bangladesh",
          loanAmount: 20000,
        }),
      });
      return { status: r.status, body: await r.json() };
    },
    { apiBase, appealingOfficer }
  );
  expect(caseRes.status).toBe(201);
  const caseId = (caseRes.body as { id: number }).id;

  // Reject the case so an appeal can be filed
  const rejectRes = await page.evaluate(
    async ({ apiBase, caseId }: { apiBase: string; caseId: number }) => {
      const r = await fetch(`${apiBase}/cases/${caseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "rejected" }),
      });
      return r.status;
    },
    { apiBase, caseId }
  );
  expect(rejectRes).toBe(200);

  // Submit an appeal
  const appealRes = await page.evaluate(
    async ({ apiBase, caseId, appealingOfficer }: { apiBase: string; caseId: number; appealingOfficer: string }) => {
      const r = await fetch(`${apiBase}/cases/${caseId}/appeals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appealingOfficer,
          reason: "Testing double-review 409 toast path.",
        }),
      });
      return { status: r.status, body: await r.json() };
    },
    { apiBase, caseId, appealingOfficer }
  );
  expect(appealRes.status).toBe(201);
  return (appealRes.body as { id: number }).id;
}

test.describe("Bank dashboard — double-review 409 toast", () => {
  test(
    "shows 'Review failed' toast with conflict message when the API returns 409",
    async ({ page }) => {
      // 1. Register + sign in as "Nusrat Islam" (virtual authenticator)
      await registerAndSignIn(page, "Nusrat Islam");

      // 2. Create a pending appeal from "Officer Alpha" — a different officer,
      //    so the ReviewForm will render for the signed-in user.
      const appealId = await createPendingAppeal(page, "Officer Alpha");

      // 3. Intercept PATCH /api/appeals/:id/review to simulate a 409 conflict
      //    (the appeal was already resolved by a concurrent reviewer).
      await page.route(`**/api/appeals/${appealId}/review`, (route) => {
        route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            error: "Appeal is already upheld and cannot be reviewed again",
          }),
        });
      });

      // 4. Navigate to the appeals page
      await page.goto(`${DASHBOARD_BASE}/appeals`);

      // 5. Find the appeal card and expand the review form.
      //    The "Review this appeal →" link is unique to pending appeals where
      //    activeOfficer !== appealingOfficer.
      const reviewLink = page.getByText(/review this appeal/i).first();
      await expect(reviewLink).toBeVisible({ timeout: 15_000 });
      await reviewLink.click();

      // 6. Click "Uphold Appeal" — the intercepted 409 fires, triggering the toast.
      const upholdBtn = page.getByRole("button", { name: /uphold appeal/i }).first();
      await expect(upholdBtn).toBeVisible({ timeout: 5_000 });
      await upholdBtn.click();

      // 7. Assert the destructive "Review failed" toast appears.
      //    Scope within the `.destructive` class that the toast variant applies
      //    to the Radix Toast root — this avoids matching the ARIA live region
      //    (<span role="status">) that Radix injects alongside the visual toast.
      const toastRoot = page.locator(".destructive", { hasText: /review failed/i });
      await expect(toastRoot).toBeVisible({ timeout: 10_000 });

      // 8. Assert the toast description contains the conflict message from the server.
      await expect(
        toastRoot.locator(".opacity-90", { hasText: /already|no longer/i })
      ).toBeVisible({ timeout: 5_000 });
    }
  );
});
