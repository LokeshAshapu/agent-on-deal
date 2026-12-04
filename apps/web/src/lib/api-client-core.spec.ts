import { afterEach, describe, expect, it, vi } from 'vitest';
import { AodApiClient, ApiClientError } from '@aod/api-client';

describe('AodApiClient retry & Clean Core client', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('exposes all Clean Core namespaces on client.core', () => {
    const client = new AodApiClient({ baseUrl: 'http://localhost:4000/api/v1' });
    expect(typeof client.core.agents.register).toBe('function');
    expect(typeof client.core.agents.getDashboard).toBe('function');
    expect(typeof client.core.inventory.create).toBe('function');
    expect(typeof client.core.requirements.create).toBe('function');
    expect(typeof client.core.matching.requestCollaboration).toBe('function');
    expect(typeof client.core.collaborations.respondToMatch).toBe('function');
    expect(typeof client.core.disclosure.requestStage3Unlock).toBe('function');
    expect(typeof client.core.messaging.sendMessage).toBe('function');
    expect(typeof client.core.notifications.list).toBe('function');
    expect(typeof client.core.admin.getAgentHistory).toBe('function');
  });

  it('retries an eligible idempotent GET request at most once on 502 or 503', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Bad Gateway' }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { ok: true } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    globalThis.fetch = fetchMock;

    const client = new AodApiClient({ baseUrl: 'http://localhost:4000/api/v1' });
    const res = await client.get<{ ok: boolean }>('/core/disclosure/policy');

    expect(res.data.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops after at most one retry on persistent 503 and network errors', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Busy' } }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
      );
    globalThis.fetch = fetchMock;

    const client = new AodApiClient({ baseUrl: 'http://localhost:4000/api/v1' });
    await expect(client.get('/core/notifications')).rejects.toMatchObject({
      status: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const networkMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    globalThis.fetch = networkMock;
    await expect(client.get('/core/notifications')).rejects.toThrow('Failed to fetch');
    expect(networkMock).toHaveBeenCalledTimes(2);
  });

  it('never retries mutations or 4xx authorization/validation responses', async () => {
    const postMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'BAD_GATEWAY', message: 'Downstream 503' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );
    globalThis.fetch = postMock;

    const client = new AodApiClient({ baseUrl: 'http://localhost:4000/api/v1' });
    await expect(client.core.matching.requestCollaboration({ inventoryId: 'a', requirementId: 'b' })).rejects.toBeInstanceOf(
      ApiClientError,
    );
    expect(postMock).toHaveBeenCalledTimes(1);

    const authMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'STAGE3_LOCKED_POLICY_UNAPPROVED', message: 'Locked' } }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    );
    globalThis.fetch = authMock;

    await expect(client.get('/core/disclosure/policy')).rejects.toMatchObject({
      status: 403,
      code: 'STAGE3_LOCKED_POLICY_UNAPPROVED',
    });
    expect(authMock).toHaveBeenCalledTimes(1);
  });
});
