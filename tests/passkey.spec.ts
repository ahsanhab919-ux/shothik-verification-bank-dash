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

import { test, expect, type CDPSession, type Page } from "@playwright/test";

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
