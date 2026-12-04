import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { DisclosurePolicyMode } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

const MINIMAL_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');

describe('AGENT ON DEAL Clean Core B2B & Three-Stage Disclosure Integration Suite', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  const runId = `cc-${Date.now()}`;
  const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-clean-core-uploads-'));

  const createdUserIds: string[] = [];
  const createdInventoryIds: string[] = [];
  const createdRequirementIds: string[] = [];
  const createdOrgIds: string[] = [];

  let previousPolicy: { stage3ApprovedByClient: boolean; activeMode: DisclosurePolicyMode; notes: string | null } | null = null;

  beforeAll(async () => {
    delete process.env.SKIP_DB_CONNECT;
    delete process.env.SKIP_REDIS_CONNECT;
    process.env.STORAGE_PROVIDER = 'local';
    process.env.LOCAL_UPLOAD_DIR = tmpUploadDir;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
    app.use(cookieParser());
    app.enableCors({
      origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3002'],
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-organisation-id'],
    });
    app.setGlobalPrefix('api/v1');
    await app.init();
    const httpServer = await app.listen(0, '127.0.0.1');
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    prisma = moduleRef.get(PrismaService);
    const existingPolicy = await prisma.disclosurePolicy.findUnique({
      where: { policyCode: 'DEFAULT_PLATFORM_POLICY' },
    });
    if (existingPolicy) {
      previousPolicy = {
        stage3ApprovedByClient: existingPolicy.stage3ApprovedByClient,
        activeMode: existingPolicy.activeMode,
        notes: existingPolicy.notes,
      };
      await prisma.disclosurePolicy.update({
        where: { policyCode: 'DEFAULT_PLATFORM_POLICY' },
        data: {
          stage3ApprovedByClient: false,
          activeMode: 'LOCKED_PENDING_CLIENT_POLICY',
        },
      });
    }
  });

  afterAll(async () => {
    try {
      if (previousPolicy) {
        await prisma.disclosurePolicy.update({
          where: { policyCode: 'DEFAULT_PLATFORM_POLICY' },
          data: {
            stage3ApprovedByClient: previousPolicy.stage3ApprovedByClient,
            activeMode: previousPolicy.activeMode,
            notes: previousPolicy.notes,
          },
        });
      }
      if (createdInventoryIds.length > 0 || createdRequirementIds.length > 0) {
        await prisma.coreCollaboration.deleteMany({
          where: {
            match: {
              OR: [
                { inventoryId: { in: createdInventoryIds } },
                { requirementId: { in: createdRequirementIds } },
              ],
            },
          },
        });
        await prisma.coreMatch.deleteMany({
          where: {
            OR: [
              { inventoryId: { in: createdInventoryIds } },
              { requirementId: { in: createdRequirementIds } },
            ],
          },
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.disclosureAuditEvent.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.disclosureGrant.deleteMany({ where: { grantedToUserId: { in: createdUserIds } } });
        await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      }
      if (createdInventoryIds.length > 0) {
        await prisma.propertyInventory.deleteMany({ where: { id: { in: createdInventoryIds } } });
      }
      if (createdRequirementIds.length > 0) {
        await prisma.coreRequirement.deleteMany({ where: { id: { in: createdRequirementIds } } });
      }
      if (createdOrgIds.length > 0) {
        await prisma.organisation.deleteMany({ where: { id: { in: createdOrgIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } finally {
      await app.close();
      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
    }
  });

  it('executes full unified Agent onboarding -> Admin approval -> Dual Sell & Buy -> Directory privacy -> Stage 1/2/locked Stage 3 lifecycle', async () => {
    const adminLogin = await request(baseUrl)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@agentondeal.local', password: 'Password123!' })
      .expect(200);
    const adminToken = adminLogin.body.data.accessToken as string;

    const hierarchy = await request(baseUrl).get('/api/v1/locations/hierarchy').expect(200);
    const state = hierarchy.body.data.countries[0].states[0];
    const city = state.cities[0];
    const locality = city.localities[0];

    // 1. Unified Agent Registration rejects consumer/escalated roles via strict Zod validation
    await request(baseUrl)
      .post('/api/v1/core/agents/register')
      .send({
        fullName: 'Rogue Role Agent',
        email: `${runId}-rogue@example.local`,
        password: 'Password123!',
        initialRoles: ['BUYER'],
      })
      .expect(400);

    // 2. Register Unified Agent A and Agent B cleanly
    const registerAgent = async (tag: string, phoneSuffix: string) => {
      const email = `${runId}-${tag}@example.local`;
      const res = await request(baseUrl)
        .post('/api/v1/core/agents/register')
        .send({
          fullName: `Core Agent ${tag.toUpperCase()}`,
          email,
          phone: `+91987654${phoneSuffix}`,
          password: 'Password123!',
          primaryCityId: city.id,
          experienceYears: 4,
          specialisations: ['Commercial', 'Luxury Residential'],
          languages: ['English', 'Hindi'],
        })
        .expect(201);
      const userId = res.body.data.user.id as string;
      createdUserIds.push(userId);
      expect(res.body.data.user.roles).toEqual(['INDEPENDENT_AGENT']);
      expect(res.body.data.agentProfile.approvalStatus).toBe('PENDING');
      return {
        userId,
        email,
        token: res.body.data.accessToken as string,
      };
    };

    const agentA = await registerAgent('alpha', '3101');
    const agentB = await registerAgent('beta', '3102');
    const agentC = await registerAgent('gamma', '3103');

    // Mark emailVerified directly in DB to focus on approval gating after registration
    await prisma.user.updateMany({
      where: { id: { in: [agentA.userId, agentB.userId, agentC.userId] } },
      data: { emailVerified: true },
    });

    // 3. Pending (unapproved) agent CANNOT add inventory, add requirements, or query Agent Directory
    await request(baseUrl)
      .post('/api/v1/core/inventory')
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        title: 'Blocked Pending Agent Inventory',
        summary: 'Should not succeed prior to platform approval of agent profile.',
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'BUY',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        askingPrice: 12000000,
        exactAddressLine: '100 Hidden St',
      })
      .expect(403);

    await request(baseUrl)
      .get('/api/v1/core/agents/directory')
      .set('Authorization', `Bearer ${agentA.token}`)
      .expect(403);

    // 4. Agent A submits private RERA certificate verification; Agent B blocked from Agent A doc
    const presignRera = await request(baseUrl)
      .post('/api/v1/core/agents/me/verification/presign')
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        documentType: 'RERA_CERTIFICATE',
        fileName: 'rera-alpha.pdf',
        contentType: 'application/pdf',
        sizeBytes: MINIMAL_PDF.length,
      })
      .expect(201);

    await request(baseUrl)
      .put(new URL(presignRera.body.data.uploadUrl).pathname + new URL(presignRera.body.data.uploadUrl).search)
      .set('Content-Type', 'application/pdf')
      .send(MINIMAL_PDF)
      .expect(200);

    await request(baseUrl)
      .post('/api/v1/core/agents/me/verification/submit')
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        reraRegistrationNumber: `PRM/KA/RERA/${runId}-ALPHA`,
        reraStateCode: 'KA',
        reraCertificateObjectKey: presignRera.body.data.objectKey,
        reraCertificateFileName: 'rera-alpha.pdf',
      })
      .expect(201);

    // Admin downloads verification doc & approves Agent A + Agent B
    const adminDocRes = await request(baseUrl)
      .get(`/api/v1/core/admin/agents/${agentA.userId}/verification/RERA_CERTIFICATE/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminDocRes.body.data.downloadUrl).toBeTruthy();

    await request(baseUrl)
      .post(`/api/v1/core/admin/agents/${agentA.userId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', verificationStatus: 'VERIFIED', notes: 'Approved for clean core network' })
      .expect(201);

    await request(baseUrl)
      .post(`/api/v1/core/admin/agents/${agentB.userId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', verificationStatus: 'VERIFIED', notes: 'Approved partner agent B' })
      .expect(201);

    // Agent C temporarily suspended then checked -> cannot operate when suspended
    await request(baseUrl)
      .patch(`/api/v1/core/admin/agents/${agentC.userId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountStatus: 'SUSPENDED', reason: 'Temporary QA suspension check' })
      .expect(200);

    await request(baseUrl)
      .get('/api/v1/core/agents/me/dashboard')
      .set('Authorization', `Bearer ${agentC.token}`)
      .expect(401);

    // 5. Same approved Agent A performs BOTH Sell Inventory AND Buy Requirements from ONE unified account
    const createInvRes = await request(baseUrl)
      .post('/api/v1/core/inventory')
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        title: `Clean Core 3BHK Corner Residence ${runId}`,
        summary: 'Spacious East-facing residence with verified seller mandate and clean title.',
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'BUY',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        askingPrice: 18000000,
        bedrooms: 3,
        bathrooms: 3,
        builtUpAreaSqFt: 1950,
        facing: 'EAST',
        furnishing: 'SEMI_FURNISHED',
        commissionExpectationPct: 2.0,
        connectivityHighlights: ['600m from Indiranagar Metro', '15 min to CBD'],
        exactAddressLine: `Tower B Flat 904 Secret Lane ${runId}`,
        landmark: 'Opposite Private Clubhouse',
        postalCode: '560038',
        unitNumberOrPlotCode: 'B-904',
        latitude: 12.9784,
        longitude: 77.6408,
        sellerReferenceLabel: `MANDATE-${runId}`,
        sellerClientName: 'Confidential Seller Name',
        sellerClientPhone: '+919900112233',
        sellerClientEmail: 'seller.secret@example.local',
      })
      .expect(201);
    const invA = createInvRes.body.data as { id: string };
    createdInventoryIds.push(invA.id);

    // Upload private ownership doc onto invA
    const invDocPresign = await request(baseUrl)
      .post(`/api/v1/core/inventory/${invA.id}/upload/presign`)
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        kind: 'DOCUMENT',
        fileName: 'ownership-deed.pdf',
        contentType: 'application/pdf',
        sizeBytes: MINIMAL_PDF.length,
      })
      .expect(201);

    await request(baseUrl)
      .put(
        new URL(invDocPresign.body.data.uploadUrl).pathname +
          new URL(invDocPresign.body.data.uploadUrl).search,
      )
      .set('Content-Type', 'application/pdf')
      .send(MINIMAL_PDF)
      .expect(200);

    const attachedDocRes = await request(baseUrl)
      .post(`/api/v1/core/inventory/${invA.id}/documents`)
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        documentType: 'OWNERSHIP_PROOF',
        fileName: 'ownership-deed.pdf',
        objectKey: invDocPresign.body.data.objectKey,
        contentType: 'application/pdf',
        sizeBytes: MINIMAL_PDF.length,
      })
      .expect(201);
    const docId = attachedDocRes.body.data.id as string;

    // Agent A ALSO creates a Buy Requirement from the exact same account!
    const createReqARes = await request(baseUrl)
      .post('/api/v1/core/requirements')
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({
        title: `Agent A Also Buying Villa Plot ${runId}`,
        summary: 'Same verified agent managing buy-side mandate alongside sell inventory.',
        category: 'RESIDENTIAL',
        propertyType: 'RESIDENTIAL_PLOT',
        purpose: 'BUY',
        cityId: city.id,
        preferredLocalityIds: [locality.id],
        budgetMin: 20000000,
        budgetMax: 35000000,
        buyerClientName: 'Confidential Buyer A',
        buyerClientPhone: '+919900445566',
      })
      .expect(201);
    createdRequirementIds.push(createReqARes.body.data.id);

    // Dashboard proves single unified account operates BOTH sell & buy capabilities
    const dashA = await request(baseUrl)
      .get('/api/v1/core/agents/me/dashboard')
      .set('Authorization', `Bearer ${agentA.token}`)
      .expect(200);
    expect(dashA.body.data.capabilities.sellInventoryEnabled).toBe(true);
    expect(dashA.body.data.capabilities.buyRequirementsEnabled).toBe(true);
    expect(dashA.body.data.metrics.inventoryTotal).toBeGreaterThanOrEqual(1);
    expect(dashA.body.data.metrics.requirementsTotal).toBeGreaterThanOrEqual(1);

    // Status lifecycle check: PAUSE -> OPEN_FOR_MATCHING
    await request(baseUrl)
      .patch(`/api/v1/core/inventory/${invA.id}/status`)
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({ status: 'PAUSED', reason: 'Temporary verification check' })
      .expect(200);
    await request(baseUrl)
      .patch(`/api/v1/core/inventory/${invA.id}/status`)
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({ status: 'OPEN_FOR_MATCHING', reason: 'Reopened for matching' })
      .expect(200);

    // 6. Privacy-controlled Agent Directory returns verified agents WITHOUT email/phone/PII
    const dirRes = await request(baseUrl)
      .get(`/api/v1/core/agents/directory?cityId=${city.id}&verifiedOnly=true`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .expect(200);
    const alphaEntry = (dirRes.body.data as Array<Record<string, unknown>>).find(
      (a) => a.userId === agentA.userId,
    );
    expect(alphaEntry).toBeDefined();
    expect(alphaEntry!.email).toBeUndefined();
    expect(alphaEntry!.phone).toBeUndefined();
    expect(alphaEntry!.reraCertificateObjectKey).toBeUndefined();
    expect(alphaEntry!.contactRedactedUntilStage2).toBe(true);

    // 7. Agent B creates matching Buy Requirement
    const createReqBRes = await request(baseUrl)
      .post('/api/v1/core/requirements')
      .set('Authorization', `Bearer ${agentB.token}`)
      .send({
        title: `Client Looking for 3BHK ${runId}`,
        summary: 'Ready-to-move 3BHK apartment in prime east corridor with clean docs.',
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'BUY',
        cityId: city.id,
        preferredLocalityIds: [locality.id],
        budgetMin: 15000000,
        budgetMax: 21000000,
        minBedrooms: 3,
        preferredFacing: 'EAST',
        buyerClientName: 'Secret Buyer Client B',
        buyerClientPhone: '+919988776655',
      })
      .expect(201);
    const reqBId = createReqBRes.body.data.id as string;
    createdRequirementIds.push(reqBId);

    // 8. Stage 1 Discovery Preview hides exact address, coords, client identity, docs & agent PII
    const oppRes = await request(baseUrl)
      .get(`/api/v1/core/matching/opportunities/for-requirement/${reqBId}`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .expect(200);
    const matchedOpp = (oppRes.body.data as Array<{ matchScore: number; inventoryStage1: Record<string, unknown> }>).find(
      (o) => o.inventoryStage1.id === invA.id,
    );
    expect(matchedOpp).toBeDefined();
    expect(matchedOpp!.matchScore).toBeGreaterThanOrEqual(80);
    expect(matchedOpp!.inventoryStage1.disclosedStage).toBe('STAGE_1_DISCOVERY');
    expect(matchedOpp!.inventoryStage1.exactAddressLine).toBeNull();
    expect(matchedOpp!.inventoryStage1.postalCode).toBeNull();
    expect(matchedOpp!.inventoryStage1.latitude).toBeNull();
    expect(matchedOpp!.inventoryStage1.longitude).toBeNull();
    expect(matchedOpp!.inventoryStage1.documents).toEqual([]);
    expect(matchedOpp!.inventoryStage1.agentContactUnlocked).toBe(false);
    expect(matchedOpp!.inventoryStage1.sellerClientName).toBeUndefined();

    // Cross-agent IDOR attempt on raw inventory and raw private doc blocked (403)
    await request(baseUrl)
      .get(`/api/v1/core/inventory/${invA.id}`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .expect(403);

    await request(baseUrl)
      .get(`/api/v1/core/inventory/${invA.id}/documents/${docId}/download`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .expect(403);

    // 9. Match Request -> Mutual Acceptance -> Stage 2 Grant -> Stage 3 Hard Lock Verification
    const reqMatchRes = await request(baseUrl)
      .post('/api/v1/core/matching/request')
      .set('Authorization', `Bearer ${agentB.token}`)
      .send({ inventoryId: invA.id, requirementId: reqBId, note: 'Interested in collaborating' })
      .expect(201);
    const matchId = reqMatchRes.body.data.id as string;

    // Requester (Agent B) cannot self-accept
    await request(baseUrl)
      .post(`/api/v1/core/collaborations/matches/${matchId}/respond`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .send({ decision: 'ACCEPT' })
      .expect(403);

    // Receiving Agent A accepts -> creates CoreCollaboration, STAGE_2_MATCHED grants, CoreConversation
    const acceptRes = await request(baseUrl)
      .post(`/api/v1/core/collaborations/matches/${matchId}/respond`)
      .set('Authorization', `Bearer ${agentA.token}`)
      .send({ decision: 'ACCEPT', note: 'Proceed to Stage 2 partner exchange' })
      .expect(201);
    const collabId = acceptRes.body.data.collaboration.id as string;
    const convId = acceptRes.body.data.conversation.id as string;

    // Stage 2 view unlocks Agent A email/phone & sellerReferenceLabel, STILL redacts Stage 3 fields
    const stage2View = await request(baseUrl)
      .get(`/api/v1/core/disclosure/collaborations/${collabId}`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .expect(200);
    expect(stage2View.body.data.effectiveStage).toBe('STAGE_2_MATCHED');
    expect(stage2View.body.data.stage3Locked).toBe(true);
    expect(stage2View.body.data.inventory.agentContactUnlocked).toBe(true);
    expect(stage2View.body.data.inventory.collaboratingAgent.email).toBe(agentA.email);
    expect(stage2View.body.data.inventory.collaboratingAgent.phone).toBe('+919876543101');
    expect(stage2View.body.data.inventory.exactAddressLine).toBeNull();
    expect(stage2View.body.data.inventory.latitude).toBeNull();
    expect(stage2View.body.data.inventory.longitude).toBeNull();
    expect(stage2View.body.data.inventory.documents).toEqual([]);
    expect(stage2View.body.data.inventory.sellerClientName).toBeUndefined();

    // Stage 3 unlock attempt MUST remain strictly locked (403) and produce immutable audit log
    const stage3Try = await request(baseUrl)
      .post(`/api/v1/core/disclosure/collaborations/${collabId}/stage3-request`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .send({ confirmationNote: 'Requesting exact location' })
      .expect(403);
    expect(stage3Try.body.error?.code || stage3Try.body.code).toBe('STAGE3_LOCKED_POLICY_UNAPPROVED');

    // Stage 2 partner still cannot download private Stage 3 documents while locked
    await request(baseUrl)
      .get(`/api/v1/core/inventory/${invA.id}/documents/${docId}/download`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .expect(403);

    // Collaborating Messaging works for participants
    await request(baseUrl)
      .post(`/api/v1/core/messaging/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${agentB.token}`)
      .send({ body: 'Hi Partner, sharing preferred viewing window for my client.' })
      .expect(201);

    const msgsRes = await request(baseUrl)
      .get(`/api/v1/core/messaging/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${agentA.token}`)
      .expect(200);
    expect(msgsRes.body.data.messages.length).toBeGreaterThanOrEqual(1);

    // Non-participant approved active agent (reactivated & approved Agent C) is blocked (403) from messaging & collaboration disclosure
    await request(baseUrl)
      .patch(`/api/v1/core/admin/agents/${agentC.userId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountStatus: 'ACTIVE', reason: 'Reactivated for cross-agent messaging IDOR check' })
      .expect(200);

    await request(baseUrl)
      .post(`/api/v1/core/admin/agents/${agentC.userId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', verificationStatus: 'VERIFIED', notes: 'Approved for IDOR test' })
      .expect(201);

    const agentCLogin = await request(baseUrl)
      .post('/api/v1/auth/login')
      .send({ email: agentC.email, password: 'Password123!' })
      .expect(200);
    const agentCToken = agentCLogin.body.data.accessToken as string;

    await request(baseUrl)
      .get(`/api/v1/core/messaging/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${agentCToken}`)
      .expect(403);

    await request(baseUrl)
      .post(`/api/v1/core/messaging/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${agentCToken}`)
      .send({ body: 'Unauthorized IDOR message attempt' })
      .expect(403);

    await request(baseUrl)
      .get(`/api/v1/core/disclosure/collaborations/${collabId}`)
      .set('Authorization', `Bearer ${agentCToken}`)
      .expect(403);

    // Admin sees locked Stage 3 policy and immutable blocked/allowed DisclosureAuditEvent rows
    const adminPolicy = await request(baseUrl)
      .get('/api/v1/core/admin/disclosure/policy')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminPolicy.body.data.stage3ApprovedByClient).toBe(false);
    expect(adminPolicy.body.data.isStage3Locked).toBe(true);

    const auditLogs = await request(baseUrl)
      .get('/api/v1/core/admin/disclosure/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const blockedStage3Logs = (auditLogs.body.data as Array<{ actorUserId: string; eventType: string; allowed: boolean }>).filter(
      (e) =>
        e.actorUserId === agentB.userId &&
        e.allowed === false &&
        (e.eventType === 'STAGE3_GRANT_BLOCKED' ||
          e.eventType === 'STAGE3_ACCESS_BLOCKED' ||
          e.eventType === 'PRIVATE_DOCUMENT_BLOCKED'),
    );
    expect(blockedStage3Logs.length).toBeGreaterThanOrEqual(3);
  });
});
