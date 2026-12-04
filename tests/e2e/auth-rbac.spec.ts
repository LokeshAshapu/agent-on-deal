import { expect, test } from '@playwright/test';
import {
  QA_URLS,
  cleanupQaTagSync,
  deleteMailpitMessage,
  fetchMailpitOtpForEmail,
} from '../fixtures/aod-qa';

test.describe('Authentication, Email OTP, MSG91 Pause Guard & Cross-Portal RBAC', () => {
  const runId = `qa-e2e-auth-${Date.now()}`;
  const mailpitIds: string[] = [];

  test.afterAll(async ({ request }) => {
    for (const id of mailpitIds) {
      await deleteMailpitMessage(request, id);
    }
    cleanupQaTagSync(runId);
  });

  test('validates invalid login error and enforces Buyer Email OTP verification via Mailpit while MSG91 remains paused', async ({
    page,
    request,
  }) => {
    const outboundBlockedHosts: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('msg91.com') || u.includes('phone91.com') || u.includes('twilio.com')) {
        outboundBlockedHosts.push(u);
      }
    });

    const capRes = await request.get(`${QA_URLS.api}/integrations/public-capabilities`);
    const capJson = (await capRes.json()) as { data?: { sms?: { configured?: boolean } } };
    const smsConfigured = Boolean(capJson.data?.sms?.configured);

    await page.goto(`${QA_URLS.web}/auth/login`);
    // Empty submission shows field-level Zod validation errors
    await page.getByRole('main').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Valid email is required')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();

    // Invalid email format rejected by schema resolver
    await page.locator('#email').fill('invalid@domain');
    await page.locator('#password').fill('Password123!');
    await page.getByRole('main').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Valid email is required')).toBeVisible();

    // Invalid credentials show recoverable API error without redirecting
    await page.locator('#email').fill('buyer@agentondeal.local');
    await page.locator('#password').fill('WrongPassword999!');
    await page.getByRole('main').getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText(/Invalid/i).first()).toBeVisible();

    await page.getByRole('button', { name: 'Mobile OTP' }).click();
    if (smsConfigured) {
      const activeBtn = page.getByRole('button', { name: /Send Mobile OTP & Sign In \(MSG91\)/i });
      await expect(activeBtn).toBeVisible();
      await expect(activeBtn).toBeEnabled();
      await expect(page.getByText('READY', { exact: true })).toBeVisible();
    } else {
      const pausedBtn = page.getByRole('button', { name: /Mobile OTP Paused Until MSG91 API Key Added/i });
      await expect(pausedBtn).toBeVisible();
      await expect(pausedBtn).toBeDisabled();
    }
    expect(outboundBlockedHosts).toEqual([]);

    const qaEmail = `${runId}@example.local`;
    const uniquePhone = `+9198${String(Date.now()).slice(-8)}`;
    await page.goto(`${QA_URLS.web}/auth/register`);
    await page.locator('#reg-name').fill(`QA Auth Agent ${runId}`);
    await page.locator('#reg-email').fill(qaEmail);
    await page.locator('#reg-phone').fill(uniquePhone);
    await page.locator('#reg-pass').fill('Password123!');
    await page.getByRole('button', { name: 'Complete Unified Agent Registration' }).click();

    await expect(page).toHaveURL(/\/profile/, { timeout: 30_000 });
    await expect(page.getByText(`QA Auth Agent ${runId}`).first()).toBeVisible({ timeout: 20_000 });

    await page.goto(`${QA_URLS.web}/auth/verify-email`);
    await page.locator('#email-otp-addr-EMAIL_VERIFICATION').fill(qaEmail);
    await page.getByRole('button', { name: 'Send Email OTP' }).click();
    await expect(page.getByRole('status')).toContainText(/Mailpit|OTP|Nodemailer/i);

    const { code, msgId } = await fetchMailpitOtpForEmail(request, qaEmail);
    mailpitIds.push(msgId);

    await page.locator('#email-otp-code-EMAIL_VERIFICATION').fill(code);
    await page.getByRole('button', { name: 'Verify Email OTP' }).click();
    await expect(page.getByRole('status')).toContainText(/verified/i);
  });

  test('enforces role-based portal boundaries on Business (/workspace) and Super Admin (/admin)', async ({ page }) => {
    // Unauthenticated visitor on Business Portal redirects to auth gate, not inventory
    await page.goto(QA_URLS.business);
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 15_000 });

    // Unauthenticated visitor on Super Admin Portal redirects to auth gate
    await page.goto(QA_URLS.admin);
    await expect(page).toHaveURL(/\/auth\/login/, { timeout: 15_000 });

    // Valid Buyer password sign-in succeeds on Marketplace, and Buyer cannot access Super Admin dashboard
    await page.locator('#email').fill('buyer@agentondeal.local');
    await page.locator('#password').fill('Password123!');
    await page.getByRole('main').getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await page.goto(QA_URLS.admin);
    await expect(page.getByText('Platform Operations Dashboard')).toHaveCount(0);
  });
});
