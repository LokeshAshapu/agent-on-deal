import type { Metadata } from 'next';
import { AdminProviders } from '@/components/admin-shell';

export const metadata: Metadata = {
  title: 'Super Admin | AGENT ON DEAL',
  description: 'Central platform administration, moderation, verification, billing, and CMS portal.',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminProviders>{children}</AdminProviders>;
}
