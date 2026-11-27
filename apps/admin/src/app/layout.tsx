import type { Metadata } from 'next';
import { AdminProviders } from '@/components/admin-shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Super Admin | AGENT ON DEAL',
  description: 'Central platform administration, moderation, verification, billing, and CMS portal.',
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <AdminProviders>{children}</AdminProviders>
      </body>
    </html>
  );
}
