import type { AuthUserSession } from '@aod/types';

const SESSION_HANDOFF_KEY = 'aod_session_handoff';

export interface StoredAuthSession {
  accessToken: string;
  user: AuthUserSession;
}

export function saveSessionHandoff(accessToken: string, user: AuthUserSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_HANDOFF_KEY, JSON.stringify({ accessToken, user }));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readSessionHandoff(): StoredAuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (parsed && typeof parsed.accessToken === 'string' && parsed.user) {
      return parsed as StoredAuthSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSessionHandoff(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_HANDOFF_KEY);
  } catch {
    // Ignore storage errors
  }
}
