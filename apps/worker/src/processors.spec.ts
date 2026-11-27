import { describe, expect, it, vi } from 'vitest';
import { dispatchExternalNotification, processListingLifecycleSweep } from './processors';

describe('Worker Processors', () => {
  it('expires overdue published listings and publishes scheduled CMS pages', async () => {
    const mockPrisma = {
      propertyListing: { updateMany: vi.fn().mockResolvedValue({ count: 3 }) },
      cmsPage: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };

    const result = await processListingLifecycleSweep(mockPrisma as never);
    expect(result).toEqual({ expiredListingsCount: 3, scheduledCmsPublishedCount: 1 });
  });

  it('records UNCONFIGURED delivery status honestly when provider credentials are absent', async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;
    const createMock = vi.fn().mockResolvedValue({});
    const mockPrisma = { communicationEvent: { create: createMock } };

    const res = await dispatchExternalNotification(mockPrisma as never, {
      channel: 'EMAIL',
      recipient: 'buyer@example.com',
      body: 'Hello',
    });

    expect(res.deliveryStatus).toBe('UNCONFIGURED');
    expect(createMock).toHaveBeenCalledOnce();
  });

  it('records SIMULATED_LOCAL status cleanly when WhatsApp local_dev provider is selected', async () => {
    process.env.WHATSAPP_PROVIDER = 'local_dev';
    const createMock = vi.fn().mockResolvedValue({});
    const mockPrisma = { communicationEvent: { create: createMock } };

    const res = await dispatchExternalNotification(mockPrisma as never, {
      channel: 'WHATSAPP',
      recipient: '+919900001122',
      subject: 'Lead Alert',
      body: 'Test simulated alert',
    });

    expect(res.deliveryStatus).toBe('SIMULATED_LOCAL');
    expect(res.isSimulated).toBe(true);
    expect(createMock).toHaveBeenCalledOnce();
  });

  it('blocks local_dev SMS and WhatsApp simulation when NODE_ENV is production', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    process.env.SMS_PROVIDER = 'local_dev';
    process.env.WHATSAPP_PROVIDER = 'local_dev';
    const createMock = vi.fn().mockResolvedValue({});
    const mockPrisma = { communicationEvent: { create: createMock } };

    try {
      const smsRes = await dispatchExternalNotification(mockPrisma as never, {
        channel: 'SMS',
        recipient: '+919900001122',
        body: 'OTP 123456',
      });
      const waRes = await dispatchExternalNotification(mockPrisma as never, {
        channel: 'WHATSAPP',
        recipient: '+919900001122',
        body: 'WhatsApp alert',
      });

      expect(smsRes.deliveryStatus).toBe('UNCONFIGURED');
      expect(smsRes.isSimulated).toBe(false);
      expect(waRes.deliveryStatus).toBe('UNCONFIGURED');
      expect(waRes.isSimulated).toBe(false);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      delete process.env.SMS_PROVIDER;
      delete process.env.WHATSAPP_PROVIDER;
    }
  });
});
