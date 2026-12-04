import { ProtectedDirectoryGate } from '@/components/protected-directory-gate';

export default function AgentsDirectoryPage() {
  return (
    <ProtectedDirectoryGate
      title="Verified Agent Directory is Protected"
      description="Agent profiles, RERA credentials, and contact details are restricted to authenticated network members. Sign in to discover partners and send connection requests inside your workspace."
    />
  );
}
