import { ProtectedDirectoryGate } from '@/components/protected-directory-gate';

export default function AgenciesDirectoryPage() {
  return (
    <ProtectedDirectoryGate
      title="Partner Brokerages Directory is Protected"
      description="Brokerage rosters, member counts, and agent profiles are protected under Clean Core privacy controls. Sign in to browse verified partners inside the Agent Workspace."
    />
  );
}
