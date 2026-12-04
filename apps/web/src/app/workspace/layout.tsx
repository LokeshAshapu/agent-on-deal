import type { Metadata } from 'next';
import { BusinessProviders } from '@/components/business-shell';

export const metadata: Metadata = {
  title: 'Business Workspace | AGENT ON DEAL',
  description: 'Professional CRM, inventory, project unit management, and property management portal.',
};

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <BusinessProviders>{children}</BusinessProviders>;
}
