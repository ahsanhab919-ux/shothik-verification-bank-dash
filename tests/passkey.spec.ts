/**
 * Passkey regression tests — customer portal + bank dashboard
 *
 * These tests use Playwright's CDP WebAuthn virtual authenticator so they can run
 * in CI without real biometric hardware.  Any SimpleWebAuthn API break that
 * changes the server-side registration/authentication shape will surface here.
 *
 * Protocol is CTAP2 / internal transport with resident-key + UV required, which
 * matches the authenticatorSelection the server sends in registration options.
 *
 * The tests navigate to the REPLIT_DEV_DOMAIN (HTTPS) rather than localhost so
 * the WebAuthn RP ID (which defaults to REPLIT_DEV_DOMAIN on the server) matches
 * the page origin — a requirement of the WebAuthn spec.
 */

import { test, expect, type CDPSession, type Page, type Browser } from "@playwright/test";

const devDomain = process.env.REPLIT_DEV_DOMAIN;
const BASE = devDomain ? `https://${devDomain}` : "http://localhost:80";

const PORTAL_BASE = `${BASE}/portal`;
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
// secret field before every officer "Register passkey" click. No-op when the
// secret is unset so the suite still runs in environments without the gate.
const OFFICER_ENROLLMENT_SECRET = process.env.OFFICER_ENROLLMENT_SECRET ?? "";

async function fillEnrollmentSecret(page: Page): Promise<void> {
  if (!OFFICER_ENROLLMENT_SECRET) return;
  await page.getByPlaceholder(/enrollment secret/i).fill(OFFICER_ENROLLMENT_SECRET);
}

test.describe("Customer portal — passkey registration", () => {
  test("registers a passkey after submitting the loan application form", async ({
    page,
  }) => {
    await page.goto(`${PORTAL_BASE}/apply`);
    await enableVirtualAuthenticator(page);

    // Step 1 — NID number
    await page.getByPlaceholder(/e\.g\. 1234567890/i).fill("1234567890");
    await page.getByRole("button", { name: /next|continue/i }).first().click();

    // Step 2 — Personal info
    await page.getByPlaceholder(/as on your nid card/i).fill("Test Applicant");
    await page.getByPlaceholder(/village.*upazila.*district/i).fill("Dhaka, Bangladesh");
    await page.getByRole("button", { name: /next|continue/i }).first().click();

    // Step 3 — Home verification (GPS + photo are both optional — skip)
    await page.getByRole("button", { name: /next|continue/i }).first().click();

    // Step 4 — Loan amount — pick ৳50,000 preset
    await page.getByRole("button", { name: /50,000/i }).click();
    await page.getByRole("button", { name: /next|submit|continue/i }).first().click();

    // Step 5 — Success page with PasskeyPrompt
    await expect(page.getByText(/save a passkey/i)).toBeVisible({ timeout: 15_000 });

    // Click "Save passkey" — virtual authenticator handles biometric
    await page.getByRole("button", { name: /save passkey/i }).click();

    // Expect success state — text unique to PasskeyPrompt success component
    await expect(
      page.getByText(/passkey saved/i)
    ).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Customer portal — passkey authentication", () => {
  test("authenticates via passkey and lands on case status page", async ({
    page,
  }) => {
    // First register a passkey so there's a credential to authenticate with
    await page.goto(`${PORTAL_BASE}/apply`);
    await enableVirtualAuthenticator(page);

    await page.getByPlaceholder(/e\.g\. 1234567890/i).fill("9876543210");
    await page.getByRole("button", { name: /next|continue/i }).first().click();

    await page.getByPlaceholder(/as on your nid card/i).fill("Auth Test User");
    await page.getByPlaceholder(/village.*upazila.*district/i).fill("Chittagong, Bangladesh");
    await page.getByRole("button", { name: /next|continue/i }).first().click();

    await page.getByRole("button", { name: /next|continue/i }).first().click();

    await page.getByRole("button", { name: /50,000/i }).click();
    await page.getByRole("button", { name: /next|submit|continue/i }).first().click();

    await expect(page.getByText(/save a passkey/i)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /save passkey/i }).click();
    await expect(page.getByText(/passkey saved/i)).toBeVisible({ timeout: 15_000 });

    // Now navigate to status page and authenticate via passkey
    await page.goto(`${PORTAL_BASE}/status`);

    // Click the biometric button
    await page.getByRole("button", { name: /fingerprint|face|passkey|biometric|check with/i }).click();

    // Should land on the case status detail page (URL contains a case id)
    await expect(page).toHaveURL(/\/status\/\d+/, { timeout: 15_000 });
    // Case status page has an "Application" related heading
    await expect(page.getByText(/application status|loan application|application/i).first()).toBeVisible();
  });
});

test.describe("Customer portal — status page cold-start fallback", () => {
  test("renders biometric button and reference-number fallback without prior registration", async ({
    page,
  }) => {
    // Navigate directly to /portal/status without any prior registration.
    // This simulates a fresh user arriving at the status page from a bookmark or
    // a link — no startRegistration call has happened in this browser session.
    await page.goto(`${PORTAL_BASE}/status`);

    // Enable the virtual authenticator but intentionally do NOT seed any credentials.
    // The authenticator is present so startAuthentication() does not abort due to
    // missing WebAuthn support, but it has no matching credential to present.
    await enableVirtualAuthenticator(page);

    // The page must render the biometric button AND the reference-number input on
    // arrival — it must not be blank or stuck in a loading spinner.
    const biometricBtn = page.getByRole("button", { name: /fingerprint|face|passkey|biometric|check with/i });
    await expect(biometricBtn).toBeVisible({ timeout: 10_000 });
    await expect(page.getByPlaceholder(/reference number/i)).toBeVisible();

    // The "or enter reference number" separator must be visible so the fallback
    // path is always accessible regardless of passkey availability.
    await expect(page.getByText(/or enter reference number/i)).toBeVisible();

    // Click the biometric button. With no credential in the virtual authenticator
    // the browser raises NotAllowedError; BiometricCheckButton catches this and
    // resets to idle, then shows a soft hint so the user knows to use the
    // reference-number fallback. The page must NOT hang, crash, or navigate away.
    await biometricBtn.click();

    // Wait for the button to return to its idle label (not stuck on "Checking…").
    // This confirms the failure was handled and the component recovered cleanly.
    await expect(
      page.getByRole("button", { name: /check with fingerprint|check with face|check with passkey/i })
    ).toBeVisible({ timeout: 15_000 });

    // The soft hint must be visible so the user is not left stranded.
    await expect(
      page.getByText(/no saved passkey found/i)
    ).toBeVisible({ timeout: 5_000 });

    // The reference-number form must remain fully accessible so the user can
    // look up their application without a passkey — this is the primary fallback.
    await expect(page.getByPlaceholder(/reference number/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /track/i })).toBeVisible();
  });
});

test.describe("Bank dashboard — officer passkey registration", () => {
  test("registers an officer passkey successfully", async ({ page }) => {
    await page.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(page);

    // Expand the register section
    await page.getByRole("button", { name: /first time.*register|register a passkey/i }).click();

    // Select an officer from the dropdown
    await page.getByRole("combobox").selectOption("Tariq Hossain");

    // Click Register Passkey — virtual authenticator handles biometric
    await fillEnrollmentSecret(page);
    await page.getByRole("button", { name: /register passkey/i }).click();

    // Expect success message from regSuccess state
    await expect(
      page.getByText(/passkey registered for tariq hossain|you can now sign in/i)
    ).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Bank dashboard — officer passkey authentication", () => {
  test("signs in with a passkey after registering one", async ({ page }) => {
    // Register first so the credential exists in this browser session
    await page.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(page);

    await page.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
    await page.getByRole("combobox").selectOption("Nusrat Islam");
    await fillEnrollmentSecret(page);
    await page.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      page.getByText(/passkey registered for nusrat islam|you can now sign in/i)
    ).toBeVisible({ timeout: 15_000 });

    // Now sign in — virtual authenticator presents the resident credential automatically
    await page.getByRole("button", { name: /sign in with passkey/i }).click();

    // The "Command Center" heading is unique to the authenticated dashboard view
    await expect(
      page.getByRole("heading", { name: /command center/i })
    ).toBeVisible({ timeout: 20_000 });

    // Sign-in button should be gone from the DOM
    await expect(
      page.getByRole("button", { name: /sign in with passkey/i })
    ).not.toBeVisible();
  });
});

test.describe("Bank dashboard — passkey revoke and re-register", () => {
  /**
   * Full end-to-end revoke flow:
   *   1. Register "Shafiq Rahman" in context A (virtual authenticator VA1) → credential C1 created.
   *   2. Sign in with C1 in context A to obtain a session token.
   *   3. Register a *second* passkey for the same officer in context B (VA2) → credential C2 created.
   *      This is required because the server blocks deletion of the last passkey (409 guard).
   *   4. Use the session token to DELETE C1 via the API.
   *   5. Clear localStorage in context A, reload login page, and attempt sign-in.
   *      VA1 still holds C1 locally but C1 is gone from the DB → server returns 404.
   *   6. Assert the login page auto-opens the register panel with the "no passkey found" message.
   *   7. Re-register successfully in context A, confirming the recovery path works.
   */
  test("after revoking a credential the next sign-in shows the re-register prompt", async ({
    browser,
  }: {
    browser: Browser;
  }) => {
    const OFFICER = "Shafiq Rahman";
    const apiBase = `${BASE}/api`;

    // --- Step 1 & 2: Register in context A, then sign in to get a session token ---
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();
    await pageA.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(pageA);

    await pageA.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
    await pageA.getByRole("combobox").selectOption(OFFICER);
    await fillEnrollmentSecret(pageA);
    await pageA.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      pageA.getByText(new RegExp(`passkey registered for ${OFFICER}|you can now sign in`, "i"))
    ).toBeVisible({ timeout: 15_000 });

    await pageA.getByRole("button", { name: /sign in with passkey/i }).click();
    await expect(
      pageA.getByRole("heading", { name: /command center/i })
    ).toBeVisible({ timeout: 20_000 });

    const sessionToken = await pageA.evaluate(
      () => localStorage.getItem("shothik_session_token") ?? ""
    );
    expect(sessionToken).toBeTruthy();

    // Capture the id of C1 — the credential VA1 just registered. The shared dev
    // DB accumulates credentials across runs, so we must target THIS run's
    // credential explicitly rather than assuming list order. The newest row
    // (highest auto-increment id) at this point is C1, before C2 is created.
    const c1Id = await pageA.evaluate(
      async ({ apiBase, token, officer }: { apiBase: string; token: string; officer: string }) => {
        const res = await fetch(`${apiBase}/auth/passkey/credentials`, {
          headers: { "x-session-token": token },
        });
        const data = (await res.json()) as { credentials: { id: number; officerName: string | null }[] };
        const ids = data.credentials.filter((c) => c.officerName === officer).map((c) => c.id);
        return Math.max(...ids);
      },
      { apiBase, token: sessionToken, officer: OFFICER }
    );

    // --- Step 3: Register a second passkey in context B so the officer has ≥2 credentials ---
    // Without this, the server rejects the DELETE with 409 (last-passkey guard).
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await pageB.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(pageB);

    await pageB.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
    await pageB.getByRole("combobox").selectOption(OFFICER);
    await fillEnrollmentSecret(pageB);
    await pageB.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      pageB.getByText(new RegExp(`passkey registered for ${OFFICER}|you can now sign in`, "i"))
    ).toBeVisible({ timeout: 15_000 });
    await contextB.close();

    // --- Step 4: Fetch the credential list and DELETE the credential from context A ---
    interface ApiCredential {
      id: number;
      officerName: string | null;
      credentialId: string;
      createdAt: string;
    }

    const credsData = await pageA.evaluate(
      async ({ apiBase, token }: { apiBase: string; token: string }) => {
        const res = await fetch(`${apiBase}/auth/passkey/credentials`, {
          headers: { "x-session-token": token },
        });
        return res.json() as Promise<{ credentials: ApiCredential[] }>;
      },
      { apiBase, token: sessionToken }
    );

    const officerCreds = credsData.credentials.filter(
      (c: ApiCredential) => c.officerName === OFFICER
    );
    // Must have at least 2 after step 3
    expect(officerCreds.length).toBeGreaterThanOrEqual(2);
    // C1 (captured above) must still be present so we can revoke exactly it.
    expect(officerCreds.some((c) => c.id === c1Id)).toBe(true);

    // Delete C1 — the credential VA1 registered in step 1 — so VA1's resident
    // credential becomes invalid on the server and the next sign-in 404s.
    const deleteResult = await pageA.evaluate(
      async ({ apiBase, token, id }: { apiBase: string; token: string; id: number }) => {
        const res = await fetch(`${apiBase}/auth/passkey/credentials/${id}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json", "x-session-token": token },
        });
        return { status: res.status, body: await res.json() };
      },
      { apiBase, token: sessionToken, id: c1Id }
    );
    expect(deleteResult.status).toBe(200);
    expect(deleteResult.body.deleted).toBe(true);

    // --- Step 5: Sign out and attempt sign-in with the now-revoked credential ---
    // VA1 still holds the credential locally; the server will return 404 on verify-authentication.
    await pageA.evaluate(() => {
      localStorage.removeItem("shothik_session_token");
      localStorage.removeItem("shothik_officer_name");
    });
    await pageA.goto(`${DASHBOARD_BASE}/`);

    // Should be on the login page now (no valid session)
    await expect(
      pageA.getByRole("button", { name: /sign in with passkey/i })
    ).toBeVisible({ timeout: 10_000 });

    await pageA.getByRole("button", { name: /sign in with passkey/i }).click();

    // --- Step 6: Assert the register panel auto-opens with the "no passkey found" message ---
    // login.tsx catches "not found" / "404" in the error message and calls setShowRegister(true)
    await expect(
      pageA.getByText(/no passkey found for this device|please register/i)
    ).toBeVisible({ timeout: 15_000 });

    // The register section must be expanded so the user can recover without help
    await expect(
      pageA.getByRole("button", { name: /register passkey/i })
    ).toBeVisible({ timeout: 5_000 });

    // --- Step 7: Re-register successfully to confirm the recovery path works ---
    await pageA.getByRole("combobox").selectOption(OFFICER);
    await fillEnrollmentSecret(pageA);
    await pageA.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      pageA.getByText(new RegExp(`passkey registered for ${OFFICER}|you can now sign in`, "i"))
    ).toBeVisible({ timeout: 15_000 });

    await contextA.close();
  });
});

test.describe("Bank dashboard — active session killed after credential revoke", () => {
  /**
   * Confirms the server-side session invalidation that fires inside the DELETE
   * /auth/passkey/credentials/:id handler.
   *
   * Flow:
   *   1. Register "Md. Karim Ahmed" in context A and sign in → session S1 stored
   *      in localStorage (officer is now looking at Command Center).
   *   2. Register a *second* passkey for the same officer in context B so the
   *      officer has ≥2 credentials (required to avoid the 409 last-passkey guard).
   *   3. Using S1, DELETE one of the officer's credentials.
   *      The server deletes the credential AND purges every session row for that
   *      officer, so S1 is now gone from the DB.
   *   4. Reload context A WITHOUT touching localStorage — the token is still in
   *      localStorage but the server no longer recognises it.
   *   5. App.tsx calls GET /api/sessions/:token on mount; the server returns 404,
   *      App.tsx clears storage and flips to the unauthenticated state.
   *   6. Assert the "Sign in with Passkey" button is visible (login page) and
   *      "Command Center" heading is NOT visible.
   */
  test("page reload lands on login after own credential is revoked and session is purged", async ({
    browser,
  }: {
    browser: Browser;
  }) => {
    const OFFICER = "Md. Karim Ahmed";
    const apiBase = `${BASE}/api`;

    // --- Step 1: Register C1 and sign in to get active session S1 ---
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();
    await pageA.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(pageA);

    await pageA.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
    await pageA.getByRole("combobox").selectOption(OFFICER);
    await fillEnrollmentSecret(pageA);
    await pageA.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      pageA.getByText(new RegExp(`passkey registered for ${OFFICER}|you can now sign in`, "i"))
    ).toBeVisible({ timeout: 15_000 });

    await pageA.getByRole("button", { name: /sign in with passkey/i }).click();
    await expect(
      pageA.getByRole("heading", { name: /command center/i })
    ).toBeVisible({ timeout: 20_000 });

    const sessionToken = await pageA.evaluate(
      () => localStorage.getItem("shothik_session_token") ?? ""
    );
    expect(sessionToken).toBeTruthy();

    // Capture the id of C1 before C2 is created (highest id at this point = C1).
    const c1Id = await pageA.evaluate(
      async ({ apiBase, token, officer }: { apiBase: string; token: string; officer: string }) => {
        const res = await fetch(`${apiBase}/auth/passkey/credentials`, {
          headers: { "x-session-token": token },
        });
        const data = (await res.json()) as {
          credentials: { id: number; officerName: string | null }[];
        };
        const ids = data.credentials
          .filter((c) => c.officerName === officer)
          .map((c) => c.id);
        return Math.max(...ids);
      },
      { apiBase, token: sessionToken, officer: OFFICER }
    );

    // --- Step 2: Register C2 in context B so the officer has ≥2 credentials ---
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await pageB.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(pageB);
    await pageB.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
    await pageB.getByRole("combobox").selectOption(OFFICER);
    await fillEnrollmentSecret(pageB);
    await pageB.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      pageB.getByText(new RegExp(`passkey registered for ${OFFICER}|you can now sign in`, "i"))
    ).toBeVisible({ timeout: 15_000 });
    await contextB.close();

    // --- Step 3: DELETE C1 using session S1 ---
    // The server deletes C1 then purges every session row for this officer,
    // including S1 itself.
    const deleteResult = await pageA.evaluate(
      async ({ apiBase, token, id }: { apiBase: string; token: string; id: number }) => {
        const res = await fetch(`${apiBase}/auth/passkey/credentials/${id}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json", "x-session-token": token },
        });
        return { status: res.status, body: await res.json() };
      },
      { apiBase, token: sessionToken, id: c1Id }
    );
    expect(deleteResult.status).toBe(200);
    expect(deleteResult.body.deleted).toBe(true);

    // --- Step 4: Reload WITHOUT clearing localStorage ---
    // The session token is still in localStorage but it no longer exists in the DB.
    await pageA.reload();

    // --- Steps 5-6: App.tsx's session check returns 404 → login page shown ---
    await expect(
      pageA.getByRole("button", { name: /sign in with passkey/i })
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      pageA.getByRole("heading", { name: /command center/i })
    ).not.toBeVisible();

    await contextA.close();
  });
});

test.describe("Bank dashboard — last-passkey revoke guard via Settings UI", () => {
  /**
   * Confirms the 409 last-passkey guard fires through the real Settings UI:
   *   1. Register a passkey for an officer and sign in to obtain a session token.
   *      The credential we register lives in this test's virtual authenticator,
   *      so it is the one we sign in with — and the one we must KEEP.
   *   2. Prune the officer down to exactly that one credential. Revoking ANY
   *      credential invalidates every session for the officer (server-side), so
   *      each delete is followed by a fresh sign-in. We only ever delete OTHER
   *      credentials (left over from prior runs in the shared dev DB) and never
   *      our own newest one, so the guard never trips during pruning and the
   *      authenticator can always re-sign-in. This makes the test idempotent.
   *   3. Open Settings, scope to the officer's own card, open the Revoke dialog
   *      and confirm.
   *   4. Assert the "Cannot revoke the last passkey" error is shown and the
   *      credential is NOT removed (no optimistic delete on failure).
   */
  test("revoking the only remaining passkey shows the guard error and keeps the credential", async ({
    page,
  }) => {
    const OFFICER = "Fatima Begum";
    const apiBase = `${BASE}/api`;

    await page.goto(`${DASHBOARD_BASE}/`);
    await enableVirtualAuthenticator(page);

    // Sign in with the resident credential and return the new session token.
    // The "Sign in with Passkey" button is present both on the post-registration
    // screen and on a cold login load, so this works for the first sign-in and
    // every re-auth after a session-invalidating delete.
    async function signInAndGetToken(): Promise<string> {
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

    // --- Step 1: Register a passkey (resident in the virtual authenticator) ---
    await page.getByRole("button", { name: /first time.*register|register a passkey/i }).click();
    await page.getByRole("combobox").selectOption(OFFICER);
    await fillEnrollmentSecret(page);
    await page.getByRole("button", { name: /register passkey/i }).click();
    await expect(
      page.getByText(new RegExp(`passkey registered for ${OFFICER}|you can now sign in`, "i"))
    ).toBeVisible({ timeout: 15_000 });

    let sessionToken = await signInAndGetToken();

    // --- Step 2: Prune to exactly our newly registered credential ---
    interface ApiCredential {
      id: number;
      officerName: string | null;
      credentialId: string;
      createdAt: string;
    }

    async function fetchOfficerCredentialIds(token: string): Promise<number[]> {
      return page.evaluate(
        async ({ apiBase, token, officer }: { apiBase: string; token: string; officer: string }) => {
          const res = await fetch(`${apiBase}/auth/passkey/credentials`, {
            headers: { "x-session-token": token },
          });
          const data = (await res.json()) as { credentials: ApiCredential[] };
          return data.credentials
            .filter((c) => c.officerName === officer)
            .map((c) => c.id);
        },
        { apiBase, token, officer: OFFICER }
      );
    }

    const ids = await fetchOfficerCredentialIds(sessionToken);
    expect(ids.length).toBeGreaterThanOrEqual(1);
    // Our just-registered credential has the highest auto-increment id; keep it.
    const ourId = Math.max(...ids);
    const staleIds = ids.filter((id) => id !== ourId);

    for (const staleId of staleIds) {
      // Deleting a credential is allowed while >1 remain (we keep ourId), but it
      // invalidates the officer's session — so re-authenticate afterwards.
      const status = await page.evaluate(
        async ({ apiBase, token, id }: { apiBase: string; token: string; id: number }) => {
          const res = await fetch(`${apiBase}/auth/passkey/credentials/${id}`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json", "x-session-token": token },
          });
          return res.status;
        },
        { apiBase, token: sessionToken, id: staleId }
      );
      expect(status).toBe(200);

      // Session is now dead. Clear it, reload to the login page, sign in again.
      await page.evaluate(() => localStorage.clear());
      await page.goto(`${DASHBOARD_BASE}/`);
      sessionToken = await signInAndGetToken();
    }

    // Confirm exactly one credential remains for the officer.
    const remaining = await fetchOfficerCredentialIds(sessionToken);
    expect(remaining).toEqual([ourId]);

    // --- Step 3: Open Settings, scoped to the officer's own card ---
    await page.goto(`${DASHBOARD_BASE}/settings`);

    // The current officer's group is the card containing their name; scope all
    // interactions to it so other officers' credentials can't be targeted.
    const officerCard = page.locator("div.rounded-xl", {
      has: page.getByText(OFFICER, { exact: true }),
    });
    await expect(officerCard).toBeVisible({ timeout: 15_000 });
    // The card's badge confirms the single-credential precondition.
    await expect(officerCard.getByText(/^1 key$/)).toBeVisible({ timeout: 10_000 });

    await officerCard.getByRole("button", { name: /revoke/i }).click();

    // The dialog warns this is the only passkey — confirm anyway.
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText(/only passkey/i)).toBeVisible({ timeout: 5_000 });
    await dialog.getByRole("button", { name: /^revoke$/i }).click();

    // --- Step 4: Assert the guard error shows and the credential survives ---
    await expect(
      page.getByText(/cannot revoke the last passkey/i)
    ).toBeVisible({ timeout: 10_000 });

    // The credential must still be listed in the officer's card.
    await expect(officerCard.getByRole("button", { name: /revoke/i })).toBeVisible();
  });
});
