'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert, Smartphone } from 'lucide-react';
import type { AuthUserSession } from '@aod/types';
import { Badge, Button, Input, Label } from '@aod/ui';
import { apiClient } from '@/lib/store';

declare global {
  interface Window {
    initSendOTP?: (config: {
      widgetId: string;
      tokenAuth: string;
      identifier?: string;
      exposeMethods?: boolean | string;
      success: (data: unknown) => void;
      failure: (error: unknown) => void;
    }) => void;
  }
}

export interface MobileOtpResult {
  verified: boolean;
  phoneVerified?: boolean;
  accessToken?: string;
  user?: AuthUserSession;
}

interface PublicCapabilities {
  sms?: {
    configured?: boolean;
    paused?: boolean;
    provider?: string;
    widgetEnabled?: boolean;
    widgetId?: string | null;
    tokenAuth?: string | null;
    message?: string;
  };
}

const MSG91_PROVIDER_URLS = [
  'https://verify.msg91.com/otp-provider.js',
  'https://verify.phone91.com/otp-provider.js',
];

function extractWidgetAccessToken(payload: unknown): string | null {
  if (typeof payload === 'string' && payload.trim().length >= 10) {
    return payload.trim();
  }
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    for (const key of ['message', 'accessToken', 'access-token', 'token', 'jwt']) {
      const val = rec[key];
      if (typeof val === 'string' && val.trim().length >= 10) {
        return val.trim();
      }
    }
  }
  return null;
}

export function Msg91OtpWidgetPanel({
  purpose,
  defaultPhone = '',
  onVerified,
}: {
  purpose: 'PHONE_VERIFICATION' | 'LOGIN';
  defaultPhone?: string;
  onVerified?: (res: MobileOtpResult) => void;
}) {
  const [phone, setPhone] = React.useState(defaultPhone);
  const [loading, setLoading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  React.useEffect(() => {
    if (defaultPhone) setPhone(defaultPhone);
  }, [defaultPhone]);

  const { data: capabilities } = useQuery({
    queryKey: ['public-capabilities'],
    queryFn: async () => (await apiClient.get<PublicCapabilities>('/integrations/public-capabilities')).data,
  });

  const sms = capabilities?.sms;
  const widgetReady = Boolean(sms?.configured && sms?.widgetEnabled && sms?.widgetId && sms?.tokenAuth);

  // Mobile OTP script loading & outbound requests remain strictly paused until MSG91_AUTH_KEY is added in .env.
  const handleLaunchWidget = () => {
    if (!widgetReady || !sms?.widgetId || !sms?.tokenAuth) {
      return;
    }
    setFeedback({});
    setLoading(true);

    const configuration = {
      widgetId: sms.widgetId,
      tokenAuth: sms.tokenAuth,
      identifier: phone.trim().replace(/^\+/, '') || undefined,
      exposeMethods: false,
      success: async (data: unknown) => {
        const accessToken = extractWidgetAccessToken(data);
        if (!accessToken) {
          setLoading(false);
          setFeedback({ err: 'MSG91 Widget completed without a valid verification token.' });
          return;
        }
        try {
          const res = await apiClient.post<MobileOtpResult>('/auth/otp/widget-verify', {
            accessToken,
            ...(phone.trim().length >= 8 ? { phone: phone.trim() } : {}),
            purpose,
          });
          setFeedback({
            ok:
              purpose === 'LOGIN'
                ? 'Mobile OTP verified via MSG91! Signing you in...'
                : 'Mobile number verified successfully via MSG91.',
          });
          onVerified?.(res.data);
        } catch (err) {
          setFeedback({ err: err instanceof Error ? err.message : 'Server verification of MSG91 token failed' });
        } finally {
          setLoading(false);
        }
      },
      failure: (error: unknown) => {
        setLoading(false);
        const msg =
          error && typeof error === 'object' && 'message' in error
            ? String((error as { message?: unknown }).message)
            : 'MSG91 Mobile OTP verification was cancelled or failed.';
        setFeedback({ err: msg });
      },
    };

    if (typeof window.initSendOTP === 'function') {
      window.initSendOTP(configuration);
      return;
    }

    let idx = 0;
    const attempt = () => {
      if (idx >= MSG91_PROVIDER_URLS.length) {
        setLoading(false);
        setFeedback({ err: 'Unable to load MSG91 OTP widget provider script.' });
        return;
      }
      const script = document.createElement('script');
      script.src = MSG91_PROVIDER_URLS[idx]!;
      script.async = true;
      script.onload = () => {
        if (typeof window.initSendOTP === 'function') {
          window.initSendOTP(configuration);
        } else {
          setLoading(false);
          setFeedback({ err: 'MSG91 OTP widget loaded without initSendOTP handler.' });
        }
      };
      script.onerror = () => {
        idx += 1;
        attempt();
      };
      document.head.appendChild(script);
    };
    attempt();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-bold text-[#101010]">
            <Smartphone className="h-4 w-4 text-[#991B1B]" />
            MSG91 Mobile OTP
          </span>
          <Badge tone={widgetReady ? 'success' : 'warning'}>
            {widgetReady ? 'READY' : 'PAUSED — API KEY PENDING'}
          </Badge>
        </div>
        {!widgetReady ? (
          <p className="flex items-start gap-1.5 text-[#525252]">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
            <span>
              {sms?.message ||
                'Mobile OTP requests are paused until MSG91_AUTH_KEY is added in .env. Use Email OTP in the meantime.'}
            </span>
          </p>
        ) : (
          <p className="text-[#525252]">
            Powered by MSG91 OTP Widget and verified server-side via MSG91 verifyAccessToken.
          </p>
        )}
      </div>

      <div>
        <Label htmlFor={`msg91-phone-${purpose}`}>Mobile Number (International E.164)</Label>
        <Input
          id={`msg91-phone-${purpose}`}
          value={phone}
          disabled={!widgetReady}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+919876543210"
        />
      </div>

      {feedback.ok && (
        <div role="status" className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">
          {feedback.ok}
        </div>
      )}
      {feedback.err && (
        <div role="alert" className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
          {feedback.err}
        </div>
      )}

      <Button
        type="button"
        variant={widgetReady ? 'primary' : 'outline'}
        className="w-full"
        disabled={!widgetReady}
        loading={loading}
        onClick={handleLaunchWidget}
      >
        {widgetReady
          ? purpose === 'LOGIN'
            ? 'Send Mobile OTP & Sign In (MSG91)'
            : 'Verify Mobile via MSG91 OTP'
          : 'Mobile OTP Paused Until MSG91 API Key Added'}
      </Button>
    </div>
  );
}
