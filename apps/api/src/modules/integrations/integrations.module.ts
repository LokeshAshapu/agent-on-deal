import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Patch,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import nodemailer from 'nodemailer';
import type { IntegrationStatusItem } from '@aod/types';
import { PERMISSIONS, SystemRole } from '@aod/types';
import { updateIntegrationSettingSchema } from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  Public,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { getStorageSigningSecret } from '../../common/env/secrets';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

export interface PresignedUploadResult {
  configured: boolean;
  provider: string;
  objectKey: string;
  uploadUrl: string | null;
  publicUrl: string | null;
  headers: Record<string, string>;
  message: string;
}

export interface PaymentOrderResult {
  configured: boolean;
  provider: string;
  isTestMode?: boolean;
  orderId: string | null;
  checkoutPayload: Record<string, unknown> | null;
  message: string;
}

export interface DeliveryAttemptResult {
  delivered: boolean;
  configured: boolean;
  simulated?: boolean;
  provider: string;
  externalId: string | null;
  status: 'SENT' | 'SIMULATED_LOCAL' | 'UNCONFIGURED' | 'FAILED';
  message: string;
}

interface LocalTokenPayload {
  key: string;
  visibility: 'public' | 'private';
  contentType?: string;
  action: 'upload' | 'download';
  exp: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
};

function matchesMagicBytes(buf: Buffer, contentType: string): boolean {
  if (buf.length < 4) return false;
  if (contentType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (contentType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (contentType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (contentType === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (contentType === 'video/mp4') {
    return buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private getSigningSecret(): string {
    return getStorageSigningSecret();
  }

  private redactSensitiveBody(body?: string): string | null {
    if (!body) return null;
    return body
      .replace(/token=[A-Za-z0-9._-]+/gi, 'token=[REDACTED]')
      .replace(/\b(\d{6})\b/g, '[OTP_REDACTED]')
      .slice(0, 4000);
  }

  private getLocalUploadRoot(): string {
    const dir = process.env.LOCAL_UPLOAD_DIR || './uploads';
    if (path.isAbsolute(dir)) {
      return dir;
    }
    let current = process.cwd();
    while (true) {
      if (fs.existsSync(path.join(current, 'pnpm-workspace.yaml'))) {
        return path.resolve(current, dir);
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return path.resolve(process.cwd(), dir);
      }
      current = parent;
    }
  }

  private signLocalToken(payload: LocalTokenPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', this.getSigningSecret()).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyLocalToken(token: string, expectedAction: 'upload' | 'download'): LocalTokenPayload {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException({ code: 'INVALID_STORAGE_TOKEN', message: 'Malformed storage token' });
    }
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', this.getSigningSecret())
      .update(encoded!)
      .digest('base64url');
    const actualBuf = Buffer.from(sig!, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      throw new UnauthorizedException({ code: 'INVALID_STORAGE_TOKEN', message: 'Invalid storage token signature' });
    }
    const parsed = JSON.parse(Buffer.from(encoded!, 'base64url').toString('utf8')) as LocalTokenPayload;
    if (parsed.action !== expectedAction || parsed.exp < Date.now()) {
      throw new UnauthorizedException({ code: 'EXPIRED_STORAGE_TOKEN', message: 'Storage token expired' });
    }
    return parsed;
  }

  private resolveSafeLocalPath(visibility: 'public' | 'private', objectKey: string): string {
    const clean = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean || clean.includes('..') || /[^a-zA-Z0-9/._-]/.test(clean)) {
      throw new BadRequestException({ code: 'INVALID_OBJECT_KEY', message: 'Unsafe storage object key' });
    }
    const baseDir = path.resolve(this.getLocalUploadRoot(), visibility);
    const fullPath = path.resolve(baseDir, clean);
    if (!fullPath.startsWith(baseDir + path.sep)) {
      throw new ForbiddenException('Path traversal rejected');
    }
    return fullPath;
  }

  private async logCommunicationEvent(input: {
    leadId?: string;
    channel: string;
    provider: string;
    recipient: string;
    subject?: string;
    body?: string;
    isSimulated?: boolean;
    metadataJson?: Record<string, unknown>;
    deliveryStatus: string;
    externalId?: string | null;
    errorMessage?: string | null;
  }) {
    if (!this.prisma || typeof (this.prisma as { communicationEvent?: unknown }).communicationEvent !== 'object') {
      return;
    }
    try {
      await this.prisma.communicationEvent.create({
        data: {
          leadId: input.leadId ?? null,
          channel: input.channel,
          provider: input.provider,
          recipient: input.recipient,
          subject: input.subject ?? null,
          body: this.redactSensitiveBody(input.body),
          isSimulated: input.isSimulated ?? false,
          metadataJson: (input.metadataJson ?? undefined) as never,
          deliveryStatus: input.deliveryStatus,
          externalId: input.externalId ?? null,
          errorMessage: input.errorMessage ?? null,
        },
      });
    } catch (err) {
      this.logger.warn(`Unable to persist CommunicationEvent: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  getIntegrationStatuses(): IntegrationStatusItem[] {
    const r2Configured = Boolean(
      process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY,
    );
    const storageProvider = process.env.STORAGE_PROVIDER || (r2Configured ? 'r2' : '');
    const localStorageEnabled = storageProvider === 'local';

    const isProduction = process.env.NODE_ENV === 'production';
    const paymentProvider = process.env.PAYMENT_PROVIDER || 'razorpay';
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID || '';
    const liveKeyBlockedInDev = !isProduction && paymentProvider === 'razorpay' && razorpayKeyId.startsWith('rzp_live_');
    const razorpayOk = Boolean(razorpayKeyId && process.env.RAZORPAY_KEY_SECRET) && !liveKeyBlockedInDev;
    const razorpayIsTest = razorpayKeyId.startsWith('rzp_test_');
    const cashfreeOk = Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);
    const paymentConfigured = paymentProvider === 'cashfree' ? cashfreeOk : razorpayOk;

    const mapsProvider = process.env.MAPS_PROVIDER || 'mapbox';
    const osmEnabled = mapsProvider === 'osm';
    const mapsConfigured = osmEnabled
      ? true
      : mapsProvider === 'google_maps'
        ? Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)
        : Boolean(process.env.NEXT_PUBLIC_MAPBOX_TOKEN);

    const emailProvider = process.env.EMAIL_PROVIDER || 'smtp';
    const smtpHost = process.env.SMTP_HOST || '';
    const smtpConfigured = Boolean(
      smtpHost &&
        (smtpHost === 'localhost' ||
          smtpHost === '127.0.0.1' ||
          smtpHost === 'mailpit' ||
          (process.env.SMTP_USER && process.env.SMTP_PASS)),
    );
    const emailConfigured =
      emailProvider === 'resend' ? Boolean(process.env.RESEND_API_KEY) : smtpConfigured;

    const smsProvider = process.env.SMS_PROVIDER || 'msg91';
    const smsLocalDev = !isProduction && smsProvider === 'local_dev';
    const msg91HasAuthKey = Boolean(process.env.MSG91_AUTH_KEY?.trim());
    const msg91HasWidget = Boolean(
      process.env.MSG91_WIDGET_ID?.trim() && process.env.MSG91_WIDGET_TOKEN_AUTH?.trim(),
    );
    const msg91HasTemplate = Boolean(process.env.MSG91_TEMPLATE_ID?.trim());
    const smsConfigured =
      smsProvider === 'msg91' ? msg91HasAuthKey && (msg91HasWidget || msg91HasTemplate) : false;

    const whatsappProvider = process.env.WHATSAPP_PROVIDER || 'meta_cloud';
    const whatsappLocalDev = !isProduction && whatsappProvider === 'local_dev';
    const whatsappConfigured = Boolean(
      whatsappProvider === 'meta_cloud' &&
        process.env.WHATSAPP_PHONE_NUMBER_ID &&
        process.env.WHATSAPP_ACCESS_TOKEN,
    );

    const meiliConfigured =
      process.env.SEARCH_ENGINE === 'meilisearch' && Boolean(process.env.MEILISEARCH_HOST);

    const googleAuthConfigured = Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    );

    return [
      {
        key: 'cloudflare_r2',
        provider: localStorageEnabled ? 'Local Filesystem Storage (Dev)' : 'Cloudflare R2',
        category: 'storage',
        configured: localStorageEnabled ? true : r2Configured,
        mode: localStorageEnabled ? 'sandbox' : r2Configured ? 'live' : 'unconfigured',
        missingEnvKeys: r2Configured
          ? []
          : ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
        message: localStorageEnabled
          ? `Local storage active under ${process.env.LOCAL_UPLOAD_DIR || './uploads'} (Cloudflare R2 optional).`
          : r2Configured
            ? 'Cloudflare R2 signed upload URLs enabled.'
            : 'Storage unconfigured: set STORAGE_PROVIDER=local for development or supply Cloudflare R2 credentials.',
      },
      {
        key: 'payment_gateway',
        provider: paymentProvider === 'cashfree' ? 'Cashfree Payments' : 'Razorpay',
        category: 'payment',
        configured: paymentConfigured,
        mode: paymentConfigured ? (razorpayIsTest || paymentProvider === 'cashfree' ? 'sandbox' : 'live') : 'unconfigured',
        missingEnvKeys: paymentConfigured
          ? []
          : paymentProvider === 'cashfree'
            ? ['CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_WEBHOOK_SECRET']
            : ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
        message: liveKeyBlockedInDev
          ? 'Live Razorpay keys (rzp_live_*) are blocked outside NODE_ENV=production. Use Test Mode rzp_test_* keys.'
          : paymentConfigured
            ? paymentProvider === 'razorpay'
              ? `Razorpay ${razorpayIsTest ? 'TEST MODE' : 'API'} active with server-side signature & webhook HMAC verification.`
              : 'Cashfree checkout & HMAC webhook verification active.'
            : 'Razorpay credentials missing; add Test Mode keys (rzp_test_...) in .env to enable checkout.',
      },
      {
        key: 'maps_engine',
        provider: osmEnabled
          ? 'OpenStreetMap + Leaflet'
          : mapsProvider === 'google_maps'
            ? 'Google Maps Platform'
            : 'Mapbox',
        category: 'maps',
        configured: mapsConfigured,
        mode: mapsConfigured ? 'live' : 'unconfigured',
        missingEnvKeys: mapsConfigured
          ? []
          : [mapsProvider === 'google_maps' ? 'NEXT_PUBLIC_GOOGLE_MAPS_API_KEY' : 'NEXT_PUBLIC_MAPBOX_TOKEN'],
        message: osmEnabled
          ? 'OpenStreetMap Leaflet rendering and local PostgreSQL alias/locality search active.'
          : mapsConfigured
            ? 'External map tile & geocoding adapter active.'
            : 'Map tile credentials not set; set MAPS_PROVIDER=osm or add Mapbox/Google Maps API keys.',
      },
      {
        key: 'transactional_email',
        provider:
          emailProvider === 'resend'
            ? 'Resend'
            : smtpHost === 'localhost' || smtpHost === '127.0.0.1' || smtpHost === 'mailpit'
              ? 'Nodemailer Local SMTP (Mailpit)'
              : 'Nodemailer SMTP',
        category: 'email',
        configured: emailConfigured,
        mode: emailConfigured ? (smtpHost === 'localhost' || smtpHost === '127.0.0.1' || smtpHost === 'mailpit' ? 'sandbox' : 'live') : 'unconfigured',
        missingEnvKeys: emailConfigured
          ? []
          : emailProvider === 'resend'
            ? ['RESEND_API_KEY']
            : ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
        message: emailConfigured
          ? smtpHost === 'localhost' || smtpHost === '127.0.0.1' || smtpHost === 'mailpit'
            ? `Nodemailer SMTP active via local Mailpit (${smtpHost}:${process.env.SMTP_PORT || '1025'}).`
            : 'Free Nodemailer SMTP transactional email & Email OTP delivery enabled.'
          : 'Nodemailer SMTP credentials missing; email delivery & Email OTP recorded as UNCONFIGURED.',
      },
      {
        key: 'sms_otp',
        provider: smsLocalDev ? 'Local SMS Dev Log (Simulated)' : 'MSG91 (msg91.com)',
        category: 'sms',
        configured: smsConfigured,
        mode: smsConfigured ? 'live' : smsLocalDev ? 'sandbox' : 'unconfigured',
        missingEnvKeys: smsConfigured
          ? []
          : [
              ...(!msg91HasAuthKey ? ['MSG91_AUTH_KEY'] : []),
              ...(!msg91HasWidget && !msg91HasTemplate ? ['MSG91_WIDGET_ID', 'MSG91_WIDGET_TOKEN_AUTH'] : []),
            ],
        message: smsConfigured
          ? 'MSG91 Mobile OTP service active.'
          : smsLocalDev
            ? 'Local SMS simulation active: OTPs stored as SIMULATED_LOCAL in Super Admin Dev Inbox (not sent to mobile carriers).'
            : 'Mobile OTP requests are paused until MSG91_AUTH_KEY (with MSG91 widget or template config) is added in .env.',
      },
      {
        key: 'whatsapp_business',
        provider: whatsappLocalDev ? 'Local WhatsApp Dev Log (Simulated)' : 'Meta WhatsApp Cloud API',
        category: 'whatsapp',
        configured: whatsappConfigured,
        mode: whatsappConfigured ? 'live' : whatsappLocalDev ? 'sandbox' : 'unconfigured',
        missingEnvKeys: whatsappConfigured
          ? []
          : ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'],
        message: whatsappConfigured
          ? 'Live WhatsApp Cloud API notifications enabled.'
          : whatsappLocalDev
            ? 'WhatsApp Cloud API unconfigured; outbound messages logged strictly as SIMULATED_LOCAL in Super Admin Dev Inbox.'
            : 'WhatsApp credentials missing; WhatsApp notifications unavailable.',
      },
      {
        key: 'search_engine',
        provider: meiliConfigured ? 'Meilisearch' : 'PostgreSQL + PostGIS FTS',
        category: 'search',
        configured: true,
        mode: 'live',
        missingEnvKeys: [],
        message: meiliConfigured
          ? 'Meilisearch search adapter configured.'
          : 'PostgreSQL indexed full-text + PostGIS geospatial search engine active.',
      },
      {
        key: 'google_oauth',
        provider: 'Google Sign-In',
        category: 'oauth',
        configured: googleAuthConfigured,
        mode: googleAuthConfigured ? 'live' : 'unconfigured',
        missingEnvKeys: googleAuthConfigured ? [] : ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        message: googleAuthConfigured
          ? 'Google OAuth sign-in available.'
          : 'Google OAuth keys missing; email/password authentication remains active.',
      },
    ];
  }

  createPresignedUpload(input: {
    objectKey: string;
    contentType: string;
    visibility: 'public' | 'private';
  }): PresignedUploadResult {
    const r2Configured = Boolean(
      process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY,
    );
    const storageProvider = process.env.STORAGE_PROVIDER || (r2Configured ? 'r2' : '');

    if (storageProvider === 'local') {
      const cleanKey = input.objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
      const token = this.signLocalToken({
        key: cleanKey,
        visibility: input.visibility,
        contentType: input.contentType,
        action: 'upload',
        exp: Date.now() + 15 * 60 * 1000,
      });
      const apiBase = (process.env.API_PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
      return {
        configured: true,
        provider: 'local_filesystem',
        objectKey: cleanKey,
        uploadUrl: `${apiBase}/api/v1/storage/local/upload?token=${encodeURIComponent(token)}`,
        publicUrl: input.visibility === 'public' ? `${apiBase}/api/v1/storage/public/${cleanKey}` : null,
        headers: { 'Content-Type': input.contentType },
        message: 'Local filesystem signed upload URL generated (valid for 15 minutes).',
      };
    }

    return this.createR2PresignedUpload(input);
  }

  createPresignedDownload(input: { objectKey: string; visibility: 'public' | 'private' }) {
    const r2Configured = Boolean(
      process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY,
    );
    const storageProvider = process.env.STORAGE_PROVIDER || (r2Configured ? 'r2' : '');

    if (storageProvider === 'local') {
      const cleanKey = input.objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
      const apiBase = (process.env.API_PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
      if (input.visibility === 'public') {
        return {
          configured: true,
          provider: 'local_filesystem',
          downloadUrl: `${apiBase}/api/v1/storage/public/${cleanKey}`,
          message: 'Local public storage download URL resolved.',
        };
      }
      const token = this.signLocalToken({
        key: cleanKey,
        visibility: 'private',
        action: 'download',
        exp: Date.now() + 5 * 60 * 1000,
      });
      return {
        configured: true,
        provider: 'local_filesystem',
        downloadUrl: `${apiBase}/api/v1/storage/private/download?token=${encodeURIComponent(token)}`,
        message: 'Protected local private document download URL generated (valid for 5 minutes).',
      };
    }

    return this.createR2PresignedDownload(input);
  }

  saveLocalUploadFromToken(token: string, contentTypeHeader: string | undefined, payload: Buffer) {
    const claims = this.verifyLocalToken(token, 'upload');
    if (!Buffer.isBuffer(payload) || payload.length === 0) {
      throw new BadRequestException({ code: 'EMPTY_UPLOAD', message: 'Upload body is empty' });
    }
    if (payload.length > 25 * 1024 * 1024) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: 'Upload exceeds 25 MB limit' });
    }
    const declaredType = (claims.contentType || contentTypeHeader || '').split(';')[0]!.trim();
    if (!matchesMagicBytes(payload, declaredType)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_SIGNATURE',
        message: `Uploaded file bytes do not match declared MIME type (${declaredType})`,
      });
    }
    const targetPath = this.resolveSafeLocalPath(claims.visibility, claims.key);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, payload);
    const apiBase = (process.env.API_PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
    return {
      stored: true,
      provider: 'local_filesystem',
      objectKey: claims.key,
      sizeBytes: payload.length,
      url: claims.visibility === 'public' ? `${apiBase}/api/v1/storage/public/${claims.key}` : null,
    };
  }

  readLocalPublicFile(objectKey: string): { filePath: string; contentType: string } {
    const filePath = this.resolveSafeLocalPath('public', objectKey);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Stored file not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    return { filePath, contentType: MIME_BY_EXT[ext] || 'application/octet-stream' };
  }

  readLocalPrivateFileByToken(token: string): { filePath: string; contentType: string; fileName: string } {
    const claims = this.verifyLocalToken(token, 'download');
    if (claims.visibility !== 'private') {
      throw new ForbiddenException('Private document download token required');
    }
    const filePath = this.resolveSafeLocalPath('private', claims.key);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Private stored document not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    return {
      filePath,
      contentType: claims.contentType || MIME_BY_EXT[ext] || 'application/octet-stream',
      fileName: path.basename(filePath),
    };
  }

  /**
   * Generates AWS SigV4 presigned PUT URL for Cloudflare R2 when credentials are configured.
   */
  createR2PresignedUpload(input: {
    objectKey: string;
    contentType: string;
    visibility: 'public' | 'private';
  }): PresignedUploadResult {
    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKey = process.env.R2_ACCESS_KEY_ID;
    const secretKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucket =
      input.visibility === 'private'
        ? process.env.R2_BUCKET_PRIVATE || 'aod-private-docs'
        : process.env.R2_BUCKET_PUBLIC || 'aod-public-media';

    if (!accountId || !accessKey || !secretKey) {
      return {
        configured: false,
        provider: 'cloudflare_r2',
        objectKey: input.objectKey,
        uploadUrl: null,
        publicUrl: null,
        headers: {},
        message:
          'Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) are not configured.',
      };
    }

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';
    const host = `${accountId}.r2.cloudflarestorage.com`;
    const cleanKey = input.objectKey.replace(/^\/+/, '');
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const query = new URLSearchParams({
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${accessKey}/${credentialScope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': '900',
      'X-Amz-SignedHeaders': 'content-type;host',
    });

    const canonicalHeaders = `content-type:${input.contentType}\nhost:${host}\n`;
    const canonicalRequest = [
      'PUT',
      `/${bucket}/${cleanKey}`,
      query.toString(),
      canonicalHeaders,
      'content-type;host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const hmac = (key: crypto.BinaryLike, data: string) =>
      crypto.createHmac('sha256', key).update(data).digest();

    const kDate = hmac(`AWS4${secretKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    query.set('X-Amz-Signature', signature);
    const uploadUrl = `https://${host}/${bucket}/${cleanKey}?${query.toString()}`;
    const publicBase = process.env.R2_PUBLIC_BASE_URL?.replace(/\/$/, '');

    return {
      configured: true,
      provider: 'cloudflare_r2',
      objectKey: cleanKey,
      uploadUrl,
      publicUrl: input.visibility === 'public' && publicBase ? `${publicBase}/${cleanKey}` : null,
      headers: { 'Content-Type': input.contentType },
      message: 'Presigned R2 upload URL generated (valid for 15 minutes).',
    };
  }

  createR2PresignedDownload(input: { objectKey: string; visibility: 'public' | 'private' }) {
    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKey = process.env.R2_ACCESS_KEY_ID;
    const secretKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucket =
      input.visibility === 'private'
        ? process.env.R2_BUCKET_PRIVATE || 'aod-private-docs'
        : process.env.R2_BUCKET_PUBLIC || 'aod-public-media';

    if (!accountId || !accessKey || !secretKey) {
      return {
        configured: false,
        provider: 'cloudflare_r2',
        downloadUrl: null,
        message: 'Cloudflare R2 credentials are not configured.',
      };
    }

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';
    const host = `${accountId}.r2.cloudflarestorage.com`;
    const cleanKey = input.objectKey.replace(/^\/+/, '');
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const query = new URLSearchParams({
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${accessKey}/${credentialScope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': '300',
      'X-Amz-SignedHeaders': 'host',
    });

    const canonicalRequest = [
      'GET',
      `/${bucket}/${cleanKey}`,
      query.toString(),
      `host:${host}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const hmac = (key: crypto.BinaryLike, data: string) =>
      crypto.createHmac('sha256', key).update(data).digest();
    const kDate = hmac(`AWS4${secretKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    query.set('X-Amz-Signature', signature);
    return {
      configured: true,
      provider: 'cloudflare_r2',
      downloadUrl: `https://${host}/${bucket}/${cleanKey}?${query.toString()}`,
      message: 'Signed private document download URL generated (valid for 5 minutes).',
    };
  }

  verifyPaymentWebhookSignature(
    provider: 'razorpay' | 'cashfree',
    rawBody: string,
    signatureHeader: string | undefined,
  ): { valid: boolean; reason?: string } {
    if (!signatureHeader) {
      return { valid: false, reason: 'Missing webhook signature header' };
    }
    const secret =
      provider === 'cashfree'
        ? process.env.CASHFREE_WEBHOOK_SECRET
        : process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!secret) {
      return {
        valid: false,
        reason: `${provider.toUpperCase()} webhook secret is not configured on the server`,
      };
    }

    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(signatureHeader, 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return { valid: false, reason: 'Webhook signature length mismatch' };
    }
    const valid = crypto.timingSafeEqual(expectedBuf, actualBuf);
    return valid ? { valid: true } : { valid: false, reason: 'Invalid webhook HMAC signature' };
  }

  verifyRazorpayCheckoutSignature(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): { valid: boolean; reason?: string } {
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return { valid: false, reason: 'RAZORPAY_KEY_SECRET is not configured on the server' };
    }
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${input.orderId}|${input.paymentId}`)
      .digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(input.signature, 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return { valid: false, reason: 'Razorpay payment signature length mismatch' };
    }
    return crypto.timingSafeEqual(expectedBuf, actualBuf)
      ? { valid: true }
      : { valid: false, reason: 'Invalid Razorpay payment signature' };
  }

  async createPaymentOrder(input: {
    invoiceNumber: string;
    amountMinorOrMajor: number;
    currency: string;
  }): Promise<PaymentOrderResult> {
    const provider = process.env.PAYMENT_PROVIDER === 'cashfree' ? 'cashfree' : 'razorpay';
    if (provider === 'razorpay') {
      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        return {
          configured: false,
          provider: 'razorpay',
          isTestMode: true,
          orderId: null,
          checkoutPayload: null,
          message:
            'Razorpay Test Mode credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured in .env.',
        };
      }
      if (keyId.startsWith('rzp_live_') && process.env.NODE_ENV !== 'production') {
        return {
          configured: false,
          provider: 'razorpay',
          isTestMode: false,
          orderId: null,
          checkoutPayload: null,
          message: 'Live Razorpay keys (rzp_live_) are blocked in local development. Use rzp_test_ keys.',
        };
      }
      const isTestMode = keyId.startsWith('rzp_test_');
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(input.amountMinorOrMajor * 100),
          currency: input.currency.toUpperCase(),
          receipt: input.invoiceNumber,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        return {
          configured: true,
          provider: 'razorpay',
          isTestMode,
          orderId: null,
          checkoutPayload: null,
          message: `Razorpay order creation failed: ${errText}`,
        };
      }
      const order = (await res.json()) as { id: string; amount: number; currency: string };
      return {
        configured: true,
        provider: 'razorpay',
        isTestMode,
        orderId: order.id,
        checkoutPayload: {
          keyId,
          orderId: order.id,
          amount: order.amount,
          currency: order.currency,
          isTestMode,
        },
        message: isTestMode ? 'Razorpay Test Mode order created.' : 'Razorpay order created.',
      };
    }

    const appId = process.env.CASHFREE_APP_ID;
    const secretKey = process.env.CASHFREE_SECRET_KEY;
    if (!appId || !secretKey) {
      return {
        configured: false,
        provider: 'cashfree',
        orderId: null,
        checkoutPayload: null,
        message: 'Cashfree credentials (CASHFREE_APP_ID, CASHFREE_SECRET_KEY) are not configured.',
      };
    }
    return {
      configured: true,
      provider: 'cashfree',
      isTestMode: process.env.CASHFREE_ENV !== 'production',
      orderId: `cf_${input.invoiceNumber}`,
      checkoutPayload: { appId, env: process.env.CASHFREE_ENV || 'sandbox', orderId: `cf_${input.invoiceNumber}` },
      message: 'Cashfree adapter initialized.',
    };
  }

  async createRazorpayRefund(input: { providerPaymentId: string; amountMajor: number; reason: string }) {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return {
        configured: false,
        ok: false,
        refundId: null,
        message: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required for Razorpay refunds.',
      };
    }
    if (keyId.startsWith('rzp_live_') && process.env.NODE_ENV !== 'production') {
      return {
        configured: false,
        ok: false,
        refundId: null,
        message: 'Live Razorpay keys (rzp_live_) are blocked outside NODE_ENV=production. Use rzp_test_ keys.',
      };
    }
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(input.amountMajor * 100),
        notes: { reason: input.reason },
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      return {
        configured: true,
        ok: false,
        refundId: null,
        message: `Razorpay refund API error: ${text}`,
      };
    }
    const json = (await res.json()) as { id: string };
    return {
      configured: true,
      ok: true,
      refundId: json.id,
      message: 'Razorpay refund initiated successfully.',
    };
  }

  async sendEmail(input: {
    to: string;
    subject: string;
    html: string;
    leadId?: string;
    metadata?: Record<string, unknown>;
    logBodyOverride?: string;
  }): Promise<DeliveryAttemptResult> {
    const auditBody = input.logBodyOverride ?? input.html;
    const provider = process.env.EMAIL_PROVIDER === 'resend' ? 'resend' : 'smtp';
    if (provider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY;
      if (!apiKey) {
        await this.logCommunicationEvent({
          leadId: input.leadId,
          channel: 'EMAIL',
          provider: 'resend',
          recipient: input.to,
          subject: input.subject,
          body: auditBody,
          deliveryStatus: 'UNCONFIGURED',
          errorMessage: 'RESEND_API_KEY missing',
        });
        return {
          delivered: false,
          configured: false,
          provider: 'resend',
          externalId: null,
          status: 'UNCONFIGURED',
          message: 'RESEND_API_KEY is not configured.',
        };
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'AGENT ON DEAL <no-reply@agentondeal.local>',
          to: [input.to],
          subject: input.subject,
          html: input.html,
        }),
      });
      const data = res.ok ? ((await res.json()) as { id?: string }) : {};
      const status = res.ok ? 'SENT' : 'FAILED';
      await this.logCommunicationEvent({
        leadId: input.leadId,
        channel: 'EMAIL',
        provider: 'resend',
        recipient: input.to,
        subject: input.subject,
        body: auditBody,
        deliveryStatus: status,
        externalId: data.id || null,
        errorMessage: res.ok ? null : `Resend HTTP ${res.status}`,
      });
      return {
        delivered: res.ok,
        configured: true,
        provider: 'resend',
        externalId: data.id || null,
        status,
        message: res.ok ? 'Email queued via Resend.' : `Resend HTTP ${res.status}`,
      };
    }

    const smtpHost = process.env.SMTP_HOST;
    const isLocalMailpit = smtpHost === 'localhost' || smtpHost === '127.0.0.1' || smtpHost === 'mailpit';
    if (!smtpHost || (!isLocalMailpit && (!process.env.SMTP_USER || !process.env.SMTP_PASS))) {
      await this.logCommunicationEvent({
        leadId: input.leadId,
        channel: 'EMAIL',
        provider: 'smtp',
        recipient: input.to,
        subject: input.subject,
        body: auditBody,
        deliveryStatus: 'UNCONFIGURED',
        errorMessage: 'SMTP credentials missing',
      });
      return {
        delivered: false,
        configured: false,
        provider: 'smtp',
        externalId: null,
        status: 'UNCONFIGURED',
        message: 'SMTP credentials are not configured.',
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 1025),
        secure: process.env.SMTP_SECURE === 'true',
        ...(process.env.SMTP_USER && process.env.SMTP_PASS
          ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }
          : {}),
      });
      const info = await transporter.sendMail({
        from: process.env.EMAIL_FROM || 'AGENT ON DEAL <no-reply@agentondeal.local>',
        to: input.to,
        subject: input.subject,
        html: input.html,
      });
      const providerLabel = isLocalMailpit ? 'mailpit_smtp' : 'smtp';
      await this.logCommunicationEvent({
        leadId: input.leadId,
        channel: 'EMAIL',
        provider: providerLabel,
        recipient: input.to,
        subject: input.subject,
        body: auditBody,
        isSimulated: false,
        metadataJson: input.metadata,
        deliveryStatus: 'SENT',
        externalId: info.messageId || null,
      });
      return {
        delivered: true,
        configured: true,
        simulated: false,
        provider: providerLabel,
        externalId: info.messageId || null,
        status: 'SENT',
        message: isLocalMailpit
          ? 'Email captured in Mailpit local inbox via Nodemailer.'
          : 'Email delivered via Nodemailer SMTP.',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
      await this.logCommunicationEvent({
        leadId: input.leadId,
        channel: 'EMAIL',
        provider: isLocalMailpit ? 'mailpit_smtp' : 'smtp',
        recipient: input.to,
        subject: input.subject,
        body: auditBody,
        deliveryStatus: 'FAILED',
        errorMessage: msg,
      });
      return {
        delivered: false,
        configured: true,
        provider: isLocalMailpit ? 'mailpit_smtp' : 'smtp',
        externalId: null,
        status: 'FAILED',
        message: msg,
      };
    }
  }

  async sendSmsOtp(input: { phone: string; code: string; leadId?: string }): Promise<DeliveryAttemptResult> {
    const provider = process.env.SMS_PROVIDER || 'msg91';
    if (provider === 'local_dev') {
      if (process.env.NODE_ENV === 'production') {
        return {
          delivered: false,
          configured: false,
          simulated: false,
          provider: 'local_dev',
          externalId: null,
          status: 'UNCONFIGURED',
          message: 'SMS_PROVIDER=local_dev is disabled in NODE_ENV=production. Configure MSG91.',
        };
      }
      const text = `[SIMULATED_LOCAL SMS] Your AGENT ON DEAL verification OTP was dispatched. Code redacted in DB log.`;
      const localId = `sim_sms_${crypto.randomBytes(4).toString('hex')}`;
      await this.logCommunicationEvent({
        leadId: input.leadId,
        channel: 'SMS',
        provider: 'local_dev',
        recipient: input.phone,
        subject: 'OTP Verification (Simulated)',
        body: text,
        isSimulated: true,
        metadataJson: { template: 'otp_verification', simulated: true, redacted: true },
        deliveryStatus: 'SIMULATED_LOCAL',
        externalId: localId,
      });
      return {
        delivered: false,
        configured: false,
        simulated: true,
        provider: 'local_dev',
        externalId: localId,
        status: 'SIMULATED_LOCAL',
        message: 'OTP logged locally as SIMULATED_LOCAL (inspectable in Super Admin Dev Inbox).',
      };
    }

    if (!process.env.MSG91_AUTH_KEY?.trim() || !process.env.MSG91_TEMPLATE_ID?.trim()) {
      return {
        delivered: false,
        configured: false,
        provider: 'msg91',
        externalId: null,
        status: 'UNCONFIGURED',
        message:
          'Mobile OTP requests via MSG91 are paused until MSG91_AUTH_KEY and template/widget config are added.',
      };
    }

    const res = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        authkey: process.env.MSG91_AUTH_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: process.env.MSG91_TEMPLATE_ID,
        mobile: input.phone.replace(/^\+/, ''),
        otp: input.code,
      }),
    });
    const status = res.ok ? 'SENT' : 'FAILED';
    await this.logCommunicationEvent({
      leadId: input.leadId,
      channel: 'SMS',
      provider: 'msg91',
      recipient: input.phone,
      subject: 'Mobile OTP Verification (MSG91)',
      deliveryStatus: status,
      errorMessage: res.ok ? null : `MSG91 HTTP ${res.status}`,
    });
    return {
      delivered: res.ok,
      configured: true,
      provider: 'msg91',
      externalId: null,
      status,
      message: res.ok ? 'Mobile OTP sent via MSG91.' : `MSG91 HTTP ${res.status}`,
    };
  }

  async verifyMsg91WidgetAccessToken(accessToken: string): Promise<{
    verified: boolean;
    configured: boolean;
    identifier: string | null;
    message: string;
  }> {
    const authKey = process.env.MSG91_AUTH_KEY?.trim();
    if (!authKey) {
      return {
        verified: false,
        configured: false,
        identifier: null,
        message: 'Mobile OTP verification is paused until MSG91_AUTH_KEY is added in .env.',
      };
    }

    const res = await fetch('https://control.msg91.com/api/v5/widget/verifyAccessToken', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        authkey: authKey,
        'access-token': accessToken,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    const verified = res.ok && data.type === 'success' && Boolean(data.message);
    const identifier = verified && data.message ? String(data.message).trim() : null;

    await this.logCommunicationEvent({
      channel: 'SMS',
      provider: 'msg91_widget',
      recipient: identifier || 'msg91_widget_token',
      subject: 'MSG91 Widget OTP Verification',
      body: verified ? `Verified identifier: ${identifier}` : `Verification failed: ${data.message || res.status}`,
      isSimulated: false,
      deliveryStatus: verified ? 'SENT' : 'FAILED',
      errorMessage: verified ? null : data.message || `MSG91 Widget HTTP ${res.status}`,
    });

    return {
      verified,
      configured: true,
      identifier,
      message: verified
        ? 'Mobile OTP verified via MSG91 Widget.'
        : data.message || 'Unable to verify MSG91 OTP token.',
    };
  }

  async sendWhatsAppMessage(input: {
    to: string;
    templateName: string;
    body: string;
    leadId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<DeliveryAttemptResult> {
    const provider = process.env.WHATSAPP_PROVIDER || 'meta_cloud';
    if (provider === 'local_dev') {
      if (process.env.NODE_ENV === 'production') {
        return {
          delivered: false,
          configured: false,
          simulated: false,
          provider: 'local_dev',
          externalId: null,
          status: 'UNCONFIGURED',
          message: 'WHATSAPP_PROVIDER=local_dev is disabled in NODE_ENV=production. Configure Meta WhatsApp Cloud API.',
        };
      }
      const localId = `sim_wa_${crypto.randomBytes(4).toString('hex')}`;
      await this.logCommunicationEvent({
        leadId: input.leadId,
        channel: 'WHATSAPP',
        provider: 'local_dev',
        recipient: input.to,
        subject: `Template: ${input.templateName} [SIMULATED]`,
        body: input.body,
        isSimulated: true,
        metadataJson: { templateName: input.templateName, ...(input.metadata || {}), simulated: true },
        deliveryStatus: 'SIMULATED_LOCAL',
        externalId: localId,
      });
      return {
        delivered: false,
        configured: false,
        simulated: true,
        provider: 'local_dev',
        externalId: localId,
        status: 'SIMULATED_LOCAL',
        message: 'WhatsApp Cloud API is unconfigured; message recorded locally as SIMULATED_LOCAL in Admin Dev Inbox.',
      };
    }

    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!phoneNumberId || !accessToken) {
      return {
        delivered: false,
        configured: false,
        provider: 'meta_cloud',
        externalId: null,
        status: 'UNCONFIGURED',
        message: 'WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN are not configured.',
      };
    }

    const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: input.to.replace(/^\+/, ''),
        type: 'text',
        text: { body: input.body },
      }),
    });
    const status = res.ok ? 'SENT' : 'FAILED';
    await this.logCommunicationEvent({
      leadId: input.leadId,
      channel: 'WHATSAPP',
      provider: 'meta_cloud',
      recipient: input.to,
      subject: input.templateName,
      body: input.body,
      deliveryStatus: status,
      errorMessage: res.ok ? null : `WhatsApp HTTP ${res.status}`,
    });
    return {
      delivered: res.ok,
      configured: true,
      provider: 'meta_cloud',
      externalId: null,
      status,
      message: res.ok ? 'WhatsApp message sent via Meta Cloud API.' : `WhatsApp HTTP ${res.status}`,
    };
  }

  async listDbSettings() {
    return this.prisma.integrationSetting.findMany({ orderBy: { key: 'asc' } });
  }

  async upsertSetting(key: string, body: { category: string; provider: string; isEnabled: boolean }) {
    return this.prisma.integrationSetting.upsert({
      where: { key },
      update: { category: body.category, provider: body.provider, isEnabled: body.isEnabled },
      create: { key, category: body.category, provider: body.provider, isEnabled: body.isEnabled },
    });
  }
}

@ApiTags('Integrations')
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Public()
  @Get('public-capabilities')
  getPublicCapabilities() {
    const statuses = this.integrations.getIntegrationStatuses();
    const emailStatus = statuses.find((s) => s.key === 'transactional_email');
    const smsStatus = statuses.find((s) => s.key === 'sms_otp');
    const widgetId = process.env.MSG91_WIDGET_ID?.trim() || null;
    const tokenAuth = process.env.MSG91_WIDGET_TOKEN_AUTH?.trim() || null;
    const widgetEnabled = Boolean(smsStatus?.configured && widgetId && tokenAuth);

    return {
      maps: {
        ...statuses.find((s) => s.key === 'maps_engine'),
        tileUrl: process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: process.env.NEXT_PUBLIC_MAP_ATTRIBUTION || '© OpenStreetMap contributors',
      },
      storage: statuses.find((s) => s.key === 'cloudflare_r2'),
      emailOtp: {
        ...emailStatus,
        enabled: Boolean(emailStatus?.configured),
      },
      sms: {
        ...smsStatus,
        paused: !smsStatus?.configured,
        widgetEnabled,
        widgetId: widgetEnabled ? widgetId : null,
        tokenAuth: widgetEnabled ? tokenAuth : null,
      },
      whatsapp: {
        ...statuses.find((s) => s.key === 'whatsapp_business'),
        simulationEnabled:
          process.env.NODE_ENV !== 'production' && process.env.WHATSAPP_PROVIDER === 'local_dev',
      },
      googleAuth: statuses.find((s) => s.key === 'google_oauth'),
      payment: {
        ...statuses.find((s) => s.key === 'payment_gateway'),
        isTestMode: (process.env.RAZORPAY_KEY_ID || '').startsWith('rzp_test_'),
      },
      mailpitUrl: process.env.NEXT_PUBLIC_MAILPIT_URL || 'http://localhost:8025',
    };
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE)
  @Get('status')
  async getAllStatuses() {
    return {
      envStatuses: this.integrations.getIntegrationStatuses(),
      dbOverrides: await this.integrations.listDbSettings(),
    };
  }

  @ApiBearerAuth()
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE)
  @Patch('settings/:key')
  updateSetting(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(updateIntegrationSettingSchema))
    body: ReturnType<typeof updateIntegrationSettingSchema.parse>,
  ) {
    return this.integrations.upsertSetting(key, body);
  }
}

@ApiTags('Local Storage')
@Controller('storage')
export class StorageController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Public()
  @Put('local/upload')
  async uploadLocalBinary(
    @Query('token') token: string,
    @Headers('content-type') contentType: string | undefined,
    @Req() req: Request & { rawBody?: Buffer; body?: unknown },
  ) {
    if (!token) {
      throw new BadRequestException({ code: 'MISSING_UPLOAD_TOKEN', message: 'Upload token query param is required' });
    }
    let buf: Buffer | undefined = Buffer.isBuffer(req.body) ? req.body : req.rawBody;
    if (!buf) {
      buf = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let total = 0;
        const limit = 26 * 1024 * 1024;
        req.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > limit) {
            req.destroy();
            reject(new BadRequestException({ code: 'FILE_TOO_LARGE', message: 'Upload exceeds 25 MB limit' }));
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', (err) => reject(err));
      });
    }
    return this.integrations.saveLocalUploadFromToken(token, contentType, buf);
  }

  @Public()
  @Get('public/:scope/:ownerId/:fileName')
  servePublicFile(
    @Param('scope') scope: string,
    @Param('ownerId') ownerId: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    const safeKey = `${scope}/${ownerId}/${fileName}`;
    const file = this.integrations.readLocalPublicFile(safeKey);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(file.filePath);
  }

  @Public()
  @Get('private/download')
  servePrivateFile(@Query('token') token: string, @Res() res: Response) {
    if (!token) {
      throw new BadRequestException('Download token required');
    }
    const file = this.integrations.readLocalPrivateFileByToken(token);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    const isSafeInlineImage = file.contentType.startsWith('image/');
    const disposition = isSafeInlineImage ? 'inline' : 'attachment';
    res.setHeader('Content-Disposition', `${disposition}; filename="${file.fileName.replace(/"/g, '')}"`);
    res.sendFile(file.filePath);
  }
}

@Module({
  controllers: [IntegrationsController, StorageController],
  providers: [IntegrationsService],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}
