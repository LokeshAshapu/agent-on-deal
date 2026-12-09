import * as crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  Body,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import * as bcrypt from 'bcryptjs';
import {
  emailOtpRequestSchema,
  emailOtpVerifySchema,
  enableTwoFactorSchema,
  forgotPasswordSchema,
  loginSchema,
  msg91WidgetVerifySchema,
  otpRequestSchema,
  otpVerifySchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailTokenSchema,
} from '@aod/validation';
import { SystemRole, type AuthUserSession } from '@aod/types';
import {
  CoreAgentApprovalStatus,
  OrgMemberStatus,
  OrganisationType,
  VerificationStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.module';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  Public,
} from '../../common/decorators/auth.decorators';
import { getEncryptionKeyRaw, getJwtAccessSecret } from '../../common/env/secrets';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import {
  buildEmailOtpEmail,
  buildPasswordResetEmail,
  buildVerificationEmail,
} from '../integrations/email-templates';

interface JwtPayload {
  sub: string;
  email: string;
  sessionId: string;
  roles: string[];
  permissions: string[];
  orgIds: string[];
}

const REFRESH_COOKIE_NAME = 'aod_refresh_token';
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function verifyTotpCode(secret: string, code: string, windowSteps = 1): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const key = decodeBase32(secret);
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    const counter = currentCounter + offset;
    const buf = Buffer.alloc(8);
    buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
    buf.writeUInt32BE(counter >>> 0, 4);
    const hmac = crypto.createHmac('sha1', key).update(buf).digest();
    const pos = hmac[hmac.length - 1]! & 0x0f;
    const bin =
      ((hmac[pos]! & 0x7f) << 24) |
      ((hmac[pos + 1]! & 0xff) << 16) |
      ((hmac[pos + 2]! & 0xff) << 8) |
      (hmac[pos + 3]! & 0xff);
    const otp = String(bin % 1_000_000).padStart(6, '0');
    if (crypto.timingSafeEqual(Buffer.from(otp), Buffer.from(code))) {
      return true;
    }
  }
  return false;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtAccessSecret(),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedRequestUser> {
    if (payload.sessionId && process.env.SKIP_DB_CONNECT !== 'true') {
      const session = await this.prisma.session.findUnique({
        where: { id: payload.sessionId },
        select: { revokedAt: true, expiresAt: true, user: { select: { status: true, deletedAt: true } } },
      });
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt < new Date() ||
        session.user.status !== 'ACTIVE' ||
        session.user.deletedAt
      ) {
        throw new UnauthorizedException({ code: 'SESSION_REVOKED', message: 'Session is no longer valid' });
      }
    }

    return {
      userId: payload.sub,
      email: payload.email,
      roles: payload.roles,
      permissions: payload.permissions,
      sessionId: payload.sessionId,
    };
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
  ) {}

  private hashToken(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  private getEncryptionKey(): Buffer {
    return crypto.createHash('sha256').update(getEncryptionKeyRaw()).digest();
  }

  private encryptSecret(plain: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.getEncryptionKey(), iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('hex')}`;
  }

  private decryptSecret(payload: string): string {
    const parts = payload.split('.');
    if (parts.length !== 3) return payload;
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.getEncryptionKey(),
      Buffer.from(ivHex!, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex!, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dataHex!, 'hex')), decipher.final()]).toString('utf8');
  }

  private slugify(input: string): string {
    return (
      input
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      crypto.randomBytes(3).toString('hex')
    );
  }

  async buildUserSessionPayload(userId: string): Promise<{
    sessionProfile: AuthUserSession;
    permissions: string[];
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
        organisationMemberships: {
          where: { status: OrgMemberStatus.ACTIVE },
          include: { organisation: true },
        },
      },
    });

    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'ACCOUNT_UNAVAILABLE', message: 'Account is inactive or suspended' });
    }

    const roles = user.userRoles.map((ur) => ur.role.code);
    const permSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    const organisations = user.organisationMemberships.map((m) => ({
      organisationId: m.organisationId,
      name: m.organisation.name,
      slug: m.organisation.slug,
      type: m.organisation.type,
      memberRole: m.memberRole,
      permissions: m.permissions,
      branchId: m.branchId,
      verificationStatus: m.organisation.verificationStatus,
    }));

    return {
      sessionProfile: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        avatarUrl: user.profile?.avatarUrl ?? null,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        twoFactorEnabled: user.twoFactorEnabled,
        roles,
        organisations,
      },
      permissions: Array.from(permSet),
    };
  }

  private async issueTokensForUser(
    userId: string,
    email: string,
    meta: { userAgent?: string; ipAddress?: string },
  ) {
    const { sessionProfile, permissions } = await this.buildUserSessionPayload(userId);
    const rawRefresh = crypto.randomBytes(48).toString('hex');
    const refreshHash = this.hashToken(rawRefresh);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const session = await this.prisma.session.create({
      data: {
        userId,
        refreshTokenHash: refreshHash,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        deviceLabel: meta.userAgent ? meta.userAgent.slice(0, 60) : 'Web Browser',
        expiresAt,
      },
    });

    const accessToken = await this.jwt.signAsync(
      {
        sub: userId,
        email,
        sessionId: session.id,
        roles: sessionProfile.roles,
        permissions,
        orgIds: sessionProfile.organisations.map((o) => o.organisationId),
      } satisfies JwtPayload,
      {
        secret: getJwtAccessSecret(),
        expiresIn: Number(process.env.JWT_ACCESS_EXPIRES_SECONDS || 900),
      },
    );

    return { accessToken, rawRefresh, user: sessionProfile };
  }

  async register(
    dto: ReturnType<typeof registerSchema.parse>,
    meta: { userAgent?: string; ipAddress?: string },
  ) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException({ code: 'EMAIL_EXISTS', message: 'An account with this email already exists' });
    }
    if (dto.phone) {
      const phoneTaken = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
      if (phoneTaken) {
        throw new ConflictException({ code: 'PHONE_EXISTS', message: 'Phone number already registered' });
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const verifyToken = crypto.randomBytes(24).toString('hex');

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email,
          phone: dto.phone || null,
          fullName: dto.fullName,
          slug: this.slugify(dto.fullName),
          profile: { create: {} },
          notificationPreference: { create: {} },
          credentials: {
            create: {
              provider: 'LOCAL',
              passwordHash,
              verifyToken: this.hashToken(verifyToken),
            },
          },
        },
      });

      const roleRecords = await tx.role.findMany({ where: { code: { in: dto.initialRoles } } });
      for (const r of roleRecords) {
        await tx.userRole.create({ data: { userId: user.id, roleId: r.id } });
      }

      if (dto.organisationName && dto.organisationType) {
        const org = await tx.organisation.create({
          data: {
            name: dto.organisationName,
            slug: this.slugify(dto.organisationName),
            type: dto.organisationType as OrganisationType,
            email: dto.email,
            phone: dto.phone || null,
          },
        });
        await tx.organisationMember.create({
          data: {
            organisationId: org.id,
            userId: user.id,
            memberRole: dto.initialRoles[0] || 'AGENCY_OWNER',
            permissions: [
              'listing:create',
              'listing:read_org',
              'listing:update_org',
              'crm:read_org',
              'crm:assign_lead',
              'crm:update_lead',
              'org:manage_members',
              'org:manage_branches',
              'org:view_analytics',
              'project:manage',
              'unit:reserve_update',
              'pm:portfolio_manage',
              'pm:rent_manage',
              'pm:maintenance_manage',
              'billing:manage',
            ],
            status: OrgMemberStatus.ACTIVE,
            joinedAt: new Date(),
          },
        });
        if (dto.organisationType === 'DEVELOPER') {
          await tx.developer.create({ data: { organisationId: org.id } });
        }
      }

      return user;
    });

    const verifyMail = buildVerificationEmail({
      fullName: dto.fullName,
      token: verifyToken,
      webUrl: process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000',
    });
    await this.integrations.sendEmail({
      to: dto.email,
      subject: verifyMail.subject,
      html: verifyMail.html,
      logBodyOverride: '[REDACTED — email verification token stripped from audit log]',
    });

    await this.audit.log({
      actorUserId: createdUser.id,
      action: 'AUTH_REGISTER',
      resourceType: 'USER',
      resourceId: createdUser.id,
      ipAddress: meta.ipAddress,
    });

    return this.issueTokensForUser(createdUser.id, createdUser.email, meta);
  }

  async login(
    dto: ReturnType<typeof loginSchema.parse>,
    meta: { userAgent?: string; ipAddress?: string },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { credentials: { where: { provider: 'LOCAL' } } },
    });
    const cred = user?.credentials[0];
    if (!user || !cred?.passwordHash) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }
    const ok = await bcrypt.compare(dto.password, cred.passwordHash);
    if (!ok) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }
    if (user.status !== 'ACTIVE' || user.deletedAt) {
      throw new ForbiddenException({ code: 'ACCOUNT_SUSPENDED', message: 'Your account is suspended or inactive' });
    }
    if (user.twoFactorEnabled) {
      if (!dto.totpCode) {
        throw new UnauthorizedException({ code: 'TWO_FACTOR_REQUIRED', message: '6-digit verification code required' });
      }
      if (!user.totpSecretEncrypted) {
        throw new UnauthorizedException({ code: 'TWO_FACTOR_MISCONFIGURED', message: '2FA secret missing' });
      }
      const secret = this.decryptSecret(user.totpSecretEncrypted);
      if (!verifyTotpCode(secret, dto.totpCode)) {
        throw new UnauthorizedException({ code: 'INVALID_TOTP_CODE', message: 'Invalid two-factor authentication code' });
      }
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({
      actorUserId: user.id,
      action: 'AUTH_LOGIN',
      resourceType: 'USER',
      resourceId: user.id,
      ipAddress: meta.ipAddress,
    });

    return this.issueTokensForUser(user.id, user.email, meta);
  }

  async setupTwoFactor(userId: string, email: string) {
    const secret = generateBase32Secret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecretEncrypted: this.encryptSecret(secret) },
    });
    const label = encodeURIComponent(`AGENT ON DEAL:${email}`);
    const issuer = encodeURIComponent('AGENT ON DEAL');
    return {
      secret,
      otpauthUri: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}`,
    };
  }

  async enableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.totpSecretEncrypted) {
      throw new BadRequestException('Run 2FA setup before enabling');
    }
    const secret = this.decryptSecret(user.totpSecretEncrypted);
    if (!verifyTotpCode(secret, code)) {
      throw new BadRequestException('Invalid 6-digit authenticator code');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
    await this.audit.log({ actorUserId: userId, action: 'AUTH_2FA_ENABLED', resourceType: 'USER', resourceId: userId });
    return { twoFactorEnabled: true };
  }

  async refresh(rawRefresh: string | undefined, meta: { userAgent?: string; ipAddress?: string }) {
    if (!rawRefresh) {
      throw new UnauthorizedException({ code: 'MISSING_REFRESH_TOKEN', message: 'Refresh cookie missing' });
    }
    const hash = this.hashToken(rawRefresh);
    const existing = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: true },
    });
    if (!existing || existing.revokedAt || existing.expiresAt < new Date()) {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH_TOKEN', message: 'Session expired or revoked' });
    }

    await this.prisma.session.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokensForUser(existing.userId, existing.user.email, meta);
  }

  async logout(rawRefresh: string | undefined, userId?: string) {
    if (rawRefresh) {
      await this.prisma.session.updateMany({
        where: { refreshTokenHash: this.hashToken(rawRefresh) },
        data: { revokedAt: new Date() },
      });
    }
    if (userId) {
      await this.audit.log({ actorUserId: userId, action: 'AUTH_LOGOUT', resourceType: 'USER', resourceId: userId });
    }
    return { loggedOut: true };
  }

  async verifyEmail(token: string) {
    const hash = this.hashToken(token);
    const cred = await this.prisma.credential.findFirst({ where: { verifyToken: hash } });
    if (!cred) {
      throw new BadRequestException({ code: 'INVALID_VERIFY_TOKEN', message: 'Invalid or expired verification token' });
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: cred.userId }, data: { emailVerified: true } }),
      this.prisma.credential.update({ where: { id: cred.id }, data: { verifyToken: null } }),
    ]);
    return { verified: true };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user) {
      const token = crypto.randomBytes(24).toString('hex');
      const resetToken = this.hashToken(token);
      const resetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await this.prisma.credential.upsert({
        where: { userId_provider: { userId: user.id, provider: 'LOCAL' } },
        update: { resetToken, resetExpires },
        create: {
          userId: user.id,
          provider: 'LOCAL',
          resetToken,
          resetExpires,
        },
      });
      const resetMail = buildPasswordResetEmail({
        email,
        token,
        webUrl: process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000',
      });
      await this.integrations.sendEmail({
        to: email,
        subject: resetMail.subject,
        html: resetMail.html,
        logBodyOverride: '[REDACTED — password reset token stripped from audit log]',
      });
    }
    return {
      accepted: true,
      message: 'If the email is registered and transactional mail is configured, password reset instructions were sent.',
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const cred = await this.prisma.credential.findFirst({
      where: {
        resetToken: this.hashToken(token),
        resetExpires: { gt: new Date() },
      },
    });
    if (!cred) {
      throw new BadRequestException({ code: 'INVALID_RESET_TOKEN', message: 'Reset token is invalid or expired' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.credential.update({
        where: { id: cred.id },
        data: { passwordHash, resetToken: null, resetExpires: null },
      }),
      this.prisma.session.updateMany({
        where: { userId: cred.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { reset: true };
  }

  private buildPhoneCandidates(raw: string): string[] {
    const cleaned = raw.trim().replace(/\s+/g, '');
    const digits = cleaned.replace(/\D/g, '');
    const set = new Set<string>();
    if (cleaned) set.add(cleaned);
    if (digits) {
      set.add(digits);
      set.add(`+${digits}`);
      if (digits.length === 10) set.add(`+91${digits}`);
      if (digits.length > 10) set.add(`+91${digits.slice(-10)}`);
    }
    return Array.from(set).filter(Boolean);
  }

  async extractUserIdFromAuthHeader(authHeader?: string): Promise<string | undefined> {
    if (!authHeader?.startsWith('Bearer ')) return undefined;
    const token = authHeader.slice(7).trim();
    if (!token) return undefined;
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: getJwtAccessSecret(),
      });
      return payload.sub;
    } catch {
      return undefined;
    }
  }

  async requestOtp(phone: string, purpose: 'LOGIN' | 'PHONE_VERIFICATION' | 'SENSITIVE_ACTION' = 'PHONE_VERIFICATION') {
    const code = String(crypto.randomInt(100000, 999999));
    const delivery = await this.integrations.sendSmsOtp({ phone, code });
    if (delivery.status === 'UNCONFIGURED') {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNCONFIGURED',
        message: delivery.message,
      });
    }
    if (delivery.status === 'FAILED') {
      throw new ServiceUnavailableException({ code: 'SMS_DELIVERY_FAILED', message: delivery.message });
    }
    const redisPing = await this.redis.ping();
    if (redisPing !== 'ok') {
      throw new ServiceUnavailableException({
        code: 'OTP_STORE_UNAVAILABLE',
        message: 'Redis OTP store is unavailable or unconfigured.',
      });
    }
    await this.redis.setJson(`otp:phone:${purpose}:${phone}`, { codeHash: this.hashToken(code), attempts: 0 }, 300);
    return {
      sent: true,
      simulated: Boolean(delivery.simulated),
      provider: delivery.provider,
      message: delivery.message,
    };
  }

  async verifyOtp(
    phone: string,
    code: string,
    purpose: 'LOGIN' | 'PHONE_VERIFICATION' | 'SENSITIVE_ACTION' = 'PHONE_VERIFICATION',
    meta: { userAgent?: string; ipAddress?: string } = {},
  ) {
    const redisKey = `otp:phone:${purpose}:${phone}`;
    const cached = await this.redis.getJson<{ codeHash: string; attempts?: number }>(redisKey);
    const expectedHash = this.hashToken(code);
    if (!cached) {
      throw new BadRequestException({ code: 'INVALID_OTP', message: 'OTP invalid or expired' });
    }
    const match =
      cached.codeHash.length === expectedHash.length &&
      crypto.timingSafeEqual(Buffer.from(cached.codeHash), Buffer.from(expectedHash));
    if (!match) {
      const attempts = (cached.attempts ?? 0) + 1;
      if (attempts >= 5) {
        await this.redis.del(redisKey);
      } else {
        await this.redis.setJson(redisKey, { codeHash: cached.codeHash, attempts }, 300);
      }
      throw new BadRequestException({ code: 'INVALID_OTP', message: 'OTP invalid or expired' });
    }
    await this.redis.del(redisKey);
    const candidates = this.buildPhoneCandidates(phone);
    await this.prisma.user.updateMany({ where: { phone: { in: candidates } }, data: { phoneVerified: true } });

    if (purpose === 'LOGIN') {
      const user = await this.prisma.user.findFirst({ where: { phone: { in: candidates } } });
      if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_UNAVAILABLE',
          message: 'No active account found for this verified mobile number.',
        });
      }
      await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), phoneVerified: true } });
      const tokens = await this.issueTokensForUser(user.id, user.email, meta);
      return { verified: true, ...tokens };
    }

    return { verified: true };
  }

  async requestEmailOtp(email: string, purpose: 'LOGIN' | 'EMAIL_VERIFICATION' = 'EMAIL_VERIFICATION') {
    const redisPing = await this.redis.ping();
    if (redisPing !== 'ok') {
      throw new ServiceUnavailableException({
        code: 'OTP_STORE_UNAVAILABLE',
        message: 'Redis OTP store is unavailable or unconfigured.',
      });
    }
    const normalized = email.trim().toLowerCase();
    if (purpose === 'LOGIN') {
      const existing = await this.prisma.user.findUnique({
        where: { email: normalized },
        select: { id: true, status: true, deletedAt: true },
      });
      if (!existing || existing.status !== 'ACTIVE' || existing.deletedAt) {
        return {
          sent: true,
          provider: 'smtp',
          message: 'If an active account matches this email address, a 6-digit OTP was sent via Nodemailer.',
        };
      }
    }

    const code = String(crypto.randomInt(100000, 999999));
    const mail = buildEmailOtpEmail({ recipientEmail: normalized, code, purpose });
    const delivery = await this.integrations.sendEmail({
      to: normalized,
      subject: mail.subject,
      html: mail.html,
      metadata: { channel: 'email_otp', purpose },
      logBodyOverride: '[REDACTED — 6-digit email OTP stripped from audit log]',
    });
    if (!delivery.delivered) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_OTP_DELIVERY_UNAVAILABLE',
        message: delivery.message,
      });
    }

    await this.redis.setJson(`otp:email:${purpose}:${normalized}`, { codeHash: this.hashToken(code), attempts: 0 }, 300);
    return {
      sent: true,
      provider: delivery.provider,
      message: delivery.message,
    };
  }

  async verifyEmailOtp(
    email: string,
    code: string,
    purpose: 'LOGIN' | 'EMAIL_VERIFICATION' = 'EMAIL_VERIFICATION',
    meta: { userAgent?: string; ipAddress?: string } = {},
  ) {
    const normalized = email.trim().toLowerCase();
    const redisKey = `otp:email:${purpose}:${normalized}`;
    const cached = await this.redis.getJson<{ codeHash: string; attempts?: number }>(redisKey);
    if (!cached) {
      throw new BadRequestException({ code: 'INVALID_OTP', message: 'Email OTP is invalid or expired' });
    }
    const expectedHash = this.hashToken(code);
    const match =
      cached.codeHash.length === expectedHash.length &&
      crypto.timingSafeEqual(Buffer.from(cached.codeHash), Buffer.from(expectedHash));
    if (!match) {
      const attempts = (cached.attempts ?? 0) + 1;
      if (attempts >= 5) {
        await this.redis.del(redisKey);
      } else {
        await this.redis.setJson(redisKey, { codeHash: cached.codeHash, attempts }, 300);
      }
      throw new BadRequestException({ code: 'INVALID_OTP', message: 'Email OTP is invalid or expired' });
    }
    await this.redis.del(redisKey);

    await this.prisma.user.updateMany({
      where: { email: normalized },
      data: { emailVerified: true },
    });

    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (purpose === 'LOGIN') {
      if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_UNAVAILABLE',
          message: 'No active account found for this verified email address.',
        });
      }
      await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), emailVerified: true } });
      await this.audit.log({
        actorUserId: user.id,
        action: 'AUTH_LOGIN_EMAIL_OTP',
        resourceType: 'USER',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
      });
      const tokens = await this.issueTokensForUser(user.id, user.email, meta);
      return { verified: true, ...tokens };
    }

    if (user) {
      await this.audit.log({
        actorUserId: user.id,
        action: 'AUTH_EMAIL_VERIFIED_OTP',
        resourceType: 'USER',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
      });
    }
    return { verified: true };
  }

  async verifyMsg91WidgetOtp(
    dto: ReturnType<typeof msg91WidgetVerifySchema.parse>,
    meta: { userAgent?: string; ipAddress?: string },
    authenticatedUserId?: string,
  ) {
    if (!process.env.MSG91_AUTH_KEY?.trim()) {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNCONFIGURED',
        message: 'Mobile OTP requests are paused until MSG91_AUTH_KEY is added in .env.',
      });
    }

    const result = await this.integrations.verifyMsg91WidgetAccessToken(dto.accessToken);
    if (!result.configured) {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNCONFIGURED',
        message: result.message,
      });
    }
    if (!result.verified || !result.identifier) {
      throw new UnauthorizedException({
        code: 'INVALID_MSG91_TOKEN',
        message: result.message,
      });
    }

    const candidates = this.buildPhoneCandidates(result.identifier);
    const normalizedE164 = result.identifier.startsWith('+')
      ? result.identifier
      : `+${result.identifier.replace(/\D/g, '')}`;

    if (dto.purpose === 'LOGIN') {
      const user = await this.prisma.user.findFirst({ where: { phone: { in: candidates } } });
      if (!user || user.status !== 'ACTIVE' || user.deletedAt) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_UNAVAILABLE',
          message: 'No active account is registered with this verified mobile number.',
        });
      }
      await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), phoneVerified: true } });
      await this.audit.log({
        actorUserId: user.id,
        action: 'AUTH_LOGIN_MOBILE_OTP',
        resourceType: 'USER',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
      });
      const tokens = await this.issueTokensForUser(user.id, user.email, meta);
      return { verified: true, ...tokens };
    }

    if (!authenticatedUserId) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Sign in first to verify and bind a mobile number to your account.',
      });
    }

    const currentUser = await this.prisma.user.findUnique({ where: { id: authenticatedUserId } });
    if (!currentUser || currentUser.deletedAt || currentUser.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'ACCOUNT_UNAVAILABLE', message: 'Account unavailable' });
    }
    if (currentUser.phone && !candidates.includes(currentUser.phone)) {
      throw new BadRequestException({
        code: 'PHONE_MISMATCH',
        message: 'Verified MSG91 mobile number does not match the phone number on your profile.',
      });
    }
    if (!currentUser.phone) {
      const conflict = await this.prisma.user.findFirst({
        where: { phone: { in: candidates }, id: { not: currentUser.id } },
      });
      if (conflict) {
        throw new ConflictException({
          code: 'PHONE_EXISTS',
          message: 'This mobile number is already linked to another account.',
        });
      }
    }

    await this.prisma.user.update({
      where: { id: currentUser.id },
      data: {
        phone: currentUser.phone || normalizedE164,
        phoneVerified: true,
      },
    });
    await this.audit.log({
      actorUserId: currentUser.id,
      action: 'AUTH_PHONE_VERIFIED_MSG91',
      resourceType: 'USER',
      resourceId: currentUser.id,
      ipAddress: meta.ipAddress,
    });
    const payload = await this.buildUserSessionPayload(currentUser.id);
    return { verified: true, phoneVerified: true, user: payload.sessionProfile };
  }

  private signGoogleOAuthState(nonce: string, issuedAt: number): string {
    return crypto
      .createHmac('sha256', getJwtAccessSecret())
      .update(`google_oauth:${nonce}:${issuedAt}`)
      .digest('hex');
  }

  async getGoogleAuthorizationUrl(): Promise<{ redirectUrl: string }> {
    const google = this.integrations.getIntegrationStatuses().find((s) => s.key === 'google_oauth');
    if (!google?.configured) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_OAUTH_UNCONFIGURED',
        message: 'Google sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      });
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const issuedAt = Date.now();
    const sig = this.signGoogleOAuthState(nonce, issuedAt);
    const state = `${nonce}.${issuedAt}.${sig}`;
    await this.redis.setJson(`oauth:google:state:${nonce}`, { issuedAt }, 600);

    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:4000/api/v1/auth/google/callback',
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return { redirectUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` };
  }

  async handleGoogleCallback(
    params: { code?: string; state?: string; error?: string },
    meta: { userAgent?: string; ipAddress?: string },
  ) {
    if (params.error) {
      throw new UnauthorizedException({
        code: 'GOOGLE_OAUTH_DENIED',
        message: 'Google sign-in was cancelled or denied.',
      });
    }
    if (!params.code || !params.state) {
      throw new BadRequestException({
        code: 'GOOGLE_OAUTH_INVALID_REQUEST',
        message: 'Missing Google authorization code or state.',
      });
    }

    const stateParts = params.state.split('.');
    if (stateParts.length !== 3) {
      throw new UnauthorizedException({
        code: 'GOOGLE_OAUTH_STATE_INVALID',
        message: 'Invalid Google sign-in state.',
      });
    }
    const [nonce, issuedAtStr, sig] = stateParts;
    const issuedAt = Number(issuedAtStr);
    if (!nonce || !issuedAtStr || !sig || !Number.isFinite(issuedAt) || Date.now() - issuedAt > 10 * 60 * 1000) {
      throw new UnauthorizedException({
        code: 'GOOGLE_OAUTH_STATE_EXPIRED',
        message: 'Google sign-in session expired. Please try again.',
      });
    }
    const expectedSig = this.signGoogleOAuthState(nonce, issuedAt);
    if (
      sig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
    ) {
      throw new UnauthorizedException({
        code: 'GOOGLE_OAUTH_STATE_INVALID',
        message: 'Invalid Google sign-in state signature.',
      });
    }
    await this.redis.del(`oauth:google:state:${nonce}`);

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_OAUTH_UNCONFIGURED',
        message: 'Google sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      });
    }

    const redirectUri = process.env.GOOGLE_CALLBACK_URL || 'http://localhost:4000/api/v1/auth/google/callback';
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: params.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });
    if (!tokenRes.ok) {
      throw new UnauthorizedException({
        code: 'GOOGLE_TOKEN_EXCHANGE_FAILED',
        message: 'Failed to exchange Google authorization code.',
      });
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new UnauthorizedException({
        code: 'GOOGLE_TOKEN_MISSING',
        message: 'Google access token was not returned.',
      });
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!profileRes.ok) {
      throw new UnauthorizedException({
        code: 'GOOGLE_PROFILE_FETCH_FAILED',
        message: 'Unable to retrieve your Google profile.',
      });
    }
    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      throw new UnauthorizedException({
        code: 'GOOGLE_EMAIL_UNVERIFIED',
        message: 'A verified Google email address is required to sign in.',
      });
    }

    const email = profile.email.trim().toLowerCase();
    const displayName = (profile.name || email.split('@')[0] || 'Agent').trim().slice(0, 120);

    const existingGoogleCred = await this.prisma.credential.findUnique({
      where: { provider_providerId: { provider: 'GOOGLE', providerId: profile.sub } },
      include: { user: true },
    });

    let userId: string;
    if (existingGoogleCred?.user) {
      userId = existingGoogleCred.user.id;
    } else {
      const existingUser = await this.prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        if (existingUser.deletedAt || existingUser.status !== 'ACTIVE') {
          throw new UnauthorizedException({
            code: 'ACCOUNT_UNAVAILABLE',
            message: 'Account is inactive or suspended.',
          });
        }
        await this.prisma.credential.upsert({
          where: { userId_provider: { userId: existingUser.id, provider: 'GOOGLE' } },
          update: { providerId: profile.sub },
          create: {
            userId: existingUser.id,
            provider: 'GOOGLE',
            providerId: profile.sub,
          },
        });
        if (!existingUser.emailVerified) {
          await this.prisma.user.update({
            where: { id: existingUser.id },
            data: { emailVerified: true },
          });
        }
        userId = existingUser.id;
      } else {
        const createdUser = await this.prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              email,
              fullName: displayName,
              slug: this.slugify(displayName),
              emailVerified: true,
              profile: { create: { avatarUrl: profile.picture || null } },
              notificationPreference: { create: {} },
              credentials: {
                create: {
                  provider: 'GOOGLE',
                  providerId: profile.sub,
                },
              },
            },
          });

          const roleRecord = await tx.role.upsert({
            where: { code: SystemRole.INDEPENDENT_AGENT },
            update: {},
            create: {
              code: SystemRole.INDEPENDENT_AGENT,
              name: 'Independent Agent',
            },
          });
          await tx.userRole.create({
            data: { userId: user.id, roleId: roleRecord.id },
          });

          await tx.agentProfile.create({
            data: {
              userId: user.id,
              displayName,
              verificationStatus: VerificationStatus.UNVERIFIED,
              approvalStatus: CoreAgentApprovalStatus.PENDING,
            },
          });

          return user;
        });
        userId = createdUser.id;
      }
    }

    const roleCount = await this.prisma.userRole.count({ where: { userId } });
    if (roleCount === 0) {
      const roleRecord = await this.prisma.role.upsert({
        where: { code: SystemRole.INDEPENDENT_AGENT },
        update: {},
        create: {
          code: SystemRole.INDEPENDENT_AGENT,
          name: 'Independent Agent',
        },
      });
      await this.prisma.userRole.create({
        data: { userId, roleId: roleRecord.id },
      });
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'AUTH_GOOGLE_LOGIN',
      resourceType: 'USER',
      resourceId: userId,
      ipAddress: meta.ipAddress,
    });

    return this.issueTokensForUser(userId, email, meta);
  }

  async listSessions(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, deviceLabel: true, ipAddress: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    await this.prisma.session.updateMany({
      where: { id: sessionId, userId },
      data: { revokedAt: new Date() },
    });
    return { revoked: true };
  }
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly integrations: IntegrationsService,
  ) {}

  private assertTrustedOrigin(req: Request) {
    const origin = req.headers.origin?.trim().replace(/\/$/, '');
    if (!origin) return;
    const allowed = Array.from(
      new Set(
        [
          ...(process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001,http://localhost:3002').split(','),
          process.env.WEB_APP_URL || '',
          process.env.NEXT_PUBLIC_WEB_URL || '',
        ]
          .map((s) => s.trim().replace(/\/$/, ''))
          .filter(Boolean),
      ),
    );
    if (!allowed.includes(origin)) {
      throw new ForbiddenException({ code: 'CSRF_ORIGIN_BLOCKED', message: 'Untrusted request origin' });
    }
  }

  private isHttpsRequest(req: Request): boolean {
    if (process.env.COOKIE_SECURE === 'true') return true;
    if (req.secure) return true;
    const forwardedProto = req.headers['x-forwarded-proto'];
    if (typeof forwardedProto === 'string') {
      return forwardedProto.split(',')[0]?.trim() === 'https';
    }
    return false;
  }

  private setRefreshCookie(req: Request, res: Response, rawRefresh: string) {
    const isSecure = this.isHttpsRequest(req);
    res.cookie(REFRESH_COOKIE_NAME, rawRefresh, {
      httpOnly: true,
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) dto: ReturnType<typeof registerSchema.parse>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.register(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(req, res, result.rawRefresh);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) dto: ReturnType<typeof loginSchema.parse>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(req, res, result.rawRefresh);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertTrustedOrigin(req);
    const rawRefresh = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE_NAME];
    const result = await this.auth.refresh(rawRefresh, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    this.setRefreshCookie(req, res, result.rawRefresh);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertTrustedOrigin(req);
    const rawRefresh = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE_NAME];
    const isSecure = this.isHttpsRequest(req);
    res.clearCookie(REFRESH_COOKIE_NAME, {
      path: '/',
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
    });
    return this.auth.logout(rawRefresh);
  }

  @Public()
  @Post('verify-email')
  verifyEmail(@Body(new ZodValidationPipe(verifyEmailTokenSchema)) body: { token: string }) {
    return this.auth.verifyEmail(body.token);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('forgot-password')
  forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string }) {
    return this.auth.forgotPassword(body.email);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) body: { token: string; newPassword: string }) {
    return this.auth.resetPassword(body.token, body.newPassword);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('otp/request')
  requestOtp(
    @Body(new ZodValidationPipe(otpRequestSchema)) body: ReturnType<typeof otpRequestSchema.parse>,
  ) {
    return this.auth.requestOtp(body.phone, body.purpose);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('otp/verify')
  async verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) body: ReturnType<typeof otpVerifySchema.parse>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyOtp(body.phone, body.code, body.purpose, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    if ('rawRefresh' in result && result.rawRefresh) {
      this.setRefreshCookie(req, res, result.rawRefresh);
      return { verified: result.verified, accessToken: result.accessToken, user: result.user };
    }
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('email-otp/request')
  requestEmailOtp(
    @Body(new ZodValidationPipe(emailOtpRequestSchema)) body: ReturnType<typeof emailOtpRequestSchema.parse>,
  ) {
    return this.auth.requestEmailOtp(body.email, body.purpose);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('email-otp/verify')
  async verifyEmailOtp(
    @Body(new ZodValidationPipe(emailOtpVerifySchema)) body: ReturnType<typeof emailOtpVerifySchema.parse>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyEmailOtp(body.email, body.code, body.purpose, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    if ('rawRefresh' in result && result.rawRefresh) {
      this.setRefreshCookie(req, res, result.rawRefresh);
      return { verified: result.verified, accessToken: result.accessToken, user: result.user };
    }
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('otp/widget-verify')
  async verifyWidgetOtp(
    @Body(new ZodValidationPipe(msg91WidgetVerifySchema)) body: ReturnType<typeof msg91WidgetVerifySchema.parse>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = await this.auth.extractUserIdFromAuthHeader(req.headers.authorization);
    const result = await this.auth.verifyMsg91WidgetOtp(
      body,
      { userAgent: req.headers['user-agent'], ipAddress: req.ip },
      userId,
    );
    if ('rawRefresh' in result && result.rawRefresh) {
      this.setRefreshCookie(req, res, result.rawRefresh);
      return { verified: result.verified, accessToken: result.accessToken, user: result.user };
    }
    return result;
  }

  @Public()
  @Get('google')
  googleAuthStatus() {
    return this.auth.getGoogleAuthorizationUrl();
  }

  @Public()
  @Get('google/callback')
  async googleAuthCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const webBase = (
      process.env.WEB_APP_URL ||
      process.env.NEXT_PUBLIC_WEB_URL ||
      'http://localhost:3000'
    ).replace(/\/$/, '');

    try {
      const result = await this.auth.handleGoogleCallback(
        { code, state, error },
        { userAgent: req.headers['user-agent'], ipAddress: req.ip },
      );
      this.setRefreshCookie(req, res, result.rawRefresh);
      return res.redirect(302, `${webBase}/auth/google/callback`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      return res.redirect(302, `${webBase}/auth/login?google_error=${encodeURIComponent(msg)}`);
    }
  }

  @ApiBearerAuth()
  @Post('2fa/setup')
  setupTwoFactor(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.auth.setupTwoFactor(user.userId, user.email);
  }

  @ApiBearerAuth()
  @Post('2fa/enable')
  enableTwoFactor(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(enableTwoFactorSchema)) body: { code: string },
  ) {
    return this.auth.enableTwoFactor(user.userId, body.code);
  }

  @ApiBearerAuth()
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedRequestUser) {
    const payload = await this.auth.buildUserSessionPayload(user.userId);
    return payload.sessionProfile;
  }

  @ApiBearerAuth()
  @Get('sessions')
  listSessions(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.auth.listSessions(user.userId);
  }

  @ApiBearerAuth()
  @Delete('sessions/:id')
  revokeSession(@CurrentUser() user: AuthenticatedRequestUser, @Param('id') id: string) {
    return this.auth.revokeSession(user.userId, id);
  }
}

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
    IntegrationsModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
