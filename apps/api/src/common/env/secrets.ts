const INSECURE_PLACEHOLDER_SECRETS = new Set([
  'dev-only-access-secret-change-me',
  'dev-only-refresh-secret-change-me',
  'dev-encryption-key-32bytes-default',
  'local-dev-storage-signing-secret',
  'change-me',
]);

function isStrongSecret(val: string | undefined): val is string {
  return Boolean(val && val.trim().length >= 16 && !INSECURE_PLACEHOLDER_SECRETS.has(val.trim()));
}

export function assertProductionSecretsConfigured(): void {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }
  const missingOrWeak: string[] = [];
  if (!isStrongSecret(process.env.JWT_ACCESS_SECRET)) missingOrWeak.push('JWT_ACCESS_SECRET');
  if (!isStrongSecret(process.env.JWT_REFRESH_SECRET)) missingOrWeak.push('JWT_REFRESH_SECRET');
  if (!isStrongSecret(process.env.ENCRYPTION_KEY)) missingOrWeak.push('ENCRYPTION_KEY');

  if (missingOrWeak.length > 0) {
    throw new Error(
      `FATAL: Production startup refused. Missing or weak cryptographic secrets (>=16 chars, non-default): ${missingOrWeak.join(', ')}`,
    );
  }
}

export function getJwtAccessSecret(): string {
  const val = process.env.JWT_ACCESS_SECRET?.trim();
  if (val) return val;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_ACCESS_SECRET must be set in production');
  }
  return 'dev-only-access-secret-change-me';
}

export function getEncryptionKeyRaw(): string {
  const val = process.env.ENCRYPTION_KEY?.trim() || process.env.JWT_ACCESS_SECRET?.trim();
  if (val) return val;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ENCRYPTION_KEY must be set in production');
  }
  return 'dev-encryption-key-32bytes-default';
}

export function getStorageSigningSecret(): string {
  const val = process.env.ENCRYPTION_KEY?.trim() || process.env.JWT_ACCESS_SECRET?.trim();
  if (val) return val;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ENCRYPTION_KEY or JWT_ACCESS_SECRET must be set in production for signed storage tokens');
  }
  return 'local-dev-storage-signing-secret';
}
