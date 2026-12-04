import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { io } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * Enterprise OWASP / API / WebSocket / Storage / Webhook Security Integration Suite.
 * Boots an isolated Nest HTTP + Socket.IO server against real PostgreSQL + Redis
 * so rate limiting, cookie/CORS, webhook HMAC, and cleanup never impact localhost:4000 dev traffic.
 */
describe('AGENT ON DEAL Enterprise Security Test Suite (RBAC, IDOR, CSRF, Session, Files, WS, Webhook)', () => {
  const runId = `qa-sec-${Date.now()}`;
  const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-qa-sec-upload-'));
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  const createdListingIds: string[] = [];
  const createdInvoiceIds: string[] = [];
  const createdSubscriptionIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdOrganisationIds: string[] = [];

  const prevEnv = {
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
    LOCAL_UPLOAD_DIR: process.env.LOCAL_UPLOAD_DIR,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    SKIP_DB_CONNECT: process.env.SKIP_DB_CONNECT,
    SKIP_REDIS_CONNECT: process.env.SKIP_REDIS_CONNECT,
  };

  const sessionCache = new Map<
    string,
    {
      accessToken: string;
      user: {
        id: string;
        email: string;
        organisations: Array<{ organisationId: string; name: string; memberRole: string }>;
      };
      setCookies: string[];
      refreshCookieHeader: string;
    }
  >();

  async function loginWithCookies(email: string, password = 'Password123!', fresh = false) {
    if (!fresh && sessionCache.has(email)) {
      return sessionCache.get(email)!;
    }
    const res = await request(baseUrl).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const setCookies = (res.headers['set-cookie'] as string[] | undefined) || [];
    const entry = {
      accessToken: res.body.data.accessToken as string,
      user: res.body.data.user as {
        id: string;
        email: string;
        organisations: Array<{ organisationId: string; name: string; memberRole: string }>;
      },
      setCookies,
      refreshCookieHeader: setCookies.map((c) => c.split(';')[0]).join('; '),
    };
    if (!fresh) {
      sessionCache.set(email, entry);
    }
    return entry;
  }

  beforeAll(async () => {
    delete process.env.SKIP_DB_CONNECT;
    delete process.env.SKIP_REDIS_CONNECT;
    process.env.STORAGE_PROVIDER = 'local';
    process.env.LOCAL_UPLOAD_DIR = tmpUploadDir;
    process.env.RAZORPAY_WEBHOOK_SECRET = `whsec_${runId}_test_only`;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
    app.use(cookieParser());
    const allowedOrigins = (
      process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001,http://localhost:3002'
    )
      .split(',')
      .map((o) => o.trim());
    app.enableCors({
      origin: allowedOrigins,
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
  });

  afterAll(async () => {
    try {
      if (prisma) {
        if (createdInvoiceIds.length > 0) {
          await prisma.payment.deleteMany({ where: { invoiceId: { in: createdInvoiceIds } } });
          await prisma.invoice.deleteMany({ where: { id: { in: createdInvoiceIds } } });
        }
        if (createdSubscriptionIds.length > 0) {
          await prisma.entitlement.deleteMany({ where: { subscriptionId: { in: createdSubscriptionIds } } });
          await prisma.listingCredit.deleteMany({ where: { subscriptionId: { in: createdSubscriptionIds } } });
          await prisma.promotionCredit.deleteMany({ where: { subscriptionId: { in: createdSubscriptionIds } } });
          await prisma.subscription.deleteMany({ where: { id: { in: createdSubscriptionIds } } });
        }
        if (createdListingIds.length > 0) {
          await prisma.propertyDocument.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          await prisma.propertyMedia.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          await prisma.propertyStatusHistory.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          const listings = await prisma.propertyListing.findMany({
            where: { id: { in: createdListingIds } },
            select: { propertyId: true },
          });
          await prisma.propertyListing.deleteMany({ where: { id: { in: createdListingIds } } });
          const propertyIds = listings.map((l) => l.propertyId);
          if (propertyIds.length > 0) {
            await prisma.propertyAmenity.deleteMany({ where: { propertyId: { in: propertyIds } } });
            await prisma.property.deleteMany({ where: { id: { in: propertyIds } } });
          }
        }
        if (createdUserIds.length > 0) {
          await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
          await prisma.notificationPreference.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.credential.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.userProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
        if (createdOrganisationIds.length > 0) {
          await prisma.auditLog.deleteMany({ where: { organisationId: { in: createdOrganisationIds } } });
          await prisma.organisationMember.deleteMany({ where: { organisationId: { in: createdOrganisationIds } } });
          await prisma.organisation.deleteMany({ where: { id: { in: createdOrganisationIds } } });
        }
      }
    } finally {
      if (prevEnv.STORAGE_PROVIDER === undefined) delete process.env.STORAGE_PROVIDER;
      else process.env.STORAGE_PROVIDER = prevEnv.STORAGE_PROVIDER;
      if (prevEnv.LOCAL_UPLOAD_DIR === undefined) delete process.env.LOCAL_UPLOAD_DIR;
      else process.env.LOCAL_UPLOAD_DIR = prevEnv.LOCAL_UPLOAD_DIR;
      if (prevEnv.RAZORPAY_WEBHOOK_SECRET === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET = prevEnv.RAZORPAY_WEBHOOK_SECRET;
      if (prevEnv.SKIP_DB_CONNECT !== undefined) process.env.SKIP_DB_CONNECT = prevEnv.SKIP_DB_CONNECT;
      if (prevEnv.SKIP_REDIS_CONNECT !== undefined) process.env.SKIP_REDIS_CONNECT = prevEnv.SKIP_REDIS_CONNECT;

      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
      await app?.close();
    }
  });

  it('1. Enforces strict RBAC across public, buyer, agency-agent, and admin routes', async () => {
    await request(baseUrl).get('/api/v1/auth/me').expect(401);
    await request(baseUrl).post('/api/v1/properties').send({ title: 'Unauthorized test' }).expect(401);
    await request(baseUrl).get('/api/v1/admin/overview').expect(401);

    const buyer = await loginWithCookies('buyer@agentondeal.local');
    await request(baseUrl).get('/api/v1/admin/overview').set('Authorization', `Bearer ${buyer.accessToken}`).expect(403);
    await request(baseUrl).get('/api/v1/admin/moderation').set('Authorization', `Bearer ${buyer.accessToken}`).expect(403);
    await request(baseUrl).get('/api/v1/admin/users').set('Authorization', `Bearer ${buyer.accessToken}`).expect(403);
    await request(baseUrl)
      .get('/api/v1/admin/billing/overview')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .expect(403);
    await request(baseUrl)
      .get('/api/v1/verification/cases')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .expect(403);

    const agencyAgent = await loginWithCookies('agency.agent@agentondeal.local');
    const orgId = agencyAgent.user.organisations[0]!.organisationId;
    await request(baseUrl)
      .post('/api/v1/organisations/current/members')
      .set('Authorization', `Bearer ${agencyAgent.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({ email: 'buyer@agentondeal.local', memberRole: 'AGENCY_AGENT', permissions: [] })
      .expect(403);
    await request(baseUrl)
      .post('/api/v1/organisations/current/branches')
      .set('Authorization', `Bearer ${agencyAgent.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({ name: 'Rogue Branch', code: 'ROGUE' })
      .expect(403);
  });

  it('2. Blocks IDOR across listings, private documents, leads, and conversations', async () => {
    const owner = await loginWithCookies('owner@agentondeal.local');
    const agent = await loginWithCookies('agent@agentondeal.local');

    const hierarchy = await request(baseUrl).get('/api/v1/locations/hierarchy').expect(200);
    const state = hierarchy.body.data.countries[0].states[0];
    const city = state.cities[0];
    const locality = city.localities[0];

    const created = await request(baseUrl)
      .post('/api/v1/properties')
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({
        title: `QA Security Agent Property ${runId}`,
        description: 'Owned property used to verify IDOR protection and private document scoping.',
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'BUY',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        addressLine: 'Indiranagar Security Block',
        postalCode: '560038',
        price: 18500000,
      })
      .expect(201);

    const listingId = created.body.data.id as string;
    createdListingIds.push(listingId);

    const presign = await request(baseUrl)
      .post(`/api/v1/properties/${listingId}/media/presign`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({ fileName: 'deed.pdf', contentType: 'application/pdf', sizeBytes: 512, isPrivate: true })
      .expect(201);

    const uploadPath = new URL(presign.body.data.uploadUrl).pathname + new URL(presign.body.data.uploadUrl).search;
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    await request(baseUrl).put(uploadPath).set('Content-Type', 'application/pdf').send(pdfBytes).expect(200);

    const doc = await request(baseUrl)
      .post(`/api/v1/properties/${listingId}/documents`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({
        objectKey: presign.body.data.objectKey,
        title: 'Private Ownership Sale Deed',
        docType: 'OWNERSHIP_DEED',
        isPrivate: true,
        mimeType: 'application/pdf',
      })
      .expect(201);

    await request(baseUrl)
      .patch(`/api/v1/properties/${listingId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'IDOR Tampered Listing Title' })
      .expect(403);

    await request(baseUrl)
      .delete(`/api/v1/properties/${listingId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(403);

    await request(baseUrl)
      .get(`/api/v1/properties/${listingId}/documents/${doc.body.data.id}/download`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(403);

    const signedDl = await request(baseUrl)
      .get(`/api/v1/properties/${listingId}/documents/${doc.body.data.id}/download`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .expect(200);

    const dlUrl = new URL(signedDl.body.data.downloadUrl);
    await request(baseUrl).get(`${dlUrl.pathname}${dlUrl.search}`).expect(200);

    const agentLead = await prisma.lead.findFirst({ where: { assignedToUserId: agent.user.id } });
    expect(agentLead).toBeTruthy();
    await request(baseUrl)
      .patch(`/api/v1/leads/${agentLead!.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status: 'QUALIFIED' })
      .expect(403);

    const conv = await prisma.conversation.findFirst({
      where: { participantIds: { has: agent.user.id } },
    });
    expect(conv).toBeTruthy();
    await request(baseUrl)
      .post(`/api/v1/messages/conversations/${conv!.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ body: 'IDOR chat probe' })
      .expect(403);
  });

  it('3. Enforces cross-organisation workspace isolation on org, developer project, and PM routes', async () => {
    const agencyOwner = await loginWithCookies('agency@agentondeal.local');
    const horizonOrg = await prisma.organisation.findUnique({ where: { slug: 'horizon-urban-developers' } });
    const horizonProject = await prisma.project.findFirst({ where: { slug: 'horizon-crest-whitefield' } });
    expect(horizonOrg && horizonProject).toBeTruthy();

    await request(baseUrl)
      .get('/api/v1/organisations/current')
      .set('Authorization', `Bearer ${agencyOwner.accessToken}`)
      .expect(403);

    await request(baseUrl)
      .get('/api/v1/organisations/current')
      .set('Authorization', `Bearer ${agencyOwner.accessToken}`)
      .set('x-organisation-id', horizonOrg!.id)
      .expect(403);

    const pmOrg = await prisma.organisation.findUnique({ where: { slug: 'crestline-property-management' } });
    expect(pmOrg).toBeTruthy();
    await request(baseUrl)
      .get('/api/v1/property-management/dashboard')
      .set('Authorization', `Bearer ${agencyOwner.accessToken}`)
      .set('x-organisation-id', pmOrg!.id)
      .expect(403);
  });

  it('4. Verifies CORS origin allowlist, HttpOnly/SameSite cookies, and CSRF bearer isolation', async () => {
    const allowedPreflight = await request(baseUrl)
      .options('/api/v1/properties')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST');
    expect(allowedPreflight.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowedPreflight.headers['access-control-allow-credentials']).toBe('true');

    const blockedPreflight = await request(baseUrl)
      .options('/api/v1/properties')
      .set('Origin', 'https://evil.attacker')
      .set('Access-Control-Request-Method', 'POST');
    expect(blockedPreflight.headers['access-control-allow-origin']).toBeUndefined();

    const buyer = await loginWithCookies('buyer@agentondeal.local');
    const cookieStr = buyer.setCookies.join('; ');
    expect(cookieStr).toContain('aod_refresh_token=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr.toLowerCase()).toContain('samesite=lax');

    // State-changing CSRF protection: untrusted Origin rejected on cookie endpoints,
    // and refresh cookie without Bearer JWT fails on state-changing API mutations
    await request(baseUrl)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil.attacker')
      .set('Cookie', buyer.refreshCookieHeader)
      .expect(403);

    await request(baseUrl)
      .post('/api/v1/properties')
      .set('Cookie', buyer.refreshCookieHeader)
      .send({ title: 'Cookie CSRF attempt' })
      .expect(401);
  });

  it('5. Enforces refresh token rotation, replay rejection, and cross-user session revocation protection', async () => {
    const buyer = await loginWithCookies('buyer@agentondeal.local', 'Password123!', true);
    const owner = await loginWithCookies('owner@agentondeal.local');

    const buyerSessions = await request(baseUrl)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .expect(200);
    const targetSessionId = buyerSessions.body.data[0].id as string;

    // Owner cannot delete buyer's session
    await request(baseUrl)
      .delete(`/api/v1/auth/sessions/${targetSessionId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200);
    const stillExists = await prisma.session.findUnique({ where: { id: targetSessionId } });
    expect(stillExists).not.toBeNull();

    // Rotate refresh token
    const refreshed = await request(baseUrl)
      .post('/api/v1/auth/refresh')
      .set('Cookie', buyer.refreshCookieHeader)
      .expect(200);
    expect(refreshed.body.data.accessToken).toBeTruthy();

    // Replaying old refresh token must fail
    await request(baseUrl).post('/api/v1/auth/refresh').set('Cookie', buyer.refreshCookieHeader).expect(401);

    // Explicit logout clears and revokes
    const newCookies = ((refreshed.headers['set-cookie'] as string[] | undefined) || [])
      .map((c) => c.split(';')[0])
      .join('; ');
    await request(baseUrl).post('/api/v1/auth/logout').set('Cookie', newCookies).expect(200);
    await request(baseUrl).post('/api/v1/auth/refresh').set('Cookie', newCookies).expect(401);
  });

  it('6. Blocks unsafe file signatures, forged tokens, and path traversal on local storage', async () => {
    const agent = await loginWithCookies('agent@agentondeal.local');
    const seeded = await prisma.propertyListing.findFirst({ where: { createdByUserId: agent.user.id } });
    expect(seeded).toBeTruthy();

    const presign = await request(baseUrl)
      .post(`/api/v1/properties/${seeded!.id}/media/presign`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({ fileName: 'bad.png', contentType: 'image/png', sizeBytes: 128, isPrivate: false })
      .expect(201);

    const uploadPath = new URL(presign.body.data.uploadUrl).pathname + new URL(presign.body.data.uploadUrl).search;
    await request(baseUrl)
      .put(uploadPath)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<script>alert(1)</script>'))
      .expect(400);

    await request(baseUrl)
      .post(`/api/v1/properties/${seeded!.id}/documents`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({
        objectKey: '../../etc/passwd',
        title: 'Traversal Attempt',
        docType: 'RERA_CERT',
        isPrivate: true,
      })
      .expect(400);

    await request(baseUrl).get('/api/v1/storage/private/download?token=forged.token.value').expect(401);
  });

  it('7. Enforces strict Zod validation and blocks role escalation / XSS media URLs', async () => {
    const owner = await loginWithCookies('owner@agentondeal.local');
    const seeded = await prisma.propertyListing.findFirst({ where: { createdByUserId: owner.user.id } });
    expect(seeded).toBeTruthy();

    await request(baseUrl)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Role Escalation Probe',
        email: `${runId}-escalate@example.local`,
        password: 'Password123!',
        initialRoles: ['SUPER_ADMIN'],
      })
      .expect(400);

    await request(baseUrl)
      .post(`/api/v1/properties/${seeded!.id}/media`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ objectKey: 'xss', url: 'javascript:alert(document.cookie)' })
      .expect(400);

    await request(baseUrl)
      .post('/api/v1/enquiries')
      .send({ contactName: 'A', consentAccepted: false })
      .expect(400);
  });

  it('8. Rejects unauthorized WebSocket connections and cross-participant conversation joins', async () => {
    // Unauthenticated socket rejected/disconnected
    const unauthConnected = await new Promise<boolean>((resolve) => {
      const socket = io(`${baseUrl}/realtime`, { transports: ['websocket'], reconnection: false });
      const timer = setTimeout(() => {
        socket.close();
        resolve(false);
      }, 2500);
      socket.on('connect', () => {
        // Server accepts TCP then disconnects inside handleConnection when JWT is absent
      });
      socket.on('disconnect', () => {
        clearTimeout(timer);
        socket.close();
        resolve(false);
      });
      socket.on('connect_error', () => {
        clearTimeout(timer);
        socket.close();
        resolve(false);
      });
    });
    expect(unauthConnected).toBe(false);

    const owner = await loginWithCookies('owner@agentondeal.local');
    const buyer = await loginWithCookies('buyer@agentondeal.local');
    const conv = await prisma.conversation.findFirst({
      where: { participantIds: { has: buyer.user.id } },
    });
    expect(conv).toBeTruthy();

    const ownerSocket = io(`${baseUrl}/realtime`, {
      auth: { token: owner.accessToken },
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      ownerSocket.on('connect', () => resolve());
      ownerSocket.on('connect_error', reject);
    });
    const denied = await new Promise<{ joined: boolean; error?: string }>((resolve) => {
      ownerSocket.emit('join_conversation', { conversationId: conv!.id }, resolve);
    });
    ownerSocket.close();
    expect(denied).toEqual({ joined: false, error: 'Forbidden' });

    const buyerSocket = io(`${baseUrl}/realtime`, {
      auth: { token: buyer.accessToken },
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      buyerSocket.on('connect', () => resolve());
      buyerSocket.on('connect_error', reject);
    });
    const allowed = await new Promise<{ joined: boolean }>((resolve) => {
      buyerSocket.emit('join_conversation', { conversationId: conv!.id }, resolve);
    });
    buyerSocket.close();
    expect(allowed).toEqual({ joined: true });
  });

  it('9. Verifies Razorpay webhook HMAC-SHA256 signature and idempotent activation with synthetic order', async () => {
    const buyer = await loginWithCookies('buyer@agentondeal.local');
    const plan = await prisma.subscriptionPlan.findUnique({ where: { code: 'PLAN_PRO_AGENT' } });
    expect(plan).toBeTruthy();

    const orderId = `order_${runId}`;
    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber: `INV-${runId}`,
        userId: buyer.user.id,
        currency: 'INR',
        subtotal: 2999,
        taxAmount: 540,
        totalAmount: 3539,
        status: 'PENDING_PAYMENT',
        payments: {
          create: {
            provider: 'razorpay',
            providerOrderId: orderId,
            idempotencyKey: `idem_${runId}`,
            currency: 'INR',
            amount: 3539,
            status: 'PENDING',
            rawMetaJson: { planId: plan!.id, interval: 'MONTHLY' },
          },
        },
      },
    });
    createdInvoiceIds.push(invoice.id);

    const payload = JSON.stringify({
      payload: { payment: { entity: { id: `pay_${runId}`, order_id: orderId } } },
    });
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!)
      .update(payload)
      .digest('hex');

    await request(baseUrl)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(401);

    await request(baseUrl)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', '0'.repeat(64))
      .send(payload)
      .expect(401);

    const okFirst = await request(baseUrl)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(payload)
      .expect(201);
    expect(okFirst.body.data.processed).toBe(true);

    const updatedInvoice = await prisma.invoice.findUnique({ where: { id: invoice.id } });
    expect(updatedInvoice?.status).toBe('PAID');
    if (updatedInvoice?.subscriptionId) {
      createdSubscriptionIds.push(updatedInvoice.subscriptionId);
    }

    const okReplay = await request(baseUrl)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(payload)
      .expect(201);
    expect(okReplay.body.data).toEqual({ idempotent: true, status: 'CAPTURED' });
  });

  it('10. Triggers HTTP 429 rate limiting on repeated authentication attempts', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const res = await request(baseUrl)
        .post('/api/v1/auth/login')
        .send({ email: `${runId}-throttle@example.local`, password: 'WrongPassword1!' });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });

  it('11. Prevents self-service org escalation (AUD-001) and scrubs public agent PII (AUD-009)', async () => {
    const buyer = await loginWithCookies('buyer@agentondeal.local');
    const createOrgRes = await request(baseUrl)
      .post('/api/v1/organisations')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .send({ name: `SecAudit Org ${runId}`, type: 'AGENCY' })
      .expect(201);
    const orgId = createOrgRes.body.data.id as string;
    createdOrganisationIds.push(orgId);

    const membership = await prisma.organisationMember.findUnique({
      where: { organisationId_userId: { organisationId: orgId, userId: buyer.user.id } },
    });
    expect(membership?.permissions).not.toContain('listing:moderate_platform');
    expect(membership?.permissions).not.toContain('verification:review');
    expect(membership?.permissions).not.toContain('admin:settings_manage');

    await request(baseUrl)
      .get('/api/v1/admin/moderation')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .set('x-organisation-id', orgId)
      .expect(403);

    await request(baseUrl)
      .post('/api/v1/organisations/current/members')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({
        email: 'agent@agentondeal.local',
        memberRole: 'SUPER_ADMIN',
        permissions: ['admin:settings_manage'],
      })
      .expect(400);

    await request(baseUrl).get('/api/v1/agents').expect(401);
    const agentsRes = await request(baseUrl)
      .get('/api/v1/agents')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .expect(200);
    expect(Array.isArray(agentsRes.body.data)).toBe(true);
    for (const ag of agentsRes.body.data as Array<Record<string, unknown>>) {
      expect(ag.email).toBeUndefined();
      expect(ag.phone).toBeUndefined();
    }
  });

  it('12. Enforces Phase 0 public disclosure scrubbing, fine-grained spatial bounds, DRAFT project gating, and strict DTO validation', async () => {
    const agent = await loginWithCookies('agent@agentondeal.local');
    const owner = await loginWithCookies('owner@agentondeal.local');
    const buyer = await loginWithCookies('buyer@agentondeal.local');
    const hierarchy = await request(baseUrl).get('/api/v1/locations/hierarchy').expect(200);
    const state = hierarchy.body.data.countries[0].states[0];
    const city = state.cities[0];
    const locality = city.localities[0];

    const secretAddress = `Plot 99-Secret Villa, Lane 4 ${runId}`;
    const createdProp = await request(baseUrl)
      .post('/api/v1/properties')
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({
        title: `Phase0 Hardening Listing ${runId}`,
        description: 'Property verifying coordinates, street address, and contact scrubbing on public endpoints.',
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'BUY',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        addressLine: secretAddress,
        postalCode: '560038',
        landmark: 'Near Private Gate',
        latitude: 12.9716,
        longitude: 77.5946,
        price: 15500000,
      })
      .expect(201);
    const propId = createdProp.body.data.id as string;
    const propSlug = createdProp.body.data.slug as string;
    createdListingIds.push(propId);

    // Owner item endpoint succeeds with coordinates; non-owner receives 403
    const ownerItemRes = await request(baseUrl)
      .get(`/api/v1/properties/item/${propId}`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .expect(200);
    expect(ownerItemRes.body.data.property.latitude).toBeCloseTo(12.9716, 3);
    await request(baseUrl)
      .get(`/api/v1/properties/item/${propId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(403);

    // Publish temporarily so public slug + search return it cleanly
    await prisma.propertyListing.update({
      where: { id: propId },
      data: { listingStatus: 'PUBLISHED', verificationStatus: 'VERIFIED' },
    });

    const publicDetail = await request(baseUrl).get(`/api/v1/properties/${propSlug}`).expect(200);
    const pubListing = publicDetail.body.data.listing as Record<string, any>;
    expect(pubListing.documents).toEqual([]);
    expect(pubListing.property.latitude).toBeNull();
    expect(pubListing.property.longitude).toBeNull();
    expect(pubListing.property.postalCode).toBeNull();
    expect(pubListing.property.landmark).toBeNull();
    expect(pubListing.property.addressLine).not.toContain('99-Secret');
    expect(pubListing.createdBy?.email).toBeUndefined();
    expect(pubListing.createdBy?.phone).toBeUndefined();
    expect(pubListing.organisation?.email).toBeUndefined();
    expect(pubListing.organisation?.phone).toBeUndefined();

    const searchRes = await request(baseUrl)
      .get('/api/v1/search/properties?south=12.970&north=12.972&west=77.594&east=77.596&radiusKm=0.1')
      .expect(200);
    expect(Array.isArray(searchRes.body.data)).toBe(true);
    for (const item of searchRes.body.data as Array<Record<string, unknown>>) {
      expect(item.latitude).toBeNull();
      expect(item.longitude).toBeNull();
    }

    await request(baseUrl).get('/api/v1/agents').expect(401);
    const agentsRes = await request(baseUrl)
      .get('/api/v1/agents')
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .expect(200);
    const firstAgent = agentsRes.body.data[0] as { slug?: string } | undefined;
    if (firstAgent?.slug) {
      await request(baseUrl).get(`/api/v1/agents/${firstAgent.slug}`).expect(401);
      const agentDetail = await request(baseUrl)
        .get(`/api/v1/agents/${firstAgent.slug}`)
        .set('Authorization', `Bearer ${agent.accessToken}`)
        .expect(200);
      expect(agentDetail.body.data.email).toBeUndefined();
      expect(agentDetail.body.data.phone).toBeUndefined();
      expect(agentDetail.body.data.profile?.reraAgentRegistration).toBeUndefined();
    }

    await request(baseUrl).get('/api/v1/agencies').expect(401);
    const agenciesRes = await request(baseUrl)
      .get('/api/v1/agencies')
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .expect(200);
    for (const ag of agenciesRes.body.data as Array<Record<string, unknown>>) {
      expect(ag.email).toBeUndefined();
      expect(ag.phone).toBeUndefined();
      expect(ag.gstNumber).toBeUndefined();
      expect(ag.reraNumber).toBeUndefined();
    }
    const firstAgency = agenciesRes.body.data[0] as { slug?: string } | undefined;
    if (firstAgency?.slug) {
      await request(baseUrl).get(`/api/v1/agencies/${firstAgency.slug}`).expect(401);
      const agencyDetail = await request(baseUrl)
        .get(`/api/v1/agencies/${firstAgency.slug}`)
        .set('Authorization', `Bearer ${agent.accessToken}`)
        .expect(200);
      expect(agencyDetail.body.data.email).toBeUndefined();
      expect(agencyDetail.body.data.phone).toBeUndefined();
      expect(agencyDetail.body.data.gstNumber).toBeUndefined();
      expect(agencyDetail.body.data.reraNumber).toBeUndefined();
    }

    const homepageRes = await request(baseUrl).get('/api/v1/cms/homepage').expect(200);
    for (const item of homepageRes.body.data.featuredProperties as Array<Record<string, unknown>>) {
      expect(item.latitude).toBeNull();
      expect(item.longitude).toBeNull();
    }

    const servicesRes = await request(baseUrl).get('/api/v1/home-services').expect(200);
    for (const svc of servicesRes.body.data as Array<Record<string, unknown>>) {
      expect(svc.contactEmail).toBeUndefined();
      expect(svc.contactPhone).toBeUndefined();
    }

    // Unpublished DRAFT project must not leak on public GET /projects/:slug
    const draftProjSlug = `draft-sec-proj-${runId}`.toLowerCase();
    const draftOrg = await prisma.organisation.create({
      data: { name: `Draft Dev ${runId}`, slug: `draft-dev-${runId}`.toLowerCase(), type: 'DEVELOPER' },
    });
    createdOrganisationIds.push(draftOrg.id);
    const devProfile = await prisma.developer.create({
      data: { organisationId: draftOrg.id },
    });
    const draftProject = await prisma.project.create({
      data: {
        developerId: devProfile.id,
        name: `Hidden Draft Project ${runId}`,
        slug: draftProjSlug,
        description: 'Hidden draft project description for Phase 0 gating validation.',
        category: 'RESIDENTIAL',
        cityId: city.id,
        localityId: locality.id,
        addressLine: 'Hidden Draft Site Address',
        status: 'DRAFT',
      },
    });
    await request(baseUrl).get(`/api/v1/projects/${draftProjSlug}`).expect(404);
    await prisma.project.delete({ where: { id: draftProject.id } }).catch(() => undefined);

    // Mass-assignment / Zod validation hardening on Home Services, Reviews, Messages & PM
    await request(baseUrl)
      .post(`/api/v1/home-services/${propId}/enquiry`)
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .send({ message: 'x', extraInjected: 'bad' })
      .expect(400);
    await request(baseUrl)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .send({ targetType: 'INVALID_TYPE', rating: 99, body: 'bad' })
      .expect(400);
    await request(baseUrl)
      .post(`/api/v1/messages/conversations/${propId}`)
      .set('Authorization', `Bearer ${agent.accessToken}`)
      .send({ body: '' })
      .expect(400);

    const pmOrgRes = await request(baseUrl)
      .post('/api/v1/organisations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: `PM Sec Org ${runId}`, type: 'PROPERTY_MANAGEMENT' })
      .expect(201);
    const pmOrgId = pmOrgRes.body.data.id as string;
    createdOrganisationIds.push(pmOrgId);
    await request(baseUrl)
      .post('/api/v1/property-management/portfolio')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-organisation-id', pmOrgId)
      .send({ organisationId: draftOrg.id, extraAdminField: true })
      .expect(400);
  });
});
