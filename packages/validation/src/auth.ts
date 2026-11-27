import { z } from 'zod';
import { SystemRole } from '@aod/types';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().toLowerCase().email('Valid email address required'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/, 'Use international E.164 format e.g. +919876543210')
    .optional()
    .or(z.literal('')),
  password: passwordSchema,
  initialRoles: z
    .array(
      z.enum([
        SystemRole.BUYER,
        SystemRole.TENANT,
        SystemRole.OWNER,
        SystemRole.SELLER,
        SystemRole.LANDLORD,
        SystemRole.INDEPENDENT_AGENT,
        SystemRole.AGENCY_OWNER,
        SystemRole.DEVELOPER,
        SystemRole.PROPERTY_MANAGER_ORG,
        SystemRole.INVESTOR,
      ]),
    )
    .min(1)
    .max(5)
    .default([SystemRole.BUYER]),
  organisationName: z.string().trim().min(2).max(160).optional(),
  organisationType: z.enum(['AGENCY', 'DEVELOPER', 'PROPERTY_MANAGEMENT']).optional(),
});

export const verifyEmailTokenSchema = z.object({
  token: z.string().trim().min(16, 'Verification token is invalid').max(256),
});

export const enableTwoFactorSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Two-factor code must be 6 digits'),
});

export const updateNotificationPrefsSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  marketingOptIn: z.boolean().optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
  totpCode: z.string().trim().length(6).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: passwordSchema,
});

export const otpRequestSchema = z.object({
  phone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Valid E.164 phone number required'),
  purpose: z.enum(['LOGIN', 'PHONE_VERIFICATION', 'SENSITIVE_ACTION']).default('PHONE_VERIFICATION'),
});

export const otpVerifySchema = z.object({
  phone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  purpose: z.enum(['LOGIN', 'PHONE_VERIFICATION', 'SENSITIVE_ACTION']).default('PHONE_VERIFICATION'),
});

export const emailOtpRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('Valid email address required'),
  purpose: z.enum(['LOGIN', 'EMAIL_VERIFICATION']).default('EMAIL_VERIFICATION'),
});

export const emailOtpVerifySchema = z.object({
  email: z.string().trim().toLowerCase().email('Valid email address required'),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  purpose: z.enum(['LOGIN', 'EMAIL_VERIFICATION']).default('EMAIL_VERIFICATION'),
});

export const msg91WidgetVerifySchema = z.object({
  accessToken: z.string().trim().min(10, 'MSG91 access token is required'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/, 'Valid E.164 phone number required')
    .optional(),
  purpose: z.enum(['LOGIN', 'PHONE_VERIFICATION']).default('PHONE_VERIFICATION'),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/).optional().nullable(),
  bio: z.string().trim().max(1500).optional().nullable(),
  cityId: z.string().uuid().optional().nullable(),
  preferredCurrency: z.string().trim().length(3).optional(),
  preferredContactChannel: z.enum(['EMAIL', 'PHONE', 'WHATSAPP', 'IN_APP']).optional(),
  languages: z.array(z.string().trim().min(2).max(40)).max(10).optional(),
  specialisations: z.array(z.string().trim().min(2).max(60)).max(12).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
