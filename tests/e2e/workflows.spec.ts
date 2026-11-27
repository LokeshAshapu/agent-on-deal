import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  QA_URLS,
  cleanupQaTagSync,
  loginAdminPortal,
  loginBusinessPortal,
} from '../fixtures/aod-qa';

const SCREENSHOT_DIR = path.resolve(__dirname, '../../qa-artifacts/screenshots');

test.describe('Enterprise End-to-End Business, Marketplace & Admin Workflows', () => {
  const runId = `qa-e2e-wf-${Date.now()}`;

  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test.afterAll(() => {
    cleanupQaTagSync(runId);
  });

  test('executes listing creation -> admin moderation -> public search -> Phase 1 quarantine -> CRM management', async ({
    browser,
    request,
  }) => {
    test.setTimeout(150_000);
    const bizContext = await browser.newContext();
    const admContext = await browser.newContext();
    const pubContext = await browser.newContext();

    const bizPage = await bizContext.newPage();
    const admPage = await admContext.newPage();
    const pubPage = await pubContext.newPage();

    try {
      // 1. Business Portal: Independent Agent creates & submits an isolated listing
      await loginBusinessPortal(bizPage, 'agent@agentondeal.local');
      await bizPage.getByRole('link', { name: 'Inventory & Listings' }).click();
      await bizPage.getByText('Property Inventory').waitFor({ state: 'visible' });

      await bizPage.getByRole('button', { name: /New Listing/i }).click();
      const form = bizPage.locator('form').filter({ hasText: 'Create & Submit' });
      const listingTitle = `QA E2E Listing ${runId}`;
      await form.locator('input[minlength="8"]').fill(listingTitle);
      await form.locator('div').filter({ hasText: /^Address$/ }).locator('input').fill(`100 Ft Rd Block ${runId}`);
      await form.locator('div').filter({ hasText: /^Postal Code$/ }).locator('input').fill('560038');
      await form.locator('input[type="number"]').first().fill('19500000');
      await form.locator('textarea').fill(`Isolated Playwright QA E2E listing ${runId} verified end to end.`);

      await form.getByRole('button', { name: 'Create & Submit' }).click();
      await expect(bizPage.getByText('Property created and submitted for moderation review.')).toBeVisible();
      await expect(bizPage.getByText(listingTitle)).toBeVisible();
      await bizPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-business-listing.png') });

      // 2. Super Admin Portal: Admin moderates & publishes the QA listing
      await loginAdminPortal(admPage, 'admin@agentondeal.local');
      await admPage.getByRole('link', { name: 'Listing Moderation' }).click();
      await admPage.getByText(listingTitle).waitFor({ state: 'visible', timeout: 20_000 });
      const moderationRow = admPage.locator('tr').filter({ hasText: listingTitle });
      await moderationRow.getByRole('button', { name: 'Approve & Publish' }).click();
      await expect(admPage.getByText('Listing transitioned to PUBLISHED.')).toBeVisible();
      await admPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-admin-moderation.png') });

      // 3. Public Marketplace: Search discovers the newly moderated listing + property detail site visit enquiry
      await pubPage.goto(`${QA_URLS.web}/search`);
      await pubPage.locator('#f-q').fill(runId);
      await pubPage.locator('#f-purpose').selectOption('BUY');
      const cardLink = pubPage.getByRole('link', { name: new RegExp(listingTitle) }).first();
      await expect(cardLink).toBeVisible({ timeout: 20_000 });
      await pubPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-marketplace-search.png') });

      await cardLink.click();
      await expect(pubPage.getByRole('heading', { name: listingTitle })).toBeVisible({ timeout: 20_000 });
      // Phase 1 quarantines public consumer self-service enquiry form while preserving backend B2C CRM routes
      await expect(pubPage.getByText('Phase 1: Agent-to-Agent Collaboration Only')).toBeVisible();
      await expect(pubPage.getByRole('button', { name: 'Send Enquiry' })).toHaveCount(0);

      const searchList = await request.get(`${QA_URLS.api}/search/properties?q=${encodeURIComponent(runId)}&limit=1`);
      expect(searchList.ok()).toBe(true);
      const listingId = ((await searchList.json()) as { data: Array<{ id: string }> }).data[0]?.id;
      expect(listingId).toBeTruthy();

      const enqRes = await request.post(`${QA_URLS.api}/enquiries`, {
        data: {
          propertyListingId: listingId,
          enquiryType: 'SITE_VISIT',
          contactName: `QA Buyer ${runId}`,
          contactEmail: `${runId}-visitor@example.local`,
          contactPhone: '+919844556677',
          message: `Scheduling QA E2E visit for ${runId}.`,
          preferredVisitAt: '2026-12-10T11:30:00.000Z',
          consentAccepted: true,
        },
      });
      expect(enqRes.ok(), await enqRes.text()).toBe(true);

      // 4. Business CRM: Agent inspects lead, updates status & saves private note
      await bizPage.getByRole('link', { name: 'CRM & Lead Pipeline' }).click();
      await bizPage.getByText('CRM Lead Inbox, Site Visits & Messages').waitFor({ state: 'visible', timeout: 25_000 });
      const leadCard = bizPage.getByRole('button', { name: new RegExp(`QA Buyer ${runId}`) });
      await expect(leadCard).toBeVisible({ timeout: 20_000 });
      await leadCard.click();

      await bizPage.getByLabel('Update lead status').selectOption('QUALIFIED');
      await expect(leadCard).toContainText('QUALIFIED', { timeout: 15_000 });

      await bizPage.getByPlaceholder('Add internal call summary...').fill(`CRM verification note ${runId}`);
      await bizPage.getByRole('button', { name: 'Save Note' }).click();
      await expect(bizPage.getByText(`CRM verification note ${runId}`)).toBeVisible({ timeout: 15_000 });
    } finally {
      await Promise.all([bizContext.close(), admContext.close(), pubContext.close()]);
    }
  });

  test('completes atomic project unit reservation flow cleanly on isolated QA project and cleans up', async ({
    page,
    request,
  }) => {
    const devLogin = await request.post(`${QA_URLS.api}/auth/login`, {
      data: { email: 'developer@agentondeal.local', password: 'Password123!' },
    });
    expect(devLogin.ok()).toBe(true);
    const devJson = (await devLogin.json()) as {
      data: { accessToken: string; user: { organisations: Array<{ organisationId: string }> } };
    };
    const devToken = devJson.data.accessToken;
    const orgId = devJson.data.user.organisations[0]!.organisationId;

    const adminLogin = await request.post(`${QA_URLS.api}/auth/login`, {
      data: { email: 'admin@agentondeal.local', password: 'Password123!' },
    });
    expect(adminLogin.ok()).toBe(true);
    const adminToken = ((await adminLogin.json()) as { data: { accessToken: string } }).data.accessToken;

    const hierRes = await request.get(`${QA_URLS.api}/locations/hierarchy`);
    const hierJson = (await hierRes.json()) as {
      data: { countries: Array<{ states: Array<{ cities: Array<{ id: string; localities: Array<{ id: string }> }> }> }> };
    };
    const city = hierJson.data.countries[0]!.states[0]!.cities[0]!;
    const locality = city.localities[0]!;

    const projRes = await request.post(`${QA_URLS.api}/projects`, {
      headers: { Authorization: `Bearer ${devToken}`, 'x-organisation-id': orgId },
      data: {
        name: `QA E2E Project ${runId}`,
        category: 'RESIDENTIAL',
        cityId: city.id,
        localityId: locality.id,
        addressLine: `QA Tower Corridor ${runId}`,
        description: 'Isolated developer project for Playwright E2E atomic unit reservation verification.',
      },
    });
    expect(projRes.ok()).toBe(true);
    const project = ((await projRes.json()) as { data: { id: string; slug: string; name: string } }).data;

    await request.patch(`${QA_URLS.api}/admin/moderation/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { action: 'PUBLISHED', reason: `QA E2E project publish ${runId}`, isFeatured: false },
    });

    const phaseRes = await request.post(`${QA_URLS.api}/projects/${project.id}/phases`, {
      headers: { Authorization: `Bearer ${devToken}`, 'x-organisation-id': orgId },
      data: { name: 'Phase QA', phaseCode: `PQ-${runId.slice(-4)}` },
    });
    const phaseId = ((await phaseRes.json()) as { data: { id: string } }).data.id;

    const bldRes = await request.post(`${QA_URLS.api}/projects/phases/${phaseId}/buildings`, {
      headers: { Authorization: `Bearer ${devToken}`, 'x-organisation-id': orgId },
      data: { name: 'Tower QA', code: 'TQA', totalFloors: 4 },
    });
    const bldId = ((await bldRes.json()) as { data: { id: string } }).data.id;

    const unitRes = await request.post(`${QA_URLS.api}/projects/${project.id}/buildings/${bldId}/units`, {
      headers: { Authorization: `Bearer ${devToken}`, 'x-organisation-id': orgId },
      data: {
        floorNumber: 4,
        label: '4th Floor',
        unitType: {
          name: '3 BHK QA',
          bhkConfig: '3 BHK',
          bedrooms: 3,
          bathrooms: 3,
          carpetAreaSqFt: 1450,
          builtUpAreaSqFt: 1950,
          basePrice: 16500000,
        },
        unitNumbers: ['401'],
      },
    });
    expect(unitRes.ok()).toBe(true);
    const unitRef = ((await unitRes.json()) as { data: { units: Array<{ unitReference: string }> } }).data.units[0]!.unitReference;

    await page.goto(`${QA_URLS.web}/projects/${project.slug}`);
    await expect(page.getByText(project.name)).toBeVisible();
    const unitCard = page.locator('div.rounded-lg.border').filter({ hasText: unitRef }).filter({ hasText: 'Reserve Unit' });
    await unitCard.getByRole('button', { name: 'Reserve Unit' }).click();

    await page.locator('#res-name').fill(`QA Reservation ${runId}`);
    await page.locator('#res-email').fill(`${runId}-reserve@example.local`);
    await page.locator('#res-phone').fill('+919855667788');
    await page.locator('#res-token').fill('100000');
    await page.getByRole('button', { name: 'Confirm Atomic Reservation' }).click();

    await expect(page.getByText(`Unit ${unitRef} reserved atomically! Availability updated.`)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-project-reservation.png') });
  });

  test('verifies organisation branch management and isolated Free plan / Razorpay Test guard billing UI', async ({
    browser,
    request,
  }) => {
    // 1. Agency organisation & branch management
    const agencyCtx = await browser.newContext();
    const agencyPage = await agencyCtx.newPage();
    try {
      await loginBusinessPortal(agencyPage, 'agency@agentondeal.local');
      await agencyPage.getByRole('link', { name: 'Agency & Teams' }).click();
      await expect(agencyPage.getByRole('heading', { name: 'Apex Prime Realty' })).toBeVisible();

      const branchTitle = `QA Branch ${runId}`;
      const branchCode = `QB${runId.slice(-4)}`;
      await agencyPage.getByPlaceholder('Branch name').fill(branchTitle);
      await agencyPage.getByPlaceholder('Code').fill(branchCode);
      await agencyPage.getByRole('button', { name: 'Add Branch' }).click();
      await expect(agencyPage.getByText(branchTitle)).toBeVisible({ timeout: 15_000 });
    } finally {
      await agencyCtx.close();
    }

    // 2. Billing UI & GSTIN / Free tier activation using disposable business owner account
    const billEmail = `${runId}-billing@example.local`;
    const uniquePhone = `+9197${String(Date.now()).slice(-8)}`;
    const regRes = await request.post(`${QA_URLS.api}/auth/register`, {
      data: {
        fullName: `QA Billing Agent ${runId}`,
        email: billEmail,
        phone: uniquePhone,
        password: 'Password123!',
        initialRoles: ['INDEPENDENT_AGENT'],
      },
    });
    expect(regRes.ok()).toBe(true);

    const billCtx = await browser.newContext();
    const billPage = await billCtx.newPage();
    try {
      await loginBusinessPortal(billPage, billEmail);
      await billPage.getByRole('link', { name: 'Plans & Billing' }).click();
      await expect(billPage.getByText('Subscriptions, Credits & Billing')).toBeVisible();
      await expect(billPage.getByText(/RAZORPAY/i).first()).toBeVisible();

      await billPage.getByRole('button', { name: 'ANNUAL' }).click();
      await expect(billPage.getByText(/\/yr/).first()).toBeVisible();
      await billPage.locator('#bill-gstin').fill('29ABCDE1234F1Z5');

      await billPage.getByRole('button', { name: 'Activate Free Starter' }).click();
      await expect(billPage.getByText(/Subscription activated immediately/i)).toBeVisible({ timeout: 15_000 });
      await billPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'e2e-business-billing.png') });
    } finally {
      await billCtx.close();
    }
  });
});
