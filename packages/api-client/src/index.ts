import type { ApiResponse, PaginationMeta } from '@aod/types';
import { io, type Socket } from 'socket.io-client';
import { createCoreApi } from './core';

export * from './core';

const RETRYABLE_METHODS = new Set(['GET', 'HEAD']);
const RETRYABLE_STATUSES = new Set([502, 503]);

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, code = 'API_ERROR', status = 500, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ApiClientConfig {
  baseUrl?: string;
  getAccessToken?: () => string | null;
  onTokensRefreshed?: (accessToken: string) => void;
  onUnauthorized?: () => void;
}

export class AodApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: () => string | null;
  private readonly onTokensRefreshed?: (accessToken: string) => void;
  private readonly onUnauthorized?: () => void;
  private refreshPromise: Promise<string | null> | null = null;

  readonly core: ReturnType<typeof createCoreApi>;

  constructor(config: ApiClientConfig = {}) {
    const envApiUrl =
      typeof globalThis !== 'undefined'
        ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
            ?.NEXT_PUBLIC_API_URL
        : undefined;
    this.baseUrl = (config.baseUrl || envApiUrl || 'http://localhost:4000/api/v1').replace(/\/$/, '');
    this.getAccessToken = config.getAccessToken;
    this.onTokensRefreshed = config.onTokensRefreshed;
    this.onUnauthorized = config.onUnauthorized;
    this.core = createCoreApi(this);
  }

  async request<T>(
    path: string,
    options: RequestInit & {
      query?: Record<string, unknown>;
      organisationId?: string | null;
      skipRefresh?: boolean;
      retryAttempt?: number;
    } = {},
  ): Promise<{ data: T; meta?: PaginationMeta & Record<string, unknown> }> {
    const url = this.buildUrl(path, options.query);
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    const token = this.getAccessToken?.();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (options.organisationId) {
      headers.set('x-organisation-id', options.organisationId);
    }

    const method = (options.method || 'GET').toUpperCase();
    const retryAttempt = options.retryAttempt ?? 0;
    const canRetryIdempotent = RETRYABLE_METHODS.has(method) && retryAttempt < 1;

    let response: Response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
    } catch (networkErr) {
      if (canRetryIdempotent) {
        await new Promise((r) => setTimeout(r, 250));
        return this.request<T>(path, { ...options, retryAttempt: retryAttempt + 1 });
      }
      throw new ApiClientError(
        networkErr instanceof Error ? networkErr.message : 'Network request failed',
        'NETWORK_ERROR',
        0,
      );
    }

    if (RETRYABLE_STATUSES.has(response.status) && canRetryIdempotent) {
      await new Promise((r) => setTimeout(r, 250));
      return this.request<T>(path, { ...options, retryAttempt: retryAttempt + 1 });
    }

    if (response.status === 401 && !options.skipRefresh && !path.startsWith('/auth/refresh')) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        return this.request<T>(path, { ...options, skipRefresh: true });
      }
      this.onUnauthorized?.();
    }

    const payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;
    if (!response.ok || !payload || !payload.success) {
      const err = payload && !payload.success ? payload.error : undefined;
      throw new ApiClientError(
        err?.message || `Request failed with status ${response.status}`,
        err?.code || 'HTTP_ERROR',
        response.status,
        err?.details,
      );
    }

    return { data: payload.data, meta: payload.meta };
  }

  get<T>(path: string, query?: Record<string, unknown>, organisationId?: string | null) {
    return this.request<T>(path, { method: 'GET', query, organisationId });
  }

  post<T>(path: string, body?: unknown, organisationId?: string | null) {
    return this.request<T>(path, {
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      organisationId,
    });
  }

  patch<T>(path: string, body?: unknown, organisationId?: string | null) {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      organisationId,
    });
  }

  delete<T>(path: string, organisationId?: string | null) {
    return this.request<T>(path, { method: 'DELETE', organisationId });
  }

  private async tryRefreshToken(): Promise<string | null> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      try {
        const res = await fetch(`${this.baseUrl}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        if (!res.ok) return null;
        const json = (await res.json()) as ApiResponse<{ accessToken: string }>;
        if (json.success && json.data.accessToken) {
          this.onTokensRefreshed?.(json.data.accessToken);
          return json.data.accessToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();
    return this.refreshPromise;
  }

  private buildUrl(path: string, query?: Record<string, unknown>): string {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${normalized}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          url.searchParams.set(k, String(v));
        }
      }
    }
    return url.toString();
  }
}

export function createRealtimeSocket(accessToken: string, socketUrl?: string): Socket {
  const envSocketUrl =
    typeof globalThis !== 'undefined'
      ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
          ?.NEXT_PUBLIC_SOCKET_URL
      : undefined;
  const target = (socketUrl || envSocketUrl || 'http://localhost:4000').replace(/\/$/, '');
  return io(`${target}/realtime`, {
    auth: { token: accessToken },
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });
}
