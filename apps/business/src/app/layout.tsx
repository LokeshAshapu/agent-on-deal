import type { Metadata } from 'next';
import { BusinessProviders } from '@/components/business-shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Business Workspace | AGENT ON DEAL',
  description: 'Professional CRM, inventory, project unit management, and property management portal.',
};

export default function BusinessRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <BusinessProviders>{children}</BusinessProviders>
      </body>
    </html>
  );
}
