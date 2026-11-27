'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import type { AuthUserSession } from '@aod/types';
import { Button, Input, Label } from '@aod/ui';
import { apiClient } from '@/lib/store';

export interface EmailOtpResult {
  verified: boolean;
  accessToken?: string;
  user?: AuthUserSession;
}

interface PublicCapabilities {
  emailOtp?: {
    configured?: boolean;
    provider?: string;
    message?: string;
  };
  mailpitUrl?: string;
}

export function EmailOtpForm({
  purpose,
  defaultEmail = '',
  lockEmail = false,
  onVerified,
}: {
  purpose: 'EMAIL_VERIFICATION' | 'LOGIN';
  defaultEmail?: string;
  lockEmail?: boolean;
  onVerified?: (res: EmailOtpResult) => void;
}) {
  const [email, setEmail] = React.useState(defaultEmail);
  const [code, setCode] = React.useState('');
  const [otpSent, setOtpSent] = React.useState(false);
  const [loadingSend, setLoadingSend] = React.useState(false);
  const [loadingVerify, setLoadingVerify] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok?: string; err?: string }>({});

  React.useEffect(() => {
    if (defaultEmail) setEmail(defaultEmail);
  }, [defaultEmail]);

  const { data: capabilities } = useQuery({
    queryKey: ['public-capabilities'],
    queryFn: async () => (await apiClient.get<PublicCapabilities>('/integrations/public-capabilities')).data,
  });

  const handleRequestOtp = async () => {
    setFeedback({});
    if (!email.trim()) {
      setFeedback({ err: 'Enter your email address first.' });
      return;
    }
    setLoadingSend(true);
    try {
      const res = await apiClient.post<{ sent: boolean; message: string }>('/auth/email-otp/request', {
        email: email.trim(),
        purpose,
      });
      setOtpSent(true);
      setFeedback({ ok: res.data.message || 'A 6-digit Email OTP was sent via Nodemailer.' });
    } catch (err) {
      setFeedback({ err: err instanceof Error ? err.message : 'Unable to send Email OTP' });
    } finally {
      setLoadingSend(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback({});
    setLoadingVerify(true);
    try {
      const res = await apiClient.post<EmailOtpResult>('/auth/email-otp/verify', {
        email: email.trim(),
        code: code.trim(),
        purpose,
      });
      setFeedback({
        ok:
          purpose === 'LOGIN'
            ? 'Email OTP verified! Signing you in...'
            : 'Email address verified successfully via 6-digit OTP.',
      });
      setCode('');
      onVerified?.(res.data);
    } catch (err) {
      setFeedback({ err: err instanceof Error ? err.message : 'Invalid or expired Email OTP' });
    } finally {
      setLoadingVerify(false);
    }
  };

  const isLocalMailpit = (capabilities?.emailOtp?.provider || '').toLowerCase().includes('mailpit');

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-[#E5E5E5] bg-[#F7F7F8] p-3 text-xs text-[#101010]">
        <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#991B1B]" />
        <div className="space-y-1">
          <p className="font-semibold">
            {capabilities?.emailOtp?.provider || 'Nodemailer SMTP'}
          </p>
          <p className="text-[#525252]">
            {capabilities?.emailOtp?.message ||
              'Receives a 6-digit one-time code via Nodemailer without third-party SMS costs.'}
          </p>
          {isLocalMailpit && capabilities?.mailpitUrl && (
            <a
              href={capabilities.mailpitUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block font-bold text-[#991B1B] underline"
            >
              Open Local Mailpit Inbox →
            </a>
          )}
        </div>
      </div>

      <form onSubmit={handleVerifyOtp} className="space-y-3">
        <div>
          <Label htmlFor={`email-otp-addr-${purpose}`}>Email Address</Label>
          <div className="flex gap-2">
            <Input
              id={`email-otp-addr-${purpose}`}
              type="email"
              required
              disabled={lockEmail}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Button
              type="button"
              variant={otpSent ? 'outline' : 'dark'}
              className="shrink-0"
              loading={loadingSend}
              onClick={handleRequestOtp}
            >
              {otpSent ? 'Resend OTP' : 'Send Email OTP'}
            </Button>
          </div>
        </div>

        <div>
          <Label htmlFor={`email-otp-code-${purpose}`}>6-Digit Email OTP</Label>
          <Input
            id={`email-otp-code-${purpose}`}
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Enter 6-digit OTP"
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

        <Button type="submit" variant="primary" className="w-full" loading={loadingVerify}>
          {purpose === 'LOGIN' ? 'Verify OTP & Sign In' : 'Verify Email OTP'}
        </Button>
      </form>
    </div>
  );
}
