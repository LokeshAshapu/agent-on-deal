'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from '@aod/ui';
import { apiClient } from '@/lib/store';

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState('');
  const [msg, setMsg] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiClient.post<{ message: string }>('/auth/forgot-password', { email });
      setMsg(res.data.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[65vh] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Password Recovery</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={onSubmit} className="space-y-3">
            <div>
              <Label htmlFor="fp-email">Account Email</Label>
              <Input id="fp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button type="submit" variant="primary" className="w-full" loading={loading}>
              Request Reset Instructions
            </Button>
          </form>
          {msg && (
            <div className="rounded-md bg-[#F7F7F8] border border-[#E5E5E5] p-3 text-xs text-[#101010] space-y-2">
              <p>{msg}</p>
              <p>
                Local Mailpit Inbox:{' '}
                <a
                  href={process.env.NEXT_PUBLIC_MAILPIT_URL || 'http://localhost:8025'}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-[#991B1B] underline"
                >
                  Open Mailpit UI
                </a>
              </p>
            </div>
          )}
          <div className="flex justify-between text-xs font-bold">
            <Link href="/auth/reset-password" className="text-[#101010] hover:underline">
              Have a reset token?
            </Link>
            <Link href="/auth/login" className="text-[#991B1B] hover:underline">
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
