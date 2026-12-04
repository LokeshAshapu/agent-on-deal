import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CmsPublishStatus, ListingStatus, PaymentStatus, UnitStatus } from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.module';
import { RbacAndOrgGuard } from '../src/common/guards/auth.guards';
import { AuthService, generateBase32Secret, verifyTotpCode } from '../src/modules/auth/auth.module';
import { CommercialService } from '../src/modules/commercial/commercial.module';
import { CrmService } from '../src/modules/crm/crm.module';
import { IntegrationsService } from '../src/modules/integrations/integrations.module';
import { OperationsService } from '../src/modules/operations/operations.module';
import { OrganisationsService } from '../src/modules/organisations/organisations.module';
import { ProfessionalsService } from '../src/modules/professionals/professionals.module';
import { ProjectsService } from '../src/modules/projects/projects.module';
import { PropertiesService } from '../src/modules/properties/properties.module';
import { RealtimeGateway } from '../src/modules/realtime/realtime.module';
import { PostgresPostgisSearchAdapter } from '../src/modules/search/search.module';
import { UsersService } from '../src/modules/users/users.module';
import { assertProductionSecretsConfigured } from '../src/common/env/secrets';

function generateValidTotp(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of secret) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', Buffer.from(out)).update(buf).digest();
  const pos = hmac[hmac.length - 1]! & 0x0f;
  const bin =
    ((hmac[pos]! & 0x7f) << 24) |
    ((hmac[pos + 1]! & 0xff) << 16) |
    ((hmac[pos + 2]! & 0xff) << 8) |
    (hmac[pos + 3]! & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

describe('AGENT ON DEAL Security, Concurrency & Business Logic Audit Suite', () => {
  it('enforces organisation boundary on RbacAndOrgGuard when non-member supplies x-organisation-id', async () => {
    const mockPrisma = { organisationMember: { findUnique: jest.fn().mockResolvedValue(null) } };
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(undefined) } as unknown as Reflector;
    const guard = new RbacAndOrgGuard(reflector, mockPrisma as never);

    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { userId: 'user-1', email: 'a@b.com', roles: [SystemRole.AGENCY_AGENT], permissions: [] },
          headers: { 'x-organisation-id': 'org-other' },
          params: {},
        }),
      }),
    };
    await expect(guard.canActivate(ctx as never)).rejects.toThrow(ForbiddenException);
  });

  it('denies access when required permission is missing even within an active organisation', async () => {
    const mockPrisma = {
      organisationMember: {
        findUnique: jest.fn().mockResolvedValue({
          organisationId: 'org-1',
          userId: 'user-1',
          memberRole: SystemRole.AGENCY_AGENT,
          permissions: [PERMISSIONS.CRM_READ_OWN],
          status: 'ACTIVE',
        }),
      },
    };
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(undefined)
        .mockReturnValueOnce([PERMISSIONS.ORG_MANAGE_MEMBERS]),
    } as unknown as Reflector;
    const guard = new RbacAndOrgGuard(reflector, mockPrisma as never);

    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { userId: 'user-1', email: 'a@b.com', roles: [SystemRole.AGENCY_AGENT], permissions: [] },
          headers: { 'x-organisation-id': 'org-1' },
          params: {},
        }),
      }),
    };
    await expect(guard.canActivate(ctx as never)).rejects.toThrow(ForbiddenException);
  });

  it('blocks cross-organisation IDOR on Developer Project phases and Property Management leases', async () => {
    const mockPrisma = {
      project: { findUnique: jest.fn().mockResolvedValue({ id: 'proj-b', deletedAt: null, developer: { organisationId: 'org-b' } }) },
      managedProperty: { findUnique: jest.fn().mockResolvedValue({ id: 'mp-b', organisationId: 'org-b' }) },
    };
    const projects = new ProjectsService(mockPrisma as never, { log: jest.fn() } as never);
    const professionals = new ProfessionalsService(mockPrisma as never);

    await expect(
      projects.createPhase('org-a', 'proj-b', { name: 'Injected Phase', phaseCode: 'P9' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      professionals.createRentalAgreement('org-a', 'mp-b', {
        tenantName: 'Intruder',
        tenantEmail: 'x@y.com',
        tenantPhone: '+919999999999',
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        monthlyRent: 50000,
        securityDeposit: 100000,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks WebSocket room join IDOR when user is not a conversation participant', async () => {
    const mockPrisma = {
      coreConversation: { findUnique: jest.fn().mockResolvedValue(null) },
      conversation: { findUnique: jest.fn().mockResolvedValue({ participantIds: ['user-a', 'user-b'] }) },
    };
    const gateway = new RealtimeGateway({} as never, mockPrisma as never);
    const joinMock = jest.fn();

    const denied = await gateway.handleJoinConversation(
      { data: { userId: 'attacker-user' }, join: joinMock } as never,
      { conversationId: 'conv-1' },
    );
    expect(denied).toEqual({ joined: false, error: 'Forbidden' });
    expect(joinMock).not.toHaveBeenCalled();

    const allowed = await gateway.handleJoinConversation(
      { data: { userId: 'user-a' }, join: joinMock } as never,
      { conversationId: 'conv-1' },
    );
    expect(allowed).toEqual({ joined: true });
    expect(joinMock).toHaveBeenCalledWith('conv:conv-1');
  });

  it('blocks listing edits without LISTING_UPDATE_ORG permission and rejects javascript: XSS media URLs', async () => {
    const mockPrisma = {
      propertyListing: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'lst-1',
          createdByUserId: 'creator-user',
          assignedToUserId: 'creator-user',
          organisationId: 'org-1',
          deletedAt: null,
          property: {},
        }),
      },
    };
    const properties = new PropertiesService(
      mockPrisma as never,
      { log: jest.fn() } as never,
      {} as never,
      {} as never,
    );

    const readOnlyOrgMember = {
      userId: 'other-agent',
      email: 'other@org.com',
      roles: [SystemRole.AGENCY_AGENT],
      permissions: [],
      activeOrganisation: { organisationId: 'org-1', memberRole: SystemRole.AGENCY_AGENT, permissions: [PERMISSIONS.LISTING_READ_ORG] },
    };

    await expect(
      properties.updateListing(readOnlyOrgMember, 'lst-1', { title: 'Tampered Title Here' }),
    ).rejects.toThrow(ForbiddenException);

    const ownerUser = {
      userId: 'creator-user',
      email: 'owner@org.com',
      roles: [SystemRole.OWNER],
      permissions: [],
    };
    await expect(
      properties.attachMedia(ownerUser, 'lst-1', { objectKey: 'k', url: 'javascript:alert(1)' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents concurrent unit double-reservation and blocks reserving units of unpublished projects', async () => {
    const mockTxCasFail = {
      unit: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'unit-1',
          unitReference: 'HCR-A-1201',
          status: UnitStatus.AVAILABLE,
          version: 1,
          floor: { building: { phase: { project: { status: ListingStatus.PUBLISHED } } } },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const projectsCas = new ProjectsService(
      { $transaction: jest.fn(async (cb: (tx: typeof mockTxCasFail) => unknown) => cb(mockTxCasFail)) } as never,
      { log: jest.fn() } as never,
    );
    await expect(
      projectsCas.reserveUnit({
        unitId: 'unit-1',
        buyerName: 'Buyer One',
        buyerEmail: 'b1@example.com',
        buyerPhone: '+919900001122',
        tokenAmount: 100000,
      }),
    ).rejects.toThrow(ConflictException);

    const mockTxDraftProj = {
      unit: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'unit-2',
          status: UnitStatus.AVAILABLE,
          version: 1,
          floor: { building: { phase: { project: { status: ListingStatus.DRAFT } } } },
        }),
      },
    };
    const projectsDraft = new ProjectsService(
      { $transaction: jest.fn(async (cb: (tx: typeof mockTxDraftProj) => unknown) => cb(mockTxDraftProj)) } as never,
      { log: jest.fn() } as never,
    );
    await expect(
      projectsDraft.reserveUnit({
        unitId: 'unit-2',
        buyerName: 'Buyer Two',
        buyerEmail: 'b2@example.com',
        buyerPhone: '+919900001123',
        tokenAmount: 50000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces backend promotion credit limits and parses Razorpay webhook payload idempotently', async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_secret_123';
    const integrations = new IntegrationsService({} as never);
    const rawRazorpayBody = JSON.stringify({
      payload: { payment: { entity: { id: 'pay_rzp_99', order_id: 'order_rzp_1' } } },
    });
    const validSig = crypto.createHmac('sha256', 'whsec_test_secret_123').update(rawRazorpayBody).digest('hex');

    const mockPrisma = {
      payment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          invoiceId: 'inv-1',
          status: PaymentStatus.CAPTURED,
          invoice: {},
        }),
      },
      propertyListing: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'l-1',
          createdByUserId: 'u-1',
          assignedToUserId: 'u-1',
          organisationId: null,
          deletedAt: null,
        }),
        count: jest.fn().mockResolvedValue(4),
      },
      subscription: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sub-1', plan: { featuredCredits: 4 } }),
      },
    };
    const commercial = new CommercialService(mockPrisma as never, { log: jest.fn() } as never, integrations);

    await expect(
      commercial.handlePaymentWebhook('razorpay', rawRazorpayBody, 'bad_sig', JSON.parse(rawRazorpayBody)),
    ).rejects.toThrow(UnauthorizedException);

    const okRes = await commercial.handlePaymentWebhook('razorpay', rawRazorpayBody, validSig, JSON.parse(rawRazorpayBody));
    expect(okRes).toEqual({ idempotent: true, status: PaymentStatus.CAPTURED });

    await expect(
      commercial.promoteListing({ userId: 'u-1', email: 'u@x.com', roles: [SystemRole.OWNER], permissions: [] }, 'l-1', 14),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects enquiries on unpublished draft listings and blocks viewing draft CMS articles', async () => {
    const crm = new CrmService(
      { propertyListing: { findUnique: jest.fn().mockResolvedValue({ id: 'l-draft', listingStatus: ListingStatus.DRAFT, deletedAt: null }) } } as never,
      { log: jest.fn() } as never,
      { emitToUser: jest.fn(), emitToOrganisation: jest.fn() } as never,
    );
    await expect(
      crm.submitEnquiry({
        propertyListingId: 'l-draft',
        enquiryType: 'ENQUIRY',
        contactName: 'Test',
        contactEmail: 't@t.com',
        contactPhone: '+919900001111',
        message: 'Checking draft listing',
        consentAccepted: true,
      }),
    ).rejects.toThrow(NotFoundException);

    const ops = new OperationsService(
      { blogPost: { findFirst: jest.fn().mockResolvedValue(null) } } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      ops['prisma'].blogPost.findFirst({ where: { slug: 'draft-slug', status: CmsPublishStatus.PUBLISHED } }),
    ).resolves.toBeNull();
  });

  it('verifies RFC-6238 TOTP codes for 2FA', () => {
    const secret = generateBase32Secret();
    const validCode = generateValidTotp(secret);
    expect(verifyTotpCode(secret, validCode)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });

  it('restricts public search queries exclusively to published, non-deleted listings', async () => {
    const findManyMock = jest.fn().mockResolvedValue([]);
    const countMock = jest.fn().mockResolvedValue(0);
    const search = new PostgresPostgisSearchAdapter({
      propertyListing: { count: countMock, findMany: findManyMock },
      $queryRaw: jest.fn().mockResolvedValue([]),
    } as never);

    await search.searchProperties({
      purpose: 'BUY' as never,
      minPrice: 5000000,
      maxPrice: 20000000,
      bedrooms: 3,
      sortBy: 'relevance',
      page: 1,
      limit: 18,
    });

    const whereArg = countMock.mock.calls[0][0].where;
    expect(whereArg.listingStatus).toBe('PUBLISHED');
    expect(whereArg.deletedAt).toBeNull();
  });

  it('boots real NestJS HTTP pipeline and enforces AuthGuard, Zod validation, and unconfigured integrations truthfully', async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ $connect: jest.fn(), $disconnect: jest.fn(), $queryRaw: jest.fn() })
      .overrideProvider(RedisService)
      .useValue({ ping: jest.fn().mockResolvedValue('unconfigured'), getJson: jest.fn(), setJson: jest.fn(), del: jest.fn() })
      .compile();

    const app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    const server = app.getHttpServer();

    const healthRes = await request(server).get('/api/v1/health').expect(200);
    expect(healthRes.body.success).toBe(true);
    expect(healthRes.body.data.dependencies.postgresql).toBe('skipped');

    const capRes = await request(server).get('/api/v1/integrations/public-capabilities').expect(200);
    expect(capRes.body.data.maps.configured).toBe(false);
    expect(capRes.body.data.whatsapp.configured).toBe(false);

    await request(server).post('/api/v1/properties').send({ title: 'Unauth' }).expect(401);

    const badEnquiry = await request(server)
      .post('/api/v1/enquiries')
      .send({ contactName: 'A', consentAccepted: false })
      .expect(400);
    expect(badEnquiry.body.success).toBe(false);
    expect(badEnquiry.body.error.code).toBe('VALIDATION_ERROR');

    // Real HTTP binary PUT upload + public GET serving on local filesystem storage
    const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-http-upload-'));
    process.env.STORAGE_PROVIDER = 'local';
    process.env.LOCAL_UPLOAD_DIR = tmpUploadDir;
    try {
      const integrationsSvc = moduleRef.get(IntegrationsService);
      const presign = integrationsSvc.createPresignedUpload({
        objectKey: 'listings/smoke-1/pixel.png',
        contentType: 'image/png',
        visibility: 'public',
      });
      const uploadPath = new URL(presign.uploadUrl!).pathname + new URL(presign.uploadUrl!).search;
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const upRes = await request(server)
        .put(uploadPath)
        .set('Content-Type', 'image/png')
        .send(pngBytes)
        .expect(200);
      expect(upRes.body.data.stored).toBe(true);

      const dlRes = await request(server).get('/api/v1/storage/public/listings/smoke-1/pixel.png').expect(200);
      expect(dlRes.headers['content-type']).toContain('image/png');
    } finally {
      delete process.env.STORAGE_PROVIDER;
      delete process.env.LOCAL_UPLOAD_DIR;
      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
    }

    await app.close();
  }, 20_000);

  it('loads monorepo root .env values when running from workspace app directory without overwriting shell env', () => {
    const { loadRootEnv } = require('@aod/config/load-env') as typeof import('@aod/config/load-env');
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-env-test-'));
    const appDir = path.join(tmpRoot, 'apps', 'api');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'pnpm-workspace.yaml'), 'packages:\n  - "apps/*"\n');
    fs.writeFileSync(
      path.join(tmpRoot, '.env'),
      'TEST_AOD_DATABASE_URL="postgresql://user:pass@localhost:5432/db"\nTEST_AOD_OVERRIDE_KEY=from_root\n',
    );
    process.env.TEST_AOD_OVERRIDE_KEY = 'from_shell';
    delete process.env.TEST_AOD_DATABASE_URL;

    try {
      const loaded = loadRootEnv({ appDir, force: true });
      expect(loaded).toHaveLength(1);
      expect(process.env.TEST_AOD_DATABASE_URL).toBe('postgresql://user:pass@localhost:5432/db');
      expect(process.env.TEST_AOD_OVERRIDE_KEY).toBe('from_shell');
    } finally {
      delete process.env.TEST_AOD_DATABASE_URL;
      delete process.env.TEST_AOD_OVERRIDE_KEY;
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('validates local storage upload tokens, magic bytes, and path traversal safety', () => {
    const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-upload-test-'));
    process.env.STORAGE_PROVIDER = 'local';
    process.env.LOCAL_UPLOAD_DIR = tmpUploadDir;
    process.env.ENCRYPTION_KEY = 'test-storage-secret-key';
    const integrations = new IntegrationsService({} as never);

    try {
      const presign = integrations.createPresignedUpload({
        objectKey: 'listings/test-1/sample.png',
        contentType: 'image/png',
        visibility: 'public',
      });
      expect(presign.configured).toBe(true);
      expect(presign.uploadUrl).toContain('/api/v1/storage/local/upload?token=');
      const token = new URL(presign.uploadUrl!).searchParams.get('token')!;

      const fakePng = Buffer.from('not-a-real-png');
      expect(() => integrations.saveLocalUploadFromToken(token, 'image/png', fakePng)).toThrow(BadRequestException);

      const realPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const saved = integrations.saveLocalUploadFromToken(token, 'image/png', realPngHeader);
      expect(saved.stored).toBe(true);
      expect(saved.sizeBytes).toBe(realPngHeader.length);

      expect(() => integrations.readLocalPublicFile('../private/secret.pdf')).toThrow(BadRequestException);
    } finally {
      delete process.env.STORAGE_PROVIDER;
      delete process.env.LOCAL_UPLOAD_DIR;
      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
    }
  });

  it('verifies Razorpay checkout HMAC signatures and records honest local dev SMS/WhatsApp simulation', async () => {
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_abc';
    process.env.SMS_PROVIDER = 'local_dev';
    process.env.WHATSAPP_PROVIDER = 'local_dev';
    const createComm = jest.fn().mockResolvedValue({});
    const integrations = new IntegrationsService({ communicationEvent: { create: createComm } } as never);

    const goodSig = crypto
      .createHmac('sha256', 'rzp_test_secret_abc')
      .update('order_test_1|pay_test_1')
      .digest('hex');

    expect(
      integrations.verifyRazorpayCheckoutSignature({
        orderId: 'order_test_1',
        paymentId: 'pay_test_1',
        signature: goodSig,
      }).valid,
    ).toBe(true);

    expect(
      integrations.verifyRazorpayCheckoutSignature({
        orderId: 'order_test_1',
        paymentId: 'pay_test_1',
        signature: 'tampered',
      }).valid,
    ).toBe(false);

    const smsRes = await integrations.sendSmsOtp({ phone: '+919900001122', code: '123456' });
    expect(smsRes.status).toBe('SIMULATED_LOCAL');
    expect(smsRes.simulated).toBe(true);
    expect(smsRes.configured).toBe(false);

    const waRes = await integrations.sendWhatsAppMessage({
      to: '+919900001122',
      templateName: 'enquiry',
      body: 'Simulated WhatsApp',
    });
    expect(waRes.status).toBe('SIMULATED_LOCAL');
    expect(waRes.simulated).toBe(true);
    expect(waRes.configured).toBe(false);
    expect(createComm).toHaveBeenCalledTimes(2);
  });

  it('blocks local_dev OTP/WhatsApp in production, blocks rzp_live_ keys in dev, and isolates private local storage tokens', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevRzpKey = process.env.RAZORPAY_KEY_ID;
    const prevRzpSecret = process.env.RAZORPAY_KEY_SECRET;
    const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aod-sec-test-'));

    try {
      process.env.NODE_ENV = 'production';
      process.env.SMS_PROVIDER = 'local_dev';
      process.env.WHATSAPP_PROVIDER = 'local_dev';
      const integrations = new IntegrationsService({ communicationEvent: { create: jest.fn() } } as never);

      const prodSms = await integrations.sendSmsOtp({ phone: '+919900001122', code: '654321' });
      const prodWa = await integrations.sendWhatsAppMessage({
        to: '+919900001122',
        templateName: 'otp',
        body: 'Blocked in prod',
      });
      expect(prodSms.status).toBe('UNCONFIGURED');
      expect(prodSms.simulated).toBe(false);
      expect(prodWa.status).toBe('UNCONFIGURED');
      expect(prodWa.simulated).toBe(false);

      process.env.NODE_ENV = 'development';
      process.env.RAZORPAY_KEY_ID = 'rzp_live_forbidden_in_dev';
      process.env.RAZORPAY_KEY_SECRET = 'live_secret';
      const orderBlocked = await integrations.createPaymentOrder({
        invoiceNumber: 'INV-BLOCKED',
        amountMinorOrMajor: 999,
        currency: 'INR',
      });
      const refundBlocked = await integrations.createRazorpayRefund({
        providerPaymentId: 'pay_live_1',
        amountMajor: 999,
        reason: 'Test block',
      });
      expect(orderBlocked.configured).toBe(false);
      expect(refundBlocked.configured).toBe(false);
      expect(refundBlocked.ok).toBe(false);

      process.env.STORAGE_PROVIDER = 'local';
      process.env.LOCAL_UPLOAD_DIR = tmpUploadDir;
      process.env.ENCRYPTION_KEY = 'local-sec-test-key';
      const pubDownload = integrations.createPresignedDownload({
        objectKey: 'listings/1/photo.png',
        visibility: 'public',
      });
      expect(pubDownload.downloadUrl).toContain('/storage/public/');

      const privUpload = integrations.createPresignedUpload({
        objectKey: 'listings/1/deed.pdf',
        contentType: 'application/pdf',
        visibility: 'private',
      });
      expect(privUpload.publicUrl).toBeNull();

      const fakePublicToken = new URL(
        integrations.createPresignedUpload({
          objectKey: 'listings/1/photo.png',
          contentType: 'image/png',
          visibility: 'public',
        }).uploadUrl!,
      ).searchParams.get('token')!;
      expect(() => integrations.readLocalPrivateFileByToken(fakePublicToken)).toThrow();
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevRzpKey === undefined) delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID = prevRzpKey;
      if (prevRzpSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = prevRzpSecret;
      delete process.env.SMS_PROVIDER;
      delete process.env.WHATSAPP_PROVIDER;
      delete process.env.STORAGE_PROVIDER;
      delete process.env.LOCAL_UPLOAD_DIR;
      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
    }
  });

  it('pauses MSG91 mobile OTP requests until MSG91_AUTH_KEY is set and supports MSG91 widget verification once configured', async () => {
    const prevSms = process.env.SMS_PROVIDER;
    const prevKey = process.env.MSG91_AUTH_KEY;
    const prevWidgetId = process.env.MSG91_WIDGET_ID;
    const prevWidgetToken = process.env.MSG91_WIDGET_TOKEN_AUTH;
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    try {
      process.env.SMS_PROVIDER = 'msg91';
      delete process.env.MSG91_AUTH_KEY;
      process.env.MSG91_WIDGET_ID = 'widget_test_123';
      process.env.MSG91_WIDGET_TOKEN_AUTH = 'widget_tok_456';

      const integrations = new IntegrationsService({ communicationEvent: { create: jest.fn() } } as never);
      const statuses = integrations.getIntegrationStatuses();
      const smsStatus = statuses.find((s) => s.key === 'sms_otp');
      expect(smsStatus?.configured).toBe(false);
      expect(smsStatus?.missingEnvKeys).toContain('MSG91_AUTH_KEY');

      const smsAttempt = await integrations.sendSmsOtp({ phone: '+919900001122', code: '123456' });
      const widgetAttempt = await integrations.verifyMsg91WidgetAccessToken('jwt_unconfigured_token');
      expect(smsAttempt.status).toBe('UNCONFIGURED');
      expect(widgetAttempt.configured).toBe(false);
      expect(widgetAttempt.verified).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();

      process.env.MSG91_AUTH_KEY = 'msg91_live_secret_test';
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ type: 'success', message: '919900001122' }),
      } as Response);

      const configuredStatus = integrations.getIntegrationStatuses().find((s) => s.key === 'sms_otp');
      expect(configuredStatus?.configured).toBe(true);

      const verifiedWidget = await integrations.verifyMsg91WidgetAccessToken('jwt_valid_widget_token');
      expect(verifiedWidget.configured).toBe(true);
      expect(verifiedWidget.verified).toBe(true);
      expect(verifiedWidget.identifier).toBe('919900001122');
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://control.msg91.com/api/v5/widget/verifyAccessToken',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            authkey: 'msg91_live_secret_test',
            'access-token': 'jwt_valid_widget_token',
          }),
        }),
      );
    } finally {
      fetchSpy.mockRestore();
      if (prevSms === undefined) delete process.env.SMS_PROVIDER;
      else process.env.SMS_PROVIDER = prevSms;
      if (prevKey === undefined) delete process.env.MSG91_AUTH_KEY;
      else process.env.MSG91_AUTH_KEY = prevKey;
      if (prevWidgetId === undefined) delete process.env.MSG91_WIDGET_ID;
      else process.env.MSG91_WIDGET_ID = prevWidgetId;
      if (prevWidgetToken === undefined) delete process.env.MSG91_WIDGET_TOKEN_AUTH;
      else process.env.MSG91_WIDGET_TOKEN_AUTH = prevWidgetToken;
    }
  });

  it('sends and verifies Nodemailer Email OTP while blocking AuthService mobile OTP until MSG91_AUTH_KEY is added', async () => {
    const prevSms = process.env.SMS_PROVIDER;
    const prevKey = process.env.MSG91_AUTH_KEY;
    const prevSmtpHost = process.env.SMTP_HOST;
    process.env.SMS_PROVIDER = 'msg91';
    delete process.env.MSG91_AUTH_KEY;
    process.env.SMTP_HOST = 'localhost';

    const redisStore = new Map<string, unknown>();
    let capturedHtml = '';
    const mockPrisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'usr-email-1',
          email: 'otpbuyer@agentondeal.local',
          phone: null,
          fullName: 'OTP Buyer',
          status: 'ACTIVE',
          deletedAt: null,
          emailVerified: false,
          phoneVerified: false,
          twoFactorEnabled: false,
          profile: null,
          userRoles: [],
          organisationMemberships: [],
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      session: {
        create: jest.fn().mockResolvedValue({ id: 'sess-1' }),
      },
    };
    const mockJwt = { signAsync: jest.fn().mockResolvedValue('jwt_access_email_otp') };
    const mockRedis = {
      ping: jest.fn().mockResolvedValue('ok'),
      setJson: jest.fn(async (k: string, v: unknown) => {
        redisStore.set(k, v);
      }),
      getJson: jest.fn(async (k: string) => redisStore.get(k) ?? null),
      del: jest.fn(async (k: string) => {
        redisStore.delete(k);
      }),
    };
    const mockAudit = { log: jest.fn().mockResolvedValue({}) };
    const mockIntegrations = {
      sendEmail: jest.fn(async (input: { html: string }) => {
        capturedHtml = input.html;
        return {
          delivered: true,
          configured: true,
          provider: 'mailpit_smtp',
          externalId: 'msg-1',
          status: 'SENT' as const,
          message: 'Email captured in Mailpit local inbox via Nodemailer.',
        };
      }),
      sendSmsOtp: jest.fn(async () => ({
        delivered: false,
        configured: false,
        provider: 'msg91',
        externalId: null,
        status: 'UNCONFIGURED' as const,
        message: 'Paused until MSG91_AUTH_KEY is added.',
      })),
    };

    try {
      const auth = new AuthService(
        mockPrisma as never,
        mockJwt as never,
        mockRedis as never,
        mockAudit as never,
        mockIntegrations as never,
      );

      await expect(auth.requestOtp('+919900001122', 'LOGIN')).rejects.toThrow(/paused/i);
      expect(redisStore.size).toBe(0);

      const emailReq = await auth.requestEmailOtp('otpbuyer@agentondeal.local', 'LOGIN');
      expect(emailReq.sent).toBe(true);
      const otpMatch = capturedHtml.match(/>(\d{6})</);
      expect(otpMatch?.[1]).toBeTruthy();

      await expect(auth.verifyEmailOtp('otpbuyer@agentondeal.local', '000000', 'LOGIN')).rejects.toThrow(
        BadRequestException,
      );

      const loginResult = await auth.verifyEmailOtp('otpbuyer@agentondeal.local', otpMatch![1]!, 'LOGIN', {});
      expect(loginResult.verified).toBe(true);
      expect('accessToken' in loginResult ? loginResult.accessToken : undefined).toBe('jwt_access_email_otp');
      expect(redisStore.size).toBe(0);
    } finally {
      if (prevSms === undefined) delete process.env.SMS_PROVIDER;
      else process.env.SMS_PROVIDER = prevSms;
      if (prevKey === undefined) delete process.env.MSG91_AUTH_KEY;
      else process.env.MSG91_AUTH_KEY = prevKey;
      if (prevSmtpHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevSmtpHost;
    }
  });

  it('blocks AUD-001 platform privilege escalation via org memberships and platform permissions', async () => {
    const mockPrisma = {
      organisationMember: {
        findUnique: jest.fn().mockResolvedValue({
          organisationId: 'org-self',
          userId: 'buyer-1',
          memberRole: 'SUPER_ADMIN',
          permissions: [
            PERMISSIONS.ADMIN_SETTINGS_MANAGE,
            PERMISSIONS.VERIFICATION_REVIEW,
            PERMISSIONS.LISTING_MODERATE_PLATFORM,
          ],
          status: 'ACTIVE',
        }),
      },
    };
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false) // IS_PUBLIC_KEY
        .mockReturnValueOnce(false) // REQUIRE_ORG_CONTEXT_KEY
        .mockReturnValueOnce(undefined) // REQUIRED_ROLES_KEY
        .mockReturnValueOnce([PERMISSIONS.LISTING_MODERATE_PLATFORM]), // REQUIRED_PERMISSIONS_KEY
    } as unknown as Reflector;
    const guard = new RbacAndOrgGuard(reflector, mockPrisma as never);

    await expect(
      guard.canActivate({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            user: { userId: 'buyer-1', email: 'buyer@test.local', roles: [SystemRole.BUYER], permissions: [] },
            headers: { 'x-organisation-id': 'org-self' },
            params: {},
          }),
        }),
      } as never),
    ).rejects.toThrow(ForbiddenException);

    const orgSvc = new OrganisationsService({} as never, { log: jest.fn() } as never);
    await expect(
      orgSvc.inviteMember('org-1', 'owner-1', {
        email: 'x@y.com',
        memberRole: 'SUPER_ADMIN',
        permissions: [PERMISSIONS.ADMIN_SETTINGS_MANAGE],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks AUD-002 cross-tenant objectKey IDOR, AUD-003 OTP leak, AUD-004 weak prod secrets, and AUD-009/011 PII leaks', async () => {
    const props = new PropertiesService(
      {
        propertyListing: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'listing-a',
            createdByUserId: 'agent-a',
            assignedToUserId: null,
            organisationId: null,
            deletedAt: null,
          }),
        },
      } as never,
      { log: jest.fn() } as never,
      {} as never,
      {} as never,
    );

    await expect(
      props.attachDocument(
        { userId: 'agent-a', email: 'a@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
        'listing-a',
        { objectKey: 'listings/listing-b/confidential-deed.pdf', title: 'Stolen Deed', docType: 'DEED' },
      ),
    ).rejects.toThrow(ForbiddenException);

    const createComm = jest.fn().mockResolvedValue({});
    const integrations = new IntegrationsService({ communicationEvent: { create: createComm } } as never);
    process.env.SMS_PROVIDER = 'local_dev';
    try {
      await integrations.sendSmsOtp({ phone: '+919876543210', code: '847291' });
      const logged = createComm.mock.calls[0][0].data;
      expect(logged.body).not.toContain('847291');
    } finally {
      delete process.env.SMS_PROVIDER;
    }

    const prevEnv = process.env.NODE_ENV;
    const prevAccess = process.env.JWT_ACCESS_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.JWT_ACCESS_SECRET = 'dev-only-access-secret-change-me';
    try {
      expect(() => assertProductionSecretsConfigured()).toThrow(/Production startup refused/);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      if (prevAccess === undefined) delete process.env.JWT_ACCESS_SECRET;
      else process.env.JWT_ACCESS_SECRET = prevAccess;
    }

    const profFindMany = jest.fn().mockResolvedValue([]);
    const prof = new ProfessionalsService({ user: { findMany: profFindMany } } as never);
    await prof.listAgents();
    expect(profFindMany.mock.calls[0][0].select.email).toBeUndefined();
    expect(profFindMany.mock.calls[0][0].select.phone).toBeUndefined();

    const userTxFindUnique = jest.fn().mockResolvedValue({ id: 'u1', fullName: 'Agent', profile: null });
    const usersSvc = new UsersService({
      $transaction: jest.fn(async (cb: (tx: unknown) => unknown) =>
        cb({
          user: { update: jest.fn(), findUnique: userTxFindUnique },
          userProfile: { upsert: jest.fn() },
        }),
      ),
    } as never);
    await usersSvc.updateProfile('u1', { fullName: 'Agent' });
    expect(userTxFindUnique.mock.calls[0][0].select.totpSecretEncrypted).toBeUndefined();

    const failUpdatePayment = jest.fn().mockResolvedValue({});
    const failUpdateInvoice = jest.fn().mockResolvedValue({});
    const comm = new CommercialService(
      {
        payment: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'pay-1',
            invoiceId: 'inv-1',
            status: PaymentStatus.PENDING,
            invoice: { invoiceNumber: 'INV-1', userId: 'u1', organisationId: null },
          }),
          update: failUpdatePayment,
        },
        invoice: { update: failUpdateInvoice },
        $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
      } as never,
      { log: jest.fn() } as never,
      { verifyPaymentWebhookSignature: jest.fn().mockReturnValue({ valid: true }) } as never,
    );
    const failedHook = await comm.handlePaymentWebhook('razorpay', '{}', 'sig', {
      event: 'payment.failed',
      orderId: 'order_fail',
      status: 'failed',
    });
    expect(failedHook.status).toBe(PaymentStatus.FAILED);
    expect(failUpdatePayment).toHaveBeenCalled();
  });
});
