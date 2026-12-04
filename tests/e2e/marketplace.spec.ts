import { expect, test } from '@playwright/test';
import { QA_URLS } from '../fixtures/aod-qa';

test.describe('AGENT ON DEAL Critical Journeys', () => {
  test('Public marketplace homepage, search filters, OSM map, calculators, favicons, and auth pages render cleanly', async ({
    page,
    request,
  }) => {
    for (const portalUrl of [QA_URLS.web, QA_URLS.business, QA_URLS.admin]) {
      const icoRes = await request.get(`${portalUrl}/favicon.ico`);
      expect(icoRes.status(), `Expected 200 /favicon.ico on ${portalUrl}`).toBe(200);
      expect(icoRes.headers()['content-type'] || '').toMatch(/image\/(x-icon|vnd\.microsoft\.icon)/i);

      const pngRes = await request.get(`${portalUrl}/icon.png`);
      expect(pngRes.status(), `Expected 200 /icon.png on ${portalUrl}`).toBe(200);
      expect(pngRes.headers()['content-type'] || '').toContain('image/png');
    }

    await page.goto('/');
    await expect(page.getByText('AGENT ON DEAL').first()).toBeVisible();
    const registerCta = page.getByRole('link', { name: /Register as an Agent/i }).first();
    await expect(registerCta).toBeVisible();

    const registerCtaColors = await registerCta.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, fg: s.color };
    });
    expect(registerCtaColors).toEqual({ bg: 'rgb(220, 38, 38)', fg: 'rgb(255, 255, 255)' });

    const signInNavColors = await page
      .locator('main')
      .getByRole('link', { name: 'Agent Login' })
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, fg: s.color };
      });
    expect(signInNavColors).toEqual({ bg: 'rgb(17, 17, 17)', fg: 'rgb(255, 255, 255)' });

    // Dark workspace preview band outlineDark CTA "Create Agent Account"
    const darkCtaColors = await page.getByRole('link', { name: 'Create Agent Account' }).last().evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, fg: s.color };
    });
    expect(darkCtaColors).toEqual({ bg: 'rgb(28, 28, 28)', fg: 'rgb(255, 255, 255)' });

    await page.goto('/tools');
    await expect(page.getByText('Investment Calculators & Property Comparison')).toBeVisible();
    await page.getByLabel('Loan Principal (INR)').fill('6000000');
    await expect(page.getByText('Monthly EMI')).toBeVisible();

    await page.goto('/search');
    await expect(page.getByText('Property Discovery')).toBeVisible();
    await page.getByRole('button', { name: 'Map' }).click();
    await expect(page.getByText(/PostGIS Spatial Map View/i)).toBeVisible();
    await expect(page.getByText('Map tiles: © OpenStreetMap contributors')).toBeVisible();
    await expect(
      page.getByText('No public coordinates matched the current selection (exact street coordinates hidden or unpinned).'),
    ).toBeVisible();

    await page.goto('/auth/verify-email');
    await expect(page.getByText('Verify Your Email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send Email OTP' })).toBeVisible();
    await page.getByRole('button', { name: 'Verification Token' }).click();
    await expect(page.getByRole('button', { name: 'Confirm Verification Token' })).toBeVisible();

    await page.goto('/auth/reset-password');
    await expect(page.getByText('Set New Password')).toBeVisible();
  });

  test('Registration, OTP guards, and login form validation behave cleanly', async ({ page, request }) => {
    const capRes = await request.get('http://localhost:4000/api/v1/integrations/public-capabilities');
    const capJson = (await capRes.json()) as { data?: { sms?: { configured?: boolean } } };
    const smsConfigured = Boolean(capJson.data?.sms?.configured);

    await page.goto('/auth/login');
    const signInBtn = page.getByRole('main').getByRole('button', { name: 'Sign In' });
    await expect(signInBtn).toBeVisible();
    const submitColors = await signInBtn.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, fg: s.color };
    });
    expect(submitColors).toEqual({ bg: 'rgb(220, 38, 38)', fg: 'rgb(255, 255, 255)' });

    const outlineColors = await page.getByRole('button', { name: 'Continue with Google' }).evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, fg: s.color, border: s.borderTopColor };
    });
    expect(outlineColors).toEqual({
      bg: 'rgb(255, 255, 255)',
      fg: 'rgb(16, 16, 16)',
      border: 'rgb(229, 229, 229)',
    });

    await signInBtn.click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await page.getByRole('button', { name: 'Email OTP' }).click();
    await expect(page.getByRole('button', { name: 'Send Email OTP' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verify OTP & Sign In' })).toBeVisible();

    await page.getByRole('button', { name: 'Mobile OTP' }).click();
    if (smsConfigured) {
      const activeMobileBtn = page.getByRole('button', { name: /Send Mobile OTP & Sign In \(MSG91\)/i });
      await expect(activeMobileBtn).toBeVisible();
      await expect(activeMobileBtn).toBeEnabled();
      await expect(page.getByText('READY', { exact: true })).toBeVisible();
    } else {
      const pausedMobileBtn = page.getByRole('button', { name: /Mobile OTP Paused Until MSG91 API Key Added/i });
      await expect(pausedMobileBtn).toBeVisible();
      await expect(pausedMobileBtn).toBeDisabled();
    }

    await page.goto('/auth/register');
    await page.getByLabel('Account Practice Type').selectOption('AGENCY_OWNER');
    await expect(page.getByLabel('Brokerage / Agency Name')).toBeVisible();
  });
});
