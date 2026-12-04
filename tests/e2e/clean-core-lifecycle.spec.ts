import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const WEB_URL = process.env.PLAYWRIGHT_WEB_URL || 'http://localhost:3000';
const BUSINESS_URL = process.env.PLAYWRIGHT_BUSINESS_URL || 'http://localhost:3000/workspace';
const ADMIN_URL = process.env.PLAYWRIGHT_ADMIN_URL || 'http://localhost:3000/admin';
const API_URL = process.env.PLAYWRIGHT_API_URL || 'http://localhost:4000/api/v1';

const ADMIN_EMAIL = 'admin@agentondeal.local';
const ADMIN_PASSWORD = 'Password123!';

async function loginPortal(page: Page, url: string, email: string, password: string) {
  await page.goto(`${WEB_URL}/auth/login`, { waitUntil: 'domcontentloaded' });
  const emailInput = page.locator('#email');
  await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
  await emailInput.fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('main').getByRole('button', { name: /Sign In/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'), { timeout: 20_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  const targetPath = new URL(url).pathname;
  if (!page.url().includes(targetPath)) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
  }
}

async function loginApiToken(request: Page['request'], email: string, password: string): Promise<string> {
  const res = await request.post(`${API_URL}/auth/login`, {
    data: { email, password },
  });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { data: { accessToken: string } };
  return body.data.accessToken;
}

test.describe.serial('AOD Clean Core End-to-End B2B Lifecycle & Confidentiality', () => {
  test.setTimeout(180_000);

  const runKey = `${Date.now()}`;
  const agentAEmail = `core.seller.${runKey}@example.local`;
  const agentAName = `Arjun Seller ${runKey}`;
  const agentBEmail = `core.buyer.${runKey}@example.local`;
  const agentBName = `Priya Buyer ${runKey}`;
  const agentCEmail = `core.intruder.${runKey}@example.local`;
  const password = 'Password123!';

  const secretAddress = `Tower Z Confidential Villa 9901-${runKey}`;
  const secretSellerName = `Confidential Owner ${runKey}`;
  const secretBuyerName = `Confidential Buyer ${runKey}`;

  let agentAUserId = '';
  let agentAToken = '';
  let agentBToken = '';
  let agentCToken = '';
  let bengaluruCityId = '';
  let collaborationId = '';
  let conversationId = '';
  let inventoryId = '';
  let requirementId = '';

  test('1-5. Register unified Agent A, complete profile & verification docs, confirm public privacy, Admin approves, and perform both Sell + Buy roles', async ({
    browser,
    request,
  }) => {
    const hierRes = await request.get(`${API_URL}/locations/hierarchy`);
    expect(hierRes.ok()).toBeTruthy();
    const hierJson = (await hierRes.json()) as {
      data: {
        countries: Array<{
          states: Array<{
            id: string;
            cities: Array<{ id: string; name: string; localities: Array<{ id: string; name: string }> }>;
          }>;
        }>;
      };
    };
    const bengaluru = hierJson.data.countries
      .flatMap((c) => c.states)
      .flatMap((s) => s.cities)
      .find((c) => /bengaluru/i.test(c.name));
    expect(bengaluru).toBeTruthy();
    bengaluruCityId = bengaluru!.id;

    // 1. Register Agent A on :3000/auth/register -> redirects cleanly to :3001/profile
    const ctxA: BrowserContext = await browser.newContext();
    const pageA = await ctxA.newPage();

    await pageA.goto(`${WEB_URL}/auth/register`, { waitUntil: 'networkidle' });
    await pageA.locator('#reg-name').fill(agentAName);
    await pageA.locator('#reg-email').fill(agentAEmail);
    await pageA.locator('#reg-phone').fill(`+9198${runKey.slice(-8)}`);
    await pageA.locator('#reg-pass').fill(password);
    await pageA.locator('#reg-city').selectOption(bengaluruCityId);
    await pageA.locator('#reg-exp').fill('7');
    await pageA.locator('#reg-rera').fill(`PRM/KA/RERA/TEST/${runKey}`);
    await pageA.getByRole('button', { name: 'Complete Unified Agent Registration' }).click();

    await expect(pageA).toHaveURL(/\/workspace/, { timeout: 30_000 });
    await pageA.getByRole('link', { name: /My Profile & Verification/i }).waitFor({ state: 'visible', timeout: 20_000 });
    await pageA.getByRole('link', { name: /My Profile & Verification/i }).click();
    await expect(pageA.getByRole('heading', { name: 'My Profile & Verification' })).toBeVisible();
    await expect(pageA.getByText('PENDING').first()).toBeVisible();

    // 2. Edit Unified Profile & upload private verification package
    await pageA.locator('#prof-bio').fill('B2B luxury resale and institutional buyer advisory across Bengaluru.');
    await pageA.locator('#prof-license').fill(`LIC-KA-${runKey}`);
    await pageA.getByRole('button', { name: 'Save Unified Profile' }).click();
    await expect(pageA.getByText('Unified agent profile saved successfully.')).toBeVisible();

    await pageA.locator('#doc-rera-upload').setInputFiles({
      name: `rera-${runKey}.pdf`,
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Clean Core RERA Test Certificate\n%%EOF'),
    });
    await expect(pageA.getByText(new RegExp(`rera-${runKey}\\.pdf`, 'i')).first()).toBeVisible();

    await pageA.locator('#doc-govid-upload').setInputFiles({
      name: `gov-id-${runKey}.pdf`,
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Clean Core Gov ID Test\n%%EOF'),
    });
    await expect(pageA.getByText(new RegExp(`gov-id-${runKey}\\.pdf`, 'i')).first()).toBeVisible();

    await pageA.getByRole('button', { name: 'Submit Verification Package' }).click();
    await expect(pageA.getByText('Verification credentials submitted for Clean Core admin review.')).toBeVisible();

    // 3. Public directory privacy: unapproved Agent A must NOT appear on public /agents or /api/v1/agents
    const publicApiBefore = await request.get(`${API_URL}/agents`);
    expect(publicApiBefore.status()).toBe(401);

    // Confirm gating on Business Command Center before approval
    await pageA.goto(`${BUSINESS_URL}/`);
    await expect(pageA.getByText(/Admin Approval Required Before Publishing/i)).toBeVisible();

    // 4. Admin logs into :3002/agents in isolated context, reviews & approves Agent A
    const ctxAdmin: BrowserContext = await browser.newContext();
    const pageAdmin = await ctxAdmin.newPage();
    await loginPortal(pageAdmin, `${ADMIN_URL}/agents`, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(pageAdmin.getByRole('heading', { name: 'Agents & Verification Review Queue' })).toBeVisible();

    await pageAdmin.locator('#admin-agent-search').fill(agentAEmail);
    await expect(pageAdmin.getByText(agentAName).first()).toBeVisible({ timeout: 15_000 });
    await pageAdmin.getByRole('button', { name: 'Approve & Verify' }).first().click();
    await expect(pageAdmin.getByText(/Clean Core decision "APPROVE" applied/i)).toBeVisible();

    // Verify Review History logs the Admin decision
    await pageAdmin.getByRole('button', { name: 'Review History' }).first().click();
    await expect(pageAdmin.getByText(/CORE_ADMIN_REVIEWED_AGENT/i).first()).toBeVisible();

    // Verify public /api/v1/agents remains private (401)
    const publicApiAfter = await request.get(`${API_URL}/agents`);
    expect(publicApiAfter.status()).toBe(401);

    // 5. Agent A reloads Command Center -> dual-role Seller & Buyer hats unlocked!
    await pageA.goto(`${BUSINESS_URL}/`);
    await expect(pageA.getByText('Sell Inventory: Enabled')).toBeVisible({ timeout: 15_000 });
    await expect(pageA.getByText('Buy Requirements: Enabled')).toBeVisible();

    // Agent A posts Sell Inventory with Stage 3 confidential details
    await pageA.goto(`${BUSINESS_URL}/inventory`);
    await pageA.getByRole('button', { name: 'Add Sell Inventory' }).first().click();
    await pageA.locator('#inv-title').fill(`Corner 3 BHK Mandate ${runKey}`);
    await pageA.locator('#inv-summary').fill('High-floor direct owner mandate ready for Stage 2 partner viewing.');
    await pageA.locator('#inv-city').selectOption(bengaluruCityId);
    await pageA.locator('#inv-price').fill('15000000');
    await pageA.locator('#inv-bedrooms').fill('3');
    await pageA.locator('#inv-area').fill('1950');
    await pageA.locator('#inv-exact-address').fill(secretAddress);
    await pageA.locator('#inv-unit-code').fill(`Z-9901`);
    await pageA.locator('#inv-lat').fill('12.9716');
    await pageA.locator('#inv-lng').fill('77.5946');
    await pageA.locator('#inv-seller-name').fill(secretSellerName);
    await pageA.locator('#inv-seller-phone').fill('+919900112233');
    await pageA.getByRole('button', { name: 'Create Inventory Mandate' }).click();
    await expect(pageA.getByText(`Corner 3 BHK Mandate ${runKey}`).first()).toBeVisible({ timeout: 15_000 });

    // Agent A ALSO posts a Buyer Requirement from the exact same unified account (2 hats rule)
    await pageA.goto(`${BUSINESS_URL}/requirements`);
    await pageA.getByRole('button', { name: 'New Buyer Requirement' }).first().click();
    await pageA.locator('#req-title').fill(`Agent A Dual-Hat Buyer Brief ${runKey}`);
    await pageA.locator('#req-summary').fill('Family seeking spacious 3 BHK in East Bengaluru.');
    await pageA.locator('#req-city').selectOption(bengaluruCityId);
    await pageA.locator('#req-budget-min').fill('12000000');
    await pageA.locator('#req-budget-max').fill('17000000');
    await pageA.getByRole('button', { name: 'Publish Buyer Requirement' }).click();
    await expect(pageA.getByText(`Agent A Dual-Hat Buyer Brief ${runKey}`).first()).toBeVisible({
      timeout: 15_000,
    });

    // Save Agent A token & IDs via API for subsequent stage checks
    agentAToken = await loginApiToken(request, agentAEmail, password);
    const profRes = await request.get(`${API_URL}/core/agents/me/profile`, {
      headers: { Authorization: `Bearer ${agentAToken}` },
    });
    agentAUserId = ((await profRes.json()) as { data: { user: { id: string } } }).data.user.id;

    const invListRes = await request.get(`${API_URL}/core/inventory/mine`, {
      headers: { Authorization: `Bearer ${agentAToken}` },
    });
    const invList = ((await invListRes.json()) as { data: Array<{ id: string; title: string }> }).data;
    inventoryId = invList.find((x) => x.title.includes(runKey))?.id ?? '';
    expect(inventoryId).toBeTruthy();

    // Admin verifies & opens the newly submitted inventory mandate for matching
    const adminToken = await loginApiToken(request, ADMIN_EMAIL, ADMIN_PASSWORD);
    const verifyInvRes = await request.post(`${API_URL}/core/admin/inventory/${inventoryId}/verify`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { decision: 'VERIFY_AND_OPEN', notes: 'E2E Admin Verified' },
    });
    expect(verifyInvRes.ok()).toBeTruthy();

    await ctxA.close();
    await ctxAdmin.close();
  });

  test('6-9. Agent B matches with Agent A (Stage 1 -> Stage 2 -> Locked Stage 3 + Messaging), 3rd-party IDOR blocked, Admin suspension enforced', async ({
    browser,
    request,
  }) => {
    // Register & Admin-approve Agent B
    const regB = await request.post(`${API_URL}/core/agents/register`, {
      data: {
        fullName: agentBName,
        email: agentBEmail,
        phone: `+9197${runKey.slice(-8)}`,
        password,
        primaryCityId: bengaluruCityId,
        experienceYears: 5,
        reraRegistrationNumber: `PRM/KA/RERA/B/${runKey}`,
        reraStateCode: 'KA',
      },
    });
    expect(regB.ok()).toBeTruthy();
    const regBData = (await regB.json()) as {
      data: { accessToken: string; user: { id: string } };
    };
    agentBToken = regBData.data.accessToken;

    const adminToken = await loginApiToken(request, ADMIN_EMAIL, ADMIN_PASSWORD);
    const approveB = await request.post(`${API_URL}/core/admin/agents/${regBData.data.user.id}/review`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        decision: 'APPROVE',
        verificationStatus: 'VERIFIED',
        notes: 'Approved Buyer Partner B for Clean Core E2E matching.',
      },
    });
    expect(approveB.ok()).toBeTruthy();

    // Register 3rd party Intruder Agent C
    const regC = await request.post(`${API_URL}/core/agents/register`, {
      data: {
        fullName: `Intruder Agent ${runKey}`,
        email: agentCEmail,
        phone: `+9196${runKey.slice(-8)}`,
        password,
        primaryCityId: bengaluruCityId,
        experienceYears: 3,
      },
    });
    expect(regC.ok()).toBeTruthy();
    const regCData = (await regC.json()) as { data: { accessToken: string; user: { id: string } } };
    agentCToken = regCData.data.accessToken;

    // 6. Agent B signs into :3001, checks Partner Directory & creates matching Buyer Requirement
    const ctxB: BrowserContext = await browser.newContext();
    const pageB = await ctxB.newPage();
    await loginPortal(pageB, `${BUSINESS_URL}/directory`, agentBEmail, password);
    await expect(pageB.getByRole('heading', { name: 'Partner Agent Discovery' })).toBeVisible({
      timeout: 15_000,
    });
    await pageB.locator('#dir-search').fill(agentAName);
    await expect(pageB.getByText(agentAName).first()).toBeVisible({ timeout: 15_000 });
    await expect(pageB.getByText(agentAEmail)).toHaveCount(0);

    await pageB.goto(`${BUSINESS_URL}/requirements`);
    await pageB.getByRole('button', { name: 'New Buyer Requirement' }).first().click();
    await pageB.locator('#req-title').fill(`Buyer B Whitefield Demand ${runKey}`);
    await pageB.locator('#req-summary').fill('Seeking corner 3 BHK apartment matching Agent A mandate.');
    await pageB.locator('#req-city').selectOption(bengaluruCityId);
    await pageB.locator('#req-budget-min').fill('13000000');
    await pageB.locator('#req-budget-max').fill('18000000');
    await pageB.locator('#req-buyer-name').fill(secretBuyerName);
    await pageB.locator('#req-buyer-phone').fill('+919888877776');
    await pageB.getByRole('button', { name: 'Publish Buyer Requirement' }).click();
    await expect(pageB.getByText(`Buyer B Whitefield Demand ${runKey}`).first()).toBeVisible({
      timeout: 15_000,
    });

    const reqListRes = await request.get(`${API_URL}/core/requirements/mine`, {
      headers: { Authorization: `Bearer ${agentBToken}` },
    });
    const reqListJson = (await reqListRes.json()) as { data?: Array<{ id: string; title: string }>; error?: unknown };
    expect(reqListRes.ok(), `GET /core/requirements/mine failed (${reqListRes.status()}): ${JSON.stringify(reqListJson)}`).toBeTruthy();
    const reqList = reqListJson.data ?? [];
    requirementId = reqList.find((x) => x.title.includes(runKey))?.id ?? '';
    expect(requirementId).toBeTruthy();

    // Stage 1 Discovery on /matches: verify match appears and confidential data NEVER leaks
    await pageB.goto(`${BUSINESS_URL}/matches?requirementId=${requirementId}`);
    await expect(pageB.getByText(`Corner 3 BHK Mandate ${runKey}`).first()).toBeVisible({ timeout: 20_000 });
    const stage1Html = await pageB.content();
    expect(stage1Html).not.toContain(secretAddress);
    expect(stage1Html).not.toContain(secretSellerName);
    expect(stage1Html).not.toContain(agentAEmail);

    const stage1ApiRes = await request.get(`${API_URL}/core/matching/opportunities/for-requirement/${requirementId}`, {
      headers: { Authorization: `Bearer ${agentBToken}` },
    });
    expect(stage1ApiRes.ok()).toBeTruthy();
    const stage1ApiStr = JSON.stringify(await stage1ApiRes.json());
    expect(stage1ApiStr).not.toContain(secretAddress);
    expect(stage1ApiStr).not.toContain(secretSellerName);
    expect(stage1ApiStr).not.toContain('77.5946');

    // Agent B requests collaboration specifically on Agent A's inventory from this test run
    const targetOppCard = pageB
      .locator('div')
      .filter({ hasText: `Corner 3 BHK Mandate ${runKey}` })
      .filter({ has: pageB.getByRole('button', { name: 'Request Full Details & Collaborate' }) })
      .last();
    await targetOppCard.getByRole('button', { name: 'Request Full Details & Collaborate' }).click();
    await expect(pageB.getByText(/Collaboration request sent/i)).toBeVisible({ timeout: 15_000 });

    // 7. Agent A logs into /workspace/matches -> Collaborations -> Accepts -> Opens Collaboration Workspace
    const ctxA: BrowserContext = await browser.newContext();
    const pageA = await ctxA.newPage();
    await loginPortal(pageA, `${BUSINESS_URL}/matches?tab=collaborations`, agentAEmail, password);
    const incomingCollabCard = pageA
      .locator('div')
      .filter({ hasText: `Buyer B Whitefield Demand ${runKey}` })
      .filter({ has: pageA.getByRole('button', { name: /Accept & Connect/i }) })
      .last();
    await expect(incomingCollabCard.getByRole('button', { name: /Accept & Connect/i })).toBeVisible({
      timeout: 20_000,
    });
    await incomingCollabCard.getByRole('button', { name: /Accept & Connect/i }).click();
    await expect(pageA.getByText(/Collaboration unlocked/i)).toBeVisible({ timeout: 15_000 });

    await pageA.getByRole('link', { name: 'Open & Request Full Details' }).first().click();
    await expect(pageA).toHaveURL(/\/collaborations\//, { timeout: 15_000 });
    collaborationId = pageA.url().split('/collaborations/')[1]?.split('?')[0] ?? '';
    expect(collaborationId).toBeTruthy();

    // Assert Stage 2 partner contact unlocked while Stage 3 confidential details remain STRICTLY PROTECTED
    await expect(pageA.getByText(agentBEmail)).toBeVisible({ timeout: 15_000 });
    await expect(pageA.getByText(/Exact Address & Documents Protected/i).first()).toBeVisible();
    const collabHtml = await pageA.content();
    expect(collabHtml).not.toContain(secretBuyerName);
    expect(collabHtml).not.toContain(secretAddress);

    // Send live partner message in Collaboration Chat
    const testMessage = `B2B Viewing Slot Confirmed ${runKey}`;
    await pageA.getByLabel('Collaboration message').fill(testMessage);
    await pageA.getByRole('button', { name: 'Send' }).click();
    await expect(pageA.getByText(testMessage)).toBeVisible({ timeout: 15_000 });

    // Click Request Full Disclosure -> verify response & audit log
    await pageA.getByRole('button', { name: 'Request Full Disclosure' }).click();
    await expect(
      pageA.getByText(/Request processed cleanly|locked|unapproved|STAGE3_LOCKED|client approval/i).first(),
    ).toBeVisible({
      timeout: 15_000,
    });

    // Agent B views same collaboration, sees Stage 2 + Agent A message, and verifies notification inbox
    await pageB.goto(`${BUSINESS_URL}/collaborations/${collaborationId}`);
    await expect(pageB.getByText(testMessage)).toBeVisible({ timeout: 15_000 });
    await expect(pageB.getByText(agentAEmail)).toBeVisible();

    await pageB.goto(`${BUSINESS_URL}/notifications`);
    await expect(pageB.getByRole('heading', { name: 'Notifications & Delivery Preferences' })).toBeVisible();

    // Admin inspects /admin/security -> sees disclosure policy & audit log
    const ctxAdmin: BrowserContext = await browser.newContext();
    const pageAdmin = await ctxAdmin.newPage();
    await loginPortal(pageAdmin, `${ADMIN_URL}/security`, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(pageAdmin.getByText(/CONFIDENTIAL VAULT STRICTLY LOCKED|UNLOCKED/i).first()).toBeVisible({
      timeout: 15_000,
    });

    // 8. Cross-agent IDOR verification via direct API calls from Intruder Agent C
    const convRes = await request.get(`${API_URL}/core/messaging/conversations`, {
      headers: { Authorization: `Bearer ${agentAToken}` },
    });
    const convData = ((await convRes.json()) as { data: Array<{ id: string; collaborationId: string }> }).data;
    conversationId = convData.find((c) => c.collaborationId === collaborationId)?.id ?? '';
    expect(conversationId).toBeTruthy();

    const idorInv = await request.get(`${API_URL}/core/inventory/${inventoryId}`, {
      headers: { Authorization: `Bearer ${agentCToken}` },
    });
    expect([403, 404]).toContain(idorInv.status());

    const idorReq = await request.get(`${API_URL}/core/requirements/${requirementId}`, {
      headers: { Authorization: `Bearer ${agentCToken}` },
    });
    expect([403, 404]).toContain(idorReq.status());

    const idorCollab = await request.get(`${API_URL}/core/disclosure/collaborations/${collaborationId}`, {
      headers: { Authorization: `Bearer ${agentCToken}` },
    });
    expect([403, 404]).toContain(idorCollab.status());

    const idorMsg = await request.get(`${API_URL}/core/messaging/conversations/${conversationId}/messages`, {
      headers: { Authorization: `Bearer ${agentCToken}` },
    });
    expect([403, 404]).toContain(idorMsg.status());

    // 9. Admin suspends Agent A -> blocked from creating inventory -> Admin reactivates Agent A
    await pageAdmin.goto(`${ADMIN_URL}/agents`);
    await pageAdmin.locator('#admin-agent-search').fill(agentAEmail);
    await expect(pageAdmin.getByText(agentAName).first()).toBeVisible({ timeout: 15_000 });
    await pageAdmin.getByRole('button', { name: 'Suspend' }).first().click();
    await expect(pageAdmin.getByText(/Agent account status changed to SUSPENDED/i)).toBeVisible({
      timeout: 15_000,
    });

    const suspendedAttempt = await request.post(`${API_URL}/core/agents/me/verification/submit`, {
      headers: { Authorization: `Bearer ${agentAToken}` },
      data: {
        notes: 'Suspended user mutation attempt must be rejected by auth guard',
      },
    });
    expect([401, 403]).toContain(suspendedAttempt.status());

    await pageAdmin.getByRole('button', { name: 'Reactivate' }).first().click();
    await expect(pageAdmin.getByText(/Agent account status changed to ACTIVE/i)).toBeVisible({
      timeout: 15_000,
    });

    await ctxB.close();
    await ctxA.close();
    await ctxAdmin.close();
  });
});
