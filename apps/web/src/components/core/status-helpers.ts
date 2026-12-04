import type { PresignResponse } from '@aod/api-client';

export type BadgeTone = 'neutral' | 'dark' | 'info' | 'success' | 'warning' | 'red';

const STATUS_BADGE_MAP: Record<string, BadgeTone> = {
  APPROVED: 'success',
  VERIFIED: 'success',
  ACTIVE: 'success',
  OPEN_FOR_MATCHING: 'success',
  STAGE2_ACCEPTED: 'success',
  FULFILLED: 'success',
  SOLD: 'success',
  UNDER_REVIEW: 'warning',
  PENDING: 'warning',
  PENDING_REVIEW: 'warning',
  REQUESTED: 'warning',
  PAUSED: 'warning',
  CHANGES_REQUESTED: 'warning',
  REJECTED: 'red',
  SUSPENDED: 'red',
  DECLINED: 'red',
  CANCELLED: 'red',
  EXPIRED: 'red',
  DRAFT: 'neutral',
  CLOSED: 'neutral',
  INACTIVE: 'neutral',
  ARCHIVED: 'neutral',
  UNAVAILABLE: 'neutral',
};

export function statusBadgeTone(status?: string | null): BadgeTone {
  if (!status) return 'neutral';
  return STATUS_BADGE_MAP[status] ?? 'neutral';
}

const ENUM_LABEL_MAP: Record<string, string> = {
  STAGE2_ACCEPTED: 'PARTNER CONNECTED',
  STAGE_1_DISCOVERY: 'ANONYMIZED DISCOVERY',
  STAGE_2_MATCHED: 'PARTNER MATCHED',
  STAGE_3_FULL_DISCLOSURE: 'CONFIDENTIAL FULL DISCLOSURE',
  CORE_STAGE2_UNLOCKED: 'COLLABORATION UNLOCKED',
  CORE_STAGE3_REQUEST: 'CONFIDENTIAL ACCESS REQUEST',
  CORE_STAGE3_DECISION: 'CONFIDENTIAL ACCESS DECISION',
};

export function formatEnumLabel(value?: string | null): string {
  if (!value) return 'Unknown';
  return ENUM_LABEL_MAP[value] ?? value.replace(/_/g, ' ');
}

export function sanitizeNotificationText(text: string): string {
  return text
    .replace(/\(Stage 2 Unlocked\)/gi, '(Partner Details Unlocked)')
    .replace(/\bStage 3\b/gi, 'Confidential')
    .replace(/\bStage 2\b/gi, 'Partner')
    .replace(/\bStage 1\b/gi, 'Discovery');
}

export function mapNotificationActionHref(actionUrl: string | null): string {
  if (!actionUrl) return '/workspace/notifications';
  if (actionUrl === '/dashboard') return '/workspace';
  if (actionUrl.startsWith('/workspace')) return actionUrl;
  if (actionUrl.startsWith('/')) return `/workspace${actionUrl}`;
  return '/workspace/notifications';
}

export async function putSignedUpload(presign: PresignResponse, file: File): Promise<string> {
  if (presign.configured && presign.uploadUrl) {
    const res = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        ...(presign.headers ?? {}),
      },
      body: file,
    });
    if (!res.ok) {
      throw new Error(`Upload storage returned HTTP ${res.status}`);
    }
    return presign.publicUrl || presign.uploadUrl.split('?')[0] || presign.objectKey;
  }
  // Local/non-R2 metadata fallback: backend accepts local objectKey reference cleanly without external bucket.
  return presign.publicUrl || `https://storage.local/aod-private/${encodeURIComponent(presign.objectKey)}`;
}
