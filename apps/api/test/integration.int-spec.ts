import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.module';

/**
 * Live PostgreSQL/PostGIS, Redis, Mailpit SMTP, Storage, and Domain Lifecycle Integration Suite.
 * Preserves existing seeded/user records by tagging and tearing down all ephemeral QA records.
 */
describe('AGENT ON DEAL Live DB, Redis, Mailpit & Domain Lifecycle Integration', () => {
  const runId = `qa-int-${Date.now()}`;
  const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-qa-int-upload-'));
  let app: INestApplication;
  let prisma: PrismaService;
  let server: ReturnType<INestApplication['getHttpServer']>;

  const createdUserIds: string[] = [];
  const createdListingIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdMailpitIds: string[] = [];

  const prevEnv = {
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
    LOCAL_UPLOAD_DIR: process.env.LOCAL_UPLOAD_DIR,
    SKIP_DB_CONNECT: process.env.SKIP_DB_CONNECT,
    SKIP_REDIS_CONNECT: process.env.SKIP_REDIS_CONNECT,
  };

  async function login(email: string, password = 'Password123!') {
    const res = await request(server).post('/api/v1/auth/login').send({ email, password }).expect(200);
    return res.body.data as {
      accessToken: string;
      user: {
        id: string;
        email: string;
        organisations: Array<{ organisationId: string; name: string; memberRole: string }>;
      };
    };
  }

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
    app.setGlobalPrefix('api/v1');
    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = moduleRef.get(PrismaService);
    server = app.getHttpServer();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        if (createdListingIds.length > 0) {
          await prisma.notification.deleteMany({ where: { body: { contains: runId } } });
          await prisma.siteVisit.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          const leads = await prisma.lead.findMany({
            where: { enquiry: { propertyListingId: { in: createdListingIds } } },
            select: { id: true },
          });
          const leadIds = leads.map((l) => l.id);
          if (leadIds.length > 0) {
            await prisma.message.deleteMany({ where: { conversation: { leadId: { in: leadIds } } } });
            await prisma.conversation.deleteMany({ where: { leadId: { in: leadIds } } });
            await prisma.leadNote.deleteMany({ where: { leadId: { in: leadIds } } });
            await prisma.leadTask.deleteMany({ where: { leadId: { in: leadIds } } });
            await prisma.lead.deleteMany({ where: { id: { in: leadIds } } });
          }
          await prisma.enquiry.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          await prisma.moderationRecord.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          await prisma.propertyStatusHistory.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          await prisma.propertyDocument.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
          await prisma.propertyMedia.deleteMany({ where: { propertyListingId: { in: createdListingIds } } });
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

        if (createdProjectIds.length > 0) {
          const units = await prisma.unit.findMany({
            where: { floor: { building: { phase: { projectId: { in: createdProjectIds } } } } },
            select: { id: true },
          });
          const unitIds = units.map((u) => u.id);
          if (unitIds.length > 0) {
            await prisma.reservationRecord.deleteMany({ where: { unitId: { in: unitIds } } });
            await prisma.unitStatusHistory.deleteMany({ where: { unitId: { in: unitIds } } });
            await prisma.unit.deleteMany({ where: { id: { in: unitIds } } });
          }
          await prisma.unitType.deleteMany({ where: { projectId: { in: createdProjectIds } } });
          await prisma.floor.deleteMany({
            where: { building: { phase: { projectId: { in: createdProjectIds } } } },
          });
          await prisma.building.deleteMany({ where: { phase: { projectId: { in: createdProjectIds } } } });
          await prisma.projectPhase.deleteMany({ where: { projectId: { in: createdProjectIds } } });
          await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
        }

        // Sweep any orphaned test projects/listings from prior interrupted runs safely by QA prefix
        await prisma.project.deleteMany({ where: { name: { startsWith: 'QA CAS Project qa-int-' } } }).catch(() => undefined);

        if (createdUserIds.length > 0) {
          await prisma.communicationEvent.deleteMany({ where: { recipient: { contains: runId } } });
          await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
          await prisma.notificationPreference.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.credential.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.userProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
      }

      if (createdMailpitIds.length > 0) {
        const mailpitApi = process.env.MAILPIT_API_URL || 'http://127.0.0.1:8025/api/v1';
        await fetch(`${mailpitApi}/messages`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ IDs: createdMailpitIds }),
        }).catch(() => undefined);
      }
    } finally {
      if (prevEnv.STORAGE_PROVIDER === undefined) delete process.env.STORAGE_PROVIDER;
      else process.env.STORAGE_PROVIDER = prevEnv.STORAGE_PROVIDER;
      if (prevEnv.LOCAL_UPLOAD_DIR === undefined) delete process.env.LOCAL_UPLOAD_DIR;
      else process.env.LOCAL_UPLOAD_DIR = prevEnv.LOCAL_UPLOAD_DIR;
      if (prevEnv.SKIP_DB_CONNECT !== undefined) process.env.SKIP_DB_CONNECT = prevEnv.SKIP_DB_CONNECT;
      if (prevEnv.SKIP_REDIS_CONNECT !== undefined) process.env.SKIP_REDIS_CONNECT = prevEnv.SKIP_REDIS_CONNECT;

      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
      await app?.close();
    }
  });

  it('connects to live PostgreSQL/PostGIS and Redis via health & RedisService', async () => {
    const res = await request(server).get('/api/v1/health').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.dependencies.postgresql).toBe('ok');
    expect(res.body.data.dependencies.redis).toBe('ok');

    const redis = app.get(RedisService);
    const key = `qa:ping:${runId}`;
    await redis.setJson(key, { ok: true }, 30);
    const fetched = await redis.getJson<{ ok: boolean }>(key);
    expect(fetched).toEqual({ ok: true });
    await redis.del(key);
  });

  it('executes PostGIS spatial radius/bounds search and locality alias autocomplete against real DB', async () => {
    const auto = await request(server).get('/api/v1/locations/autocomplete?q=ITPL').expect(200);
    expect(auto.body.data.suggestions.some((s: { label: string }) => s.label.includes('ITPL'))).toBe(true);

    const radius = await request(server)
      .get('/api/v1/search/properties?lat=12.9765&lng=77.6412&radiusKm=10')
      .expect(200);
    expect(radius.body.meta.engine).toBe('postgres-postgis');
    expect(radius.body.data.some((d: { referenceCode: string }) => d.referenceCode === 'AOD-BLR-1001')).toBe(true);

    const bounds = await request(server)
      .get('/api/v1/search/properties?bounds=12.8,77.5,13.1,77.8')
      .expect(200);
    expect(bounds.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('delivers 6-digit Email OTP through Nodemailer -> Mailpit SMTP and verifies user email cleanly', async () => {
    const qaEmail = `${runId}-buyer@example.local`;
    const uniquePhone = `+9199${String(Date.now()).slice(-8)}`;
    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'QA Integration Buyer',
        email: qaEmail,
        phone: uniquePhone,
        password: 'Password123!',
        initialRoles: ['BUYER'],
      })
      .expect(201);

    createdUserIds.push(reg.body.data.user.id);
    expect(reg.body.data.user.emailVerified).toBe(false);

    await request(server)
      .post('/api/v1/auth/email-otp/request')
      .send({ email: qaEmail, purpose: 'EMAIL_VERIFICATION' })
      .expect(200);

    const mailpitApi = process.env.MAILPIT_API_URL || 'http://127.0.0.1:8025/api/v1';
    let otpCode: string | null = null;
    for (let attempt = 0; attempt < 10 && !otpCode; attempt += 1) {
      const searchRes = await fetch(`${mailpitApi}/search?query=${encodeURIComponent(qaEmail)}`);
      if (searchRes.ok) {
        const list = (await searchRes.json()) as { messages?: Array<{ ID: string }> };
        const msgId = list.messages?.[0]?.ID;
        if (msgId) {
          createdMailpitIds.push(msgId);
          const msgRes = await fetch(`${mailpitApi}/message/${msgId}`);
          const detail = (await msgRes.json()) as { Text?: string; HTML?: string };
          const bodyText = detail.Text || detail.HTML || '';
          const match = bodyText.match(/\b(\d{6})\b/);
          if (match?.[1]) otpCode = match[1];
        }
      }
      if (!otpCode) await new Promise((r) => setTimeout(r, 300));
    }

    expect(otpCode).toMatch(/^\d{6}$/);

    const verify = await request(server)
      .post('/api/v1/auth/email-otp/verify')
      .send({ email: qaEmail, code: otpCode, purpose: 'EMAIL_VERIFICATION' })
      .expect(200);
    expect(verify.body.data.verified).toBe(true);
    const updatedUser = await prisma.user.findUnique({ where: { id: reg.body.data.user.id } });
    expect(updatedUser?.emailVerified).toBe(true);
  });

  it('keeps Mobile OTP endpoints gated (503) while MSG91_AUTH_KEY is unset', async () => {
    const caps = await request(server).get('/api/v1/integrations/public-capabilities').expect(200);
    expect(caps.body.data.sms.provider).toContain('MSG91');
    expect(caps.body.data.sms.configured).toBe(Boolean(process.env.MSG91_AUTH_KEY?.trim()));

    if (!process.env.MSG91_AUTH_KEY?.trim()) {
      await request(server)
        .post('/api/v1/auth/otp/request')
        .send({ phone: '+919800112244', purpose: 'LOGIN' })
        .expect(503);

      await request(server)
        .post('/api/v1/auth/otp/widget-verify')
        .send({ accessToken: 'dummy-widget-token', purpose: 'LOGIN' })
        .expect(503);
    }
  });

  it('runs full listing create -> submit -> admin moderation -> search visibility & enquiry/CRM -> cleanup', async () => {
    const agentSession = await login('agent@agentondeal.local');
    const adminSession = await login('admin@agentondeal.local');

    const hierarchy = await request(server).get('/api/v1/locations/hierarchy').expect(200);
    const state = hierarchy.body.data.countries[0].states[0];
    const city = state.cities[0];
    const locality = city.localities[0];

    const title = `QA Integrated Listing ${runId}`;
    const created = await request(server)
      .post('/api/v1/properties')
      .set('Authorization', `Bearer ${agentSession.accessToken}`)
      .send({
        title,
        description: 'Spacious integration test apartment created and cleaned up inside PostgreSQL QA run.',
        category: 'RESIDENTIAL',
        propertyType: 'APARTMENT',
        purpose: 'BUY',
        stateId: state.id,
        cityId: city.id,
        localityId: locality.id,
        addressLine: `100 Feet Road, Integration Block ${runId}`,
        postalCode: '560038',
        price: 22500000,
        bedrooms: 3,
        bathrooms: 3,
        builtUpAreaSqFt: 1920,
      })
      .expect(201);

    const listingId = created.body.data.id as string;
    createdListingIds.push(listingId);

    await request(server)
      .post(`/api/v1/properties/${listingId}/submit`)
      .set('Authorization', `Bearer ${agentSession.accessToken}`)
      .expect(201);

    await request(server)
      .patch(`/api/v1/admin/moderation/listings/${listingId}`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ action: 'PUBLISHED', reason: `QA integration approval ${runId}`, isFeatured: false })
      .expect(200);

    const found = await request(server)
      .get(`/api/v1/search/properties?q=${encodeURIComponent(runId)}`)
      .expect(200);
    expect(found.body.data.some((l: { id: string }) => l.id === listingId)).toBe(true);

    const enq = await request(server)
      .post('/api/v1/enquiries')
      .send({
        propertyListingId: listingId,
        enquiryType: 'SITE_VISIT',
        contactName: `QA Buyer ${runId}`,
        contactEmail: `${runId}-lead@example.local`,
        contactPhone: '+919822334455',
        message: `Requesting site visit for ${runId} integration validation.`,
        preferredVisitAt: new Date(Date.now() + 86400000).toISOString(),
        consentAccepted: true,
      })
      .expect(201);

    expect(enq.body.data.lead.id).toBeTruthy();

    const leadsRes = await request(server)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${agentSession.accessToken}`)
      .expect(200);
    expect(leadsRes.body.data.some((l: { id: string }) => l.id === enq.body.data.lead.id)).toBe(true);
  });

  it('creates an isolated project unit and enforces PostgreSQL CAS atomic double-reservation defense', async () => {
    const devSession = await login('developer@agentondeal.local');
    const orgId = devSession.user.organisations[0]!.organisationId;

    const hierarchy = await request(server).get('/api/v1/locations/hierarchy').expect(200);
    const city = hierarchy.body.data.countries[0].states[0].cities[0];
    const locality = city.localities[0];

    const projRes = await request(server)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${devSession.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({
        name: `QA CAS Project ${runId}`,
        category: 'RESIDENTIAL',
        cityId: city.id,
        localityId: locality.id,
        addressLine: 'Whitefield Test Corridor',
        description: 'Isolated developer project for verifying PostgreSQL serializable CAS unit reservations.',
      })
      .expect(201);

    const projectId = projRes.body.data.id as string;
    createdProjectIds.push(projectId);

    const adminSession = await login('admin@agentondeal.local');
    await request(server)
      .patch(`/api/v1/admin/moderation/projects/${projectId}`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ action: 'PUBLISHED', reason: `Publish ${runId} for CAS test`, isFeatured: false })
      .expect(200);

    const phaseRes = await request(server)
      .post(`/api/v1/projects/${projectId}/phases`)
      .set('Authorization', `Bearer ${devSession.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({ name: 'Phase QA', phaseCode: `PH-${runId.slice(-4)}` })
      .expect(201);

    const bldRes = await request(server)
      .post(`/api/v1/projects/phases/${phaseRes.body.data.id}/buildings`)
      .set('Authorization', `Bearer ${devSession.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({ name: 'Tower QA', code: 'T-QA', totalFloors: 5 })
      .expect(201);

    const unitBatch = await request(server)
      .post(`/api/v1/projects/${projectId}/buildings/${bldRes.body.data.id}/units`)
      .set('Authorization', `Bearer ${devSession.accessToken}`)
      .set('x-organisation-id', orgId)
      .send({
        floorNumber: 3,
        label: '3rd Floor',
        unitType: {
          name: '3 BHK QA',
          bhkConfig: '3 BHK',
          bedrooms: 3,
          bathrooms: 3,
          carpetAreaSqFt: 1400,
          builtUpAreaSqFt: 1900,
          basePrice: 15000000,
        },
        unitNumbers: [`301-${runId.slice(-4)}`],
      })
      .expect(201);

    const unitId = unitBatch.body.data.units[0].id as string;

    await request(server)
      .post('/api/v1/units/reserve')
      .send({
        unitId,
        buyerName: 'First QA Buyer',
        buyerEmail: `${runId}-u1@example.local`,
        buyerPhone: '+919900110011',
        tokenAmount: 100000,
      })
      .expect(201);

    await request(server)
      .post('/api/v1/units/reserve')
      .send({
        unitId,
        buyerName: 'Second Competing Buyer',
        buyerEmail: `${runId}-u2@example.local`,
        buyerPhone: '+919900110022',
        tokenAmount: 100000,
      })
      .expect(409);
  });
});
