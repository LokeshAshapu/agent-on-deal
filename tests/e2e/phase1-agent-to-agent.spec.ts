import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  cleanupQaTagSync,
  loginAdminPortal,
  loginBusinessPortal,
  QA_URLS,
} from '../fixtures/aod-qa';

const SCREENSHOT_DIR = path.resolve(__dirname, '../../qa-artifacts/screenshots');
const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');

test.describe('Phase 1 Agent-to-Agent B2B End-to-End Platform Verification', () => {
  const runId = `qa-b2b-${Date.now()}`;

  test.afterAll(() => {
    cleanupQaTagSync(runId);
  });

  test('Public marketplace focuses strictly on Agent-to-Agent entry points and quarantines consumer enquiry forms', async ({
    page,
    request,
  }) => {
    await page.goto(QA_URLS.web);
    await expect(page.getByText('AGENT ON DEAL').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Register as an Agent' }).first()).toBeVisible();
    // Header has "Agent Portal" link (desktop) pointing to localhost:3001
    await expect(page.getByRole('link', { name: /Agent Portal/i }).first()).toBeVisible();

    // Consumer navigation entry points must not appear in active header navigation
    const header = page.locator('header');
    await expect(header.getByRole('link', { name: /^Buy$/i })).toHaveCount(0);
    await expect(header.getByRole('link', { name: /^Rent$/i })).toHaveCount(0);
    await expect(header.getByRole('link', { name: /^Sell$/i })).toHaveCount(0);
    await expect(header.getByRole('link', { name: /Home Services/i })).toHaveCount(0);
    await expect(header.getByRole('link', { name: /Post Property/i })).toHaveCount(0);

    // Check existing B2C property detail page keeps property info intact but quarantines consumer enquiry CTA
    const listRes = await request.get(`${QA_URLS.api}/search/properties?limit=1`);
    expect(listRes.ok(), await listRes.text()).toBe(true);
    const listJson = (await listRes.json()) as { data?: Array<{ slug: string }> };
    const slug = listJson.data?.[0]?.slug;
    expect(slug).toBeTruthy();
    await page.goto(`${QA_URLS.web}/properties/${slug}`);
    await expect(page.getByText('Phase 1: Agent-to-Agent Collaboration Only')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send Enquiry' })).toHaveCount(0);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase1-public-landing.png'), fullPage: false });
  });

  test('Executes complete Agent-to-Agent lifecycle: onboarding, RERA vs milestone guard, 10-20% matching, PII masking, custom 65/35 Deal Room settlement, complaints & failure reopen', async ({
    browser,
    request,
  }) => {
    // 0. Sign in seeded Super Admin via API
    const adminLoginRes = await request.post(`${QA_URLS.api}/auth/login`, {
      data: { email: 'admin@agentondeal.local', password: 'Password123!' },
    });
    expect(adminLoginRes.ok()).toBe(true);
    const adminToken = ((await adminLoginRes.json()) as { data: { accessToken: string } }).data.accessToken;

    const hierRes = await request.get(`${QA_URLS.api}/locations/hierarchy`);
    const hierJson = (await hierRes.json()) as {
      data: { countries: Array<{ states: Array<{ id: string; cities: Array<{ id: string; localities: Array<{ id: string }> }> }> }> };
    };
    const state = hierJson.data.countries[0]!.states[0]!;
    const city = state.cities[0]!;
    const locality = city.localities[0]!;

    async function registerAgent(suffix: string, track: 'EXPERIENCED_RERA' | 'EXPERIENCED_NO_RERA') {
      const email = `${runId}-${suffix}@example.local`;
      const phone = `+9198${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const reg = await request.post(`${QA_URLS.api}/auth/register`, {
        data: {
          fullName: `QA Agent ${suffix} ${runId}`,
          email,
          phone,
          password: 'Password123!',
          initialRoles: ['INDEPENDENT_AGENT'],
        },
      });
      expect(reg.ok(), `Registration failed for ${suffix}: ${await reg.text()}`).toBe(true);
      const token = ((await reg.json()) as { data: { accessToken: string } }).data.accessToken;

      const trackRes = await request.post(`${QA_URLS.api}/agent-onboarding/track`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { track },
      });
      expect(trackRes.ok()).toBe(true);

      const meRes = await request.get(`${QA_URLS.api}/agent-onboarding/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(meRes.ok()).toBe(true);
      const me = (await meRes.json()) as {
        data: {
          profile: { userId: string };
          modules: Array<{ id: string }>;
        };
      };

      // Complete media + pass assessment using verified curriculum
      const modRes = await request.get(`${QA_URLS.api}/agent-onboarding/training/modules`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(modRes.ok(), `Modules fetch failed: ${await modRes.text()}`).toBe(true);
      const modules = ((await modRes.json()) as {
        data: Array<{ id: string; code: string; questions: Array<{ id: string; options: string[] }> }>;
      }).data;
      const knownAnswersByCode: Record<string, Record<string, number>> = {
        'MOD-AOD-FOUNDATIONS-01': { q1: 0, q2: 1, q3: 1 },
        'MOD-RERA-COMPLIANCE-02': { q1: 1, q2: 1, q3: 1 },
        'MOD-DEAL-EXECUTION-03': { q1: 1, q2: 0 },
      };
      for (const mod of modules) {
        const mediaRes = await request.post(`${QA_URLS.api}/agent-onboarding/training/modules/${mod.id}/complete-media`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        expect(mediaRes.ok()).toBe(true);
        const mappedAnswers = mod.questions.map((q) => ({
          questionId: q.id,
          selectedOptionIndex: knownAnswersByCode[mod.code]?.[q.id] ?? 0,
        }));
        const quizRes = await request.post(`${QA_URLS.api}/agent-onboarding/training/modules/${mod.id}/attempts`, {
          headers: { Authorization: `Bearer ${token}` },
          data: { answers: mappedAnswers },
        });
        expect(quizRes.ok(), `Assessment failed for ${mod.code}: ${await quizRes.text()}`).toBe(true);
        const attempt = (await quizRes.json()) as { data: { passed: boolean } };
        expect(attempt.data.passed, `Expected ${mod.code} assessment to pass`).toBe(true);
      }

      // Presign + PUT + submit RERA doc
      const presign = await request.post(`${QA_URLS.api}/agent-onboarding/rera/presign`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { fileName: `rera-${suffix}.pdf`, contentType: 'application/pdf', sizeBytes: SAMPLE_PDF_BYTES.length },
      });
      expect(presign.ok(), `RERA presign failed: ${await presign.text()}`).toBe(true);
      const presignData = (await presign.json()) as { data: { objectKey: string; uploadUrl: string } };
      const putRes = await request.put(presignData.data.uploadUrl, {
        headers: { 'Content-Type': 'application/pdf' },
        data: SAMPLE_PDF_BYTES,
      });
      expect(putRes.ok()).toBe(true);

      const submitRera = await request.post(`${QA_URLS.api}/agent-onboarding/rera`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          reraRegistrationNumber: `PRM/KA/RERA/${runId.slice(-6)}-${suffix.toUpperCase()}`,
          reraStateCode: 'KA',
          reraCertificateObjectKey: presignData.data.objectKey,
          reraCertificateFileName: `rera-${suffix}.pdf`,
        },
      });
      expect(submitRera.ok(), `RERA submit failed: ${await submitRera.text()}`).toBe(true);

      return { userId: me.data.profile.userId, email, token };
    }

    const agentA = await registerAgent('prop', 'EXPERIENCED_RERA');
    const agentB = await registerAgent('req', 'EXPERIENCED_NO_RERA');

    // Before Admin RERA verification, agentB (requiresReraRegistration=true) CANNOT bypass RERA even with mentor
    const preReraMe = await request.get(`${QA_URLS.api}/agent-onboarding/me`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
    });
    const preReraProfile = ((await preReraMe.json()) as { data: { profile: { legalEligible: boolean; independentWorkEligible: boolean } } }).data.profile;
    expect(preReraProfile.legalEligible).toBe(false);
    expect(preReraProfile.independentWorkEligible).toBe(false);

    // Super Admin verifies RERA for Agent A & Agent B
    for (const ag of [agentA, agentB]) {
      const reraVerify = await request.patch(`${QA_URLS.api}/agent-onboarding/admin/agents/${ag.userId}/rera`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { status: 'VERIFIED', reviewNotes: `QA RERA approved ${runId}`, requiresReraRegistration: true },
      });
      expect(reraVerify.ok()).toBe(true);
    }

    // Agent A submits Property Enquiry (+14% above buyer max budget ₹1,00,00,000 -> ₹1,14,00,000)
    const propEnqRes = await request.post(`${QA_URLS.api}/b2b-intake/property-enquiries`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: {
        sellerName: `Secret Seller ${runId}`,
        sellerPhone: '+919911002200',
        title: `QA B2B Residence ${runId}`,
        description: `Verified luxury 3BHK collaboration mandate ${runId}`,
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'RESALE',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        addressLine: `100ft Road ${runId}`,
        postalCode: '560038',
        price: 11400000,
        bedrooms: 3,
        bathrooms: 3,
        builtUpAreaSqFt: 1650,
        checklistTemplateCode: 'GENERAL_RESIDENTIAL',
        checklistItems: [
          { key: 'title_deed', label: 'Registered Sale Deed', required: true, completed: true, docStatus: 'AVAILABLE' },
          { key: 'seller_mandate', label: 'Seller Commission Mandate', required: true, completed: true, docStatus: 'AVAILABLE' },
        ],
        commissionMandateAccepted: true,
        commissionMandateTermsText: `Exclusive seller mandate accepted for ${runId}`,
        disclaimerAccepted: true,
      },
    });
    expect(propEnqRes.ok(), await propEnqRes.text()).toBe(true);
    const propEnqId = ((await propEnqRes.json()) as { data: { id: string } }).data.id;

    // Agent B submits Buyer Requirement (₹85L - ₹1Cr)
    const reqRes = await request.post(`${QA_URLS.api}/b2b-intake/requirements`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: {
        buyerName: `Secret Buyer ${runId}`,
        buyerPhone: '+919922003300',
        purpose: 'BUY',
        propertyCategory: 'RESIDENTIAL',
        preferredPropertyTypes: ['APARTMENT'],
        cityId: city.id,
        preferredLocalityIds: [locality.id],
        budgetMin: 8500000,
        budgetMax: 10000000,
        currency: 'INR',
        minAreaSqFt: 1400,
        minBedrooms: 3,
        requirementsSummary: `QA verified buyer looking for 3BHK residence ${runId}`,
        urgencyLevel: 'IMMEDIATE',
        genuinityValidated: true,
        genuinityChecklist: [{ key: 'identity_verified', label: 'Buyer KYC Verified', passed: true }],
        genuinityNotes: 'Bank pre-sanction checked',
        commissionMandateAccepted: true,
        commissionMandateTermsText: `Buyer brokerage mandate accepted for ${runId}`,
        disclaimerAccepted: true,
      },
    });
    expect(reqRes.ok(), await reqRes.text()).toBe(true);
    const reqId = ((await reqRes.json()) as { data: { id: string } }).data.id;

    // Configure tolerance to 12% BEFORE verifying intake so async BullMQ matching worker cannot race at 15%
    const cfg12Res = await request.patch(`${QA_URLS.api}/matching/admin/config`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { priceTolerancePct: 12, areaTolerancePct: 20, minCompatibilityScore: 50 },
    });
    expect(cfg12Res.ok(), await cfg12Res.text()).toBe(true);

    // Admin verifies both submissions
    const verifyPropRes = await request.patch(`${QA_URLS.api}/b2b-intake/admin/property-enquiries/${propEnqId}/verify`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'VERIFIED', verificationNotes: 'Checklist & mandate verified' },
    });
    expect(verifyPropRes.ok(), await verifyPropRes.text()).toBe(true);
    const verifyReqRes = await request.patch(`${QA_URLS.api}/b2b-intake/admin/requirements/${reqId}/verify`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'VERIFIED', verificationNotes: 'Genuinity verified' },
    });
    expect(verifyReqRes.ok(), await verifyReqRes.text()).toBe(true);

    // Matching tolerance check: at 12%, +14% does not pair; at 16% (with 50:50 advisory only), pair is created!
    const run12Res = await request.post(`${QA_URLS.api}/matching/run`, { headers: { Authorization: `Bearer ${adminToken}` } });
    expect(run12Res.ok()).toBe(true);
    const matchesAt12 = ((await (await request.get(`${QA_URLS.api}/matching/mine`, { headers: { Authorization: `Bearer ${agentA.token}` } })).json()) as {
      data: Array<{ propertySummary: { enquiryId: string } }>;
    }).data;
    expect(matchesAt12.some((m) => m.propertySummary.enquiryId === propEnqId)).toBe(false);

    // Update tolerance to 16% + advisory guidance 50/50 (which must never override deal split later)
    const cfg16Res = await request.patch(`${QA_URLS.api}/matching/admin/config`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        priceTolerancePct: 16,
        areaTolerancePct: 20,
        minCompatibilityScore: 50,
        suggestedPropertyAgentPct: 50,
        suggestedRequirementAgentPct: 50,
        suggestedPlatformFeePct: 0,
      },
    });
    expect(cfg16Res.ok(), await cfg16Res.text()).toBe(true);
    const run16Res = await request.post(`${QA_URLS.api}/matching/run`, { headers: { Authorization: `Bearer ${adminToken}` } });
    expect(run16Res.ok()).toBe(true);

    const matchesA = ((await (await request.get(`${QA_URLS.api}/matching/mine`, { headers: { Authorization: `Bearer ${agentA.token}` } })).json()) as {
      data: Array<{
        id: string;
        propertySummary: { enquiryId: string; sellerPartyPrivate: unknown };
        requirementSummary: { requirementId: string; buyerPartyPrivate: unknown };
      }>;
    }).data;
    const match = matchesA.find((m) => m.propertySummary.enquiryId === propEnqId && m.requirementSummary.requirementId === reqId);
    expect(match).toBeDefined();
    expect(match!.propertySummary.sellerPartyPrivate).not.toBeNull();
    expect(match!.requirementSummary.buyerPartyPrivate).toBeNull(); // Counterparty PII strictly masked!

    // Collaboration request -> Acceptance -> Deal Room initialized
    const reqCollabRes = await request.post(`${QA_URLS.api}/matching/${match!.id}/respond`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: { action: 'REQUEST_COLLABORATION' },
    });
    expect(reqCollabRes.ok(), await reqCollabRes.text()).toBe(true);
    const acceptRes = await request.post(`${QA_URLS.api}/matching/${match!.id}/respond`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: { action: 'ACCEPT' },
    });
    expect(acceptRes.ok(), await acceptRes.text()).toBe(true);
    const dealId = ((await acceptRes.json()) as { data: { deal: { id: string } } }).data.deal.id;

    // Deal Room UI check in Business Portal (:3001) with Agent B, custom 65/35 split agreed mutually
    const termsRes = await request.post(`${QA_URLS.api}/deals/${dealId}/terms`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: { agreedPrice: 10800000, agreedTermsSummary: `Agreed ₹1.08Cr closing terms ${runId}` },
    });
    expect(termsRes.ok(), await termsRes.text()).toBe(true);
    const splitPropRes = await request.post(`${QA_URLS.api}/deals/${dealId}/commission-split`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: {
        propertyAgentSharePct: 65,
        requirementAgentSharePct: 35,
        platformFeePct: 0,
        totalExpectedCommission: 200000,
        splitNotes: 'Custom 65/35 deal-specific agreement overriding any 50/50 suggestion',
      },
    });
    expect(splitPropRes.ok(), await splitPropRes.text()).toBe(true);
    const splitAgreeRes = await request.post(`${QA_URLS.api}/deals/${dealId}/commission-split/respond`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: { action: 'AGREE' },
    });
    expect(splitAgreeRes.ok(), await splitAgreeRes.text()).toBe(true);

    // Advance payment presign/upload/submit -> Registration -> Commission Bank Transfers -> Admin Verified Settlement
    const advPresign = await request.post(`${QA_URLS.api}/deals/${dealId}/proofs/presign`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: { fileName: 'advance-token.pdf', contentType: 'application/pdf', proofCategory: 'ADVANCE_PAYMENT' },
    });
    expect(advPresign.ok(), await advPresign.text()).toBe(true);
    const advKey = ((await advPresign.json()) as { data: { objectKey: string; uploadUrl: string } }).data;
    const advPutRes = await request.put(advKey.uploadUrl, { headers: { 'Content-Type': 'application/pdf' }, data: SAMPLE_PDF_BYTES });
    expect(advPutRes.ok()).toBe(true);

    const advSub = await request.post(`${QA_URLS.api}/deals/${dealId}/advance-payments`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: {
        amount: 500000,
        currency: 'INR',
        paymentMode: 'RTGS',
        transactionReference: `UTR-${runId.slice(-6)}`,
        paymentDate: new Date().toISOString(),
        proofObjectKey: advKey.objectKey,
        proofFileName: 'advance-token.pdf',
      },
    });
    expect(advSub.ok(), await advSub.text()).toBe(true);
    const advPaymentId = ((await advSub.json()) as { data: { id: string } }).data.id;

    const advRevRes = await request.patch(`${QA_URLS.api}/deals/admin/advance-payments/${advPaymentId}/review`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'VERIFIED', verificationNotes: 'Verified advance UTR' },
    });
    expect(advRevRes.ok(), await advRevRes.text()).toBe(true);

    const schedRes = await request.post(`${QA_URLS.api}/deals/${dealId}/registration/schedule`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: { proposedDate: new Date().toISOString(), registrarOffice: 'Indiranagar SRO' },
    });
    expect(schedRes.ok(), await schedRes.text()).toBe(true);
    const regPresign = await request.post(`${QA_URLS.api}/deals/${dealId}/proofs/presign`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: { fileName: 'deed-index.pdf', contentType: 'application/pdf', proofCategory: 'REGISTRATION_PROOF' },
    });
    expect(regPresign.ok(), await regPresign.text()).toBe(true);
    const regKey = ((await regPresign.json()) as { data: { objectKey: string; uploadUrl: string } }).data;
    const regPutRes = await request.put(regKey.uploadUrl, { headers: { 'Content-Type': 'application/pdf' }, data: SAMPLE_PDF_BYTES });
    expect(regPutRes.ok()).toBe(true);

    const compRes = await request.post(`${QA_URLS.api}/deals/${dealId}/registration/complete`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: {
        actualRegistrationDate: new Date().toISOString(),
        completionProofObjectKey: regKey.objectKey,
        completionProofFileName: 'deed-index.pdf',
        propertyAgentPresent: true,
        requirementAgentPresent: true,
      },
    });
    expect(compRes.ok(), await compRes.text()).toBe(true);

    // Commission transfer proofs (₹1.5L seller + ₹50k buyer = ₹2L total -> 65% = ₹1.3L, 35% = ₹70k)
    for (const [party, tok, amt] of [
      ['SELLER_SIDE', agentA.token, 150000],
      ['BUYER_SIDE', agentB.token, 50000],
    ] as const) {
      const pRes = await request.post(`${QA_URLS.api}/deals/${dealId}/proofs/presign`, {
        headers: { Authorization: `Bearer ${tok}` },
        data: {
          fileName: `${party}.pdf`,
          contentType: 'application/pdf',
          proofCategory: party === 'SELLER_SIDE' ? 'SELLER_COMMISSION_PROOF' : 'BUYER_COMMISSION_PROOF',
        },
      });
      expect(pRes.ok(), await pRes.text()).toBe(true);
      const pData = ((await pRes.json()) as { data: { objectKey: string; uploadUrl: string } }).data;
      const pPut = await request.put(pData.uploadUrl, { headers: { 'Content-Type': 'application/pdf' }, data: SAMPLE_PDF_BYTES });
      expect(pPut.ok()).toBe(true);
      const pSub = await request.post(`${QA_URLS.api}/deals/${dealId}/settlement/proof`, {
        headers: { Authorization: `Bearer ${tok}` },
        data: {
          party,
          commissionAmount: amt,
          bankTransferRef: `BANK-${party}-${runId.slice(-5)}`,
          proofObjectKey: pData.objectKey,
        },
      });
      expect(pSub.ok(), await pSub.text()).toBe(true);
    }

    const settleRes = await request.patch(`${QA_URLS.api}/deals/admin/${dealId}/settlement/verify`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        verifySellerPayment: true,
        verifyBuyerPayment: true,
        finalizeSettlement: true,
        settlementNotes: `QA bank verification complete ${runId}`,
      },
    });
    expect(settleRes.ok(), await settleRes.text()).toBe(true);
    const settled = ((await settleRes.json()) as {
      data: { computedPropertyAgentPayout: string | number; computedRequirementAgentPayout: string | number; settlementStatus: string };
    }).data;
    expect(Number(settled.computedPropertyAgentPayout)).toBe(130000);
    expect(Number(settled.computedRequirementAgentPayout)).toBe(70000);
    expect(settled.settlementStatus).toBe('SETTLED');

    // Verify Complaint filing & Super Admin resolution (Stage 7)
    const cmpRes = await request.post(`${QA_URLS.api}/deals/complaints`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: {
        respondentUserId: agentB.userId,
        dealId,
        category: 'DELAY_NEGLIGENCE',
        subject: `QA Conduct Review ${runId}`,
        description: `QA verification of inter-agent complaint escalation workflow for ${runId}.`,
        evidenceKeys: [],
      },
    });
    expect(cmpRes.ok(), await cmpRes.text()).toBe(true);
    const cmpId = ((await cmpRes.json()) as { data: { id: string } }).data.id;
    const cmpResolveRes = await request.patch(`${QA_URLS.api}/deals/admin/complaints/${cmpId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'RESOLVED', resolutionNotes: `QA conduct audit resolved cleanly ${runId}`, rankingImpactApplied: -2 },
    });
    expect(cmpResolveRes.ok(), await cmpResolveRes.text()).toBe(true);

    // Verify Failed Deal & Reopening flow on a second enquiry + requirement pair
    const failPropRes = await request.post(`${QA_URLS.api}/b2b-intake/property-enquiries`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: {
        sellerName: `FailTest Seller ${runId}`,
        sellerPhone: '+919933004400',
        title: `QA FailReopen Unit ${runId}`,
        description: `Verified 2BHK test unit for deal failure and rematching reopen ${runId}`,
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'RESALE',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        addressLine: `Indiranagar 2nd Stage ${runId}`,
        postalCode: '560038',
        price: 7500000,
        bedrooms: 2,
        bathrooms: 2,
        builtUpAreaSqFt: 1150,
        checklistTemplateCode: 'GENERAL_RESIDENTIAL',
        checklistItems: [
          { key: 'title_deed', label: 'Registered Sale Deed', required: true, completed: true, docStatus: 'AVAILABLE' },
        ],
        commissionMandateAccepted: true,
        commissionMandateTermsText: `Exclusive mandate for failure reopen test ${runId}`,
        disclaimerAccepted: true,
      },
    });
    expect(failPropRes.ok(), await failPropRes.text()).toBe(true);
    const failPropId = ((await failPropRes.json()) as { data: { id: string } }).data.id;

    const failReqRes = await request.post(`${QA_URLS.api}/b2b-intake/requirements`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: {
        buyerName: `FailTest Buyer ${runId}`,
        buyerPhone: '+919944005500',
        purpose: 'BUY',
        propertyCategory: 'RESIDENTIAL',
        preferredPropertyTypes: ['APARTMENT'],
        cityId: city.id,
        preferredLocalityIds: [locality.id],
        budgetMin: 7000000,
        budgetMax: 8000000,
        currency: 'INR',
        minAreaSqFt: 1000,
        minBedrooms: 2,
        requirementsSummary: `QA failure test buyer 2BHK requirement ${runId}`,
        urgencyLevel: 'STANDARD',
        genuinityValidated: true,
        genuinityChecklist: [{ key: 'kyc', label: 'Buyer KYC Checked', passed: true }],
        genuinityNotes: 'Genuinity validated',
        commissionMandateAccepted: true,
        commissionMandateTermsText: `Buyer mandate for failure test ${runId}`,
        disclaimerAccepted: true,
      },
    });
    expect(failReqRes.ok(), await failReqRes.text()).toBe(true);
    const failReqId = ((await failReqRes.json()) as { data: { id: string } }).data.id;

    await request.patch(`${QA_URLS.api}/b2b-intake/admin/property-enquiries/${failPropId}/verify`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'VERIFIED', verificationNotes: 'Verified for reopen check' },
    });
    await request.patch(`${QA_URLS.api}/b2b-intake/admin/requirements/${failReqId}/verify`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'VERIFIED', verificationNotes: 'Verified for reopen check' },
    });
    await request.post(`${QA_URLS.api}/matching/run`, { headers: { Authorization: `Bearer ${adminToken}` } });
    const matchesForFail = ((await (await request.get(`${QA_URLS.api}/matching/mine`, { headers: { Authorization: `Bearer ${agentA.token}` } })).json()) as {
      data: Array<{ id: string; propertySummary: { enquiryId: string }; requirementSummary: { requirementId: string } }>;
    }).data;
    const failMatch = matchesForFail.find((m) => m.propertySummary.enquiryId === failPropId && m.requirementSummary.requirementId === failReqId);
    expect(failMatch).toBeDefined();
    const failAccept = await request.post(`${QA_URLS.api}/matching/${failMatch!.id}/respond`, {
      headers: { Authorization: `Bearer ${agentB.token}` },
      data: { action: 'ACCEPT' },
    });
    expect(failAccept.ok(), await failAccept.text()).toBe(true);
    const failDealId = ((await failAccept.json()) as { data: { deal: { id: string } } }).data.deal.id;

    const failAction = await request.post(`${QA_URLS.api}/deals/${failDealId}/fail`, {
      headers: { Authorization: `Bearer ${agentA.token}` },
      data: {
        failureCategory: 'BUYER_BACKED_OUT',
        reasonDetails: `Buyer backed out during final verification for ${runId}`,
        reopenProperty: true,
        reopenRequirement: true,
        replacementRequestedFor: 'NONE',
      },
    });
    expect(failAction.ok(), await failAction.text()).toBe(true);
    const reopenedRoom = ((await (await request.get(`${QA_URLS.api}/deals/${failDealId}`, { headers: { Authorization: `Bearer ${agentA.token}` } })).json()) as {
      data: { stage: string; propertySummary: { enquiryId: string } };
    }).data;
    expect(reopenedRoom.stage).toBe('DEAL_FAILED');

    const myEnqsAfterFail = ((await (await request.get(`${QA_URLS.api}/b2b-intake/property-enquiries/mine`, { headers: { Authorization: `Bearer ${agentA.token}` } })).json()) as {
      data: Array<{ id: string; matchingAvailability: string }>;
    }).data;
    expect(myEnqsAfterFail.find((e) => e.id === failPropId)?.matchingAvailability).toBe('FAILED_REOPENED');

    // UI verification in Business Portal (:3001/deals/:id) and Admin Portal (:3002/deals)
    const bizCtx = await browser.newContext();
    const bizPage = await bizCtx.newPage();
    try {
      await loginBusinessPortal(bizPage, agentA.email);
      await bizPage.goto(`${QA_URLS.business}/deals/${dealId}`);
      await expect(bizPage.getByText('Immutable Agreed Split Locked')).toBeVisible({ timeout: 20_000 });
      await expect(bizPage.getByText('65%').first()).toBeVisible();
      await bizPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase1-deal-room-settled.png'), fullPage: false });
      await bizPage.goto(`${QA_URLS.business}/disputes`);
      await expect(bizPage.getByText(`QA Conduct Review ${runId}`).first()).toBeVisible({ timeout: 15_000 });
    } finally {
      await bizCtx.close();
    }

    const admCtx = await browser.newContext();
    const admPage = await admCtx.newPage();
    try {
      await loginAdminPortal(admPage, 'admin@agentondeal.local');
      await admPage.goto(`${QA_URLS.admin}/matching`);
      await expect(admPage.getByText(/Platform Agent-to-Agent Matches/i)).toBeVisible({ timeout: 15_000 });
      await admPage.goto(`${QA_URLS.admin}/support`);
      await expect(admPage.getByText(`QA Conduct Review ${runId}`).first()).toBeVisible({ timeout: 15_000 });
      await admPage.goto(`${QA_URLS.admin}/deals`);
      await expect(admPage.getByText('DEAL CLOSED').first()).toBeVisible({ timeout: 20_000 });
      await admPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase1-admin-deals.png'), fullPage: false });
    } finally {
      await admCtx.close();
    }

    // Restore default matching tolerance (15%, clear advisory split guidance) so workspace returns clean
    await request.patch(`${QA_URLS.api}/matching/admin/config`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        priceTolerancePct: 15,
        areaTolerancePct: 20,
        minCompatibilityScore: 50,
        suggestedPropertyAgentPct: null,
        suggestedRequirementAgentPct: null,
        suggestedPlatformFeePct: null,
      },
    });
  });
});
